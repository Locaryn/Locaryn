//! Le Markdown des réponses, rendu ligne par ligne à mesure qu'il arrive.
//!
//! Une ligne finie ne change plus : elle peut partir dans l'historique du
//! terminal pendant que la suivante s'écrit. Seul un tableau attend sa fin,
//! parce que la largeur de ses colonnes dépend de toutes ses lignes.

use super::style::{accent, doux, gras, simple, style_accent, style_doux, style_gras};
use super::texte::{envelopper, largeur, tronquer};
use ratatui::style::{Modifier, Style};
use ratatui::text::{Line, Span};

/// Le retrait de tout le texte du modèle.
const MARGE: &str = "  ";
/// Une colonne de tableau ne descend pas en dessous.
const COLONNE_MIN: usize = 6;

#[derive(Debug, Clone, Default)]
pub struct Markdown {
    /// Dans un bloc de code : la clôture attendue.
    cloture: Option<String>,
    tableau: Vec<String>,
}

impl Markdown {
    /// Rendre une ligne complète du texte source.
    pub fn ligne(&mut self, source: &str, colonnes: usize) -> Vec<Line<'static>> {
        let source = source.trim_end();
        if let Some(cloture) = &self.cloture {
            if source.trim() == cloture {
                self.cloture = None;
                return Vec::new();
            }
            return ligne_de_code(source, colonnes);
        }
        if est_rang_de_tableau(source) {
            self.tableau.push(source.trim().to_string());
            return Vec::new();
        }
        let mut lignes = self.finir(colonnes);
        if let Some(cloture) = ouverture_de_code(source) {
            let langue = source.trim_start().trim_start_matches(['`', '~']).trim();
            if !langue.is_empty() {
                lignes.push(Line::from(vec![simple(MARGE), doux(langue.to_string())]));
            }
            self.cloture = Some(cloture);
            return lignes;
        }
        lignes.extend(ligne_de_texte(source, colonnes));
        lignes
    }

    /// Rendre ce qui attendait la suite.
    pub fn finir(&mut self, colonnes: usize) -> Vec<Line<'static>> {
        match std::mem::take(&mut self.tableau) {
            rangs if rangs.is_empty() => Vec::new(),
            rangs => tableau(&rangs, colonnes),
        }
    }

    /// L'état de la fin du texte, encore incomplète, sans rien retenir.
    pub fn apercu(&self, source: &str, colonnes: usize) -> Vec<Line<'static>> {
        let mut essai = self.clone();
        let mut lignes = if source.is_empty() {
            Vec::new()
        } else {
            essai.ligne(source, colonnes)
        };
        lignes.extend(essai.finir(colonnes));
        lignes
    }
}

/// Un texte entier, d'un coup.
pub fn rendre(source: &str, colonnes: usize) -> Vec<Line<'static>> {
    let mut m = Markdown::default();
    let mut lignes: Vec<Line<'static>> =
        source.lines().flat_map(|l| m.ligne(l, colonnes)).collect();
    lignes.extend(m.finir(colonnes));
    lignes
}

fn ouverture_de_code(source: &str) -> Option<String> {
    let t = source.trim_start();
    ["```", "~~~"].iter().find_map(|marque| {
        let signe = marque.chars().next()?;
        let longueur = t.chars().take_while(|c| *c == signe).count();
        let ouvre = longueur >= 3 && !t[longueur..].contains(signe);
        ouvre.then(|| signe.to_string().repeat(longueur))
    })
}

/// Le code garde ses espaces ; une ligne trop longue se replie sans se perdre.
fn ligne_de_code(source: &str, colonnes: usize) -> Vec<Line<'static>> {
    let retrait: String = source.chars().take_while(|c| *c == ' ').collect();
    let tete = format!("{MARGE}{MARGE}{retrait}");
    let suite = [simple(format!("{MARGE}{MARGE}{retrait}  "))];
    let corps = source.trim_start_matches(' ').replace('\t', "    ");
    envelopper(&[accent(corps)], colonnes, vec![simple(tete)], &suite)
}

fn ligne_de_texte(source: &str, colonnes: usize) -> Vec<Line<'static>> {
    let t = source.trim_start();
    if t.is_empty() {
        return vec![Line::default()];
    }
    if est_filet(t) {
        return vec![Line::from(vec![simple(MARGE), doux("─".repeat(24))])];
    }
    if let Some(titre) = titre(t) {
        let marge = [simple(MARGE)];
        let titre: Vec<Span<'static>> = en_ligne(titre)
            .into_iter()
            .map(|s| s.patch_style(style_gras()))
            .collect();
        return envelopper(&titre, colonnes, marge.to_vec(), &marge);
    }
    if let Some(cite) = t.strip_prefix('>') {
        let marge = [simple(MARGE), doux("› ")];
        let suite = [simple(MARGE), simple("  ")];
        let cite = [Span::styled(brut(cite.trim_start()), style_doux())];
        return envelopper(&cite, colonnes, marge.to_vec(), &suite);
    }
    // Un espace seul vient de la coupe des jetons, pas d'un retrait voulu.
    let retrait = match source.len() - t.len() {
        0 | 1 => 0,
        n => n.min(8),
    };
    let (puce, corps) = puce(t);
    let tete = vec![
        simple(format!("{MARGE}{}", " ".repeat(retrait))),
        puce.clone(),
    ];
    let vide = " ".repeat(largeur(&puce.content));
    let suite = [simple(format!("{MARGE}{}{vide}", " ".repeat(retrait)))];
    envelopper(&en_ligne(corps), colonnes, tete, &suite)
}

fn est_filet(t: &str) -> bool {
    let sans: String = t.chars().filter(|c| *c != ' ').collect();
    sans.len() >= 3
        && ["-", "*", "_"]
            .iter()
            .any(|m| sans.replace(m, "").is_empty())
}

fn titre(t: &str) -> Option<&str> {
    let dieses = t.chars().take_while(|c| *c == '#').count();
    let reste = t.get(dieses..)?;
    ((1..=6).contains(&dieses) && reste.starts_with(' '))
        .then(|| reste.trim().trim_end_matches('#').trim_end())
}

/// La puce d'un élément de liste et le reste de la ligne.
fn puce(t: &str) -> (Span<'static>, &str) {
    for marque in ["- ", "* ", "+ "] {
        let Some(reste) = t.strip_prefix(marque) else {
            continue;
        };
        for (case, signe) in [("[ ] ", "○ "), ("[x] ", "● "), ("[X] ", "● ")] {
            if let Some(tache) = reste.strip_prefix(case) {
                return (accent(signe), tache);
            }
        }
        return (doux("• "), reste);
    }
    let chiffres = t.chars().take_while(char::is_ascii_digit).count();
    let suite = &t[chiffres..];
    if (1..=3).contains(&chiffres) && (suite.starts_with(". ") || suite.starts_with(") ")) {
        return (doux(format!("{}. ", &t[..chiffres])), &suite[2..]);
    }
    (simple(""), t)
}

/// Le texte sans ses marques.
fn brut(t: &str) -> String {
    en_ligne(t).iter().map(|s| s.content.as_ref()).collect()
}

/// Gras, italique, barré, code et liens d'une ligne.
fn en_ligne(t: &str) -> Vec<Span<'static>> {
    let mut morceaux = Vec::new();
    let mut courant = String::new();
    let mut reste = t;
    while let Some(c) = reste.chars().next() {
        let precede = courant.chars().next_back();
        if let Some((spans, longueur)) = marque(reste, precede) {
            if !courant.is_empty() {
                morceaux.push(simple(std::mem::take(&mut courant)));
            }
            morceaux.extend(spans);
            reste = &reste[longueur..];
            continue;
        }
        let echappe = c == '\\' && reste[1..].starts_with(|c: char| c.is_ascii_punctuation());
        if echappe {
            reste = &reste[1..];
        }
        let c = reste.chars().next().unwrap_or(c);
        courant.push(c);
        reste = &reste[c.len_utf8()..];
    }
    if !courant.is_empty() {
        morceaux.push(simple(courant));
    }
    morceaux
}

/// La marque qui ouvre `t`, une fois refermée : ses morceaux et sa longueur.
fn marque(t: &str, precede: Option<char>) -> Option<(Vec<Span<'static>>, usize)> {
    if let Some(reste) = t.strip_prefix('`') {
        let fin = reste.find('`').filter(|f| *f > 0)?;
        let code = Span::styled(reste[..fin].to_string(), style_accent());
        return Some((vec![code], fin + 2));
    }
    if t.starts_with('[') {
        return lien(t);
    }
    let italique = Style::new().add_modifier(Modifier::ITALIC);
    let barre = Style::new().add_modifier(Modifier::CROSSED_OUT);
    for (signe, style) in [
        ("**", style_gras()),
        ("__", style_gras()),
        ("~~", barre),
        ("*", italique),
        ("_", italique),
    ] {
        let Some(reste) = t.strip_prefix(signe) else {
            continue;
        };
        // `nom_de_variable` et « 2 * 3 » ne sont pas de l'italique.
        let dans_un_mot = signe.starts_with('_') && precede.is_some_and(char::is_alphanumeric);
        if dans_un_mot || reste.starts_with(char::is_whitespace) {
            return None;
        }
        let fin = fermeture(reste, signe)?;
        let dedans = en_ligne(&reste[..fin]);
        let spans = dedans.into_iter().map(|s| s.patch_style(style)).collect();
        return Some((spans, fin + 2 * signe.len()));
    }
    None
}

fn fermeture(t: &str, signe: &str) -> Option<usize> {
    let mut depuis = 0;
    while let Some(i) = t[depuis..].find(signe).map(|i| i + depuis) {
        let colle = !t[..i].ends_with(char::is_whitespace);
        let suite = &t[i + signe.len()..];
        let dans_un_mot = signe.starts_with('_') && suite.starts_with(char::is_alphanumeric);
        let plus_long = signe.len() == 1 && suite.starts_with(signe);
        if i > 0 && colle && !dans_un_mot && !plus_long {
            return Some(i);
        }
        depuis = i + if plus_long { 2 } else { signe.len() };
        if depuis >= t.len() {
            break;
        }
    }
    None
}

fn lien(t: &str) -> Option<(Vec<Span<'static>>, usize)> {
    let milieu = t.find("](")?;
    let fin = t[milieu..].find(')')? + milieu;
    let (texte, adresse) = (&t[1..milieu], &t[milieu + 2..fin]);
    let mut spans = en_ligne(texte);
    if !adresse.is_empty() && adresse != texte {
        spans.push(doux(format!(" ({adresse})")));
    }
    Some((spans, fin + 1))
}

fn est_rang_de_tableau(source: &str) -> bool {
    let t = source.trim();
    t.starts_with('|') && t.len() > 1
}

fn cellules(rang: &str) -> Vec<String> {
    rang.trim_matches('|')
        .split('|')
        .map(|c| c.trim().to_string())
        .collect()
}

fn est_separateur(cellules: &[String]) -> bool {
    cellules
        .iter()
        .all(|c| !c.is_empty() && c.chars().all(|c| matches!(c, '-' | ':' | ' ')))
}

fn tableau(rangs: &[String], colonnes: usize) -> Vec<Line<'static>> {
    let lus: Vec<Vec<String>> = rangs.iter().map(|r| cellules(r)).collect();
    let nombre = lus.iter().map(Vec::len).max().unwrap_or(1);
    let entete = lus.get(1).is_some_and(|r| est_separateur(r));
    let lus: Vec<Vec<String>> = lus.into_iter().filter(|r| !est_separateur(r)).collect();
    let largeurs = largeurs_de_colonnes(&lus, nombre, colonnes);
    let mut lignes = Vec::new();
    for (i, rang) in lus.iter().enumerate() {
        let titre = entete && i == 0;
        lignes.extend(rang_de_tableau(rang, &largeurs, titre));
        if titre {
            let total = largeurs.iter().sum::<usize>() + 2 * (nombre - 1);
            lignes.push(Line::from(vec![simple(MARGE), doux("─".repeat(total))]));
        }
    }
    lignes
}

/// La largeur de chaque colonne : sa plus longue cellule, réduite à parts
/// égales tant que le tableau dépasse.
fn largeurs_de_colonnes(rangs: &[Vec<String>], nombre: usize, colonnes: usize) -> Vec<usize> {
    let mut largeurs: Vec<usize> = (0..nombre)
        .map(|c| {
            let cellules = rangs.iter().filter_map(|r| r.get(c));
            cellules
                .map(|t| largeur(&brut(t)))
                .max()
                .unwrap_or(1)
                .max(1)
        })
        .collect();
    let place = colonnes.saturating_sub(MARGE.len() + 2 * (nombre - 1));
    while largeurs.iter().sum::<usize>() > place {
        match largeurs.iter_mut().filter(|l| **l > COLONNE_MIN).max() {
            Some(l) => *l -= 1,
            None => break,
        }
    }
    largeurs
}

/// Un rang : chaque cellule s'enroule dans sa colonne.
fn rang_de_tableau(rang: &[String], largeurs: &[usize], titre: bool) -> Vec<Line<'static>> {
    let cellules: Vec<Vec<Line<'static>>> = largeurs
        .iter()
        .enumerate()
        .map(|(c, l)| {
            let mut spans = en_ligne(rang.get(c).map_or("", String::as_str));
            if titre {
                spans = spans.into_iter().map(|s| gras(s.content)).collect();
            }
            envelopper(&spans, *l, Vec::new(), &[])
        })
        .collect();
    let hauteur = cellules.iter().map(Vec::len).max().unwrap_or(1);
    (0..hauteur)
        .map(|h| {
            let mut ligne = vec![simple(MARGE)];
            for (c, cellule) in cellules.iter().enumerate() {
                let vide = Line::default();
                let contenu = cellule.get(h).unwrap_or(&vide);
                let manque = largeurs[c].saturating_sub(contenu.width());
                ligne.extend(contenu.spans.iter().cloned());
                if c + 1 < cellules.len() {
                    ligne.push(simple(" ".repeat(manque + 2)));
                }
            }
            Line::from(ligne)
        })
        .collect()
}

/// La première ligne lisible d'un texte Markdown, pour une liste.
pub fn premiere_ligne(source: &str, max: usize) -> String {
    let ligne = source.lines().map(str::trim).find(|l| !l.is_empty());
    let ligne = ligne.unwrap_or("").trim_start_matches(['#', '>', '-', ' ']);
    tronquer(&brut(ligne), max)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn vu(source: &str, colonnes: usize) -> Vec<String> {
        rendre(source, colonnes)
            .iter()
            .map(|l| l.to_string().trim_end().to_string())
            .collect()
    }

    #[test]
    fn les_marques_deviennent_des_styles() {
        let l = rendre("un **deux** et `trois` [lien](http://a.fr)", 80);
        assert_eq!(l[0].to_string(), "  un deux et trois lien (http://a.fr)");
        assert!(l[0].spans.contains(&gras("deux")));
        assert!(l[0].spans.contains(&accent("trois")));
    }

    #[test]
    fn ce_qui_n_est_pas_une_marque_reste_intact() {
        for t in [
            "2 * 3 * 4",
            "nom_de_variable_long",
            "a ** b",
            "un `ouvert",
            "[x] (y)",
        ] {
            assert_eq!(vu(t, 80), [format!("  {t}")]);
        }
        assert_eq!(vu(r"\*pas gras\*", 80), ["  *pas gras*"]);
    }

    #[test]
    fn titres_listes_et_citations() {
        assert_eq!(
            vu(
                "## Titre\n\n- un\n  - deux\n1. trois\n- [x] fait\n> cité",
                40
            ),
            [
                "  Titre",
                "",
                "  • un",
                "    • deux",
                "  1. trois",
                "  ● fait",
                "  › cité"
            ]
        );
    }

    #[test]
    fn une_longue_puce_s_aligne_sous_son_texte() {
        assert_eq!(
            vu("- un deux trois quatre", 14),
            ["  • un deux", "    trois", "    quatre"]
        );
    }

    #[test]
    fn le_code_garde_ses_retraits_et_ses_etoiles() {
        assert_eq!(
            vu("```rust\nfn a() {\n    **b**\n}\n```\nfin", 40),
            ["  rust", "    fn a() {", "        **b**", "    }", "  fin"]
        );
    }

    #[test]
    fn un_tableau_s_aligne_et_tient_dans_la_largeur() {
        let source = "| Nom | Rôle |\n|---|:--|\n| été | `a` |\n| b | une cellule très longue |";
        assert_eq!(
            vu(source, 40),
            [
                "  Nom  Rôle",
                "  ────────────────────────────",
                "  été  a",
                "  b    une cellule très longue"
            ]
        );
        assert!(rendre(source, 22).iter().all(|l| l.width() <= 22));
    }

    #[test]
    fn un_tableau_attend_sa_fin_pour_s_ecrire() {
        let mut m = Markdown::default();
        assert!(m.ligne("| a | b |", 40).is_empty());
        assert_eq!(m.apercu("", 40).len(), 1);
        assert_eq!(m.ligne("suite", 40).len(), 2);
    }

    #[test]
    fn rien_ne_depasse_a_vingt_colonnes() {
        let source = "# Un titre assez long pour passer\n- élément **très** long 日本語日本語\n\
                      ```\nlet x = une_expression_interminable(1, 2, 3);\n```\n\
                      http://exemple.fr/une/adresse/tres/longue";
        assert!(rendre(source, 20).iter().all(|l| l.width() <= 20));
    }
}
