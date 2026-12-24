//! Les fichiers du dossier, pour `@`.

use super::menu::Entree;
use std::collections::VecDeque;
use std::path::Path;

/// Dossiers fabriqués par les outils : personne ne les cite.
const IGNORES: &[&str] = &[
    ".git",
    "node_modules",
    "target",
    ".venv",
    "__pycache__",
    ".next",
    ".turbo",
    "dist",
];
/// Un dossier immense ne doit pas geler la liste.
const VUS_MAX: usize = 20_000;
const FICHIERS_MAX: usize = 5_000;

/// Les fichiers sous `racine`, les moins profonds d'abord, en `/`.
pub fn lister(racine: &Path) -> Vec<String> {
    let mut trouves = Vec::new();
    let mut a_lire = VecDeque::from([(racine.to_path_buf(), String::new())]);
    let mut vus = 0;
    while let Some((dossier, prefixe)) = a_lire.pop_front() {
        // Un dossier illisible n'empêche pas de citer les autres.
        let Ok(lecture) = std::fs::read_dir(&dossier) else {
            continue;
        };
        let mut entrees: Vec<_> = lecture.flatten().collect();
        entrees.sort_by_key(std::fs::DirEntry::file_name);
        for e in entrees {
            vus += 1;
            if vus > VUS_MAX || trouves.len() >= FICHIERS_MAX {
                return trouves;
            }
            let nom = e.file_name().to_string_lossy().to_string();
            let chemin = format!("{prefixe}{nom}");
            match e.file_type() {
                Ok(t) if t.is_dir() && !IGNORES.contains(&nom.as_str()) => {
                    a_lire.push_back((e.path(), format!("{chemin}/")));
                }
                Ok(t) if t.is_file() => trouves.push(chemin),
                _ => {}
            }
        }
    }
    trouves
}

pub fn entrees(chemins: &[String]) -> Vec<Entree> {
    chemins.iter().map(|c| Entree::nouvelle(c, c, "")).collect()
}

/// Le `@…` en cours de frappe juste avant le curseur : où il commence, et ce
/// qui le suit. Une adresse de courriel n'en est pas un.
pub fn mention(texte: &str, curseur: usize) -> Option<(usize, &str)> {
    let avant = &texte[..curseur];
    let debut = avant.rfind(char::is_whitespace).map_or(0, |i| {
        i + avant[i..].chars().next().map_or(1, char::len_utf8)
    });
    let mot = &avant[debut..];
    mot.strip_prefix('@').map(|filtre| (debut, filtre))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn un_arobase_en_debut_de_mot_ouvre_la_liste() {
        assert_eq!(mention("lis @src/a", 10), Some((4, "src/a")));
        assert_eq!(mention("@", 1), Some((0, "")));
        assert_eq!(mention("moi@exemple.fr", 14), None);
        assert_eq!(mention("lis @a puis", 11), None);
    }

    #[test]
    fn les_dossiers_fabriques_sont_ignores() {
        let racine = std::env::temp_dir().join(format!("locaryn-fichiers-{}", std::process::id()));
        for d in ["src/bas", "node_modules/x"] {
            std::fs::create_dir_all(racine.join(d)).expect("dossier d'essai");
        }
        for f in ["src/bas/c.rs", "a.md", "node_modules/x/i.js", "src/b.rs"] {
            std::fs::write(racine.join(f), "").expect("fichier d'essai");
        }
        let vus = lister(&racine);
        std::fs::remove_dir_all(&racine).expect("nettoyage");
        assert_eq!(vus, ["a.md", "src/b.rs", "src/bas/c.rs"]);
    }
}
