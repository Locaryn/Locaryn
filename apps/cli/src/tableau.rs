//! Des colonnes alignées, quel que soit ce qu'elles contiennent.

use crate::ecran::texte::{largeur, propre, tronquer};
use std::io::IsTerminal as _;

const ENTRE: usize = 2;

/// Afficher un tableau. Dans un terminal, la dernière colonne se coupe au
/// bord ; redirigé vers un fichier, rien n'est coupé.
pub fn afficher(titres: &[&str], rangs: &[Vec<String>]) {
    let place = std::io::stdout()
        .is_terminal()
        .then(|| crossterm::terminal::size().ok())
        .flatten()
        .map(|(l, _)| usize::from(l).saturating_sub(1));
    for ligne in composer(titres, rangs, place) {
        println!("{ligne}");
    }
}

fn composer(titres: &[&str], rangs: &[Vec<String>], place: Option<usize>) -> Vec<String> {
    let entete: Vec<String> = titres.iter().map(|t| (*t).to_string()).collect();
    let tous: Vec<Vec<String>> = std::iter::once(&entete)
        .chain(rangs)
        .map(|r| r.iter().map(|c| propre(&c.replace('\n', " "))).collect())
        .collect();
    let mut larges = vec![0; titres.len()];
    for rang in &tous {
        for (large, c) in larges.iter_mut().zip(rang) {
            *large = largeur(c).max(*large);
        }
    }
    tous.iter().map(|r| aligner(r, &larges, place)).collect()
}

fn aligner(rang: &[String], larges: &[usize], place: Option<usize>) -> String {
    let mut ligne = String::new();
    for (i, (c, large)) in rang.iter().zip(larges).enumerate() {
        ligne.push_str(c);
        if i + 1 < rang.len() {
            ligne.push_str(&" ".repeat(large - largeur(c) + ENTRE));
        }
    }
    let ligne = ligne.trim_end();
    match place {
        Some(p) => tronquer(ligne, p),
        None => ligne.to_string(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn les_colonnes_s_alignent_sur_la_plus_large() {
        let rangs = vec![
            vec!["été".to_string(), "oui".to_string()],
            vec!["un nom plus long".to_string(), "non".to_string()],
        ];
        assert_eq!(
            composer(&["Nom", "Actif"], &rangs, None),
            [
                "Nom               Actif",
                "été               oui",
                "un nom plus long  non"
            ]
        );
        assert_eq!(
            composer(&["Nom", "Actif"], &rangs, Some(10))[2],
            "un nom pl…"
        );
    }
}
