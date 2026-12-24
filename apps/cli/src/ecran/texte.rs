//! Mettre du texte à la largeur du terminal : couper entre les mots, compter
//! les colonnes (et non les caractères), dire une durée ou une date.

use ratatui::style::Style;
use ratatui::text::{Line, Span};
use std::time::Duration;
use unicode_segmentation::UnicodeSegmentation;
use unicode_width::UnicodeWidthStr;

pub fn largeur(t: &str) -> usize {
    UnicodeWidthStr::width(t)
}

/// Le début de `t` qui tient dans `max` colonnes, sans couper un caractère.
fn debut(t: &str, max: usize) -> &str {
    let mut colonnes = 0;
    for (i, g) in t.grapheme_indices(true) {
        colonnes += largeur(g);
        if colonnes > max {
            return &t[..i];
        }
    }
    t
}

/// `t` sur `max` colonnes au plus, terminé par « … » s'il a fallu couper.
pub fn tronquer(t: &str, max: usize) -> String {
    if largeur(t) <= max {
        return t.to_string();
    }
    match max {
        0 => String::new(),
        _ => format!("{}…", debut(t, max - 1).trim_end()),
    }
}

/// Un chemin trop long perd son début : c'est la fin qui le distingue.
pub fn tronquer_chemin(t: &str, max: usize) -> String {
    if largeur(t) <= max || max < 2 {
        return tronquer(t, max);
    }
    let mut colonnes = 0;
    let mut depart = t.len();
    for (i, g) in t.grapheme_indices(true).rev() {
        colonnes += largeur(g);
        if colonnes > max - 1 {
            break;
        }
        depart = i;
    }
    format!("…{}", &t[depart..])
}

/// Un morceau de ligne en construction.
struct Enveloppe<'a> {
    largeur: usize,
    suite: &'a [Span<'static>],
    lignes: Vec<Line<'static>>,
    ligne: Vec<Span<'static>>,
    colonnes: usize,
    /// Colonnes prises par le retrait de la ligne en cours.
    retrait: usize,
}

impl Enveloppe<'_> {
    fn poser(&mut self, texte: &str, style: Style) {
        self.colonnes += largeur(texte);
        match self.ligne.last_mut().filter(|s| s.style == style) {
            Some(dernier) => dernier.content.to_mut().push_str(texte),
            None => self.ligne.push(Span::styled(texte.to_string(), style)),
        }
    }

    fn a_la_ligne(&mut self) {
        let mut finie = std::mem::replace(&mut self.ligne, self.suite.to_vec());
        if let Some(dernier) = finie.last_mut() {
            let propre = dernier.content.trim_end().to_string();
            dernier.content = propre.into();
        }
        self.lignes.push(Line::from(finie));
        self.retrait = largeur_de(self.suite);
        self.colonnes = self.retrait;
    }

    /// Un mot entier, coupé seulement s'il dépasse à lui seul la ligne.
    fn mot(&mut self, mot: &str, style: Style) {
        let mut reste = mot;
        if self.colonnes + largeur(reste) > self.largeur && self.colonnes > self.retrait {
            self.a_la_ligne();
        }
        while self.colonnes + largeur(reste) > self.largeur {
            let place = self.largeur.saturating_sub(self.colonnes).max(1);
            let tete = match debut(reste, place) {
                "" => reste.graphemes(true).next().unwrap_or(reste),
                tete => tete,
            };
            self.poser(tete, style);
            reste = &reste[tete.len()..];
            if reste.is_empty() {
                return;
            }
            self.a_la_ligne();
        }
        self.poser(reste, style);
    }

    fn espace(&mut self, espace: &str, style: Style) {
        if self.colonnes + largeur(espace) > self.largeur {
            self.a_la_ligne();
        } else {
            self.poser(espace, style);
        }
    }
}

pub fn largeur_de(morceaux: &[Span<'_>]) -> usize {
    morceaux.iter().map(|s| largeur(&s.content)).sum()
}

/// Envelopper un texte mis en forme. `tete` ouvre la première ligne, `suite`
/// les suivantes ; les deux comptent dans la largeur.
pub fn envelopper(
    morceaux: &[Span<'static>],
    largeur_max: usize,
    tete: Vec<Span<'static>>,
    suite: &[Span<'static>],
) -> Vec<Line<'static>> {
    let retrait = largeur_de(&tete);
    let mut e = Enveloppe {
        largeur: largeur_max.max(retrait + 1).max(largeur_de(suite) + 1),
        suite,
        lignes: Vec::new(),
        ligne: tete,
        colonnes: retrait,
        retrait,
    };
    for morceau in morceaux {
        for (rang, partie) in morceau.content.split('\n').enumerate() {
            if rang > 0 {
                e.a_la_ligne();
            }
            for mot in decouper(partie) {
                if mot.starts_with(' ') {
                    e.espace(mot, morceau.style);
                } else {
                    e.mot(mot, morceau.style);
                }
            }
        }
    }
    e.lignes.push(Line::from(e.ligne));
    e.lignes
}

/// Mots et espaces, dans l'ordre, sans rien perdre. L'espace insécable reste
/// dans son mot : « 12 % » ne se sépare pas.
fn decouper(t: &str) -> Vec<&str> {
    let mut parties = Vec::new();
    let mut depart = 0;
    let mut dans_espace = None;
    for (i, c) in t.char_indices() {
        let espace = c == ' ';
        if dans_espace.is_some_and(|avant| avant != espace) {
            parties.push(&t[depart..i]);
            depart = i;
        }
        dans_espace = Some(espace);
    }
    if depart < t.len() {
        parties.push(&t[depart..]);
    }
    parties
}

/// Envelopper un texte d'un seul style sous un retrait constant.
pub fn paragraphe(t: &str, largeur_max: usize, retrait: usize, style: Style) -> Vec<Line<'static>> {
    let marge = Span::raw(" ".repeat(retrait));
    envelopper(
        &[Span::styled(t.to_string(), style)],
        largeur_max,
        vec![marge.clone()],
        &[marge],
    )
}

/// Une ligne avec un texte à gauche et un autre calé à droite. Le second
/// disparaît quand la place manque.
pub fn ligne_partagee(
    gauche: Vec<Span<'static>>,
    droite: Vec<Span<'static>>,
    largeur_max: usize,
) -> Line<'static> {
    let (g, d) = (largeur_de(&gauche), largeur_de(&droite));
    if g + d + 2 > largeur_max {
        return couper_ligne(gauche, largeur_max);
    }
    let mut ligne = gauche;
    ligne.push(Span::raw(" ".repeat(largeur_max - g - d)));
    ligne.extend(droite);
    Line::from(ligne)
}

/// Une ligne qui ne dépasse jamais : la fin est remplacée par « … ».
pub fn couper_ligne(morceaux: Vec<Span<'static>>, largeur_max: usize) -> Line<'static> {
    if largeur_de(&morceaux) <= largeur_max {
        return Line::from(morceaux);
    }
    let mut place = largeur_max;
    let mut garde = Vec::new();
    for s in morceaux {
        let l = largeur(&s.content);
        // Le morceau qui remplit tout juste la ligne doit laisser voir la coupe.
        if l >= place {
            let mut court = tronquer(&s.content, place);
            if !court.ends_with('…') {
                court = tronquer(&format!("{court} "), place);
            }
            garde.push(Span::styled(court, s.style));
            break;
        }
        place -= l;
        garde.push(s);
    }
    Line::from(garde)
}

/// « 8 s », « 1 min 04 s », « 2 h 05 ».
pub fn duree(d: Duration) -> String {
    let s = d.as_secs();
    match s {
        0..=59 => format!("{s} s"),
        60..=3599 => format!("{} min {:02} s", s / 60, s % 60),
        _ => format!("{} h {:02}", s / 3600, s / 60 % 60),
    }
}

/// « 12 400 » : les milliers se lisent.
pub fn nombre(n: u64) -> String {
    let brut = n.to_string();
    let mut t = String::new();
    for (i, c) in brut.chars().enumerate() {
        if i > 0 && (brut.len() - i).is_multiple_of(3) {
            t.push(' ');
        }
        t.push(c);
    }
    t
}

/// « 850 Mo », « 4,2 Go ».
pub fn poids(octets: u64) -> String {
    const MO: u64 = 1024 * 1024;
    if octets >= 1024 * MO {
        return format!("{:.1} Go", octets as f64 / (1024 * MO) as f64).replace('.', ",");
    }
    format!("{} Mo", octets.div_ceil(MO))
}

pub fn pluriel(n: usize, mot: &str) -> String {
    format!("{} {mot}{}", nombre(n as u64), if n > 1 { "s" } else { "" })
}

/// Le texte sans séquences de terminal ni caractères de contrôle : écrit tel
/// quel, un `\r` ou une couleur dérangeait tout l'écran.
pub fn propre(t: &str) -> String {
    let mut sortie = String::with_capacity(t.len());
    let mut lettres = t.chars().peekable();
    while let Some(c) = lettres.next() {
        match c {
            '\u{1b}' => sauter_sequence(&mut lettres),
            '\t' => sortie.push_str("    "),
            '\n' => sortie.push('\n'),
            // Un `\r` seul réécrit sa ligne : seule la dernière version compte.
            '\r' => {
                while lettres.next_if_eq(&'\r').is_some() {}
                if lettres.peek().is_some_and(|c| *c != '\n') {
                    let ligne = sortie.rfind('\n').map_or(0, |i| i + 1);
                    sortie.truncate(ligne);
                }
            }
            c if c.is_control() => {}
            c => sortie.push(c),
        }
    }
    sortie
}

/// Passer une séquence d'échappement (`ESC [ … lettre`, `ESC ] … BEL`).
pub fn sauter_sequence(lettres: &mut std::iter::Peekable<std::str::Chars<'_>>) {
    match lettres.next() {
        Some('[') => {
            lettres.find(|c| ('@'..='~').contains(c));
        }
        Some(']') => {
            while let Some(c) = lettres.next() {
                if c == '\u{7}' {
                    break;
                }
                if c == '\u{1b}' {
                    lettres.next();
                    break;
                }
            }
        }
        _ => {}
    }
}

/// Sans accents ni majuscules, pour chercher.
pub fn plat(t: &str) -> String {
    t.to_lowercase()
        .chars()
        .map(|c| match c {
            'à' | 'â' | 'ä' | 'á' => 'a',
            'é' | 'è' | 'ê' | 'ë' => 'e',
            'î' | 'ï' | 'í' => 'i',
            'ô' | 'ö' | 'ó' => 'o',
            'ù' | 'û' | 'ü' | 'ú' => 'u',
            'ç' => 'c',
            'ñ' => 'n',
            autre => autre,
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::ecran::style::{doux, gras, simple};

    fn textes(lignes: &[Line<'_>]) -> Vec<String> {
        lignes.iter().map(|l| l.to_string()).collect()
    }

    #[test]
    fn un_paragraphe_se_coupe_entre_les_mots() {
        let l = paragraphe("un deux trois quatre", 12, 2, Style::new());
        assert_eq!(textes(&l), ["  un deux", "  trois", "  quatre"]);
    }

    #[test]
    fn un_mot_trop_long_se_coupe_sans_rien_perdre() {
        let l = paragraphe("abcdefghijkl", 6, 2, Style::new());
        assert_eq!(textes(&l), ["  abcd", "  efgh", "  ijkl"]);
    }

    #[test]
    fn les_styles_survivent_a_la_coupe() {
        let l = envelopper(
            &[simple("un "), gras("deux trois"), simple(" quatre")],
            10,
            vec![doux("- ")],
            &[simple("  ")],
        );
        assert_eq!(textes(&l), ["- un deux", "  trois", "  quatre"]);
        assert_eq!(l[1].spans[1], gras("trois"));
    }

    #[test]
    fn aucune_ligne_ne_depasse_meme_avec_des_caracteres_larges() {
        let l = paragraphe("日本語 👍🏽 é été 日本語日本語日本語", 9, 1, Style::new());
        assert!(l.iter().all(|l| l.width() <= 9), "{:?}", textes(&l));
    }

    #[test]
    fn une_coupe_se_voit() {
        assert_eq!(tronquer("bonjour", 5), "bonj…");
        assert_eq!(tronquer_chemin("a/b/fichier.rs", 11), "…fichier.rs");
        let l = couper_ligne(vec![simple("abc"), doux("defgh")], 5);
        assert_eq!(l.to_string(), "abcd…");
        assert_eq!(couper_ligne(vec![simple("abc")], 3).to_string(), "abc");
    }

    #[test]
    fn une_sortie_de_programme_perd_ses_commandes_de_terminal() {
        assert_eq!(propre("\u{1b}[32mok\u{1b}[0m\r\n"), "ok\n");
        assert_eq!(propre("10 %\r50 %\r100 %\nfin"), "100 %\nfin");
        assert_eq!(propre("ligne\r\r\n99 %\r"), "ligne\n99 %");
        assert_eq!(propre("\u{1b}]0;titre\u{7}a\tb"), "a    b");
    }

    #[test]
    fn durees_et_nombres_se_lisent() {
        assert_eq!(duree(Duration::from_secs(8)), "8 s");
        assert_eq!(duree(Duration::from_secs(64)), "1 min 04 s");
        assert_eq!(nombre(1_234_567), "1 234 567");
        assert_eq!(poids(4_509_715_660), "4,2 Go");
        assert_eq!(pluriel(2, "ligne"), "2 lignes");
    }
}
