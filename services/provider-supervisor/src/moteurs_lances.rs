//! Quels `llama-server` de la machine appartiennent à Locaryn.
//!
//! LM Studio, Jan, un script de la personne : d'autres logiciels lancent aussi
//! un `llama-server`. Les arrêter tous par leur nom, comme avant, coupait leur
//! modèle en plein travail. Un moteur est à nous dans deux cas seulement :
//!
//! - son exécutable est dans les dossiers de Locaryn (moteurs téléchargés,
//!   dossiers des extensions) ;
//! - Locaryn l'a lancé et l'a noté — le seul repère qui reste pour un
//!   `llama-server` trouvé dans le PATH, commun à tous les logiciels.

use crate::runtime_install::llama_server_name;
use locaryn_mcp::arbre::{self, Programme, Repere};
use std::io::Write as _;
use std::path::{Path, PathBuf};

/// Les dossiers où Locaryn et ses extensions rangent leurs exécutables.
fn dossiers() -> Vec<PathBuf> {
    vec![
        locaryn_config::bin_dir(),
        locaryn_config::storage_root().join("extensions"),
        locaryn_config::global_dir().join("plugins"),
    ]
}

fn registre() -> PathBuf {
    locaryn_config::default_data_dir().join("moteurs-lances.txt")
}

/// Une ligne par moteur lancé : son numéro et l'heure de son démarrage.
fn lire(fichier: &Path) -> Vec<Repere> {
    let Ok(texte) = std::fs::read_to_string(fichier) else {
        // Rien n'a encore été lancé sur ce profil.
        return Vec::new();
    };
    texte
        .lines()
        .filter_map(|ligne| {
            let (pid, debut) = ligne.split_once(' ')?;
            Some(Repere {
                pid: pid.parse().ok()?,
                debut: debut.trim().parse().ok()?,
            })
        })
        .collect()
}

fn ajouter(fichier: &Path, repere: Repere) -> std::io::Result<()> {
    if let Some(dossier) = fichier.parent() {
        std::fs::create_dir_all(dossier)?;
    }
    let mut f = std::fs::OpenOptions::new()
        .create(true)
        .append(true)
        .open(fichier)?;
    writeln!(f, "{} {}", repere.pid, repere.debut)
}

/// Retenir un moteur que Locaryn vient de lancer.
pub fn noter(pid: u32) {
    let Some(repere) = arbre::repere(pid) else {
        // Déjà mort : le lancement le constatera de lui-même.
        return;
    };
    if let Err(e) = ajouter(&registre(), repere) {
        tracing::warn!(erreur = %e, pid, "moteur lancé non noté : seul son emplacement le désignera");
    }
}

fn est_a_nous(p: &Programme, dossiers: &[PathBuf], notes: &[Repere]) -> bool {
    notes.contains(&p.repere)
        || p.chemin
            .as_deref()
            .is_some_and(|c| dossiers.iter().any(|d| arbre::dans(c, d)))
}

fn llama_a_nous(dossiers: &[PathBuf], notes: &[Repere]) -> Vec<Programme> {
    arbre::programmes_nommes(llama_server_name())
        .into_iter()
        .filter(|p| est_a_nous(p, dossiers, notes))
        .collect()
}

/// Arrêter les moteurs de Locaryn, y compris ceux d'une session précédente
/// restés orphelins, et rendre combien l'ont été. Aucun autre n'est touché.
///
/// Rien n'est tenté pendant la fermeture de la session Windows : le système
/// arrête tout lui-même, et un programme lancé à ce moment-là (`taskkill`)
/// ouvrirait une fenêtre d'erreur.
pub fn arreter() -> usize {
    if locaryn_config::session_se_ferme() {
        return 0;
    }
    let fichier = registre();
    let tues = arreter_parmi(&dossiers(), &lire(&fichier));
    if let Err(e) = std::fs::remove_file(&fichier) {
        if e.kind() != std::io::ErrorKind::NotFound {
            tracing::warn!(erreur = %e, "liste des moteurs lancés non vidée");
        }
    }
    tues
}

fn arreter_parmi(dossiers: &[PathBuf], notes: &[Repere]) -> usize {
    let mut cibles: Vec<Repere> = llama_a_nous(dossiers, notes)
        .into_iter()
        .map(|p| p.repere)
        .collect();
    // Un programme noté qui n'est pas llama-server : le relais d'une extension.
    cibles.extend(
        notes
            .iter()
            .filter(|n| !cibles.contains(n))
            .copied()
            .collect::<Vec<_>>(),
    );
    arbre::tuer(&cibles)
}

/// L'un de nos moteurs a-t-il été lancé sur ce port ?
pub(crate) fn sur_le_port(port: u16) -> bool {
    let port = port.to_string();
    llama_a_nous(&dossiers(), &lire(&registre()))
        .iter()
        .any(|p| {
            p.arguments
                .windows(2)
                .any(|a| a[0] == "--port" && a[1] == port)
        })
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::process::{Child, Command, Stdio};

    /// Un faux `llama-server` : `ping` ou `sleep`, copié sous ce nom.
    fn factice(dossier: &Path) -> Child {
        std::fs::create_dir_all(dossier).expect("dossier d'essai");
        let source = if cfg!(windows) {
            PathBuf::from(std::env::var_os("SystemRoot").expect("SystemRoot"))
                .join("System32")
                .join("PING.EXE")
        } else {
            crate::which("sleep").expect("sleep")
        };
        let programme = dossier.join(llama_server_name());
        std::fs::copy(source, &programme).expect("copie du factice");
        let mut c = Command::new(&programme);
        if cfg!(windows) {
            c.args(["-n", "60", "127.0.0.1"]);
        } else {
            c.arg("60");
        }
        c.stdout(Stdio::null()).spawn().expect("factice lancé")
    }

    fn vivant(c: &mut Child) -> bool {
        c.try_wait().expect("état lisible").is_none()
    }

    /// Le défaut constaté : fermer Locaryn arrêtait aussi le moteur de
    /// LM Studio. Deux programmes du même nom, un seul est à nous.
    #[test]
    fn seuls_les_moteurs_de_locaryn_sont_arretes() {
        let racine = std::env::temp_dir().join(format!("locaryn-lances-{}", std::process::id()));
        let chez_nous = racine.join("locaryn").join("bin");
        let mut notre = factice(&chez_nous.join("llama"));
        let mut autre = factice(&racine.join("autre-logiciel"));
        let mut du_path = factice(&racine.join("path"));
        std::thread::sleep(std::time::Duration::from_millis(300));

        let fichier = racine.join("registre.txt");
        let repere = arbre::repere(du_path.id()).expect("repère du moteur noté");
        ajouter(&fichier, repere).expect("registre écrit");
        // Un numéro réattribué depuis à un autre programme : l'heure diffère.
        let reattribue = Repere {
            pid: autre.id(),
            debut: 1,
        };
        ajouter(&fichier, reattribue).expect("registre écrit");

        assert_eq!(arreter_parmi(&[chez_nous], &lire(&fichier)), 2);
        assert!(
            notre.wait().is_ok_and(|s| !s.success()),
            "le nôtre s'arrête"
        );
        assert!(
            du_path.wait().is_ok_and(|s| !s.success()),
            "celui du PATH, noté, s'arrête"
        );
        assert!(vivant(&mut autre), "celui d'un autre logiciel continue");

        autre.kill().expect("arrêt du factice");
        autre.wait().expect("fin du factice");
        if let Err(e) = std::fs::remove_dir_all(&racine) {
            eprintln!("dossier d'essai non retiré : {e}");
        }
    }

    #[test]
    fn un_registre_abime_ne_designe_personne() {
        let f = std::env::temp_dir().join(format!("locaryn-registre-{}", std::process::id()));
        std::fs::write(&f, "abc\n12\n 7 x\n42 1000\n").expect("écriture");
        assert_eq!(
            lire(&f),
            vec![Repere {
                pid: 42,
                debut: 1000
            }]
        );
        std::fs::remove_file(&f).expect("retrait");
        assert!(lire(&f).is_empty());
    }
}
