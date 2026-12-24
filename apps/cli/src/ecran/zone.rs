//! L'écran ordinaire du terminal, tenu rang par rang.
//!
//! La conversation part du haut, le cadre de saisie occupe toujours les
//! derniers rangs. Ce qui ne tient plus au-dessus sort par le haut, dans
//! l'historique ordinaire du terminal, où la molette et la copie marchent.
//!
//! Quand le bas grandit un moment (liste, question, activité), il recouvre la
//! fin de la conversation sans la pousser dehors : elle réapparaît dès qu'il
//! rétrécit, et rien ne figure deux fois dans l'historique.
//!
//! Contre le scintillement : n'écrire que les rangs qui ont changé, ne jamais
//! toucher la dernière colonne (le terminal passerait seul à la ligne), et
//! remplacer un rang avant d'effacer sa fin plutôt que d'effacer d'abord.

use super::texte::{couper_ligne, envelopper};
use crossterm::queue;
use crossterm::style::{Attribute, Print, SetAttribute, SetForegroundColor};
use ratatui::style::{Color, Modifier, Style};
use ratatui::text::{Line, Span};
use std::io::{self, Write};

const DEBUT_IMAGE: &str = "\u{1b}[?2026h\u{1b}[?25l";
const FIN_IMAGE: &str = "\u{1b}[?2026l";
const VIDER_L_ECRAN: &str = "\u{1b}[H\u{1b}[J";
const EFFACER_SUITE: &str = "\u{1b}[J";
const EFFACER_FIN_DE_LIGNE: &str = "\u{1b}[K";
/// Descendre d'un rang, et faire défiler depuis le dernier. Pas un « \n » : la
/// sortie standard couperait l'image là, et l'on verrait un instant le bas
/// sans sa ligne d'état.
const DEFILER: &str = "\u{1b}D";
const MONTRER_LE_CURSEUR: &str = "\u{1b}[?25h";

/// Les rangs que le bas occupe toujours : un vide, le cadre, l'état.
const SOCLE: usize = 5;
/// Lignes sorties dont on se souvient, pour remplir un écran agrandi.
const MEMOIRE: usize = 500;

/// Où le curseur de saisie se pose dans le bas (rang, colonne).
pub type Curseur = Option<(usize, usize)>;

/// Ce qu'il faut montrer sous la conversation déjà écrite.
#[derive(Default)]
pub struct Image {
    /// Ce qui s'écrit en ce moment, à la suite de la conversation.
    pub direct: Vec<Line<'static>>,
    /// Ce qui tient au bas de la fenêtre.
    pub bas: Vec<Line<'static>>,
    pub curseur: Curseur,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Taille {
    pub colonnes: usize,
    pub rangs: usize,
}

impl Taille {
    /// La largeur utile : la dernière colonne reste vide.
    fn place(self) -> usize {
        self.colonnes.saturating_sub(1).max(1)
    }

    /// Rangs qu'une ligne prend quand le terminal la replie à cette largeur.
    fn plis(self, l: &Line<'_>) -> usize {
        l.width().div_ceil(self.colonnes.max(1)).max(1)
    }
}

pub struct Zone {
    taille: Taille,
    /// Ce que montre chaque rang de la fenêtre.
    ecran: Vec<Line<'static>>,
    /// Les dernières lignes de la conversation.
    histoire: Vec<Line<'static>>,
    /// Combien de `histoire` sont déjà sorties par le haut.
    sorties: usize,
    /// La fin de la conversation est en partie recouverte.
    recouverte: bool,
    /// Où le curseur du terminal a été laissé, et s'il se voit.
    rang: usize,
    colonne: usize,
    visible: bool,
}

impl Zone {
    /// Une fenêtre déjà vide.
    pub fn vide(taille: Taille) -> Self {
        Self {
            taille,
            ecran: vec![Line::default(); taille.rangs],
            histoire: Vec::new(),
            sorties: 0,
            recouverte: false,
            rang: 0,
            colonne: 0,
            visible: false,
        }
    }

    /// Prendre la fenêtre entière : les `occupes` premiers rangs, ce que la
    /// personne avait à l'écran avant, passent dans l'historique.
    pub fn ouvrir(sortie: &mut impl Write, taille: Taille, occupes: usize) -> io::Result<Self> {
        let mut image = Vec::new();
        faire_sortir(&mut image, taille, occupes)?;
        image.extend_from_slice(VIDER_L_ECRAN.as_bytes());
        sortie.write_all(&image)?;
        Ok(Self::vide(taille))
    }

    pub fn taille(&self) -> Taille {
        self.taille
    }

    /// Ajouter `histoire` à la conversation et montrer `image` dessous.
    /// N'écrit rien si rien n'a changé.
    pub fn peindre(
        &mut self,
        sortie: &mut impl Write,
        histoire: Vec<Line<'static>>,
        image: Image,
    ) -> io::Result<()> {
        self.histoire.extend(histoire);
        let place = self.taille.place();
        let couper = |l: Line<'static>| couper_ligne(l.spans, place);
        let mut suite = self.faire_de_la_place();
        let mut corps = self.lignes_presentes();
        corps.extend(image.direct.into_iter().map(couper));
        let bas: Vec<Line<'static>> = image.bas.into_iter().map(couper).collect();
        let debut_du_bas = self.taille.rangs.saturating_sub(bas.len());
        self.recouverte = corps.len() > debut_du_bas;
        suite.extend(disposer(corps, bas, self.taille.rangs));
        let curseur = image.curseur.map(|(r, c)| (r + debut_du_bas, c));
        self.montrer(sortie, suite, curseur)
    }

    /// Les lignes qui n'ont plus leur place même quand le bas est au plus
    /// petit : elles sortent pour de bon.
    fn faire_de_la_place(&mut self) -> Vec<Line<'static>> {
        let place = self.taille.place();
        let mut hauteur = self.hauteur(self.sorties);
        let mut sortantes = Vec::new();
        while hauteur > self.limite() {
            let plis = plier(&self.histoire[self.sorties], place);
            hauteur -= plis.len();
            self.sorties += 1;
            sortantes.extend(plis);
        }
        let trop = self.sorties.saturating_sub(MEMOIRE);
        self.histoire.drain(..trop);
        self.sorties -= trop;
        sortantes
    }

    fn limite(&self) -> usize {
        self.taille.rangs.saturating_sub(SOCLE).max(1)
    }

    /// Les rangs que prend la conversation depuis la ligne `debut`.
    fn hauteur(&self, debut: usize) -> usize {
        let place = self.taille.place();
        self.histoire[debut..]
            .iter()
            .map(|l| plier(l, place).len())
            .sum()
    }

    fn lignes_presentes(&self) -> Vec<Line<'static>> {
        let place = self.taille.place();
        self.histoire[self.sorties..]
            .iter()
            .flat_map(|l| plier(l, place))
            .collect()
    }

    /// Écrire `suite` depuis le haut : ce qui dépasse la fenêtre fait sortir
    /// d'autant les premières lignes, et les derniers rangs restent.
    fn montrer(
        &mut self,
        sortie: &mut impl Write,
        suite: Vec<Line<'static>>,
        curseur: Curseur,
    ) -> io::Result<()> {
        let rangs = self.taille.rangs;
        let mut image: Vec<u8> = Vec::with_capacity(1024);
        image.extend_from_slice(DEBUT_IMAGE.as_bytes());
        for (i, l) in suite.iter().enumerate() {
            if i >= rangs {
                write!(image, "\u{1b}[{rangs};1H{DEFILER}")?;
            } else if self.ecran.get(i) == Some(l) {
                continue;
            } else {
                write!(image, "\u{1b}[{};1H", i + 1)?;
            }
            ecrire_ligne(&mut image, l)?;
        }
        let (rang, colonne) = curseur.unwrap_or((rangs.saturating_sub(1), 0));
        let ou = (rang, colonne, curseur.is_some());
        if image.len() == DEBUT_IMAGE.len() && ou == (self.rang, self.colonne, self.visible) {
            return Ok(());
        }
        (self.rang, self.colonne, self.visible) = ou;
        self.ecran = suite;
        self.ecran.drain(..self.ecran.len().saturating_sub(rangs));
        write!(image, "\u{1b}[{};{}H", rang + 1, colonne + 1)?;
        if self.visible {
            image.extend_from_slice(MONTRER_LE_CURSEUR.as_bytes());
        }
        image.extend_from_slice(FIN_IMAGE.as_bytes());
        sortie.write_all(&image)?;
        sortie.flush()
    }

    /// La fenêtre a changé de taille. Le terminal a replié les lignes et fait
    /// sortir ou revenir des rangs par le haut : le rang du curseur, `observe`
    /// quand le terminal le dit, en donne le compte.
    pub fn retailler(
        &mut self,
        sortie: &mut impl Write,
        taille: Taille,
        observe: Option<usize>,
    ) -> io::Result<()> {
        let avant: usize = self
            .ecran
            .iter()
            .take(self.rang)
            .map(|l| taille.plis(l))
            .sum();
        let avant = avant + self.colonne / taille.colonnes.max(1);
        let rang = observe.unwrap_or_else(|| avant.min(taille.rangs.saturating_sub(1)));
        let mut image = Vec::new();
        if rang < avant && !self.recouverte {
            self.compter_les_sorties(taille, avant - rang);
        } else if rang > avant {
            let etrangers = self.compter_les_retours(taille, rang - avant);
            faire_sortir(&mut image, taille, etrangers)?;
        }
        self.taille = taille;
        self.ecran = vec![Line::default(); taille.rangs];
        image.extend_from_slice(VIDER_L_ECRAN.as_bytes());
        sortie.write_all(&image)
    }

    /// Des rangs sont sortis : les lignes entières qu'ils portaient avec eux.
    fn compter_les_sorties(&mut self, taille: Taille, mut rangs: usize) {
        while let Some(l) = self.histoire.get(self.sorties) {
            let plis = self.rangs_de(l, taille);
            if plis > rangs {
                return;
            }
            rangs -= plis;
            self.sorties += 1;
        }
    }

    /// Des rangs sont revenus : rend ceux qui n'étaient pas à nous.
    fn compter_les_retours(&mut self, taille: Taille, mut rangs: usize) -> usize {
        while rangs > 0 && self.sorties > 0 {
            self.sorties -= 1;
            rangs = rangs.saturating_sub(self.rangs_de(&self.histoire[self.sorties], taille));
        }
        rangs
    }

    /// Ce que prend à la nouvelle taille une ligne écrite à l'ancienne.
    fn rangs_de(&self, l: &Line<'static>, taille: Taille) -> usize {
        plier(l, self.taille.place())
            .iter()
            .map(|l| taille.plis(l))
            .sum()
    }

    /// Remplir l'espace vide avec la fin de ce qui était sorti.
    pub fn remplir(&mut self) {
        while self.sorties > 0 && self.hauteur(self.sorties - 1) <= self.limite() {
            self.sorties -= 1;
        }
    }

    /// Ne plus se fier à ce que montre l'écran : tout sera réécrit.
    pub fn redessiner(&mut self, sortie: &mut impl Write) -> io::Result<()> {
        self.ecran = vec![Line::default(); self.taille.rangs];
        sortie.write_all(VIDER_L_ECRAN.as_bytes())
    }

    /// Repartir d'un écran vide ; la conversation passe dans l'historique.
    pub fn tourner_la_page(&mut self, sortie: &mut impl Write) -> io::Result<()> {
        let mut suite = self.lignes_presentes();
        suite.extend(vec![Line::default(); self.taille.rangs]);
        self.montrer(sortie, suite, None)?;
        self.histoire.clear();
        self.sorties = 0;
        Ok(())
    }

    /// Rendre la fenêtre : la conversation reste, l'invite suivra sa fin.
    pub fn rendre(&mut self, sortie: &mut impl Write) -> io::Result<()> {
        let mut suite = self.faire_de_la_place();
        let corps = self.lignes_presentes();
        let fin = corps.len().min(self.taille.rangs.saturating_sub(1));
        suite.extend(disposer(corps, Vec::new(), self.taille.rangs));
        self.montrer(sortie, suite, Some((fin, 0)))?;
        sortie.write_all(EFFACER_SUITE.as_bytes())?;
        sortie.flush()
    }
}

/// `corps` en haut, `bas` sur les derniers rangs, du vide entre les deux. À
/// l'étroit, le corps perd son début.
fn disposer(
    mut corps: Vec<Line<'static>>,
    bas: Vec<Line<'static>>,
    rangs: usize,
) -> Vec<Line<'static>> {
    let libre = rangs.saturating_sub(bas.len());
    let mut ecran = corps.split_off(corps.len().saturating_sub(libre));
    ecran.resize(libre, Line::default());
    ecran.extend(bas);
    ecran.truncate(rangs);
    ecran
}

/// Une ligne écrite pour une fenêtre plus large se replie sous sa marge, sans
/// rien perdre.
fn plier(l: &Line<'static>, place: usize) -> Vec<Line<'static>> {
    if l.width() <= place {
        return vec![l.clone()];
    }
    let texte = l.to_string();
    let marge = texte.len() - texte.trim_start_matches(' ').len();
    let marge = Span::raw(" ".repeat(marge.min(place / 2)));
    envelopper(&l.spans, place, Vec::new(), &[marge])
}

/// Pousser dans l'historique les `rangs` premiers rangs de la fenêtre.
fn faire_sortir(image: &mut Vec<u8>, taille: Taille, rangs: usize) -> io::Result<()> {
    if rangs > 0 {
        write!(image, "\u{1b}[{};1H{EFFACER_SUITE}", rangs + 1)?;
        write!(image, "\u{1b}[{};1H", taille.rangs)?;
        image.extend_from_slice(DEFILER.repeat(rangs).as_bytes());
    }
    Ok(())
}

/// Une ligne et ses couleurs, puis le reste du rang effacé.
fn ecrire_ligne(image: &mut Vec<u8>, ligne: &Line<'static>) -> io::Result<()> {
    let mut courant = Style::default();
    for s in &ligne.spans {
        if s.style != courant {
            appliquer(image, s.style)?;
            courant = s.style;
        }
        queue!(image, Print(&s.content))?;
    }
    if courant != Style::default() {
        appliquer(image, Style::default())?;
    }
    image.extend_from_slice(EFFACER_FIN_DE_LIGNE.as_bytes());
    Ok(())
}

fn appliquer(image: &mut Vec<u8>, style: Style) -> io::Result<()> {
    queue!(image, SetAttribute(Attribute::Reset))?;
    for (signe, attribut) in [
        (Modifier::BOLD, Attribute::Bold),
        (Modifier::ITALIC, Attribute::Italic),
        (Modifier::UNDERLINED, Attribute::Underlined),
        (Modifier::REVERSED, Attribute::Reverse),
        (Modifier::CROSSED_OUT, Attribute::CrossedOut),
    ] {
        if style.add_modifier.contains(signe) {
            queue!(image, SetAttribute(attribut))?;
        }
    }
    if let Some(couleur) = style.fg.filter(|c| *c != Color::Reset) {
        queue!(image, SetForegroundColor(couleur.into()))?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::ecran::essai::Fenetre;

    /// Le cadre de saisie au plus petit : cinq rangs.
    const CADRE: [&str; 5] = ["", "───", "› ", "───", "état"];

    fn lignes(t: &[&str]) -> Vec<Line<'static>> {
        t.iter().map(|l| Line::from(l.to_string())).collect()
    }

    fn numeros(de: usize, a: usize) -> Vec<Line<'static>> {
        (de..=a).map(|i| Line::from(format!("ligne {i}"))).collect()
    }

    struct Essai {
        zone: Zone,
        fenetre: Fenetre,
    }

    impl Essai {
        fn nouveau(colonnes: usize, rangs: usize) -> Self {
            Self {
                zone: Zone::vide(Taille { colonnes, rangs }),
                fenetre: Fenetre::nouvelle(colonnes, rangs),
            }
        }

        fn peindre(
            &mut self,
            histoire: Vec<Line<'static>>,
            direct: &[&str],
            bas: &[&str],
        ) -> usize {
            let mut octets = Vec::new();
            let image = Image {
                direct: lignes(direct),
                bas: lignes(bas),
                curseur: Some((2, 2)),
            };
            self.zone
                .peindre(&mut octets, histoire, image)
                .expect("écriture en mémoire");
            self.fenetre.ecrire(&octets);
            octets.len()
        }

        fn retailler(&mut self, colonnes: usize, rangs: usize) {
            let mut octets = Vec::new();
            let observe = self.fenetre.retailler(colonnes, rangs);
            self.zone
                .retailler(&mut octets, Taille { colonnes, rangs }, Some(observe))
                .expect("écriture en mémoire");
            self.fenetre.ecrire(&octets);
        }

        fn montre(&self) -> Vec<String> {
            self.fenetre.montre()
        }

        /// Le bas est sur les derniers rangs, le curseur dans la saisie.
        fn verifier_le_bas(&self, bas: &[&str]) {
            let montre = self.montre();
            let debut = montre.len() - bas.len();
            let bas: Vec<&str> = bas.iter().map(|l| l.trim_end()).collect();
            assert_eq!(montre[debut..], bas);
            assert_eq!(self.fenetre.curseur(), (debut + 2, 2));
        }
    }

    #[test]
    fn le_bas_est_au_bas_des_le_debut_et_a_toute_taille() {
        for (colonnes, rangs) in [(80, 24), (120, 35), (200, 50)] {
            let mut e = Essai::nouveau(colonnes, rangs);
            e.peindre(lignes(&["bonjour"]), &["je réponds"], &CADRE);
            assert_eq!(e.montre()[..3], ["bonjour", "je réponds", ""]);
            e.verifier_le_bas(&CADRE);
            assert!(e.fenetre.sorti().is_empty());
        }
    }

    #[test]
    fn la_conversation_defile_au_dessus_sans_rien_perdre() {
        let mut e = Essai::nouveau(40, 12);
        for i in 1..=30 {
            e.peindre(numeros(i, i), &[], &CADRE);
            e.verifier_le_bas(&CADRE);
        }
        assert_eq!(e.montre()[0], "ligne 24");
        assert_eq!(e.montre()[6], "ligne 30");
        assert_eq!(e.fenetre.sorti(), textes(&numeros(1, 23)));
    }

    #[test]
    fn une_image_part_d_un_seul_bloc() {
        let mut e = Essai::nouveau(40, 12);
        let mut octets = Vec::new();
        e.zone
            .peindre(&mut octets, numeros(1, 60), Image::default())
            .expect("écriture en mémoire");
        assert!(!octets.contains(&b'\n'));
    }

    #[test]
    fn une_longue_reprise_arrive_entiere_dans_l_historique() {
        let mut e = Essai::nouveau(40, 12);
        e.peindre(numeros(1, 900), &[], &CADRE);
        assert_eq!(e.fenetre.sorti(), textes(&numeros(1, 893)));
        assert_eq!(e.montre()[6], "ligne 900");
        e.verifier_le_bas(&CADRE);
    }

    #[test]
    fn un_panneau_recouvre_puis_rend_la_conversation() {
        let mut e = Essai::nouveau(40, 12);
        e.peindre(numeros(1, 10), &[], &CADRE);
        let avant = e.montre();
        let panneau = ["", "───", "› ", "───", "a", "b", "c", "d"];
        e.peindre(Vec::new(), &[], &panneau);
        e.verifier_le_bas(&panneau);
        assert_eq!(e.montre()[3], "ligne 10");
        e.peindre(Vec::new(), &[], &CADRE);
        assert_eq!(e.montre(), avant);
        assert_eq!(e.fenetre.sorti(), textes(&numeros(1, 3)));
    }

    #[test]
    fn la_fenetre_change_de_taille_et_le_bas_y_reste() {
        let mut e = Essai::nouveau(40, 20);
        e.peindre(numeros(1, 30), &[], &CADRE);
        for (colonnes, rangs) in [(40, 14), (30, 10), (60, 25), (40, 20)] {
            e.retailler(colonnes, rangs);
            e.zone.remplir();
            e.peindre(Vec::new(), &[], &CADRE);
            e.verifier_le_bas(&CADRE);
            assert_eq!(e.montre()[rangs - 6], "ligne 30");
            assert_eq!(e.montre()[0], format!("ligne {}", 36 - rangs));
        }
    }

    #[test]
    fn reduire_puis_agrandir_une_conversation_courte_la_garde_a_l_ecran() {
        let mut e = Essai::nouveau(40, 30);
        e.peindre(numeros(1, 6), &[], &CADRE);
        e.retailler(40, 12);
        e.zone.remplir();
        e.peindre(Vec::new(), &[], &CADRE);
        assert_eq!(
            e.montre()[..7],
            textes(&numeros(1, 6))
                .into_iter()
                .chain([String::new()])
                .collect::<Vec<_>>()
        );
        e.verifier_le_bas(&CADRE);
    }

    #[test]
    fn une_fenetre_plus_etroite_replie_sans_couper() {
        let mut e = Essai::nouveau(40, 12);
        e.peindre(
            lignes(&["  un deux trois quatre cinq six sept"]),
            &[],
            &CADRE,
        );
        e.retailler(20, 12);
        e.peindre(Vec::new(), &[], &CADRE);
        assert_eq!(e.montre()[..2], ["  un deux trois", "  quatre cinq six"]);
        e.verifier_le_bas(&CADRE);
    }

    #[test]
    fn n_ecrire_que_ce_qui_change() {
        let mut e = Essai::nouveau(40, 12);
        e.peindre(lignes(&["un"]), &["10 %"], &CADRE);
        assert_eq!(e.peindre(Vec::new(), &["10 %"], &CADRE), 0);
        assert!(e.peindre(Vec::new(), &["20 %"], &CADRE) < 60);
        assert_eq!(e.montre()[1], "20 %");
    }

    #[test]
    fn quitter_laisse_l_invite_sous_la_conversation() {
        let mut e = Essai::nouveau(40, 12);
        e.peindre(lignes(&["un", "deux"]), &["en cours"], &CADRE);
        let mut octets = Vec::new();
        e.zone.rendre(&mut octets).expect("écriture en mémoire");
        e.fenetre.ecrire(&octets);
        assert_eq!(e.montre()[..3], ["un", "deux", ""]);
        assert!(e.montre()[2..].iter().all(String::is_empty));
        assert_eq!(e.fenetre.curseur(), (2, 0));
    }

    #[test]
    fn tourner_la_page_garde_la_conversation_dans_l_historique() {
        let mut e = Essai::nouveau(40, 12);
        e.peindre(lignes(&["un", "deux"]), &[], &CADRE);
        let mut octets = Vec::new();
        e.zone
            .tourner_la_page(&mut octets)
            .expect("écriture en mémoire");
        e.fenetre.ecrire(&octets);
        e.peindre(lignes(&["trois"]), &[], &CADRE);
        assert_eq!(e.fenetre.sorti(), ["un", "deux"]);
        assert_eq!(e.montre()[..2], ["trois", ""]);
        e.verifier_le_bas(&CADRE);
    }

    #[test]
    fn ce_qui_etait_a_l_ecran_avant_passe_dans_l_historique() {
        let mut fenetre = Fenetre::nouvelle(40, 10);
        fenetre.ecrire(b"PS> dir\r\nfichier\r\nPS> locaryn\r\n");
        let mut octets = Vec::new();
        let taille = Taille {
            colonnes: 40,
            rangs: 10,
        };
        Zone::ouvrir(&mut octets, taille, fenetre.curseur().0).expect("écriture en mémoire");
        fenetre.ecrire(&octets);
        assert_eq!(fenetre.sorti(), ["PS> dir", "fichier", "PS> locaryn"]);
        assert!(fenetre.montre().iter().all(String::is_empty));
    }

    #[test]
    fn une_ligne_trop_longue_n_atteint_jamais_la_derniere_colonne() {
        let mut e = Essai::nouveau(10, 8);
        e.peindre(Vec::new(), &["0123456789"], &CADRE);
        assert_eq!(e.montre()[0], "01234567…");
    }

    fn textes(l: &[Line<'static>]) -> Vec<String> {
        l.iter().map(|l| l.to_string()).collect()
    }
}
