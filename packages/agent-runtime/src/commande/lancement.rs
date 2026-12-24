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
        Interprete::Cmd(ligne) => (
            "cmd".into(),
            Arguments::Bruts(format!("/C chcp 65001>nul & {}", commande_pour_cmd(&ligne))),
        ),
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

#[cfg(not(windows))]
pub(super) fn preparer(commande: &str, dossier: &Path) -> Result<Lancement, String> {
    Ok(Lancement {
        programme: "sh".into(),
        arguments: Arguments::Liste(vec!["-c".into(), commande.to_string()]),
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
