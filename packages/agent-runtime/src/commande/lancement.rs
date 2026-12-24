//! De la commande du modèle au programme à lancer.

use super::processus::{Arguments, Lancement};
use std::path::Path;

/// Ce que tout programme lancé par l'agent trouve dans son environnement : un
/// terminal ordinaire, mais pas de visionneuse qui attendrait la touche `q`.
/// Un réglage de la personne garde la main sur `PYTHONIOENCODING`.
fn environnement() -> Vec<(String, String)> {
    let mut variables = vec![
        ("TERM", "xterm-256color"),
        ("PAGER", "cat"),
        ("GIT_PAGER", "cat"),
    ];
    // Dans un tube, Python écrit dans la page de code de Windows : ses accents
    // arrivaient illisibles.
    if std::env::var_os("PYTHONIOENCODING").is_none() {
        variables.push(("PYTHONIOENCODING", "utf-8"));
    }
    variables
        .into_iter()
        .map(|(c, v)| (c.to_string(), v.to_string()))
        .collect()
}

/// Le programme qui exécutera `commande`, ou la raison pour laquelle rien ne
/// peut partir.
#[cfg(windows)]
pub(super) fn preparer(commande: &str, dossier: &Path) -> Result<Lancement, String> {
    use crate::coquille::{choisir, Interprete};
    let (programme, arguments) = match choisir(commande, locaryn_config::git::bash()) {
        // `cmd /C` lit la suite de la ligne telle quelle. Passée en argument
        // ordinaire, la commande voyait ses guillemets échappés en `\"`, que
        // cmd ne comprend pas : `mkdir "a b"`, `git commit -m "…"` ou un
        // chemin avec des espaces ne faisaient rien, et le code de sortie
        // disait 0. `chcp` d'abord : la console parle UTF-8, comme les
        // fichiers que l'agent écrit et lit.
        Interprete::Cmd(ligne) => {
            let systeme = dossier_systeme()?;
            // `cmd` cherche d'abord dans le projet : un `chcp.bat` posé là
            // partirait avec chaque commande.
            let chcp = systeme.join("chcp.com");
            let suite = commande_pour_cmd(&ligne);
            let arguments = format!("/C {} 65001>nul & {suite}", chcp.display());
            (systeme.join("cmd.exe"), Arguments::Bruts(arguments))
        }
        Interprete::Bash { programme, script } => {
            (programme, Arguments::Liste(vec!["-c".into(), script]))
        }
        Interprete::Impossible(raison) => return Err(raison.to_string()),
    };
    Ok(Lancement {
        programme,
        arguments,
        dossier: dossier.to_path_buf(),
        environnement: environnement(),
    })
}

/// `C:\Windows\System32`, demandé à Windows et non à l'environnement.
#[cfg(windows)]
fn dossier_systeme() -> Result<std::path::PathBuf, String> {
    use std::os::windows::ffi::OsStringExt;
    use windows_sys::Win32::System::SystemInformation::GetSystemDirectoryW;
    let mut nom = [0u16; 260];
    // SAFETY: le pointeur et la taille décrivent `nom`.
    let lus = unsafe { GetSystemDirectoryW(nom.as_mut_ptr(), nom.len() as u32) } as usize;
    // Zéro : échec ; plus que la place : la taille qu'il aurait fallu.
    if lus == 0 || lus > nom.len() {
        let erreur = std::io::Error::last_os_error();
        return Err(format!("run_command error: Windows folder: {erreur}"));
    }
    Ok(std::ffi::OsString::from_wide(&nom[..lus]).into())
}

/// Ce qui précède la commande dans `sh`. La fin du terminal arrête ce qui s'y
/// rattache : l'application qu'ouvre `xdg-open` se fermait avec la commande.
/// Elle a donc sa propre session. macOS n'en a pas besoin, ni `setsid`.
#[cfg(not(windows))]
fn preambule(commande: &str) -> &'static str {
    if commande.contains("xdg-open") && locaryn_config::program_exists("setsid") {
        "alias xdg-open='setsid xdg-open'\n"
    } else {
        ""
    }
}

#[cfg(not(windows))]
pub(super) fn preparer(commande: &str, dossier: &Path) -> Result<Lancement, String> {
    let script = format!("{}{commande}", preambule(commande));
    Ok(Lancement {
        programme: "sh".into(),
        arguments: Arguments::Liste(vec!["-c".into(), script]),
        dossier: dossier.to_path_buf(),
        environnement: environnement(),
    })
}

/// Sous Windows, `mkdir -p a/b` — le réflexe Unix de tout modèle — crée un
/// dossier « -p » et échoue sur la barre oblique. `mkdir a\b` de cmd crée déjà
/// les parents : on traduit ce cas, le plus fréquent de tous.
#[cfg(any(windows, test))]
fn commande_pour_cmd(commande: &str) -> String {
    commande
        .split("&&")
        .map(|morceau| {
            let t = morceau.trim();
            let Some(reste) = t
                .strip_prefix("mkdir -p ")
                .or_else(|| t.strip_prefix("mkdir --parents "))
            else {
                return morceau.to_string();
            };
            let dossiers: Vec<String> = reste
                .split_whitespace()
                .map(|d| format!("\"{}\"", d.trim_matches('"').replace('/', "\\")))
                .collect();
            // Un dossier qui existe déjà n'est pas une erreur pour `mkdir -p`.
            let creations: Vec<String> = dossiers
                .iter()
                .map(|d| format!("(if not exist {d} mkdir {d})"))
                .collect();
            format!(" {} ", creations.join(" && "))
        })
        .collect::<Vec<_>>()
        .join("&&")
        .trim()
        .to_string()
}

#[cfg(test)]
mod tests {
    /// Un nom seul se chercherait dans le dossier courant de Locaryn, puis dans
    /// le projet : un dépôt piégé y poserait son `cmd.exe`.
    #[cfg(windows)]
    #[test]
    fn l_interpreteur_est_nomme_en_entier() {
        let lancement = super::preparer("dir", &std::env::temp_dir()).expect("lancement");
        assert!(lancement.programme.is_absolute() && lancement.programme.is_file());
        let super::Arguments::Bruts(suite) = lancement.arguments else {
            panic!("arguments bruts attendus");
        };
        let chcp = suite.split(' ').nth(1).map(std::path::Path::new);
        assert!(
            chcp.is_some_and(|c| c.is_absolute() && c.is_file()),
            "{suite}"
        );
    }

    #[test]
    fn mkdir_p_devient_une_commande_cmd() {
        assert_eq!(
            super::commande_pour_cmd("mkdir -p arcade-retro/images"),
            r#"(if not exist "arcade-retro\images" mkdir "arcade-retro\images")"#
        );
        assert_eq!(
            super::commande_pour_cmd("mkdir -p css js && dir"),
            r#"(if not exist "css" mkdir "css") && (if not exist "js" mkdir "js") && dir"#
        );
        assert_eq!(super::commande_pour_cmd("dir /b"), "dir /b");
    }
}
