//! La ligne de saisie : plusieurs lignes, un vrai curseur, l'historique, et
//! les longs textes collés repliés en une étiquette.

use super::style::{doux, simple, style_accent};
use super::texte::{largeur, pluriel, propre};
use super::touches::Geste;
use ratatui::text::{Line, Span};
use unicode_segmentation::UnicodeSegmentation;

/// Un collage se replie à partir de cette taille.
const COLLAGE_LIGNES: usize = 8;
const COLLAGE_LETTRES: usize = 1_200;
/// Chaque collage replié tient en un caractère de la zone à usage privé.
const COLLAGE: u32 = 0xE000;

#[derive(Debug, Default)]
pub struct Saisie {
    texte: String,
    curseur: usize,
    collages: Vec<String>,
    historique: Vec<String>,
    /// Où l'on en est dans l'historique ; `None` : le texte en cours.
    rang: Option<usize>,
    brouillon: String,
    /// La réponse ne doit pas se lire à l'écran.
    pub masquee: bool,
}

/// Le texte tel qu'il s'affiche, et la place du curseur.
pub struct Rendu {
    pub lignes: Vec<Line<'static>>,
    pub curseur: (usize, usize),
}

impl Saisie {
    pub fn vide(&self) -> bool {
        self.texte.is_empty()
    }

    pub fn texte(&self) -> &str {
        &self.texte
    }

    /// Le texte complet, collages dépliés.
    pub fn contenu(&self) -> String {
        let mut t = String::with_capacity(self.texte.len());
        for c in self.texte.chars() {
            match self.collage(c) {
                Some(colle) => t.push_str(colle),
                None => t.push(c),
            }
        }
        t
    }

    fn collage(&self, c: char) -> Option<&str> {
        let rang = (c as u32).checked_sub(COLLAGE)?;
        self.collages.get(rang as usize).map(String::as_str)
    }

    pub fn inserer(&mut self, t: &str) {
        self.texte.insert_str(self.curseur, t);
        self.curseur += t.len();
        self.rang = None;
    }

    /// Insérer un texte collé, replié s'il est long.
    pub fn coller(&mut self, t: &str) {
        let t = propre(&t.replace("\r\n", "\n").replace('\r', "\n"));
        if !merite_repli(&t) {
            self.inserer(&t);
            return;
        }
        let signe = char::from_u32(COLLAGE + self.collages.len() as u32).unwrap_or('?');
        self.collages.push(t);
        self.inserer(signe.encode_utf8(&mut [0; 4]));
    }

    /// Replier ce qui vient d'être collé touche par touche depuis `debut`.
    pub fn replier_depuis(&mut self, debut: usize) {
        if debut < self.curseur && merite_repli(&self.texte[debut..self.curseur]) {
            let colle: String = self.texte.drain(debut..self.curseur).collect();
            self.curseur = debut;
            self.coller(&colle);
        }
    }

    pub fn position(&self) -> usize {
        self.curseur
    }

    pub fn remplacer(&mut self, t: &str) {
        self.texte = t.to_string();
        self.curseur = self.texte.len();
    }

    /// Remplacer la portion entre `debut` et le curseur.
    pub fn completer(&mut self, debut: usize, t: &str) {
        self.texte.replace_range(debut..self.curseur, t);
        self.curseur = debut + t.len();
    }

    /// Vider la saisie et rendre ce qu'elle contenait.
    pub fn prendre(&mut self) -> String {
        let contenu = self.contenu();
        self.texte.clear();
        self.collages.clear();
        self.curseur = 0;
        self.rang = None;
        contenu
    }

    pub fn retenir(&mut self, t: &str) {
        if self.historique.last().is_none_or(|d| d != t) {
            self.historique.push(t.to_string());
        }
    }

    /// Des messages d'avant, plus anciens que ceux déjà retenus.
    pub fn retenir_avant(&mut self, mut anciens: Vec<String>) {
        anciens.append(&mut self.historique);
        anciens.dedup();
        self.historique = anciens;
        self.rang = None;
    }

    /// Appliquer un geste d'édition. Faux : il ne concerne pas la saisie.
    pub fn geste(&mut self, g: Geste, colonnes: usize) -> bool {
        match g {
            Geste::Lettre(c) => self.inserer(c.encode_utf8(&mut [0; 4])),
            Geste::NouvelleLigne => self.inserer("\n"),
            Geste::EffacerAvant => self.effacer(self.avant()),
            Geste::EffacerApres => self.effacer(self.apres()),
            Geste::EffacerMot => self.effacer(self.mot_avant()),
            Geste::EffacerDebut => self.effacer(self.debut_de_ligne()),
            Geste::EffacerFin => self.effacer(self.fin_de_ligne()),
            Geste::Gauche => self.curseur = self.avant(),
            Geste::Droite => self.curseur = self.apres(),
            Geste::MotGauche => self.curseur = self.mot_avant(),
            Geste::MotDroite => self.curseur = self.mot_apres(),
            Geste::Debut => self.curseur = self.debut_de_ligne(),
            Geste::Fin => self.curseur = self.fin_de_ligne(),
            Geste::Haut => self.monter(colonnes),
            Geste::Bas => self.descendre(colonnes),
            _ => return false,
        }
        true
    }

    fn effacer(&mut self, jusqu_a: usize) {
        let (a, b) = (self.curseur.min(jusqu_a), self.curseur.max(jusqu_a));
        self.texte.drain(a..b);
        self.curseur = a;
    }

    fn avant(&self) -> usize {
        let g = self.texte[..self.curseur].graphemes(true).next_back();
        self.curseur - g.map_or(0, str::len)
    }

    fn apres(&self) -> usize {
        let g = self.texte[self.curseur..].graphemes(true).next();
        self.curseur + g.map_or(0, str::len)
    }

    fn mot_avant(&self) -> usize {
        let tete = self.texte[..self.curseur].trim_end();
        tete.rfind(char::is_whitespace).map_or(0, |i| {
            i + tete[i..].chars().next().map_or(0, char::len_utf8)
        })
    }

    fn mot_apres(&self) -> usize {
        let reste = &self.texte[self.curseur..];
        let blancs = reste.len() - reste.trim_start().len();
        let mot = reste[blancs..].find(char::is_whitespace);
        self.curseur + mot.map_or(reste.len(), |i| blancs + i)
    }

    fn debut_de_ligne(&self) -> usize {
        self.texte[..self.curseur].rfind('\n').map_or(0, |i| i + 1)
    }

    fn fin_de_ligne(&self) -> usize {
        let reste = &self.texte[self.curseur..];
        self.curseur + reste.find('\n').unwrap_or(reste.len())
    }

    fn monter(&mut self, colonnes: usize) {
        if !self.deplacer(colonnes, -1) {
            self.remonter_l_historique();
        }
    }

    fn descendre(&mut self, colonnes: usize) {
        if !self.deplacer(colonnes, 1) {
            self.redescendre_l_historique();
        }
    }

    /// Changer de rang à l'écran. Faux quand le curseur est déjà au bord.
    fn deplacer(&mut self, colonnes: usize, sens: isize) -> bool {
        let places = self.places(colonnes);
        let ici = places
            .iter()
            .rposition(|p| p.octet <= self.curseur)
            .unwrap_or(0);
        let Place { rang, colonne, .. } = places[ici];
        let Some(vise) = rang.checked_add_signed(sens) else {
            return false;
        };
        let cible = places
            .iter()
            .filter(|p| p.rang == vise)
            .min_by_key(|p| p.colonne.abs_diff(colonne));
        match cible {
            Some(p) => {
                self.curseur = p.octet;
                true
            }
            None => false,
        }
    }

    fn remonter_l_historique(&mut self) {
        let suivant = match self.rang {
            None => self.historique.len().checked_sub(1),
            Some(r) => r.checked_sub(1),
        };
        let Some(r) = suivant else { return };
        if self.rang.is_none() {
            self.brouillon = self.contenu();
        }
        self.montrer_l_historique(r);
    }

    fn redescendre_l_historique(&mut self) {
        let Some(r) = self.rang else { return };
        if r + 1 < self.historique.len() {
            self.montrer_l_historique(r + 1);
        } else {
            let brouillon = std::mem::take(&mut self.brouillon);
            self.collages.clear();
            self.remplacer(&brouillon);
            self.rang = None;
        }
    }

    fn montrer_l_historique(&mut self, rang: usize) {
        let ancien = self.historique[rang].clone();
        self.texte.clear();
        self.curseur = 0;
        self.collages.clear();
        self.coller(&ancien);
        self.rang = Some(rang);
    }

    /// Où tombe chaque caractère (et la fin du texte) sur `colonnes` colonnes.
    fn places(&self, colonnes: usize) -> Vec<Place> {
        let mut places = Vec::new();
        let (mut rang, mut colonne) = (0, 0);
        for (octet, g) in self.texte.grapheme_indices(true) {
            if g == "\n" {
                places.push(Place {
                    octet,
                    rang,
                    colonne,
                });
                rang += 1;
                colonne = 0;
                continue;
            }
            let l = largeur(&self.visible(g)).min(colonnes);
            if colonne + l > colonnes {
                rang += 1;
                colonne = 0;
            }
            places.push(Place {
                octet,
                rang,
                colonne,
            });
            colonne += l;
        }
        if colonne >= colonnes {
            rang += 1;
            colonne = 0;
        }
        places.push(Place {
            octet: self.texte.len(),
            rang,
            colonne,
        });
        places
    }

    /// Ce qui s'affiche pour un caractère du texte.
    fn visible(&self, g: &str) -> String {
        if self.masquee {
            return "•".into();
        }
        match g.chars().next().and_then(|c| self.collage(c)) {
            Some(colle) => format!("[{} collées]", pluriel(colle.lines().count(), "ligne")),
            None => g.to_string(),
        }
    }

    /// Le texte sur `colonnes` colonnes et `rangs` rangs au plus, le curseur
    /// toujours visible.
    pub fn rendu(&self, colonnes: usize, rangs: usize) -> Rendu {
        let colonnes = colonnes.max(4);
        let places = self.places(colonnes);
        let mut lignes: Vec<Vec<Span<'static>>> =
            vec![Vec::new(); places.last().map_or(1, |p| p.rang + 1)];
        for (p, g) in places.iter().zip(self.texte.graphemes(true)) {
            if g == "\n" {
                continue;
            }
            let vu = self.visible(g);
            let replie = vu != g && !self.masquee;
            let style = if replie {
                style_accent()
            } else {
                simple("").style
            };
            match lignes[p.rang].last_mut().filter(|s| s.style == style) {
                Some(s) => s.content.to_mut().push_str(&vu),
                None => lignes[p.rang].push(Span::styled(vu, style)),
            }
        }
        let ici = places.iter().rfind(|p| p.octet <= self.curseur);
        let (rang, colonne) = ici.map_or((0, 0), |p| (p.rang, p.colonne));
        let haut = (rang + 1).saturating_sub(rangs.max(1));
        let lignes = lignes
            .into_iter()
            .skip(haut)
            .take(rangs.max(1))
            .map(Line::from)
            .collect();
        Rendu {
            lignes,
            curseur: (rang - haut, colonne),
        }
    }
}

#[derive(Debug, Clone, Copy)]
struct Place {
    octet: usize,
    rang: usize,
    colonne: usize,
}

fn merite_repli(t: &str) -> bool {
    t.lines().count() > COLLAGE_LIGNES || t.chars().count() > COLLAGE_LETTRES
}

/// L'invite grise d'une saisie vide.
pub fn invite(t: &str) -> Line<'static> {
    Line::from(doux(t))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn avec(t: &str) -> Saisie {
        let mut s = Saisie::default();
        s.inserer(t);
        s
    }

    fn vu(s: &Saisie, colonnes: usize, rangs: usize) -> Vec<String> {
        let r = s.rendu(colonnes, rangs);
        r.lignes.iter().map(|l| l.to_string()).collect()
    }

    #[test]
    fn le_curseur_se_deplace_par_caractere_affiche() {
        let mut s = avec("été 👍🏽");
        s.geste(Geste::Gauche, 40);
        assert_eq!(s.rendu(40, 3).curseur, (0, 4));
        s.geste(Geste::EffacerApres, 40);
        assert_eq!(s.contenu(), "été ");
        s.geste(Geste::Debut, 40);
        s.geste(Geste::Droite, 40);
        s.geste(Geste::Lettre('-'), 40);
        assert_eq!(s.contenu(), "é-té ");
    }

    #[test]
    fn les_mots_se_sautent_et_s_effacent() {
        let mut s = avec("un deux  trois");
        s.geste(Geste::MotGauche, 40);
        s.geste(Geste::EffacerMot, 40);
        assert_eq!(s.contenu(), "un trois");
        s.geste(Geste::MotDroite, 40);
        assert_eq!(s.position(), s.texte().len());
    }

    #[test]
    fn un_texte_long_s_enroule_et_le_curseur_reste_visible() {
        let mut s = avec("abcdefghij");
        assert_eq!(vu(&s, 4, 5), ["abcd", "efgh", "ij"]);
        assert_eq!(vu(&s, 4, 2), ["efgh", "ij"]);
        assert_eq!(s.rendu(4, 2).curseur, (1, 2));
        s.geste(Geste::Haut, 4);
        assert_eq!(s.position(), 6);
    }

    #[test]
    fn haut_monte_dans_le_texte_puis_dans_l_historique() {
        let mut s = avec("");
        s.retenir("premier");
        s.retenir("second");
        s.inserer("a\nb");
        s.geste(Geste::Haut, 40);
        assert_eq!(s.contenu(), "a\nb");
        s.geste(Geste::Haut, 40);
        assert_eq!(s.contenu(), "second");
        s.geste(Geste::Haut, 40);
        s.geste(Geste::Haut, 40);
        assert_eq!(s.contenu(), "premier");
        s.geste(Geste::Bas, 40);
        s.geste(Geste::Bas, 40);
        assert_eq!(s.contenu(), "a\nb");
    }

    #[test]
    fn un_long_collage_se_replie_et_part_en_entier() {
        let texte: String = (0..200).map(|i| format!("ligne {i}\n")).collect();
        let mut s = avec("regarde ");
        s.coller(&texte);
        assert_eq!(vu(&s, 60, 3), ["regarde [200 lignes collées]"]);
        assert_eq!(s.contenu(), format!("regarde {texte}"));
        s.geste(Geste::EffacerAvant, 60);
        assert_eq!(s.contenu(), "regarde ");
    }

    #[test]
    fn un_collage_arrive_touche_par_touche_se_replie_aussi() {
        let mut s = avec("voici ");
        let debut = s.position();
        for _ in 0..30 {
            s.inserer("une ligne\n");
        }
        s.replier_depuis(debut);
        assert_eq!(vu(&s, 60, 3), ["voici [30 lignes collées]"]);
        assert_eq!(s.contenu().lines().count(), 30);
    }

    #[test]
    fn un_secret_ne_s_affiche_jamais() {
        let mut s = avec("motdepasse");
        s.masquee = true;
        assert_eq!(vu(&s, 40, 1), ["•".repeat(10)]);
        assert_eq!(s.contenu(), "motdepasse");
    }
}
