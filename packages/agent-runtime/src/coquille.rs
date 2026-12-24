//! Sous Windows, dans quel interprète part une commande du modèle.
//!
//! `cmd /C` ne lit que la première ligne : `python -c "` suivi de quatre lignes
//! ne lançait rien et rendait « exit 0 » avec une sortie vide. Le modèle croyait
//! son essai réussi et le refaisait, parfois des dizaines de fois. Une commande
//! que cmd ne sait pas lire part donc dans le bash de Git ; sans lui, elle est
//! refusée avec la marche à suivre, jamais exécutée à moitié.

use std::path::PathBuf;

#[derive(Debug, PartialEq, Eq)]
pub(crate) enum Interprete {
    Cmd(String),
    Bash { programme: PathBuf, script: String },
    Impossible(&'static str),
}

const SANS_BASH: &str = "run_command error: nothing was executed. Windows cmd.exe only reads the \
     first line of a command, and Git Bash is not installed. Write the script to a file with \
     write_file, then run that file (for example `python script.py`).";

/// L'interprète de `commande`. `bash` est celui de Git, s'il existe.
pub(crate) fn choisir(commande: &str, bash: Option<PathBuf>) -> Interprete {
    let commande = commande.trim();
    if !commande.contains('\n') && !heredoc(commande) {
        return Interprete::Cmd(commande.to_string());
    }
    if let Some(suite) = lignes_simples(commande) {
        return Interprete::Cmd(suite);
    }
    match bash {
        Some(programme) => Interprete::Bash {
            programme,
            script: chemins_pour_bash(commande),
        },
        None => Interprete::Impossible(SANS_BASH),
    }
}

/// `<<` hors des guillemets : l'annonce d'un heredoc, que cmd refuse.
fn heredoc(commande: &str) -> bool {
    let mut precedent = ' ';
    let mut trouve = false;
    parcourir(commande, |lettre, protegee| {
        trouve |= !protegee && lettre == '<' && precedent == '<';
        precedent = if protegee { ' ' } else { lettre };
    });
    trouve
}

/// Des commandes simples, une par ligne : `&` les enchaîne dans cmd comme un
/// retour à la ligne dans un script. `None` dès qu'une ligne ne se suffit pas.
fn lignes_simples(commande: &str) -> Option<String> {
    const STRUCTURES: [&str; 7] = [
        "for ",
        "while ",
        "until ",
        "if ",
        "case ",
        "function ",
        "export ",
    ];
    let lignes: Vec<&str> = commande
        .lines()
        .map(str::trim)
        .filter(|l| !l.is_empty() && !l.starts_with('#'))
        .collect();
    let simples = lignes.iter().all(|l| {
        !heredoc(l)
            && !l.ends_with(['\\', '^', '&', '|', '(', '{'])
            && !l.contains("$(")
            && guillemets_fermes(l)
            && !STRUCTURES.iter().any(|s| l.starts_with(s))
    });
    simples.then(|| lignes.join(" & "))
}

fn guillemets_fermes(ligne: &str) -> bool {
    let mut dernier = false;
    parcourir(&format!("{ligne} "), |_, protegee| dernier = protegee);
    !dernier
}

/// Appelle `voir` pour chaque lettre, en disant si elle est entre guillemets.
fn parcourir(texte: &str, mut voir: impl FnMut(char, bool)) {
    let mut ouvert: Option<char> = None;
    for lettre in texte.chars() {
        match ouvert {
            Some(q) if q == lettre => ouvert = None,
            None if matches!(lettre, '"' | '\'') => ouvert = Some(lettre),
            _ => {}
        }
        voir(lettre, ouvert.is_some());
    }
}

/// `cd D:\projet` : hors guillemets, bash avale les barres inverses d'un chemin
/// Windows. Seuls ces chemins sont touchés ; `\n` ou `\"` gardent leur sens.
fn chemins_pour_bash(commande: &str) -> String {
    let mut lu = String::with_capacity(commande.len());
    let mut mot = String::new();
    parcourir(commande, |lettre, protegee| {
        if lettre.is_whitespace() || matches!(lettre, ';' | '&' | '|' | '(' | ')' | '"' | '\'') {
            mot.clear();
        } else {
            mot.push(lettre);
        }
        let mut debut = mot.chars();
        let disque = debut.next().is_some_and(|c| c.is_ascii_alphabetic())
            && debut.next() == Some(':')
            && debut.next() == Some('\\');
        lu.push(if !protegee && lettre == '\\' && disque {
            '/'
        } else {
            lettre
        });
    });
    lu
}

#[cfg(test)]
mod tests {
    use super::{choisir, Interprete};
    use std::path::PathBuf;

    fn bash() -> Option<PathBuf> {
        Some(PathBuf::from("bash.exe"))
    }

    fn script(commande: &str) -> String {
        match choisir(commande, bash()) {
            Interprete::Bash { script, .. } => script,
            autre => panic!("bash attendu, obtenu {autre:?}"),
        }
    }

    #[test]
    fn une_ligne_reste_dans_cmd() {
        for c in ["dir /b", "python -c \"print(1 << 3)\"", "echo a > b.txt"] {
            assert_eq!(choisir(c, bash()), Interprete::Cmd(c.into()));
        }
    }

    #[test]
    fn un_script_entre_guillemets_part_dans_bash_avec_un_chemin_lisible() {
        assert_eq!(
            script("cd D:\\a\\b && python -c \"\nprint('x\\n')\n\""),
            "cd D:/a/b && python -c \"\nprint('x\\n')\n\""
        );
    }

    #[test]
    fn un_heredoc_part_dans_bash() {
        script("python << 'EOF'\nprint(1)\nEOF");
        script("for f in *; do\n echo $f\ndone");
    }

    #[test]
    fn des_lignes_simples_s_enchainent_dans_cmd() {
        assert_eq!(
            choisir("# d'abord\r\ndir /b\r\n\r\ntype a.txt", None),
            Interprete::Cmd("dir /b & type a.txt".into())
        );
    }

    #[test]
    fn sans_bash_rien_ne_s_execute_a_moitie() {
        assert!(matches!(
            choisir("python -c \"\nprint(1)\n\"", None),
            Interprete::Impossible(_)
        ));
    }
}
