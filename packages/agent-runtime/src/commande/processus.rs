//! Lancer le programme d'une commande : dans un pseudo-terminal, ou à défaut
//! dans de simples tubes.
//!
//! Un programme regarde s'il parle à un terminal. Dans un tube, il retient sa
//! sortie, supprime sa barre de progression et ne pose pas ses questions. Le
//! pseudo-terminal est donc la règle ; les tubes servent quand le système
//! n'en a pas (ou quand `LOCARYN_SANS_TERMINAL` est posé).

use std::io::{Read, Write};
use std::path::PathBuf;

/// Taille de l'écran donné aux programmes.
pub(crate) const COLONNES: u16 = 120;
pub(crate) const RANGS: u16 = 30;

/// Ce qu'il faut lancer.
#[derive(Debug, Clone)]
pub(crate) struct Lancement {
    pub programme: PathBuf,
    pub arguments: Arguments,
    pub dossier: PathBuf,
    pub environnement: Vec<(String, String)>,
}

#[derive(Debug, Clone)]
pub(crate) enum Arguments {
    /// La suite de la ligne de commande, telle quelle : `cmd` la lit lui-même
    /// et ne comprend pas les guillemets échappés.
    #[cfg(windows)]
    Bruts(String),
    Liste(Vec<String>),
}

/// Un programme lancé, et de quoi le suivre.
pub(crate) struct Lance {
    /// Une lecture par flux : une seule pour un terminal, deux pour des tubes.
    pub lectures: Vec<Box<dyn Read + Send>>,
    pub ecriture: Box<dyn Write + Send>,
    pub processus: Box<dyn Processus>,
    pub terminal: bool,
}

/// Le programme et sa descendance.
pub(crate) trait Processus: Send + Sync {
    /// Attendre la fin du programme lui-même. Bloque ; `None` : code inconnu.
    fn attendre(&self) -> Option<i32>;
    /// Des processus qu'il a lancés tournent-ils encore ?
    fn descendance(&self) -> bool;
    /// Fermer le terminal d'un programme terminé, que plus rien n'occupe.
    fn fermer(&self);
    /// Tout arrêter, descendance comprise.
    fn tuer(&self);
    /// La commande n'a plus personne pour la suivre : tout arrêter, sauf les
    /// applications à fenêtre qu'elle a ouvertes, qui sont à la personne.
    fn quitter(&self);
}

pub(crate) fn lancer(lancement: &Lancement) -> Result<Lance, String> {
    if std::env::var_os("LOCARYN_SANS_TERMINAL").is_none() {
        match systeme::dans_un_terminal(lancement) {
            Ok(lance) => return Ok(lance),
            Err(e) => {
                tracing::warn!(erreur = %e, "pas de pseudo-terminal : commande lancée dans des tubes")
            }
        }
    }
    systeme::dans_des_tubes(lancement)
}

/// Ce qu'un programme écrit, et ce qu'il lit.
type Tubes = (Vec<Box<dyn Read + Send>>, Box<dyn Write + Send>);

/// Les trois tubes d'un programme lancé sans terminal.
fn prendre_les_tubes(enfant: &mut std::process::Child) -> Option<Tubes> {
    let sortie = enfant.stdout.take()?;
    let erreurs = enfant.stderr.take()?;
    let entree = enfant.stdin.take()?;
    Some((vec![Box::new(sortie), Box::new(erreurs)], Box::new(entree)))
}

fn commande_en_tubes(lancement: &Lancement) -> std::process::Command {
    use std::process::Stdio;
    let mut commande = std::process::Command::new(&lancement.programme);
    locaryn_config::hide_console(&mut commande);
    commande
        .current_dir(&lancement.dossier)
        .envs(lancement.environnement.iter().map(|(c, v)| (c, v)))
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    commande
}

#[cfg(windows)]
#[path = "tache_windows.rs"]
mod tache;

#[cfg(windows)]
#[path = "processus_windows.rs"]
mod systeme;

#[cfg(not(windows))]
#[path = "processus_unix.rs"]
mod systeme;
