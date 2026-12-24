//! Le service de ce poste : le trouver, le démarrer, l'arrêter, lire son
//! journal.

use locaryn_sdk::LocarynClient;
use std::path::{Path, PathBuf};
use std::process;
use std::time::{Duration, Instant};

/// Un disque froid ou un antivirus peut retarder le premier démarrage.
const DELAI_DE_DEMARRAGE: Duration = Duration::from_secs(20);

/// Où trouver `locaryn-daemon`.
///
/// À côté de la CLI d'abord : c'est ainsi que les installeurs les posent — le
/// paquet serveur met les deux dans le même `bin`, et l'application de bureau
/// emporte le service à côté de son propre exécutable. Puis le dossier parent,
/// pour un `cargo build` local, puis le PATH pour une installation manuelle.
pub fn binaire() -> Option<PathBuf> {
    let name = if cfg!(windows) {
        "locaryn-daemon.exe"
    } else {
        "locaryn-daemon"
    };
    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            for candidate in [dir.join(name), dir.join("..").join(name)] {
                if candidate.is_file() {
                    return Some(candidate);
                }
            }
        }
    }
    if locaryn_config::program_exists(name) {
        return Some(PathBuf::from(locaryn_config::resolve_program(name)));
    }
    None
}

/// Le port de `base_url` est-il déjà pris sur cette machine ? Un service y
/// écoute peut-être autrement qu'on ne l'interroge (HTTPS du mode serveur).
pub fn port_occupe(base_url: &str) -> bool {
    let port = base_url
        .rsplit(':')
        .next()
        .and_then(|p| p.trim_end_matches('/').parse::<u16>().ok())
        .unwrap_or(7474);
    std::net::TcpStream::connect_timeout(
        &std::net::SocketAddr::from(([127, 0, 0, 1], port)),
        Duration::from_millis(300),
    )
    .is_ok()
}

pub fn chemin_du_journal() -> PathBuf {
    locaryn_config::global_dir().join("logs").join("daemon.log")
}

fn chemin_du_pid() -> PathBuf {
    locaryn_config::global_dir().join("daemon.pid")
}

/// Démarrer le service en arrière-plan, et ne rendre la main qu'une fois qu'il
/// répond vraiment. Rend son pid.
///
/// Un `spawn` qui rend la main tout de suite dirait « démarré » alors que le
/// processus peut mourir dans la seconde — port déjà pris, base illisible. On
/// attend donc la première réponse de santé, et à défaut on montre ce que le
/// service a écrit avant de s'arrêter.
pub async fn demarrer(client: &LocarynClient, base_url: &str) -> anyhow::Result<u32> {
    if port_occupe(base_url) {
        anyhow::bail!(
            "Le port de {base_url} est déjà pris — sans doute par le mode serveur de \
             l'application (HTTPS). Un second service n'y démarre pas : arrêtez le premier \
             (Réglages → Serveur, ou `locaryn-server stop`) si vous voulez celui-ci."
        );
    }
    let mut processus = lancer()?;
    let pid = processus.id();
    if let Err(e) = std::fs::write(chemin_du_pid(), pid.to_string()) {
        tracing::warn!(error = %e, "pid du service non enregistré : `daemon stop` ne le trouvera pas");
    }
    let limite = Instant::now() + DELAI_DE_DEMARRAGE;
    while Instant::now() < limite {
        tokio::time::sleep(Duration::from_millis(100)).await;
        if client.health().await.is_ok() {
            return Ok(pid);
        }
        // Mort-né : inutile d'attendre la fin du délai pour le dire.
        if matches!(processus.try_wait(), Ok(Some(_))) {
            break;
        }
    }
    let journal = chemin_du_journal();
    anyhow::bail!(
        "Le service a été lancé (pid {pid}) mais ne répond pas sur {base_url}.\n\
         Dernières lignes de {} :\n{}",
        journal.display(),
        fin_du_fichier(&journal, 15).unwrap_or_else(|| "(journal vide)".into())
    );
}

/// Lancer le processus, sa sortie dans le journal.
fn lancer() -> anyhow::Result<process::Child> {
    let Some(bin) = binaire() else {
        anyhow::bail!(
            "`locaryn-daemon` est introuvable à côté de la CLI et dans le PATH.\n\
             Installez le paquet serveur, ou lancez `cargo run -p locaryn-daemon` \
             depuis les sources."
        );
    };
    let journal = chemin_du_journal();
    if let Some(parent) = journal.parent() {
        std::fs::create_dir_all(parent)?;
    }
    let out = std::fs::OpenOptions::new()
        .create(true)
        .append(true)
        .open(&journal)?;
    let err = out.try_clone()?;
    let mut commande = process::Command::new(&bin);
    commande
        .stdin(process::Stdio::null())
        .stdout(out)
        .stderr(err);
    // Le service vit plus longtemps que ce terminal : il ne garde pas pour
    // dossier courant un projet, qui peut contenir n'importe quoi.
    let neutre = std::path::absolute(locaryn_config::global_dir())?;
    commande.current_dir(&neutre);
    if locaryn_config::profil_d_essai().is_some() {
        // Un profil donné par un chemin relatif se lirait depuis là-bas.
        commande.env("LOCARYN_HOME", &neutre);
    }
    detacher(&mut commande);
    commande
        .spawn()
        .map_err(|e| anyhow::anyhow!("impossible de démarrer {} : {e}", bin.display()))
}

/// Ni fenêtre de console, ni Ctrl+C partagé : arrêter une réponse au clavier
/// ne doit pas arrêter le service.
fn detacher(commande: &mut process::Command) {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt as _;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        const CREATE_NEW_PROCESS_GROUP: u32 = 0x0000_0200;
        commande.creation_flags(CREATE_NO_WINDOW | CREATE_NEW_PROCESS_GROUP);
    }
    #[cfg(unix)]
    {
        use std::os::unix::process::CommandExt as _;
        commande.process_group(0);
    }
}

/// Arrête le service démarré depuis cette machine.
pub fn arreter() -> anyhow::Result<()> {
    let pid_path = chemin_du_pid();
    let Ok(raw) = std::fs::read_to_string(&pid_path) else {
        println!("Aucun service démarré par `locaryn daemon start` sur cette machine.");
        return Ok(());
    };
    let pid: u32 = raw
        .trim()
        .parse()
        .map_err(|_| anyhow::anyhow!("{} ne contient pas un pid", pid_path.display()))?;

    if !locaryn_mcp::arbre::est_le_service(pid) {
        std::fs::remove_file(&pid_path)?;
        println!("Le service n'est plus en marche (son ancien pid {pid} est oublié).");
        return Ok(());
    }

    let stopped = if cfg!(windows) {
        locaryn_config::hide_console(&mut process::Command::new("taskkill"))
            .args(["/PID", &pid.to_string(), "/T", "/F"])
            .output()
    } else {
        process::Command::new("kill")
            .args(["-TERM", &pid.to_string()])
            .output()
    }
    .map_err(|e| anyhow::anyhow!("impossible d'arrêter le pid {pid} : {e}"))?;

    let _ = std::fs::remove_file(&pid_path);
    if stopped.status.success() {
        println!("Service arrêté (pid {pid}).");
    } else {
        // Le cas courant : le service n'existe plus depuis un redémarrage. Le
        // dire plutôt que d'afficher une erreur système que personne ne lira.
        println!("Aucun processus {pid} en cours — le fichier de pid était périmé, il est retiré.");
    }
    Ok(())
}

/// Affiche la fin du journal du service.
pub fn journal(lines: usize) -> anyhow::Result<()> {
    let path = chemin_du_journal();
    match fin_du_fichier(&path, lines) {
        Some(text) => {
            println!("{}\n\n{}", sans_couleurs(text.trim_end()), path.display());
            Ok(())
        }
        None => {
            println!(
                "Aucun journal à {}.\n\
                 Le service n'écrit dans un fichier que lorsqu'il est démarré par \
                 `locaryn daemon start` ; lancé à la main, il écrit dans son terminal.",
                path.display()
            );
            Ok(())
        }
    }
}

fn fin_du_fichier(path: &Path, lines: usize) -> Option<String> {
    let text = std::fs::read_to_string(path).ok()?;
    if text.trim().is_empty() {
        return None;
    }
    let kept: Vec<&str> = text.lines().rev().take(lines).collect();
    Some(kept.into_iter().rev().collect::<Vec<_>>().join("\n"))
}

/// Un journal d'avant peut contenir des couleurs de terminal.
fn sans_couleurs(texte: &str) -> String {
    crate::ecran::texte::propre(texte)
}
