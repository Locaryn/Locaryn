//! L'arborescence d'un processus, pour ne rien laisser tourner derrière lui.
//!
//! Arrêter le serveur MCP d'un morph n'arrête pas ce qu'il a lancé : un
//! Python de transcription, un `node` de passerelle continuaient seuls, et
//! sous Windows ils gardaient les fichiers du morph ouverts. Désactiver puis
//! désinstaller ou mettre à jour échouait alors sur « Accès refusé ».
//!
//! On relève les descendants **avant** d'arrêter le parent : une fois celui-ci
//! parti, plus rien ne relie ses enfants à lui.

use std::path::{Path, PathBuf};
use sysinfo::{Pid, ProcessRefreshKind, RefreshKind, System, UpdateKind};

/// Un processus repéré : son numéro et l'heure de son démarrage, pour ne pas
/// tuer un inconnu qui aurait hérité du même numéro entre-temps.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Repere {
    pub pid: u32,
    pub debut: u64,
}

/// Un processus, avec de quoi savoir à qui il appartient.
#[derive(Debug, Clone)]
pub struct Programme {
    pub repere: Repere,
    /// `None` : le système refuse de le dire (processus d'un autre compte).
    pub chemin: Option<PathBuf>,
    pub arguments: Vec<String>,
}

/// Le repère d'un processus vivant.
pub fn repere(pid: u32) -> Option<Repere> {
    photographier().process(Pid::from_u32(pid)).map(|p| Repere {
        pid,
        debut: p.start_time(),
    })
}

/// Ce numéro est-il encore celui du service Locaryn ? Un fichier de pid survit
/// à un redémarrage, et son numéro peut désigner depuis un autre programme.
pub fn est_le_service(pid: u32) -> bool {
    photographier()
        .process(Pid::from_u32(pid))
        .and_then(|p| p.name().to_str())
        .is_some_and(|nom| nom.trim_end_matches(".exe") == "locaryn-daemon")
}

/// Un navigateur piloté sans fenêtre (`--headless`), ou l'un des processus
/// qu'il s'est donnés : personne ne le voit, donc personne ne le fermera.
pub fn est_sans_fenetre(pid: u32) -> bool {
    let sys = System::new_with_specifics(
        RefreshKind::new().with_processes(ProcessRefreshKind::new().with_cmd(UpdateKind::Always)),
    );
    let Some(processus) = sys.process(Pid::from_u32(pid)) else {
        return false;
    };
    let cache = |p: &sysinfo::Process| {
        p.cmd()
            .iter()
            .any(|a| a.to_string_lossy().starts_with("--headless"))
    };
    let mut courant = processus;
    let mut vus = vec![pid];
    loop {
        if cache(courant) {
            return true;
        }
        let parent = courant.parent().filter(|p| !vus.contains(&p.as_u32()));
        match parent.and_then(|p| sys.process(p)) {
            Some(p) if p.name() == processus.name() => {
                vus.push(p.pid().as_u32());
                courant = p;
            }
            _ => return false,
        }
    }
}

/// Tous les processus de la machine dont l'exécutable porte ce nom.
pub fn programmes_nommes(nom: &str) -> Vec<Programme> {
    let sys = System::new_with_specifics(
        RefreshKind::new().with_processes(
            ProcessRefreshKind::new()
                .with_exe(UpdateKind::Always)
                .with_cmd(UpdateKind::Always),
        ),
    );
    sys.processes()
        .values()
        // Sous Linux, ses fils d'exécution y figurent aussi.
        .filter(|p| p.thread_kind().is_none() && p.name().eq_ignore_ascii_case(nom))
        .map(|p| Programme {
            repere: Repere {
                pid: p.pid().as_u32(),
                debut: p.start_time(),
            },
            chemin: p.exe().map(Path::to_path_buf),
            arguments: p
                .cmd()
                .iter()
                .map(|a| a.to_string_lossy().into_owned())
                .collect(),
        })
        .collect()
}

/// Une photographie des processus de la machine.
pub fn photographier() -> System {
    System::new_with_specifics(RefreshKind::new().with_processes(ProcessRefreshKind::new()))
}

/// Tous les descendants de `racine` (enfants, petits-enfants…), sans elle.
pub fn descendants(racine: u32) -> Vec<Repere> {
    descendants_dans(&photographier(), &[racine])
}

/// Les descendants de plusieurs racines dans une photographie donnée.
pub fn descendants_dans(sys: &System, racines: &[u32]) -> Vec<Repere> {
    let mut trouves: Vec<Repere> = Vec::new();
    let mut a_voir: Vec<u32> = racines.to_vec();
    while let Some(parent) = a_voir.pop() {
        for (pid, p) in sys.processes() {
            let enfant = pid.as_u32();
            let deja = racines.contains(&enfant) || trouves.iter().any(|r| r.pid == enfant);
            // Sous Linux, les fils d'exécution ont ce processus pour parent.
            let programme = p.thread_kind().is_none();
            if programme && !deja && p.parent().map(Pid::as_u32) == Some(parent) {
                trouves.push(Repere {
                    pid: enfant,
                    debut: p.start_time(),
                });
                a_voir.push(enfant);
            }
        }
    }
    trouves
}

/// Tuer ceux qui vivent encore, et rendre combien l'ont été.
pub fn tuer(reperes: &[Repere]) -> usize {
    if reperes.is_empty() {
        return 0;
    }
    let sys = photographier();
    reperes
        .iter()
        .filter(|r| {
            sys.process(Pid::from_u32(r.pid))
                .filter(|p| p.start_time() == r.debut)
                .is_some_and(|p| p.kill())
        })
        .inspect(|r| tracing::info!(pid = r.pid, "processus resté derrière son parent arrêté"))
        .count()
}

/// Arrêter tout ce qui s'exécute depuis `dossier`, avec sa descendance, et
/// rendre combien de processus l'ont été.
///
/// « Depuis » : son exécutable y est, son dossier courant y est, ou sa ligne
/// de commande y pointe. Le dernier cas compte : un pont lancé par
/// `node <morph>/bridge/server.mjs` ou un `python` lancé par le morph ont
/// leur exécutable ailleurs, et gardaient pourtant le dossier ouvert. Ce
/// processus et ses ancêtres sont épargnés.
pub fn liberer_dossier(dossier: &Path) -> usize {
    let Ok(base) = dossier.canonicalize() else {
        return 0;
    };
    let sys = System::new_with_specifics(
        RefreshKind::new().with_processes(
            ProcessRefreshKind::new()
                .with_exe(UpdateKind::Always)
                .with_cwd(UpdateKind::Always)
                .with_cmd(UpdateKind::Always),
        ),
    );
    let epargnes = moi_et_mes_ancetres(&sys);
    let racines: Vec<u32> = sys
        .processes()
        .iter()
        // Un fil d'exécution de ce programme-ci porte un autre numéro : sous
        // Linux, l'arrêter arrêterait ce programme.
        .filter(|(_, p)| p.thread_kind().is_none())
        .filter(|(pid, p)| !epargnes.contains(&pid.as_u32()) && tourne_depuis(p, &base))
        .map(|(pid, _)| pid.as_u32())
        .collect();
    if racines.is_empty() {
        return 0;
    }
    let mut cibles: Vec<Repere> = racines
        .iter()
        .filter_map(|pid| sys.process(Pid::from_u32(*pid)))
        .map(|p| Repere {
            pid: p.pid().as_u32(),
            debut: p.start_time(),
        })
        .collect();
    cibles.extend(
        descendants_dans(&sys, &racines)
            .into_iter()
            .filter(|r| !epargnes.contains(&r.pid)),
    );
    let tues = tuer(&cibles);
    if tues > 0 {
        tracing::info!(tues, dossier = %dossier.display(), "processus du dossier arrêtés pour libérer ses fichiers");
        // Le temps que Windows relâche les fichiers.
        std::thread::sleep(std::time::Duration::from_millis(600));
    }
    tues
}

/// Arrêter les programmes de Locaryn installés dans `dossier`, et rendre
/// combien l'ont été : leurs fichiers doivent être libres pour être remplacés
/// ou retirés. Une autre installation, ailleurs sur la machine, n'est pas
/// touchée.
///
/// Le service et le terminal partent avec ce qu'ils ont lancé. L'application
/// part seule : la mise à jour automatique lance l'installeur depuis elle.
pub fn arreter_installation(dossier: &Path) -> usize {
    let sys = System::new_with_specifics(
        RefreshKind::new().with_processes(ProcessRefreshKind::new().with_exe(UpdateKind::Always)),
    );
    let epargnes = moi_et_mes_ancetres(&sys);
    let (application, compagnons): (Vec<_>, Vec<_>) = sys
        .processes()
        .values()
        .filter(|p| p.thread_kind().is_none())
        .filter_map(|p| Some((p, programme_installe(p.exe()?, dossier)?)))
        .partition(|(_, nom)| nom.starts_with("locaryn-desktop"));
    let racines: Vec<u32> = compagnons.iter().map(|(p, _)| p.pid().as_u32()).collect();
    let mut cibles: Vec<Repere> = application
        .iter()
        .chain(&compagnons)
        .map(|(p, _)| Repere {
            pid: p.pid().as_u32(),
            debut: p.start_time(),
        })
        .collect();
    cibles.extend(
        descendants_dans(&sys, &racines)
            .into_iter()
            .filter(|r| !epargnes.contains(&r.pid)),
    );
    tuer(&cibles)
}

/// Le nom d'un programme de Locaryn posé directement dans `dossier`. Un
/// installeur rangé là (`Locaryn_…-setup.exe`) n'en est pas un.
fn programme_installe(exe: &Path, dossier: &Path) -> Option<String> {
    let nom = exe.file_stem()?.to_str()?.to_ascii_lowercase();
    let connu = nom == "locaryn" || nom.starts_with("locaryn-");
    (connu && dans(exe, dossier)).then_some(nom)
}

/// Le nom d'un processus (`node.exe`), et s'il tourne depuis `dossier`.
/// `None` : il n'existe pas, ou plus.
pub fn decrire(pid: u32, dossier: &Path) -> Option<(String, bool)> {
    let sys = System::new_with_specifics(
        RefreshKind::new().with_processes(
            ProcessRefreshKind::new()
                .with_exe(UpdateKind::Always)
                .with_cwd(UpdateKind::Always)
                .with_cmd(UpdateKind::Always),
        ),
    );
    let p = sys.process(Pid::from_u32(pid))?;
    let dedans = dossier
        .canonicalize()
        .is_ok_and(|base| tourne_depuis(p, &base));
    Some((p.name().to_string_lossy().into_owned(), dedans))
}

/// Ce chemin est-il dans `base` ? Les deux sont comparés sous leur forme
/// réelle (liens suivis) quand elle est lisible.
pub fn dans(chemin: &Path, base: &Path) -> bool {
    if chemin.starts_with(base) {
        return true;
    }
    let base = base.canonicalize().unwrap_or_else(|_| base.to_path_buf());
    chemin
        .canonicalize()
        .map(|c| c.starts_with(&base))
        .unwrap_or_else(|_| chemin.starts_with(&base))
}

fn tourne_depuis(p: &sysinfo::Process, base: &Path) -> bool {
    p.exe().is_some_and(|e| dans(e, base))
        || p.cwd().is_some_and(|c| dans(c, base))
        || p.cmd().iter().skip(1).any(|a| {
            let a = Path::new(a);
            a.is_absolute() && dans(a, base)
        })
}

fn moi_et_mes_ancetres(sys: &System) -> Vec<u32> {
    let mut chaine = vec![std::process::id()];
    let mut courant = Pid::from_u32(std::process::id());
    while let Some(parent) = sys.process(courant).and_then(sysinfo::Process::parent) {
        if chaine.contains(&parent.as_u32()) {
            break;
        }
        chaine.push(parent.as_u32());
        courant = parent;
    }
    chaine
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Un processus dont seul le dossier courant est dans le dossier libéré
    /// est arrêté ; ce processus-ci, lui aussi dans ce dossier, est épargné.
    #[test]
    fn un_processus_au_dossier_courant_dedans_est_arrete() {
        let dossier = std::env::temp_dir().join(format!("locaryn-arbre-{}", std::process::id()));
        std::fs::create_dir_all(&dossier).expect("dossier d'essai");
        let mut enfant = if cfg!(windows) {
            std::process::Command::new("ping")
                .args(["-n", "30", "127.0.0.1"])
                .current_dir(&dossier)
                .stdout(std::process::Stdio::null())
                .spawn()
        } else {
            std::process::Command::new("sleep")
                .arg("30")
                .current_dir(&dossier)
                .spawn()
        }
        .expect("processus d'essai");
        std::thread::sleep(std::time::Duration::from_millis(300));
        assert!(liberer_dossier(&dossier) >= 1);
        assert!(!enfant.wait().expect("attente").success());
        if let Err(e) = std::fs::remove_dir_all(&dossier) {
            eprintln!("dossier d'essai non retiré : {e}");
        }
    }

    /// Ce que lance `une_autre_installation_continue` : une copie de ce
    /// programme de test, qui se contente de durer.
    #[test]
    #[ignore = "lancé par une_autre_installation_continue"]
    fn dormeur() {
        std::thread::sleep(std::time::Duration::from_secs(30));
    }

    /// L'installeur n'arrête que les programmes du dossier qu'il remplace.
    #[test]
    fn une_autre_installation_continue() {
        let base = std::env::temp_dir().join(format!("locaryn-inst-{}", std::process::id()));
        let lancer = |nom: &str| {
            let dossier = base.join(nom);
            std::fs::create_dir_all(&dossier).expect("dossier d'essai");
            let exe = dossier.join(format!("locaryn-daemon{}", std::env::consts::EXE_SUFFIX));
            std::fs::copy(std::env::current_exe().expect("ce programme"), &exe).expect("copie");
            std::process::Command::new(&exe)
                .args(["--ignored", "--exact", "arbre::tests::dormeur"])
                .stdout(std::process::Stdio::null())
                .spawn()
                .expect("programme d'essai")
        };
        let (mut ici, mut ailleurs) = (lancer("ici"), lancer("ailleurs"));
        std::thread::sleep(std::time::Duration::from_millis(500));
        assert_eq!(arreter_installation(&base.join("ici")), 1);
        assert!(!ici.wait().expect("attente").success());
        assert!(ailleurs.try_wait().expect("état").is_none());
        ailleurs.kill().expect("arrêt");
        ailleurs.wait().expect("attente");
        if let Err(e) = std::fs::remove_dir_all(&base) {
            eprintln!("dossier d'essai non retiré : {e}");
        }
    }

    /// Un enfant lancé par ce processus de test est bien vu comme descendant,
    /// et il est tué.
    #[test]
    fn un_enfant_est_retrouve_puis_arrete() {
        let mut enfant = if cfg!(windows) {
            std::process::Command::new("ping")
                .args(["-n", "30", "127.0.0.1"])
                .stdout(std::process::Stdio::null())
                .spawn()
        } else {
            std::process::Command::new("sleep").arg("30").spawn()
        }
        .expect("processus d'essai");
        let moi = std::process::id();
        let vus = descendants(moi);
        assert!(vus.iter().any(|r| r.pid == enfant.id()), "{vus:?}");
        let cible: Vec<Repere> = vus.into_iter().filter(|r| r.pid == enfant.id()).collect();
        assert_eq!(tuer(&cible), 1);
        let statut = enfant.wait().expect("attente de l'enfant");
        assert!(!statut.success());
    }

    #[test]
    fn un_pid_reattribue_n_est_pas_le_service() {
        assert!(!est_le_service(std::process::id()));
        assert!(!est_le_service(u32::MAX - 1));
    }

    #[test]
    fn un_repere_perime_n_est_pas_tue() {
        let faux = Repere {
            pid: std::process::id(),
            debut: 1,
        };
        assert_eq!(tuer(&[faux]), 0);
    }
}
