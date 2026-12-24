//! Le pseudo-terminal de Windows (ConPTY).
//!
//! `portable-pty` échappe les guillemets de chaque argument, ce que `cmd` ne
//! comprend pas : la ligne de commande est donc donnée telle quelle, ici. Le
//! programme naît suspendu et entre dans un objet de tâche avant de tourner :
//! rien de ce qu'il lance n'y échappe, et tout s'arrête avec Locaryn, même si
//! celui-ci plante.

use super::{commande_en_tubes, prendre_les_tubes, Arguments, Lance, Lancement, Processus};
use std::io::Error;
use std::mem::{size_of, zeroed};
use std::os::windows::io::{AsRawHandle, FromRawHandle, OwnedHandle};
use std::os::windows::process::CommandExt;
use std::ptr::{from_mut, from_ref, null, null_mut};
use std::sync::Mutex;
use windows_sys::Win32::Foundation::HANDLE;
use windows_sys::Win32::System::Console::{
    ClosePseudoConsole, CreatePseudoConsole, SetConsoleCtrlHandler, COORD, HPCON,
};
use windows_sys::Win32::System::JobObjects::{
    AssignProcessToJobObject, CreateJobObjectW, JobObjectBasicAccountingInformation,
    JobObjectExtendedLimitInformation, QueryInformationJobObject, SetInformationJobObject,
    TerminateJobObject, JOBOBJECT_BASIC_ACCOUNTING_INFORMATION,
    JOBOBJECT_EXTENDED_LIMIT_INFORMATION, JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE,
};
use windows_sys::Win32::System::Pipes::CreatePipe;
use windows_sys::Win32::System::Threading::{
    CreateProcessW, DeleteProcThreadAttributeList, GetExitCodeProcess,
    InitializeProcThreadAttributeList, ResumeThread, UpdateProcThreadAttribute,
    WaitForSingleObject, CREATE_SUSPENDED, CREATE_UNICODE_ENVIRONMENT,
    EXTENDED_STARTUPINFO_PRESENT, INFINITE, PROCESS_INFORMATION,
    PROC_THREAD_ATTRIBUTE_PSEUDOCONSOLE, STARTF_USESTDHANDLES, STARTUPINFOEXW,
};

fn brute(poignee: &OwnedHandle) -> HANDLE {
    poignee.as_raw_handle()
}

fn dernier(quoi: &str) -> String {
    format!("{quoi} : {}", Error::last_os_error())
}

/// L'objet de tâche où vit une commande.
struct Tache(OwnedHandle);

impl Tache {
    fn nouvelle() -> Result<Self, String> {
        // SAFETY: les paramètres nuls sont permis ; la poignée rendue nous
        // appartient quand elle n'est pas nulle.
        let tache = unsafe {
            let poignee = CreateJobObjectW(null(), null());
            if poignee.is_null() {
                return Err(dernier("objet de tâche"));
            }
            Self(OwnedHandle::from_raw_handle(poignee))
        };
        tache.meurt_avec_nous(true)?;
        Ok(tache)
    }

    /// Fermer la poignée tuera-t-il ce que contient la tâche ?
    fn meurt_avec_nous(&self, oui: bool) -> Result<(), String> {
        // SAFETY: structure C sans invariant, valide à zéro.
        let mut limites: JOBOBJECT_EXTENDED_LIMIT_INFORMATION = unsafe { zeroed() };
        if oui {
            limites.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
        }
        // SAFETY: le pointeur et la taille décrivent `limites`.
        let fait = unsafe {
            SetInformationJobObject(
                brute(&self.0),
                JobObjectExtendedLimitInformation,
                from_ref(&limites).cast(),
                size_of::<JOBOBJECT_EXTENDED_LIMIT_INFORMATION>() as u32,
            )
        };
        (fait != 0)
            .then_some(())
            .ok_or_else(|| dernier("réglage de la tâche"))
    }

    fn accueillir(&self, processus: HANDLE) -> Result<(), String> {
        // SAFETY: les deux poignées sont ouvertes le temps de l'appel.
        let fait = unsafe { AssignProcessToJobObject(brute(&self.0), processus) };
        (fait != 0)
            .then_some(())
            .ok_or_else(|| dernier("rattachement à la tâche"))
    }

    fn vivants(&self) -> u32 {
        // SAFETY: structure C valide à zéro ; pointeur et taille la décrivent.
        unsafe {
            let mut compte: JOBOBJECT_BASIC_ACCOUNTING_INFORMATION = zeroed();
            let lu = QueryInformationJobObject(
                brute(&self.0),
                JobObjectBasicAccountingInformation,
                from_mut(&mut compte).cast(),
                size_of::<JOBOBJECT_BASIC_ACCOUNTING_INFORMATION>() as u32,
                null_mut(),
            );
            if lu == 0 {
                0
            } else {
                compte.ActiveProcesses
            }
        }
    }

    fn tuer(&self) {
        // SAFETY: la poignée est ouverte.
        if unsafe { TerminateJobObject(brute(&self.0), 1) } == 0 {
            tracing::warn!(erreur = %Error::last_os_error(), "commande non arrêtée");
        }
    }
}

fn attendre_la_fin(processus: HANDLE) -> Option<i32> {
    let mut code = 0u32;
    // SAFETY: la poignée reste ouverte pendant l'attente (l'appelant la tient).
    let lu = unsafe {
        WaitForSingleObject(processus, INFINITE);
        GetExitCodeProcess(processus, &mut code)
    };
    (lu != 0).then_some(code as i32)
}

/// La console virtuelle, fermée une seule fois.
struct Console(Mutex<Option<HPCON>>);

impl Console {
    fn fermer(&self) {
        let prise = self.0.lock().ok().and_then(|mut c| c.take());
        if let Some(console) = prise {
            // SAFETY: rendue par CreatePseudoConsole, et retirée de `self` :
            // elle n'est fermée qu'ici.
            unsafe { ClosePseudoConsole(console) };
        }
    }
}

impl Drop for Console {
    fn drop(&mut self) {
        self.fermer();
    }
}

struct EnConsole {
    processus: OwnedHandle,
    tache: Tache,
    console: Console,
}

impl Processus for EnConsole {
    fn attendre(&self) -> Option<i32> {
        attendre_la_fin(brute(&self.processus))
    }

    fn descendance(&self) -> bool {
        self.tache.vivants() > 0
    }

    fn fermer(&self) {
        // La commande est finie : une application qu'elle a ouverte (un
        // navigateur, un éditeur) appartient à la personne et reste ouverte.
        if let Err(e) = self.tache.meurt_avec_nous(false) {
            tracing::warn!(erreur = %e, "tâche terminée non relâchée");
        }
        self.console.fermer();
    }

    fn tuer(&self) {
        self.tache.tuer();
        self.console.fermer();
    }
}

fn tube() -> Result<(OwnedHandle, OwnedHandle), String> {
    let (mut lecture, mut ecriture) = (null_mut(), null_mut());
    // SAFETY: deux emplacements valides, remplis en cas de succès par des
    // poignées qui nous appartiennent.
    unsafe {
        if CreatePipe(&mut lecture, &mut ecriture, null(), 0) == 0 {
            return Err(dernier("tube"));
        }
        Ok((
            OwnedHandle::from_raw_handle(lecture),
            OwnedHandle::from_raw_handle(ecriture),
        ))
    }
}

pub(super) fn dans_un_terminal(lancement: &Lancement) -> Result<Lance, String> {
    let (entree_lue, entree) = tube()?;
    let (sortie, sortie_ecrite) = tube()?;
    let taille = COORD {
        X: super::COLONNES as i16,
        Y: super::RANGS as i16,
    };
    let mut poignee: HPCON = 0;
    // SAFETY: les deux tubes sont ouverts ; la console en garde sa copie.
    let hr = unsafe {
        CreatePseudoConsole(
            taille,
            brute(&entree_lue),
            brute(&sortie_ecrite),
            0,
            &mut poignee,
        )
    };
    if hr < 0 {
        return Err(format!("pseudo-terminal refusé (0x{hr:08x})"));
    }
    let console = Console(Mutex::new(Some(poignee)));
    let tache = Tache::nouvelle()?;
    let processus = demarrer(lancement, poignee, &tache)?;
    Ok(Lance {
        lectures: vec![Box::new(std::fs::File::from(sortie))],
        ecriture: Box::new(std::fs::File::from(entree)),
        processus: Box::new(EnConsole {
            processus,
            tache,
            console,
        }),
        terminal: true,
    })
}

/// La liste d'attributs qui rattache un processus à la console virtuelle.
struct Attributs(Vec<usize>);

impl Attributs {
    fn pour(console: HPCON) -> Result<Self, String> {
        let mut octets = 0usize;
        // SAFETY: le premier appel ne fait que donner la taille ; la mémoire
        // réservée ensuite est alignée et au moins aussi grande. La valeur de
        // l'attribut est la console elle-même, comme le veut l'API.
        unsafe {
            InitializeProcThreadAttributeList(null_mut(), 1, 0, &mut octets);
            let mut memoire = Self(vec![0usize; octets.div_ceil(size_of::<usize>())]);
            if InitializeProcThreadAttributeList(memoire.pointeur(), 1, 0, &mut octets) == 0 {
                return Err(dernier("attributs"));
            }
            let pose = UpdateProcThreadAttribute(
                memoire.pointeur(),
                0,
                PROC_THREAD_ATTRIBUTE_PSEUDOCONSOLE as usize,
                console as *const std::ffi::c_void,
                size_of::<HPCON>(),
                null_mut(),
                null(),
            );
            if pose == 0 {
                return Err(dernier("rattachement au terminal"));
            }
            Ok(memoire)
        }
    }

    fn pointeur(&mut self) -> *mut std::ffi::c_void {
        self.0.as_mut_ptr().cast()
    }
}

impl Drop for Attributs {
    fn drop(&mut self) {
        // SAFETY: la liste vit encore, et n'est plus lue par personne.
        unsafe { DeleteProcThreadAttributeList(self.pointeur()) };
    }
}

fn large(texte: &std::ffi::OsStr) -> Vec<u16> {
    use std::os::windows::ffi::OsStrExt;
    texte.encode_wide().chain([0]).collect()
}

/// Un programme lancé en arrière-plan peut hériter de l'ordre d'ignorer
/// Ctrl+C, et le transmettre : `ctrl+c` n'interrompait alors plus rien.
fn laisser_passer_ctrl_c() {
    // SAFETY: sans gestionnaire, l'appel ne fait que rétablir Ctrl+C.
    if unsafe { SetConsoleCtrlHandler(None, 0) } == 0 {
        tracing::debug!(erreur = %Error::last_os_error(), "Ctrl+C non rétabli");
    }
}

fn demarrer(lancement: &Lancement, console: HPCON, tache: &Tache) -> Result<OwnedHandle, String> {
    laisser_passer_ctrl_c();
    let mut attributs = Attributs::pour(console)?;
    let mut ligne = large(ligne_de_commande(lancement).as_ref());
    let environnement = bloc_d_environnement(&lancement.environnement);
    let dossier = large(lancement.dossier.as_os_str());
    // SAFETY: structures C valides à zéro. Les chaînes finissent par un zéro
    // et vivent jusqu'au retour ; `ligne` est modifiable, comme demandé.
    let info = unsafe {
        let mut depart: STARTUPINFOEXW = zeroed();
        depart.StartupInfo.cb = size_of::<STARTUPINFOEXW>() as u32;
        // Poignées nulles exprès : sans ce drapeau, l'enfant hériterait des
        // flux redirigés de Locaryn et écrirait hors du terminal.
        depart.StartupInfo.dwFlags = STARTF_USESTDHANDLES;
        depart.lpAttributeList = attributs.pointeur();
        let mut info: PROCESS_INFORMATION = zeroed();
        let ne = CreateProcessW(
            null(),
            ligne.as_mut_ptr(),
            null(),
            null(),
            0,
            EXTENDED_STARTUPINFO_PRESENT | CREATE_UNICODE_ENVIRONMENT | CREATE_SUSPENDED,
            environnement.as_ptr().cast(),
            dossier.as_ptr(),
            from_ref(&depart).cast(),
            &mut info,
        );
        if ne == 0 {
            return Err(dernier(&lancement.programme.display().to_string()));
        }
        info
    };
    // SAFETY: les deux poignées viennent d'être rendues et nous appartiennent.
    let (processus, fil) = unsafe {
        (
            OwnedHandle::from_raw_handle(info.hProcess),
            OwnedHandle::from_raw_handle(info.hThread),
        )
    };
    if let Err(e) = tache.accueillir(brute(&processus)) {
        tracing::warn!(erreur = %e, "la commande tourne hors de sa tâche");
    }
    // SAFETY: le fil principal du processus, suspendu à sa création.
    unsafe { ResumeThread(brute(&fil)) };
    Ok(processus)
}

fn ligne_de_commande(lancement: &Lancement) -> String {
    let mut ligne = entre_guillemets(&lancement.programme.to_string_lossy());
    match &lancement.arguments {
        Arguments::Bruts(suite) => {
            ligne.push(' ');
            ligne.push_str(suite);
        }
        Arguments::Liste(arguments) => {
            for a in arguments {
                ligne.push(' ');
                ligne.push_str(&entre_guillemets(a));
            }
        }
    }
    ligne
}

/// Un argument écrit comme un programme Windows le relira
/// (`CommandLineToArgvW`) : les `\` qui précèdent un guillemet sont doublés.
fn entre_guillemets(argument: &str) -> String {
    let mut sortie = String::from("\"");
    let mut barres = 0;
    for c in argument.chars() {
        match c {
            '\\' => barres += 1,
            '"' => {
                sortie.push_str(&"\\".repeat(barres + 1));
                barres = 0;
            }
            _ => barres = 0,
        }
        sortie.push(c);
    }
    sortie.push_str(&"\\".repeat(barres));
    sortie.push('"');
    sortie
}

/// Les variables de Locaryn, celles de la commande par-dessus.
fn bloc_d_environnement(ajouts: &[(String, String)]) -> Vec<u16> {
    let mut variables: std::collections::BTreeMap<
        String,
        (std::ffi::OsString, std::ffi::OsString),
    > = std::env::vars_os()
        .map(|(c, v)| (c.to_string_lossy().to_uppercase(), (c, v)))
        .collect();
    for (cle, valeur) in ajouts {
        variables.insert(cle.to_uppercase(), (cle.into(), valeur.into()));
    }
    let mut bloc = Vec::new();
    for (cle, valeur) in variables.into_values() {
        let mut variable = cle;
        variable.push("=");
        variable.push(valeur);
        bloc.extend(large(&variable));
    }
    bloc.push(0);
    bloc
}

struct EnTubes {
    enfant: OwnedHandle,
    tache: Tache,
}

impl Processus for EnTubes {
    fn attendre(&self) -> Option<i32> {
        attendre_la_fin(brute(&self.enfant))
    }

    fn descendance(&self) -> bool {
        self.tache.vivants() > 0
    }

    fn fermer(&self) {
        if let Err(e) = self.tache.meurt_avec_nous(false) {
            tracing::warn!(erreur = %e, "tâche terminée non relâchée");
        }
    }

    fn tuer(&self) {
        self.tache.tuer();
    }
}

pub(super) fn dans_des_tubes(lancement: &Lancement) -> Result<Lance, String> {
    let tache = Tache::nouvelle()?;
    let mut commande = commande_en_tubes(lancement);
    match &lancement.arguments {
        Arguments::Bruts(suite) => commande.raw_arg(suite),
        Arguments::Liste(arguments) => commande.args(arguments),
    };
    let mut enfant = commande.spawn().map_err(|e| e.to_string())?;
    let (lectures, ecriture) = prendre_les_tubes(&mut enfant).ok_or("tubes indisponibles")?;
    if let Err(e) = tache.accueillir(enfant.as_raw_handle()) {
        tracing::warn!(erreur = %e, "la commande tourne hors de sa tâche");
    }
    Ok(Lance {
        lectures,
        ecriture,
        processus: Box::new(EnTubes {
            enfant: OwnedHandle::from(enfant),
            tache,
        }),
        terminal: false,
    })
}

#[cfg(test)]
mod tests {
    use super::entre_guillemets;

    #[test]
    fn les_guillemets_suivent_la_regle_de_windows() {
        assert_eq!(entre_guillemets("a b"), r#""a b""#);
        assert_eq!(entre_guillemets(r#"dit "oui""#), r#""dit \"oui\"""#);
        assert_eq!(entre_guillemets(r"C:\a\"), r#""C:\a\\""#);
        assert_eq!(entre_guillemets(r#"x\"y"#), r#""x\\\"y""#);
    }
}
