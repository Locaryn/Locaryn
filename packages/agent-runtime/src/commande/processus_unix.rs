//! Le pseudo-terminal d'Unix, par `portable-pty`.

use super::{commande_en_tubes, prendre_les_tubes, Arguments, Lance, Lancement, Processus};
use locaryn_mcp::arbre;
use portable_pty::{native_pty_system, Child, CommandBuilder, MasterPty, PtySize};
use std::sync::Mutex;

/// Le terminal et son programme, chef d'une session : tout ce qu'il lance en
/// fait partie.
struct Session {
    pid: u32,
    enfant: Mutex<Option<Box<dyn Child + Send + Sync>>>,
    maitre: Mutex<Option<Box<dyn MasterPty + Send>>>,
}

pub(super) fn dans_un_terminal(lancement: &Lancement) -> Result<Lance, String> {
    let paire = native_pty_system()
        .openpty(PtySize {
            rows: super::RANGS,
            cols: super::COLONNES,
            pixel_width: 0,
            pixel_height: 0,
        })
        .map_err(|e| e.to_string())?;
    let Arguments::Liste(arguments) = &lancement.arguments;
    let mut commande = CommandBuilder::new(&lancement.programme);
    commande.args(arguments);
    commande.cwd(&lancement.dossier);
    for (cle, valeur) in &lancement.environnement {
        commande.env(cle, valeur);
    }
    let enfant = paire
        .slave
        .spawn_command(commande)
        .map_err(|e| e.to_string())?;
    let lecture = paire.master.try_clone_reader().map_err(|e| e.to_string())?;
    let ecriture = paire.master.take_writer().map_err(|e| e.to_string())?;
    Ok(Lance {
        lectures: vec![lecture],
        ecriture,
        processus: Box::new(Session {
            pid: enfant.process_id().unwrap_or(0),
            enfant: Mutex::new(Some(enfant)),
            maitre: Mutex::new(Some(paire.master)),
        }),
        terminal: true,
    })
}

/// Les processus de la session du terminal `pid`, encore vivants.
fn membres(pid: u32) -> Vec<arbre::Repere> {
    let photo = arbre::photographier();
    photo
        .processes()
        .iter()
        // Un fil d'exécution n'est pas un programme de plus (Linux les liste).
        .filter(|(_, p)| p.thread_kind().is_none())
        .filter(|(_, p)| p.session_id().map(|s| s.as_u32()) == Some(pid))
        .map(|(membre, p)| arbre::Repere {
            pid: membre.as_u32(),
            debut: p.start_time(),
        })
        .collect()
}

/// Ces processus, moins les applications à fenêtre et ce qu'elles ont lancé.
fn sans_les_applications(cibles: Vec<arbre::Repere>) -> Vec<arbre::Repere> {
    let fenetres: Vec<u32> = cibles
        .iter()
        .map(|r| r.pid)
        .filter(|pid| a_une_fenetre(*pid))
        .collect();
    if fenetres.is_empty() {
        return cibles;
    }
    let a_elles = arbre::descendants_dans(&arbre::photographier(), &fenetres);
    cibles
        .into_iter()
        .filter(|r| !fenetres.contains(&r.pid) && !a_elles.contains(r))
        .collect()
}

/// Une application à fenêtre a chargé de quoi parler à l'écran. Seul Linux se
/// lit ainsi ; sous macOS, `open` confie l'application au système, hors d'ici.
fn a_une_fenetre(pid: u32) -> bool {
    const ECRANS: [&str; 3] = ["/libwayland-client.so", "/libX11.so", "/libxcb.so"];
    std::fs::read_to_string(format!("/proc/{pid}/maps"))
        .is_ok_and(|charges| ECRANS.iter().any(|e| charges.contains(e)))
        && !arbre::est_sans_fenetre(pid)
}

impl Session {
    fn cibles(&self) -> Vec<arbre::Repere> {
        if self.pid == 0 {
            return Vec::new();
        }
        let mut cibles = arbre::descendants(self.pid);
        cibles.extend(membres(self.pid));
        cibles
    }
}

impl Processus for Session {
    fn attendre(&self) -> Option<i32> {
        let mut enfant = self.enfant.lock().ok()?.take()?;
        let statut = enfant.wait().ok()?;
        i32::try_from(statut.exit_code()).ok()
    }

    fn descendance(&self) -> bool {
        self.pid != 0 && membres(self.pid).iter().any(|r| r.pid != self.pid)
    }

    fn fermer(&self) {
        if let Ok(mut maitre) = self.maitre.lock() {
            maitre.take();
        }
    }

    fn tuer(&self) {
        arbre::tuer(&self.cibles());
        self.fermer();
    }

    fn quitter(&self) {
        arbre::tuer(&sans_les_applications(self.cibles()));
        self.fermer();
    }
}

struct Tubes {
    pid: u32,
    enfant: Mutex<Option<std::process::Child>>,
}

pub(super) fn dans_des_tubes(lancement: &Lancement) -> Result<Lance, String> {
    let Arguments::Liste(arguments) = &lancement.arguments;
    let mut enfant = commande_en_tubes(lancement)
        .args(arguments)
        .spawn()
        .map_err(|e| e.to_string())?;
    let (lectures, ecriture) = prendre_les_tubes(&mut enfant).ok_or("tubes indisponibles")?;
    Ok(Lance {
        lectures,
        ecriture,
        processus: Box::new(Tubes {
            pid: enfant.id(),
            enfant: Mutex::new(Some(enfant)),
        }),
        terminal: false,
    })
}

impl Processus for Tubes {
    fn attendre(&self) -> Option<i32> {
        let mut enfant = self.enfant.lock().ok()?.take()?;
        enfant.wait().ok()?.code()
    }

    fn descendance(&self) -> bool {
        false
    }

    fn fermer(&self) {}

    fn tuer(&self) {
        arbre::tuer(&self.cibles());
    }

    fn quitter(&self) {
        arbre::tuer(&sans_les_applications(self.cibles()));
    }
}

impl Tubes {
    fn cibles(&self) -> Vec<arbre::Repere> {
        let photo = arbre::photographier();
        let mut cibles = arbre::descendants_dans(&photo, &[self.pid]);
        cibles.extend(
            photo
                .processes()
                .iter()
                .filter(|(pid, _)| pid.as_u32() == self.pid)
                .map(|(_, p)| arbre::Repere {
                    pid: self.pid,
                    debut: p.start_time(),
                }),
        );
        cibles
    }
}
