//! Du clavier aux gestes : ce que chaque touche demande, et la différence
//! entre taper Entrée et coller un texte qui en contient.

use crossterm::event::{KeyCode, KeyEvent, KeyEventKind, KeyModifiers};
use std::time::{Duration, Instant};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Geste {
    Lettre(char),
    Valider,
    NouvelleLigne,
    EffacerAvant,
    EffacerApres,
    EffacerMot,
    EffacerDebut,
    EffacerFin,
    Gauche,
    Droite,
    MotGauche,
    MotDroite,
    Debut,
    Fin,
    Haut,
    Bas,
    PageHaut,
    PageBas,
    Completer,
    /// Changer de permission.
    Permission,
    /// Échap : revenir en arrière, arrêter.
    Echap,
    /// Ctrl+C : arrêter, effacer, puis quitter.
    Interrompre,
    /// Ctrl+D : quitter quand la saisie est vide.
    FinDeSaisie,
    Details,
    EnCours,
    Redessiner,
}

/// Le geste d'une touche. `None` : une touche relâchée, ou sans effet ici.
pub fn lire(touche: KeyEvent) -> Option<Geste> {
    if touche.kind == KeyEventKind::Release {
        return None;
    }
    let ctrl = touche.modifiers.contains(KeyModifiers::CONTROL);
    let alt = touche.modifiers.contains(KeyModifiers::ALT);
    let maj = touche.modifiers.contains(KeyModifiers::SHIFT);
    Some(match touche.code {
        // Certains terminaux envoient Ctrl+J pour un saut de ligne.
        KeyCode::Char('j') if ctrl && !alt => Geste::NouvelleLigne,
        KeyCode::Char(c) if ctrl && !alt => return controle(c),
        KeyCode::Char('b') if alt && !ctrl => Geste::MotGauche,
        KeyCode::Char('f') if alt && !ctrl => Geste::MotDroite,
        // AltGr arrive comme Ctrl+Alt sous Windows : « @ », « # », « { ».
        KeyCode::Char(c) => Geste::Lettre(c),
        KeyCode::Enter if alt || maj || ctrl => Geste::NouvelleLigne,
        KeyCode::Enter => Geste::Valider,
        KeyCode::Backspace if ctrl || alt => Geste::EffacerMot,
        KeyCode::Backspace => Geste::EffacerAvant,
        KeyCode::Delete => Geste::EffacerApres,
        KeyCode::Left if ctrl || alt => Geste::MotGauche,
        KeyCode::Right if ctrl || alt => Geste::MotDroite,
        KeyCode::Left => Geste::Gauche,
        KeyCode::Right => Geste::Droite,
        KeyCode::Home => Geste::Debut,
        KeyCode::End => Geste::Fin,
        KeyCode::Up => Geste::Haut,
        KeyCode::Down => Geste::Bas,
        KeyCode::PageUp => Geste::PageHaut,
        KeyCode::PageDown => Geste::PageBas,
        KeyCode::BackTab => Geste::Permission,
        KeyCode::Tab if maj => Geste::Permission,
        KeyCode::Tab => Geste::Completer,
        KeyCode::Esc => Geste::Echap,
        _ => return None,
    })
}

fn controle(c: char) -> Option<Geste> {
    Some(match c.to_ascii_lowercase() {
        'c' => Geste::Interrompre,
        'd' => Geste::FinDeSaisie,
        'a' => Geste::Debut,
        'e' => Geste::Fin,
        'b' => Geste::Gauche,
        'f' => Geste::Droite,
        'p' => Geste::Haut,
        'n' => Geste::Bas,
        'h' => Geste::EffacerAvant,
        'w' => Geste::EffacerMot,
        'u' => Geste::EffacerDebut,
        'k' => Geste::EffacerFin,
        'l' => Geste::Redessiner,
        'o' => Geste::Details,
        't' => Geste::EnCours,
        _ => return None,
    })
}

/// Deux touches plus rapprochées viennent d'un collage : personne ne tape si
/// vite. C'est aussi le temps qu'attend un Entrée avant d'envoyer.
const SILENCE: Duration = Duration::from_millis(25);

/// Distinguer un collage de la frappe.
///
/// La console de Windows ne marque pas les collages : ils arrivent touche par
/// touche, et chaque fin de ligne serait un envoi. Un Entrée attend donc un
/// court instant : si d'autres touches suivent, c'était une ligne d'un texte
/// collé. À la fin d'un collage de plusieurs lignes, il reste dans la saisie ;
/// après une seule ligne, il envoie, comme dans tout terminal.
#[derive(Debug, Default)]
pub struct Rafale {
    derniere: Option<Instant>,
    /// La rafale en cours a déjà passé une ligne : c'est un collage.
    lignes: bool,
    /// Un Entrée dont on ne sait pas encore s'il envoie.
    attente: bool,
    /// La dernière touche en suivait une autre de tout près.
    pub en_cours: bool,
}

/// Ce qu'une touche dit de la rafale en cours.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Arrivee {
    /// La touche ouvre une nouvelle rafale.
    pub nouvelle: bool,
    /// L'Entrée en attente était une fin de ligne collée, à insérer avant.
    pub ligne_collee: bool,
}

/// Ce que le silence tranche.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Verdict {
    Envoyer,
    /// Le collage finissait par un passage à la ligne.
    DerniereLigne,
    /// Le collage est fini.
    FinDeCollage,
}

impl Rafale {
    pub fn touche(&mut self, maintenant: Instant) -> Arrivee {
        let suit = self
            .derniere
            .is_some_and(|d| maintenant.duration_since(d) < SILENCE);
        let ligne_collee = std::mem::take(&mut self.attente);
        self.lignes = (self.lignes && suit) || ligne_collee;
        self.derniere = Some(maintenant);
        self.en_cours = suit;
        Arrivee {
            nouvelle: !suit,
            ligne_collee,
        }
    }

    /// Un Entrée vient d'arriver (après [`Self::touche`]).
    pub fn entree(&mut self) {
        self.attente = true;
    }

    /// Quand le silence tranchera, s'il y a quelque chose à trancher.
    pub fn echeance(&self) -> Option<Instant> {
        self.derniere
            .filter(|_| self.attente || self.lignes)
            .map(|d| d + SILENCE)
    }

    pub fn trancher(&mut self, maintenant: Instant) -> Option<Verdict> {
        self.echeance().filter(|e| maintenant >= *e)?;
        let attendait = std::mem::take(&mut self.attente);
        let collage = std::mem::take(&mut self.lignes);
        Some(match (attendait, collage) {
            (true, false) => Verdict::Envoyer,
            (true, true) => Verdict::DerniereLigne,
            (false, _) => Verdict::FinDeCollage,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn touche(code: KeyCode, modifiers: KeyModifiers) -> Option<Geste> {
        lire(KeyEvent::new(code, modifiers))
    }

    #[test]
    fn entree_envoie_et_ses_variantes_passent_a_la_ligne() {
        assert_eq!(
            touche(KeyCode::Enter, KeyModifiers::NONE),
            Some(Geste::Valider)
        );
        for m in [
            KeyModifiers::ALT,
            KeyModifiers::SHIFT,
            KeyModifiers::CONTROL,
        ] {
            assert_eq!(touche(KeyCode::Enter, m), Some(Geste::NouvelleLigne));
        }
        assert_eq!(
            touche(KeyCode::Char('j'), KeyModifiers::CONTROL),
            Some(Geste::NouvelleLigne)
        );
    }

    #[test]
    fn altgr_ecrit_son_caractere() {
        let altgr = KeyModifiers::CONTROL | KeyModifiers::ALT;
        assert_eq!(touche(KeyCode::Char('@'), altgr), Some(Geste::Lettre('@')));
        assert_eq!(
            touche(KeyCode::Char('é'), KeyModifiers::NONE),
            Some(Geste::Lettre('é'))
        );
    }

    #[test]
    fn une_touche_relachee_ne_compte_pas() {
        let mut t = KeyEvent::new(KeyCode::Char('a'), KeyModifiers::NONE);
        t.kind = KeyEventKind::Release;
        assert_eq!(lire(t), None);
    }

    #[test]
    fn les_raccourcis_de_controle() {
        for (c, g) in [
            ('c', Geste::Interrompre),
            ('o', Geste::Details),
            ('t', Geste::EnCours),
            ('w', Geste::EffacerMot),
        ] {
            assert_eq!(touche(KeyCode::Char(c), KeyModifiers::CONTROL), Some(g));
        }
        assert_eq!(touche(KeyCode::Char('y'), KeyModifiers::CONTROL), None);
    }

    fn ms(t0: Instant, n: u64) -> Instant {
        t0 + Duration::from_millis(n)
    }

    #[test]
    fn un_entree_tape_envoie() {
        let (mut r, t0) = (Rafale::default(), Instant::now());
        r.touche(t0);
        r.touche(ms(t0, 200));
        r.entree();
        assert_eq!(r.trancher(ms(t0, 210)), None);
        assert_eq!(r.trancher(ms(t0, 230)), Some(Verdict::Envoyer));
        assert_eq!(r.echeance(), None);
    }

    #[test]
    fn les_lignes_d_un_collage_n_envoient_jamais() {
        let (mut r, t0) = (Rafale::default(), Instant::now());
        assert!(r.touche(t0).nouvelle);
        assert!(!r.en_cours);
        r.touche(ms(t0, 1));
        assert!(r.en_cours);
        r.entree();
        assert!(r.touche(ms(t0, 2)).ligne_collee);
        r.touche(ms(t0, 3));
        r.entree();
        assert_eq!(r.trancher(ms(t0, 40)), Some(Verdict::DerniereLigne));
        // Plus tard, un vrai Entrée envoie.
        r.touche(ms(t0, 900));
        r.entree();
        assert_eq!(r.trancher(ms(t0, 930)), Some(Verdict::Envoyer));
    }

    #[test]
    fn un_collage_sans_retour_final_se_termine_seul() {
        let (mut r, t0) = (Rafale::default(), Instant::now());
        r.touche(t0);
        r.entree();
        r.touche(ms(t0, 1));
        assert_eq!(r.trancher(ms(t0, 40)), Some(Verdict::FinDeCollage));
        assert_eq!(r.echeance(), None);
    }

    #[test]
    fn une_seule_ligne_collee_avec_son_entree_envoie() {
        let (mut r, t0) = (Rafale::default(), Instant::now());
        for i in 0..5 {
            r.touche(ms(t0, i));
        }
        r.entree();
        assert_eq!(r.trancher(ms(t0, 40)), Some(Verdict::Envoyer));
    }
}
