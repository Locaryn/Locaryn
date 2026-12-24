//! Les fichiers et les modifications du dossier d'une conversation, pour les
//! onglets « Fichiers » et « Modifications » de l'espace de travail.
//!
//! Lecture seule : écrire reste l'affaire du modèle (outils `write_file`,
//! `run_command`) ou de l'éditeur de la personne. Tout chemin est résolu dans
//! le dossier de la conversation, comme pour les outils du modèle.

use crate::Core;
use locaryn_agent_runtime::tools::resolve_path;
use serde::Serialize;
use std::path::{Path, PathBuf};
use std::time::Duration;
use tauri::State;
use uuid::Uuid;

/// Au-delà, un fichier ne s'affiche qu'en partie.
const LECTURE_MAX: usize = 512 * 1024;

/// Au-delà, un dossier ne montre que ses premières entrées.
const ENTREES_MAX: usize = 2000;

/// Un diff plus long est coupé.
const DIFF_MAX: usize = 400 * 1024;

/// Dossiers qu'aucun arbre de projet n'a besoin de déplier.
const IGNORES: &[&str] = &[
    ".git",
    "node_modules",
    "target",
    ".venv",
    "__pycache__",
    ".next",
    ".turbo",
];

const DELAI_GIT: Duration = Duration::from_secs(15);

#[derive(Debug, Serialize)]
pub struct Entree {
    pub nom: String,
    /// Relatif au dossier de la conversation, avec des `/`.
    pub chemin: String,
    pub dossier: bool,
    pub taille: u64,
}

#[derive(Debug, Serialize)]
pub struct Fichier {
    pub chemin: String,
    /// Le chemin complet sur le disque : affiché, copié, ouvert ailleurs.
    pub absolu: String,
    /// Absent pour un fichier binaire.
    pub contenu: Option<String>,
    pub taille: u64,
    pub tronque: bool,
}

#[derive(Debug, Serialize)]
pub struct Modification {
    pub chemin: String,
    /// Le code de `git status` : « M », « A », « D », « R », « ?? »…
    pub etat: String,
    pub ajouts: Option<u32>,
    pub retraits: Option<u32>,
}

#[derive(Debug, Serialize)]
pub struct Modifications {
    pub racine: String,
    /// Faux quand le dossier n'est pas un dépôt git.
    pub depot: bool,
    pub branche: Option<String>,
    pub fichiers: Vec<Modification>,
}

pub(crate) async fn racine(core: &State<'_, Core>, session_id: Uuid) -> Result<PathBuf, String> {
    let dossier = crate::session_workspace(core.clone(), session_id).await?;
    Ok(PathBuf::from(dossier))
}

fn relatif(racine: &Path, chemin: &Path) -> String {
    chemin
        .strip_prefix(racine)
        .unwrap_or(chemin)
        .to_string_lossy()
        .replace('\\', "/")
}

#[tauri::command]
pub async fn workspace_list(
    core: State<'_, Core>,
    session_id: Uuid,
    dossier: Option<String>,
) -> Result<Vec<Entree>, String> {
    let racine = racine(&core, session_id).await?;
    let cible =
        resolve_path(&racine, dossier.as_deref().unwrap_or(".")).map_err(|e| e.to_string())?;
    let mut lecture = tokio::fs::read_dir(&cible)
        .await
        .map_err(|e| format!("{} : {e}", cible.display()))?;
    let mut entrees = Vec::new();
    while let Some(e) = lecture.next_entry().await.map_err(|e| e.to_string())? {
        let nom = e.file_name().to_string_lossy().to_string();
        let meta = match e.metadata().await {
            Ok(m) => m,
            Err(err) => {
                tracing::debug!(fichier = %nom, erreur = %err, "entrée illisible, ignorée");
                continue;
            }
        };
        if meta.is_dir() && IGNORES.contains(&nom.as_str()) {
            continue;
        }
        // Le marqueur qui relie le dossier à sa conversation est à
        // l'application, pas à la personne : rien à y lire.
        if nom == locaryn_agent_runtime::free_chat_dir::MARKER {
            continue;
        }
        entrees.push(Entree {
            chemin: relatif(&racine, &e.path()),
            nom,
            dossier: meta.is_dir(),
            taille: meta.len(),
        });
        if entrees.len() >= ENTREES_MAX {
            break;
        }
    }
    entrees.sort_by(|a, b| {
        b.dossier
            .cmp(&a.dossier)
            .then_with(|| a.nom.to_lowercase().cmp(&b.nom.to_lowercase()))
    });
    Ok(entrees)
}

/// Le contenu d'un fichier texte, ou rien s'il est binaire.
fn decoder(octets: &[u8]) -> Option<String> {
    let debut = &octets[..octets.len().min(8192)];
    if debut.contains(&0) {
        return None;
    }
    match std::str::from_utf8(octets) {
        Ok(t) => Some(t.to_string()),
        // Coupé au milieu d'un caractère : on garde ce qui précède.
        Err(e) if e.error_len().is_none() => {
            Some(String::from_utf8_lossy(&octets[..e.valid_up_to()]).to_string())
        }
        Err(_) => None,
    }
}

#[tauri::command]
pub async fn workspace_read(
    core: State<'_, Core>,
    session_id: Uuid,
    chemin: String,
) -> Result<Fichier, String> {
    let racine = racine(&core, session_id).await?;
    let cible = resolve_path(&racine, &chemin).map_err(|e| e.to_string())?;
    let taille = tokio::fs::metadata(&cible)
        .await
        .map_err(|e| format!("{chemin} : {e}"))?
        .len();
    // Jamais plus que ce qui s'affiche : un journal de plusieurs gigaoctets ne
    // doit pas passer en mémoire pour en montrer le début.
    let fichier = tokio::fs::File::open(&cible)
        .await
        .map_err(|e| format!("{chemin} : {e}"))?;
    let mut octets = Vec::new();
    tokio::io::AsyncReadExt::read_to_end(
        &mut tokio::io::AsyncReadExt::take(fichier, LECTURE_MAX as u64 + 1),
        &mut octets,
    )
    .await
    .map_err(|e| format!("{chemin} : {e}"))?;
    let tronque = octets.len() > LECTURE_MAX;
    octets.truncate(LECTURE_MAX);
    Ok(Fichier {
        chemin: relatif(&racine, &cible),
        absolu: cible.to_string_lossy().into_owned(),
        contenu: decoder(&octets),
        taille,
        tronque,
    })
}

/// Les fichiers du dossier de la conversation modifiés depuis `depuis_ms`
/// (millisecondes depuis l'époque) : ce qu'une réponse vient de créer ou de
/// changer, quel que soit l'outil qui l'a fait (`write_file`, une commande,
/// un connecteur). Les plus récents d'abord, vingt au plus.
#[tauri::command]
pub async fn workspace_recent(
    core: State<'_, Core>,
    session_id: Uuid,
    depuis_ms: u64,
) -> Result<Vec<Entree>, String> {
    let racine = racine(&core, session_id).await?;
    let depuis = std::time::UNIX_EPOCH + Duration::from_millis(depuis_ms.saturating_sub(1500));
    let mut trouves: Vec<(std::time::SystemTime, Entree)> = Vec::new();
    let mut a_lire = vec![(racine.clone(), 0usize)];
    let mut vus = 0usize;
    while let Some((dossier, profondeur)) = a_lire.pop() {
        let Ok(mut lecture) = tokio::fs::read_dir(&dossier).await else {
            continue;
        };
        while let Ok(Some(e)) = lecture.next_entry().await {
            vus += 1;
            if vus > 20_000 {
                break;
            }
            let nom = e.file_name().to_string_lossy().to_string();
            let Ok(meta) = e.metadata().await else {
                continue;
            };
            if meta.is_dir() {
                if profondeur < 6 && !IGNORES.contains(&nom.as_str()) {
                    a_lire.push((e.path(), profondeur + 1));
                }
                continue;
            }
            if nom == locaryn_agent_runtime::free_chat_dir::MARKER {
                continue;
            }
            let Ok(modifie) = meta.modified() else {
                continue;
            };
            if modifie >= depuis {
                trouves.push((
                    modifie,
                    Entree {
                        chemin: relatif(&racine, &e.path()),
                        nom,
                        dossier: false,
                        taille: meta.len(),
                    },
                ));
            }
        }
    }
    trouves.sort_by(|a, b| b.0.cmp(&a.0));
    Ok(trouves.into_iter().take(20).map(|(_, e)| e).collect())
}

/// Ouvrir un fichier du dossier de la conversation ailleurs : dans VS Code,
/// dans un terminal placé à son dossier, ou montré dans l'explorateur.
///
/// `action` vaut `vscode`, `terminal` ou `explorer`. Le chemin est résolu
/// dans le dossier de la conversation, comme pour la lecture.
#[tauri::command]
pub async fn workspace_open_with(
    core: State<'_, Core>,
    session_id: Uuid,
    chemin: String,
    action: String,
) -> Result<(), String> {
    let racine = racine(&core, session_id).await?;
    let cible = if chemin.trim().is_empty() {
        racine.clone()
    } else {
        resolve_path(&racine, &chemin).map_err(|e| e.to_string())?
    };
    ouvrir_avec(&cible, &action)
}

/// Le même geste pour un chemin déjà absolu (un artefact hors du dossier).
#[tauri::command]
pub async fn open_path_with(chemin: String, action: String) -> Result<(), String> {
    let cible = crate::reveler::normaliser(&chemin, cfg!(windows));
    if !cible.exists() {
        return Err(format!("{} n'existe pas.", cible.display()));
    }
    ouvrir_avec(&cible, &action)
}

fn ouvrir_avec(cible: &Path, action: &str) -> Result<(), String> {
    let dossier = if cible.is_dir() {
        cible.to_path_buf()
    } else {
        cible
            .parent()
            .map(Path::to_path_buf)
            .unwrap_or_else(|| cible.to_path_buf())
    };
    match action {
        "explorer" => crate::reveler::ouvrir(&crate::reveler::cible(cible, &dossier)),
        "vscode" => lancer_vscode(cible),
        "terminal" => lancer_terminal(&dossier),
        autre => Err(format!("action inconnue : {autre}")),
    }
}

/// VS Code s'installe avec `code` dans le PATH (un `code.cmd` sous Windows,
/// qu'on ne lance qu'à travers `cmd`). Sans lui, on essaie l'installation par
/// utilisateur, à son emplacement habituel.
fn lancer_vscode(cible: &Path) -> Result<(), String> {
    #[cfg(windows)]
    {
        let mut c = std::process::Command::new("cmd");
        locaryn_config::hide_console(&mut c);
        if c.arg("/C").arg("code").arg(cible).spawn().is_ok() {
            return Ok(());
        }
        if let Some(local) = std::env::var_os("LOCALAPPDATA") {
            let exe = PathBuf::from(local)
                .join("Programs")
                .join("Microsoft VS Code")
                .join("Code.exe");
            if exe.exists() {
                return locaryn_config::hide_console(&mut std::process::Command::new(exe))
                    .arg(cible)
                    .spawn()
                    .map(|_| ())
                    .map_err(|e| e.to_string());
            }
        }
        Err(
            "VS Code est introuvable : installez-le, ou ajoutez la commande « code » au PATH."
                .into(),
        )
    }
    #[cfg(target_os = "macos")]
    {
        if std::process::Command::new("code")
            .arg(cible)
            .spawn()
            .is_ok()
        {
            return Ok(());
        }
        std::process::Command::new("open")
            .args(["-a", "Visual Studio Code"])
            .arg(cible)
            .spawn()
            .map(|_| ())
            .map_err(|_| "VS Code est introuvable.".to_string())
    }
    #[cfg(all(unix, not(target_os = "macos")))]
    {
        std::process::Command::new("code")
            .arg(cible)
            .spawn()
            .map(|_| ())
            .map_err(|_| "VS Code est introuvable : la commande « code » manque.".to_string())
    }
}

/// Un terminal ouvert dans `dossier` : Windows Terminal s'il est là, sinon
/// une invite de commandes.
fn lancer_terminal(dossier: &Path) -> Result<(), String> {
    #[cfg(windows)]
    {
        if std::process::Command::new("wt")
            .arg("-d")
            .arg(dossier)
            .spawn()
            .is_ok()
        {
            return Ok(());
        }
        // Un terminal visible, demandé par la personne : `start` ouvre sa
        // fenêtre, le `cmd` qui le lance reste caché.
        locaryn_config::hide_console(&mut std::process::Command::new("cmd"))
            .args(["/C", "start", "cmd", "/K", "cd", "/d"])
            .arg(dossier)
            .spawn()
            .map(|_| ())
            .map_err(|e| e.to_string())
    }
    #[cfg(target_os = "macos")]
    {
        std::process::Command::new("open")
            .args(["-a", "Terminal"])
            .arg(dossier)
            .spawn()
            .map(|_| ())
            .map_err(|e| e.to_string())
    }
    #[cfg(all(unix, not(target_os = "macos")))]
    {
        for t in ["x-terminal-emulator", "gnome-terminal", "konsole", "xterm"] {
            if std::process::Command::new(t)
                .current_dir(dossier)
                .spawn()
                .is_ok()
            {
                return Ok(());
            }
        }
        Err("Aucun terminal trouvé.".into())
    }
}

/// Lancer git dans `racine`, sans fenêtre de console.
async fn git(racine: &Path, args: &[&str]) -> Result<std::process::Output, String> {
    let mut commande = std::process::Command::new("git");
    locaryn_config::hide_console(&mut commande);
    commande.arg("-C").arg(racine).args(args);
    let sortie = tokio::time::timeout(DELAI_GIT, tokio::process::Command::from(commande).output())
        .await
        .map_err(|_| "git n'a pas répondu à temps".to_string())?
        .map_err(|e| {
            if e.kind() == std::io::ErrorKind::NotFound {
                "git n'est pas installé sur cette machine".to_string()
            } else {
                format!("git : {e}")
            }
        })?;
    Ok(sortie)
}

/// `git status --porcelain=v1 -z --branch` : la branche, puis une entrée par
/// fichier (un renommage porte un second chemin, l'ancien).
fn lire_statut(sortie: &str) -> (Option<String>, Vec<Modification>) {
    let mut branche = None;
    let mut fichiers = Vec::new();
    let mut morceaux = sortie.split('\0').filter(|m| !m.is_empty());
    while let Some(m) = morceaux.next() {
        if let Some(b) = m.strip_prefix("## ") {
            branche = Some(b.split("...").next().unwrap_or(b).to_string());
            continue;
        }
        if m.len() < 4 {
            continue;
        }
        let code = m[..2].trim().to_string();
        let chemin = m[3..].to_string();
        if code.starts_with('R') || code.starts_with('C') {
            // L'ancien chemin suit : il ne fait pas une entrée de plus.
            morceaux.next();
        }
        fichiers.push(Modification {
            chemin,
            etat: if code.is_empty() { "M".into() } else { code },
            ajouts: None,
            retraits: None,
        });
    }
    (branche, fichiers)
}

/// La branche du dossier de la conversation, `None` hors d'un dépôt. Lecture
/// seule : regarder une conversation ne crée jamais de dépôt chez la personne.
#[tauri::command]
pub async fn workspace_branche(
    core: State<'_, Core>,
    session_id: Uuid,
) -> Result<Option<String>, String> {
    let racine = racine(&core, session_id).await?;
    let sortie = git(&racine, &["symbolic-ref", "--short", "--quiet", "HEAD"]).await?;
    let branche = String::from_utf8_lossy(&sortie.stdout).trim().to_string();
    Ok((sortie.status.success() && !branche.is_empty()).then_some(branche))
}

#[tauri::command]
pub async fn workspace_changes(
    core: State<'_, Core>,
    session_id: Uuid,
) -> Result<Modifications, String> {
    let racine = racine(&core, session_id).await?;
    let mut statut = git(&racine, &["status", "--porcelain=v1", "-z", "--branch"]).await?;
    if !statut.status.success() {
        // Pas un dépôt : beaucoup de dossiers de projet n'en avaient pas un
        // quand la conversation a commencé. L'onglet « Modifications » lit
        // `git status` et `git diff` : sans dépôt, il affichait « pas un
        // dépôt » et restait vide quel que soit le travail du modèle. Créer
        // le dépôt fait fonctionner les deux onglets sans rien casser — le
        // modèle y écrira ses commits à partir de là.
        // Sauf si la personne a coupé la création de dépôts dans les réglages,
        // ou si le dossier est trop large pour être suivi en entier.
        let cree = locaryn_agent_runtime::git_suivi::creation_permise(&racine)
            && git(&racine, &["init"]).await?.status.success();
        if !cree {
            return Ok(Modifications {
                racine: racine.display().to_string(),
                depot: false,
                branche: None,
                fichiers: Vec::new(),
            });
        }
        // Un premier commit racine ancre le diff (« HEAD » n'existe pas avant
        // lui). Sans commit, aucun diff ne peut montrer les fichiers nouveaux.
        // `--allow-empty` : un dossier encore vide s'ancre aussi, sans fichier
        // marqueur au milieu des siens.
        // L'identité ne vaut que pour ce commit (`-c`) : l'écrire dans la
        // configuration du dépôt attribuerait à Locaryn tous les commits
        // suivants de la personne.
        let ajout = git(&racine, &["add", "-A"]).await?;
        if !ajout.status.success() {
            tracing::debug!(racine = %racine.display(), "preparation du depot incomplete");
        }
        let commit = git(
            &racine,
            &[
                "-c",
                "user.name=Locaryn",
                "-c",
                "user.email=noreply@locaryn.dev",
                "commit",
                "--allow-empty",
                "-m",
                "Initial commit - baseline before the chat started",
                "--author=Locaryn <noreply@locaryn.dev>",
            ],
        )
        .await?;
        if !commit.status.success() {
            // Sans premier commit, les fichiers nouveaux apparaissent quand
            // même (« ?? »), mais sans leur diff.
            tracing::warn!(
                racine = %racine.display(),
                erreur = %String::from_utf8_lossy(&commit.stderr),
                "premier commit du dépôt refusé"
            );
        }
        statut = git(&racine, &["status", "--porcelain=v1", "-z", "--branch"]).await?;
        if !statut.status.success() {
            return Ok(Modifications {
                racine: racine.display().to_string(),
                depot: false,
                branche: None,
                fichiers: Vec::new(),
            });
        }
    }
    let (branche, mut fichiers) = lire_statut(&String::from_utf8_lossy(&statut.stdout));

    // Lignes ajoutées et retirées, quand le dépôt a déjà un commit.
    if let Ok(chiffres) = git(&racine, &["diff", "HEAD", "--numstat", "-z"]).await {
        let texte = String::from_utf8_lossy(&chiffres.stdout).to_string();
        for ligne in texte.split('\0') {
            let mut parts = ligne.splitn(3, '\t');
            let (Some(a), Some(r), Some(p)) = (parts.next(), parts.next(), parts.next()) else {
                continue;
            };
            if let Some(f) = fichiers.iter_mut().find(|f| f.chemin == p) {
                f.ajouts = a.parse().ok();
                f.retraits = r.parse().ok();
            }
        }
    }
    Ok(Modifications {
        racine: racine.display().to_string(),
        depot: true,
        branche,
        fichiers,
    })
}

/// Le diff d'un fichier ; pour un fichier nouveau, tout son contenu en ajout.
#[tauri::command]
pub async fn workspace_diff(
    core: State<'_, Core>,
    session_id: Uuid,
    chemin: String,
) -> Result<String, String> {
    let racine = racine(&core, session_id).await?;
    // Le chemin doit rester dans le dossier, même passé à git.
    let cible = resolve_path(&racine, &chemin).map_err(|e| e.to_string())?;
    let relatif = relatif(&racine, &cible);
    let suivi = git(&racine, &["diff", "HEAD", "--", &relatif]).await?;
    let mut texte = String::from_utf8_lossy(&suivi.stdout).to_string();
    if texte.trim().is_empty() {
        // Non suivi : comparé à rien. Code de sortie 1 = « il y a une différence ».
        let neuf = git(
            &racine,
            &["diff", "--no-index", "--", "/dev/null", &relatif],
        )
        .await?;
        texte = String::from_utf8_lossy(&neuf.stdout).to_string();
    }
    if texte.len() > DIFF_MAX {
        let mut coupe = DIFF_MAX;
        while !texte.is_char_boundary(coupe) {
            coupe -= 1;
        }
        texte.truncate(coupe);
        texte.push_str("\n[… diff coupé …]");
    }
    Ok(texte)
}

// ── L'historique : chaque commit et ce qu'il a changé ───────────────────────

/// Combien de commits l'onglet montre : l'historique d'une conversation, pas
/// celui du dépôt entier.
const COMMITS_MAX: u32 = 30;
/// Ce qui sépare les champs d'un en-tête de commit dans la sortie de git.
const SEP: char = '\u{1f}';

#[derive(Debug, Serialize, PartialEq)]
pub struct FichierCommit {
    pub chemin: String,
    /// `None` pour un fichier binaire : git ne compte pas ses lignes.
    pub ajouts: Option<u32>,
    pub retraits: Option<u32>,
}

#[derive(Debug, Serialize, PartialEq)]
pub struct Commit {
    pub hash: String,
    pub court: String,
    pub sujet: String,
    pub auteur: String,
    /// Horodatage ISO 8601.
    pub date: String,
    pub ajouts: u32,
    pub retraits: u32,
    pub fichiers: Vec<FichierCommit>,
}

/// La sortie de `git log --numstat` avec l'en-tête `\x1e%H\x1f%h\x1f%s\x1f%an\x1f%aI`.
fn lire_historique(sortie: &str) -> Vec<Commit> {
    let mut commits = Vec::new();
    for bloc in sortie.split('\u{1e}').filter(|b| !b.trim().is_empty()) {
        let mut lignes = bloc.lines();
        let Some(tete) = lignes.next() else { continue };
        let champs: Vec<&str> = tete.split(SEP).collect();
        let [hash, court, sujet, auteur, date] = champs[..] else {
            continue;
        };
        let mut c = Commit {
            hash: hash.into(),
            court: court.into(),
            sujet: sujet.into(),
            auteur: auteur.into(),
            date: date.into(),
            ajouts: 0,
            retraits: 0,
            fichiers: Vec::new(),
        };
        for l in lignes.filter(|l| !l.trim().is_empty()) {
            let mut parts = l.splitn(3, '\t');
            let (Some(a), Some(r), Some(p)) = (parts.next(), parts.next(), parts.next()) else {
                continue;
            };
            let (ajouts, retraits) = (a.parse::<u32>().ok(), r.parse::<u32>().ok());
            c.ajouts += ajouts.unwrap_or(0);
            c.retraits += retraits.unwrap_or(0);
            c.fichiers.push(FichierCommit {
                chemin: p.to_string(),
                ajouts,
                retraits,
            });
        }
        commits.push(c);
    }
    commits
}

/// Les derniers commits du dépôt de la conversation, fichier par fichier.
#[tauri::command]
pub async fn workspace_commits(
    core: State<'_, Core>,
    session_id: Uuid,
) -> Result<Vec<Commit>, String> {
    let racine = racine(&core, session_id).await?;
    let max = format!("-{COMMITS_MAX}");
    let format = "--format=%x1e%H%x1f%h%x1f%s%x1f%an%x1f%aI";
    let sortie = git(&racine, &["log", &max, "--numstat", format]).await?;
    if !sortie.status.success() {
        // Pas de dépôt, ou pas encore de commit : un historique vide.
        return Ok(Vec::new());
    }
    Ok(lire_historique(&String::from_utf8_lossy(&sortie.stdout)))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn l_historique_se_lit_avec_ses_totaux() {
        let sortie = "\u{1e}abc123\u{1f}abc\u{1f}feat: plateau\u{1f}Locaryn\u{1f}2026-10-29T22:00:00+01:00\n\n\
                      12\t0\tindex.html\n30\t4\tsrc/app.js\n-\t-\tlogo.png\n\
                      \u{1e}def456\u{1f}def\u{1f}init\u{1f}Moi\u{1f}2026-10-29T21:00:00+01:00\n\n1\t0\tREADME.md\n";
        let h = lire_historique(sortie);
        assert_eq!(h.len(), 2);
        assert_eq!(h[0].sujet, "feat: plateau");
        assert_eq!((h[0].ajouts, h[0].retraits), (42, 4));
        assert_eq!(h[0].fichiers.len(), 3);
        assert_eq!(
            h[0].fichiers[2].ajouts, None,
            "un binaire n'a pas de lignes"
        );
        assert_eq!(h[1].fichiers[0].chemin, "README.md");
    }

    #[test]
    fn le_statut_git_se_lit_renommages_compris() {
        let sortie =
            "## main...origin/main [ahead 1]\0 M src/a.rs\0R  neuf.rs\0vieux.rs\0?? note.md\0";
        let (branche, f) = lire_statut(sortie);
        assert_eq!(branche.as_deref(), Some("main"));
        assert_eq!(f.len(), 3);
        assert_eq!(
            (f[0].etat.as_str(), f[0].chemin.as_str()),
            ("M", "src/a.rs")
        );
        assert_eq!((f[1].etat.as_str(), f[1].chemin.as_str()), ("R", "neuf.rs"));
        assert_eq!(
            (f[2].etat.as_str(), f[2].chemin.as_str()),
            ("??", "note.md")
        );
    }

    #[test]
    fn un_fichier_binaire_ne_s_affiche_pas() {
        assert_eq!(decoder(b"bonjour").as_deref(), Some("bonjour"));
        assert!(decoder(&[0x89, b'P', b'N', b'G', 0, 0]).is_none());
        // Coupé au milieu de « é » : le début reste lisible.
        assert_eq!(decoder(&[b'c', b'a', b'f', 0xC3]).as_deref(), Some("caf"));
    }
}
