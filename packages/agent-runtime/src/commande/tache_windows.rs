//! L'objet de tâche où vit une commande, et ce qui a le droit de lui survivre.
//!
//! Tout ce qu'une commande lance s'arrête avec Locaryn, même si celui-ci
//! plante. Une application à fenêtre fait exception : le document que la
//! personne y modifie n'a pas à disparaître avec la conversation. On ne sort
//! pas un processus de sa tâche ; dès qu'une application y paraît, la tâche
//! cesse donc de tuer à sa fermeture, et les autres programmes passent dans
//! une seconde, intérieure, qui le fait toujours.

use locaryn_mcp::arbre;
use std::collections::HashMap;
use std::io::{Error, Read, Seek, SeekFrom};
use std::mem::{offset_of, size_of, zeroed};
use std::os::windows::ffi::OsStringExt;
use std::os::windows::io::{AsRawHandle, FromRawHandle, OwnedHandle};
use std::path::{Path, PathBuf};
use std::ptr::{from_ref, null, null_mut};
use std::sync::Mutex;
use std::time::Duration;
use windows_sys::Win32::Foundation::{ERROR_MORE_DATA, HANDLE, WAIT_TIMEOUT};
use windows_sys::Win32::System::JobObjects::{
    AssignProcessToJobObject, CreateJobObjectW, JobObjectBasicProcessIdList,
    JobObjectExtendedLimitInformation, QueryInformationJobObject, SetInformationJobObject,
    TerminateJobObject, JOBOBJECT_BASIC_PROCESS_ID_LIST, JOBOBJECT_EXTENDED_LIMIT_INFORMATION,
    JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE, JOB_OBJECT_LIMIT_SILENT_BREAKAWAY_OK,
};
use windows_sys::Win32::System::Threading::{
    GetExitCodeProcess, OpenProcess, QueryFullProcessImageNameW, TerminateProcess,
    WaitForSingleObject, PROCESS_QUERY_LIMITED_INFORMATION, PROCESS_SET_QUOTA, PROCESS_TERMINATE,
};

/// Entre deux regards sur ce que la commande a lancé.
const REGARD: Duration = Duration::from_millis(100);
/// Regards donnés aux programmes arrêtés un à un pour disparaître.
const REGARDS_D_ARRET: usize = 50;

pub(super) fn dernier(quoi: &str) -> String {
    format!("{quoi} : {}", Error::last_os_error())
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum Sorte {
    /// À la personne : une application à fenêtre, ou ce qu'elle a lancé.
    Application,
    Programme,
    /// Un programme passé dans la tâche intérieure.
    Range,
}

#[derive(Default)]
struct Tri {
    vus: HashMap<u32, Sorte>,
    interieure: Option<OwnedHandle>,
    /// Une application vit : la tâche ne tue plus à sa fermeture.
    relachee: bool,
}

pub(super) struct Tache {
    poignee: OwnedHandle,
    tri: Mutex<Tri>,
}

impl Tache {
    pub(super) fn nouvelle() -> Result<Self, String> {
        Ok(Self {
            poignee: objet(JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE)?,
            tri: Mutex::default(),
        })
    }

    pub(super) fn accueillir(&self, processus: HANDLE) -> Result<(), String> {
        rattacher(&self.poignee, processus)
    }

    /// Attendre la fin d'un programme, en triant au passage ce qu'il lance.
    pub(super) fn attendre(&self, processus: &OwnedHandle) -> Option<i32> {
        let mut code = 0u32;
        let regard = REGARD.as_millis() as u32;
        // SAFETY: la poignée est tenue par l'appelant pendant toute l'attente.
        while unsafe { WaitForSingleObject(processus.as_raw_handle(), regard) } == WAIT_TIMEOUT {
            self.trier();
        }
        // SAFETY: même poignée ; `code` est un emplacement valide.
        let lu = unsafe { GetExitCodeProcess(processus.as_raw_handle(), &mut code) };
        (lu != 0).then_some(code as i32)
    }

    pub(super) fn habitee(&self) -> bool {
        self.trier();
        !membres(&self.poignee).is_empty()
    }

    pub(super) fn tuer(&self) {
        // SAFETY: la poignée est ouverte.
        if unsafe { TerminateJobObject(self.poignee.as_raw_handle(), 1) } == 0 {
            tracing::warn!(erreur = %Error::last_os_error(), "commande non arrêtée");
        }
    }

    /// Tout arrêter, sauf les applications à fenêtre.
    pub(super) fn tuer_sauf_les_applications(&self) {
        // Un programme peut en lancer un autre pendant qu'on l'arrête.
        for _ in 0..REGARDS_D_ARRET {
            let (applications, programmes) = self.trier();
            if !applications {
                return self.tuer();
            }
            if programmes.is_empty() {
                return;
            }
            programmes.into_iter().for_each(achever);
            std::thread::sleep(REGARD / 10);
        }
        tracing::warn!("un programme lancé par la commande ne s'arrête pas");
    }

    /// Reconnaître les nouveaux venus et mettre les applications à l'abri. Rend
    /// s'il en vit une, et les autres programmes.
    fn trier(&self) -> (bool, Vec<u32>) {
        let mut tri = self.tri.lock().unwrap_or_else(|e| e.into_inner());
        let presents = membres(&self.poignee);
        tri.accueillir(&presents);
        let applications = tri.vus.values().any(|s| *s == Sorte::Application);
        if applications {
            tri.ranger_les_programmes();
        }
        if applications != tri.relachee {
            let drapeaux = if applications {
                0
            } else {
                JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE
            };
            match limiter(&self.poignee, drapeaux) {
                Ok(()) => tri.relachee = applications,
                Err(e) => tracing::warn!(erreur = %e, "application ouverte non mise à l'abri"),
            }
        }
        let programmes = tri.vus.iter().filter(|(_, s)| **s != Sorte::Application);
        (applications, programmes.map(|(pid, _)| *pid).collect())
    }
}

impl Tri {
    fn accueillir(&mut self, presents: &[u32]) {
        let nouveaux: Vec<u32> = presents
            .iter()
            .copied()
            .filter(|pid| !self.vus.contains_key(pid))
            .collect();
        for pid in &nouveaux {
            let sorte = if est_une_application(*pid) {
                Sorte::Application
            } else {
                Sorte::Programme
            };
            self.vus.insert(*pid, sorte);
        }
        // Avant d'oublier les disparus : le parent d'un nouveau venu peut en être.
        self.suivre_les_applications(&nouveaux);
        self.vus.retain(|pid, _| presents.contains(pid));
    }

    /// Ce qu'une application lance (le terminal d'un éditeur) est à elle.
    fn suivre_les_applications(&mut self, nouveaux: &[u32]) {
        let applications = self.vus.iter().filter(|(_, s)| **s == Sorte::Application);
        let racines: Vec<u32> = applications.map(|(pid, _)| *pid).collect();
        if racines.is_empty() || nouveaux.is_empty() {
            return;
        }
        for enfant in arbre::descendants_dans(&arbre::photographier(), &racines) {
            if nouveaux.contains(&enfant.pid) {
                self.vus.insert(enfant.pid, Sorte::Application);
            }
        }
    }

    fn ranger_les_programmes(&mut self) {
        if self.interieure.is_none() {
            // Ce qui naît d'un programme rangé reste dehors, le temps de voir
            // si c'est une application.
            let limites = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE | JOB_OBJECT_LIMIT_SILENT_BREAKAWAY_OK;
            match objet(limites) {
                Ok(tache) => self.interieure = Some(tache),
                Err(e) => tracing::warn!(erreur = %e, "programmes non séparés d'une application"),
            }
        }
        let Some(interieure) = &self.interieure else {
            return;
        };
        let programmes = self.vus.iter_mut().filter(|(_, s)| **s == Sorte::Programme);
        for (pid, sorte) in programmes {
            *sorte = Sorte::Range;
            let range = ouvrir(*pid).map_or(Ok(()), |p| rattacher(interieure, p.as_raw_handle()));
            if let Err(e) = range {
                // Il est déjà dans la tâche d'un autre (cargo, node), qui
                // l'arrêtera en s'arrêtant.
                tracing::debug!(pid, erreur = %e, "programme non rangé");
            }
        }
    }
}

fn objet(drapeaux: u32) -> Result<OwnedHandle, String> {
    // SAFETY: les paramètres nuls sont permis ; la poignée rendue nous
    // appartient quand elle n'est pas nulle.
    let tache = unsafe {
        let poignee = CreateJobObjectW(null(), null());
        if poignee.is_null() {
            return Err(dernier("objet de tâche"));
        }
        OwnedHandle::from_raw_handle(poignee)
    };
    limiter(&tache, drapeaux)?;
    Ok(tache)
}

fn limiter(tache: &OwnedHandle, drapeaux: u32) -> Result<(), String> {
    // SAFETY: structure C sans invariant, valide à zéro.
    let mut limites: JOBOBJECT_EXTENDED_LIMIT_INFORMATION = unsafe { zeroed() };
    limites.BasicLimitInformation.LimitFlags = drapeaux;
    // SAFETY: le pointeur et la taille décrivent `limites`.
    let fait = unsafe {
        SetInformationJobObject(
            tache.as_raw_handle(),
            JobObjectExtendedLimitInformation,
            from_ref(&limites).cast(),
            size_of::<JOBOBJECT_EXTENDED_LIMIT_INFORMATION>() as u32,
        )
    };
    (fait != 0)
        .then_some(())
        .ok_or_else(|| dernier("réglage de la tâche"))
}

fn rattacher(tache: &OwnedHandle, processus: HANDLE) -> Result<(), String> {
    // SAFETY: les deux poignées sont ouvertes le temps de l'appel.
    let fait = unsafe { AssignProcessToJobObject(tache.as_raw_handle(), processus) };
    (fait != 0)
        .then_some(())
        .ok_or_else(|| dernier("rattachement à la tâche"))
}

/// Les processus vivants d'une tâche.
fn membres(tache: &OwnedHandle) -> Vec<u32> {
    const TETE: usize = offset_of!(JOBOBJECT_BASIC_PROCESS_ID_LIST, ProcessIdList);
    let mut liste = vec![0usize; 128];
    loop {
        // SAFETY: `liste`, alignée comme la structure, commence par ses deux
        // compteurs ; la taille donnée est celle de sa mémoire.
        let lu = unsafe {
            QueryInformationJobObject(
                tache.as_raw_handle(),
                JobObjectBasicProcessIdList,
                liste.as_mut_ptr().cast(),
                size_of_val(liste.as_slice()) as u32,
                null_mut(),
            )
        };
        if lu != 0 {
            break;
        }
        let erreur = Error::last_os_error();
        if erreur.raw_os_error() != Some(ERROR_MORE_DATA as i32) {
            tracing::warn!(%erreur, "programmes de la commande illisibles");
            return Vec::new();
        }
        liste = vec![0; liste.len() * 2];
    }
    // SAFETY: la liste vient d'être remplie ; son en-tête est lisible.
    let compte = unsafe {
        let tete = liste.as_ptr().cast::<JOBOBJECT_BASIC_PROCESS_ID_LIST>();
        (*tete).NumberOfProcessIdsInList as usize
    };
    let pids = liste.iter().skip(TETE / size_of::<usize>()).take(compte);
    pids.map(|pid| *pid as u32).collect()
}

/// `None` : le processus vient de finir, ou le système le protège.
fn ouvrir(pid: u32) -> Option<OwnedHandle> {
    let droits = PROCESS_QUERY_LIMITED_INFORMATION | PROCESS_SET_QUOTA | PROCESS_TERMINATE;
    // SAFETY: la poignée rendue nous appartient quand elle n'est pas nulle.
    unsafe {
        let poignee = OpenProcess(droits, 0, pid);
        (!poignee.is_null()).then(|| OwnedHandle::from_raw_handle(poignee))
    }
}

fn achever(pid: u32) {
    let Some(processus) = ouvrir(pid) else { return };
    // SAFETY: la poignée est ouverte, avec le droit d'arrêter.
    if unsafe { TerminateProcess(processus.as_raw_handle(), 1) } == 0 {
        tracing::debug!(pid, erreur = %Error::last_os_error(), "programme non arrêté");
    }
}

/// Une application à fenêtre, d'après ce que son exécutable déclare : vrai dès
/// sa naissance, avant que sa fenêtre ne paraisse.
fn est_une_application(pid: u32) -> bool {
    let Some(chemin) = executable(pid) else {
        return false;
    };
    // L'hôte d'une console, déclaré comme une application, part avec elle.
    let nom = chemin.file_name().unwrap_or_default();
    if nom.eq_ignore_ascii_case("conhost.exe") {
        return false;
    }
    let graphique = graphique(&chemin).unwrap_or_else(|erreur| {
        tracing::debug!(chemin = %chemin.display(), %erreur, "exécutable illisible");
        // Dans le doute, mieux vaut un programme de trop qu'un travail perdu.
        true
    });
    graphique && !arbre::est_sans_fenetre(pid)
}

fn executable(pid: u32) -> Option<PathBuf> {
    let processus = ouvrir(pid)?;
    let mut nom = [0u16; 1024];
    let mut taille = nom.len() as u32;
    // SAFETY: `nom` et `taille` décrivent le même tampon.
    let lu = unsafe {
        QueryFullProcessImageNameW(processus.as_raw_handle(), 0, nom.as_mut_ptr(), &mut taille)
    };
    (lu != 0).then(|| std::ffi::OsString::from_wide(&nom[..taille as usize]).into())
}

/// Le champ `Subsystem` de l'en-tête PE : 2 pour une application à fenêtre, 3
/// pour un programme de console.
fn graphique(exe: &Path) -> std::io::Result<bool> {
    let mut fichier = std::fs::File::open(exe)?;
    let mut entete = [0u8; 4];
    fichier.seek(SeekFrom::Start(0x3c))?;
    fichier.read_exact(&mut entete)?;
    // Signature (4), en-tête COFF (20), puis 68 octets dans l'en-tête optionnel.
    fichier.seek(SeekFrom::Start(
        u64::from(u32::from_le_bytes(entete)) + 4 + 20 + 68,
    ))?;
    let mut sous_systeme = [0u8; 2];
    fichier.read_exact(&mut sous_systeme)?;
    Ok(u16::from_le_bytes(sous_systeme) == 2)
}
