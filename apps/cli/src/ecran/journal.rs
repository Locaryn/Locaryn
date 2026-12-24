//! Ce qui part dans l'historique du terminal : des blocs séparés par une ligne
//! vide, jamais deux, quelle que soit la façon dont le texte arrive.

use ratatui::text::Line;

/// La nature d'un bloc : deux natures différentes sont séparées.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Genre {
    Accueil,
    Personne,
    Texte,
    Outil,
    Note,
}

/// Deux lignes vides de suite au plus : du code en a parfois besoin.
const VIDES_MAX: usize = 2;

#[derive(Debug, Default)]
pub struct Journal {
    lignes: Vec<Line<'static>>,
    dernier: Option<Genre>,
    vides: usize,
}

impl Journal {
    pub fn poser(&mut self, genre: Genre, lignes: Vec<Line<'static>>) {
        if lignes.is_empty() {
            return;
        }
        let separe = self.separe(genre);
        if separe {
            self.vides = 1;
        }
        for l in lignes.into_iter().skip_while(|l| separe && l.width() == 0) {
            if l.width() == 0 {
                self.vides += 1;
                continue;
            }
            if self.dernier.is_some() {
                let vides = self.vides.min(VIDES_MAX);
                self.lignes
                    .extend(std::iter::repeat_n(Line::default(), vides));
            }
            self.vides = 0;
            self.dernier = Some(genre);
            self.lignes.push(l);
        }
    }

    fn separe(&self, genre: Genre) -> bool {
        self.dernier
            .is_some_and(|d| d != genre || genre == Genre::Personne)
    }

    /// Faut-il une ligne vide avant ce qui s'affiche sous l'historique ?
    pub fn ecart(&self, genre: Genre) -> bool {
        self.dernier.is_some() && (self.vides > 0 || self.separe(genre))
    }

    /// Les lignes à écrire, une seule fois.
    pub fn prendre(&mut self) -> Vec<Line<'static>> {
        std::mem::take(&mut self.lignes)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn l(t: &[&str]) -> Vec<Line<'static>> {
        t.iter().map(|t| Line::from(t.to_string())).collect()
    }

    fn textes(j: &mut Journal) -> Vec<String> {
        j.prendre().iter().map(|l| l.to_string()).collect()
    }

    #[test]
    fn les_blocs_sont_separes_par_une_ligne_et_les_outils_se_suivent() {
        let mut j = Journal::default();
        j.poser(Genre::Texte, l(&["", "", "un", ""]));
        j.poser(Genre::Outil, l(&["a"]));
        j.poser(Genre::Outil, l(&["b"]));
        j.poser(Genre::Texte, l(&["", "deux"]));
        assert_eq!(textes(&mut j), ["un", "", "a", "b", "", "deux"]);
        assert!(textes(&mut j).is_empty());
    }

    #[test]
    fn les_vides_attendent_ce_qui_les_suit() {
        let mut j = Journal::default();
        j.poser(Genre::Texte, l(&["un", "", "", "", ""]));
        assert_eq!(textes(&mut j), ["un"]);
        assert!(j.ecart(Genre::Texte));
        j.poser(Genre::Texte, l(&["deux"]));
        assert_eq!(textes(&mut j), ["", "", "deux"]);
    }
}
