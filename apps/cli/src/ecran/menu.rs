//! La liste sous la saisie : commandes, fichiers, conversations, modèles. Une
//! seule liste, filtrée à mesure qu'on tape.

use super::style::{accent, doux, simple, style_accent};
use super::texte::{couper_ligne, largeur, plat, pluriel, tronquer, tronquer_chemin};
use ratatui::text::{Line, Span};

/// Entrées visibles à la fois.
const VISIBLES: usize = 8;

/// Ce que la liste propose de choisir.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Sujet {
    Commandes,
    Fichiers,
    Conversations,
    Modeles,
    Permissions,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Entree {
    /// Ce que le choix rend.
    pub cle: String,
    pub libelle: String,
    pub detail: String,
    /// Autres mots qui y mènent.
    pub mots: String,
}

impl Entree {
    pub fn nouvelle(cle: &str, libelle: &str, detail: &str) -> Self {
        Self {
            cle: cle.to_string(),
            libelle: libelle.to_string(),
            detail: detail.to_string(),
            mots: String::new(),
        }
    }
}

#[derive(Debug)]
pub struct Menu {
    pub sujet: Sujet,
    entrees: Vec<Entree>,
    retenues: Vec<usize>,
    choix: usize,
    filtre: String,
}

impl Menu {
    pub fn nouveau(sujet: Sujet, entrees: Vec<Entree>, filtre: &str) -> Self {
        let mut m = Self {
            sujet,
            entrees,
            retenues: Vec::new(),
            choix: 0,
            filtre: String::new(),
        };
        m.appliquer(filtre);
        m
    }

    /// Garder les entrées qui correspondent, les meilleures d'abord.
    fn appliquer(&mut self, filtre: &str) {
        self.filtre = filtre.to_string();
        let cherche = plat(filtre);
        let mut notes: Vec<(usize, usize)> = self
            .entrees
            .iter()
            .enumerate()
            .filter_map(|(i, e)| Some((note(e, &cherche)?, i)))
            .collect();
        notes.sort_unstable();
        self.retenues = notes.into_iter().map(|(_, i)| i).collect();
        self.choix = 0;
    }

    pub fn filtrer(&mut self, filtre: &str) {
        if filtre != self.filtre {
            self.appliquer(filtre);
        }
    }

    pub fn vide(&self) -> bool {
        self.retenues.is_empty()
    }

    pub fn deplacer(&mut self, sens: isize) {
        let n = self.retenues.len();
        if n > 0 {
            self.choix = (self.choix as isize + sens).rem_euclid(n as isize) as usize;
        }
    }

    pub fn choisie(&self) -> Option<&Entree> {
        self.entrees.get(*self.retenues.get(self.choix)?)
    }

    pub fn lignes(&self, colonnes: usize, rangs: usize) -> Vec<Line<'static>> {
        if self.vide() {
            return vec![Line::from(doux(format!("  {}", self.rien())))];
        }
        let visibles = VISIBLES.min(rangs.saturating_sub(1)).max(1);
        let haut = (self.choix + 1).saturating_sub(visibles);
        let vues: Vec<&Entree> = self.retenues[haut..]
            .iter()
            .take(visibles)
            .map(|i| &self.entrees[*i])
            .collect();
        let large = vues.iter().map(|e| largeur(&e.libelle)).max().unwrap_or(0);
        let large = large.min(colonnes * 3 / 5).max(8);
        let mut lignes: Vec<Line<'static>> = vues
            .iter()
            .enumerate()
            .map(|(i, e)| self.ligne(e, haut + i == self.choix, large, colonnes))
            .collect();
        let reste = self.retenues.len().saturating_sub(visibles);
        if reste > 0 {
            lignes.push(Line::from(doux(format!(
                "    et {}",
                pluriel(reste, "autre")
            ))));
        }
        lignes
    }

    fn ligne(&self, e: &Entree, choisie: bool, large: usize, colonnes: usize) -> Line<'static> {
        let libelle = match self.sujet {
            Sujet::Fichiers => tronquer_chemin(&e.libelle, large),
            _ => tronquer(&e.libelle, large),
        };
        let blanc = " ".repeat(large - largeur(&libelle) + 2);
        let (signe, libelle) = match choisie {
            true => (accent("  › "), Span::styled(libelle, style_accent())),
            false => (simple("    "), simple(libelle)),
        };
        couper_ligne(
            vec![signe, libelle, simple(blanc), doux(e.detail.clone())],
            colonnes,
        )
    }

    fn rien(&self) -> &'static str {
        match self.sujet {
            Sujet::Commandes => "Aucune commande de ce nom.",
            Sujet::Fichiers => "Aucun fichier de ce nom.",
            Sujet::Conversations => "Aucune conversation ne correspond.",
            Sujet::Modeles => "Aucun modèle ne correspond.",
            Sujet::Permissions => "Aucune permission de ce nom.",
        }
    }
}

/// Plus la note est basse, meilleure est la correspondance.
fn note(e: &Entree, cherche: &str) -> Option<usize> {
    if cherche.is_empty() {
        return Some(0);
    }
    let libelle = plat(&e.libelle);
    let nom = libelle.trim_start_matches('/');
    let fin = nom.rsplit('/').next().unwrap_or(nom);
    if nom.starts_with(cherche) || fin.starts_with(cherche) {
        return Some(nom.len());
    }
    let mots = plat(&e.mots);
    if mots.split(' ').any(|m| m.starts_with(cherche)) {
        return Some(1_000);
    }
    if nom.contains(cherche) {
        return Some(2_000 + nom.len());
    }
    if plat(&e.detail).contains(cherche) {
        return Some(4_000);
    }
    // Les lettres dans l'ordre : « ecmod » trouve « ecran/mod.rs ».
    let mut lettres = nom.chars();
    let suivies = cherche.chars().all(|c| lettres.any(|l| l == c));
    suivies.then_some(6_000 + nom.len())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn menu(sujet: Sujet, noms: &[&str], filtre: &str) -> Vec<String> {
        let entrees = noms.iter().map(|n| Entree::nouvelle(n, n, "")).collect();
        let m = Menu::nouveau(sujet, entrees, filtre);
        m.retenues
            .iter()
            .map(|i| m.entrees[*i].cle.clone())
            .collect()
    }

    #[test]
    fn le_debut_du_nom_passe_avant_le_reste() {
        assert_eq!(
            menu(
                Sujet::Fichiers,
                &["src/ecran/mod.rs", "mod.rs", "a/modele.rs"],
                "mod"
            ),
            ["mod.rs", "a/modele.rs", "src/ecran/mod.rs"]
        );
        assert_eq!(
            menu(Sujet::Fichiers, &["src/ecran/mod.rs"], "ecmod").len(),
            1
        );
        assert!(menu(Sujet::Fichiers, &["src/a.rs"], "zz").is_empty());
    }

    #[test]
    fn les_accents_et_les_autres_noms_ne_genent_pas() {
        let mut e = Entree::nouvelle("modele", "/modele", "Changer de modèle");
        e.mots = "model models".into();
        let m = |f: &str| Menu::nouveau(Sujet::Commandes, vec![e.clone()], f).vide();
        assert!(!m("mode") && !m("model") && !m("modèle") && !m("changer"));
        assert!(m("quitter"));
    }

    #[test]
    fn la_liste_defile_et_boucle() {
        let entrees = (0..12)
            .map(|i| Entree::nouvelle("", &format!("e{i}"), ""))
            .collect();
        let mut m = Menu::nouveau(Sujet::Modeles, entrees, "");
        let textes =
            |m: &Menu| -> Vec<String> { m.lignes(40, 6).iter().map(|l| l.to_string()).collect() };
        assert_eq!(textes(&m)[0].trim_end(), "  › e0");
        assert_eq!(textes(&m).len(), 6);
        m.deplacer(-1);
        assert!(textes(&m).iter().any(|l| l.trim_end() == "  › e11"));
    }
}
