//! Ce que le modèle lit d'une commande : son état, le texte tel qu'il s'est
//! affiché, les étapes de sa progression, et la marche à suivre.

use super::invite::Attente;
use super::session::{Etat, Session};
use super::{registre, SUIVRE};
use crate::tools::ToolResult;

/// Caractères rendus du début et de la fin d'une sortie. Un modèle local n'a
/// souvent que huit mille jetons de contexte.
const ENTIERE: (usize, usize) = (3_000, 7_000);
const SUITE: (usize, usize) = (1_000, 5_000);
/// Lignes déjà lues, reprises avec un écran redessiné : un menu sans son
/// titre ne se comprend pas.
const CONTEXTE: usize = 12;

#[derive(Clone, Copy)]
pub(super) enum Lecture {
    /// Tout depuis le début.
    Entiere,
    /// Ce qui suit la lecture précédente.
    Suite,
}

pub(super) fn refuser(motif: &str) -> ToolResult {
    ToolResult {
        ok: false,
        output: motif.to_string(),
        artifact: None,
    }
}

pub(super) fn raconter(
    session: &Session,
    etat: &Etat,
    lecture: Lecture,
    note: Option<&str>,
) -> ToolResult {
    let texte = lire(session, lecture);
    let etapes = session.interieur().etapes.raconter(&texte);
    let mut sortie = format!("{}\n{texte}", entete(session, etat));
    if let Some(etapes) = etapes {
        sortie.push_str(&format!("\n--- progress ---\n{etapes}"));
    }
    let suite: Vec<String> = note
        .map(str::to_string)
        .into_iter()
        .chain(marche_a_suivre(session, etat))
        .collect();
    if !suite.is_empty() {
        sortie.push_str(&format!("\n--- next ---\n{}", suite.join("\n")));
    }
    if let Etat::Finie { reste: false, .. } = etat {
        registre::retirer(&session.id);
    }
    ToolResult {
        ok: !matches!(etat, Etat::Finie { code, .. } if *code != Some(0)),
        output: sortie,
        artifact: None,
    }
}

fn entete(session: &Session, etat: &Etat) -> String {
    match etat {
        Etat::Finie { code, .. } => format!("[exit {}]", code.unwrap_or(-1)),
        Etat::Attend(_) => format!("[waiting for input, session {}]", session.id),
        Etat::EnCours => format!(
            "[running, session {}, {} s]",
            session.id,
            session.debut.elapsed().as_secs()
        ),
    }
}

fn marche_a_suivre(session: &Session, etat: &Etat) -> Option<String> {
    let id = &session.id;
    Some(match etat {
        Etat::Finie { reste: false, .. } => return None,
        Etat::Finie { .. } => format!(
            "A program it started is still running in the background. {SUIVRE} {{\"session\":\"{id}\",\"stop\":true}} ends it."
        ),
        Etat::Attend(a) if a.secrete() => format!(
            "It asks for a password, which only the user knows. If one is stored, answer {SUIVRE} {{\"session\":\"{id}\",\"text\":\"{{{{secret:NAME}}}}\"}}."
        ),
        Etat::Attend(Attente::Question { .. }) => {
            format!("It is waiting for an answer: {SUIVRE} {{\"session\":\"{id}\",\"text\":\"...\"}}.")
        }
        Etat::Attend(Attente::Menu { .. }) => {
            let choisi = session.interieur().ecran.surlignes().join(" | ");
            let surligne = if choisi.is_empty() {
                String::new()
            } else {
                format!("Highlighted: {choisi}\n")
            };
            format!("{surligne}It shows a menu: {SUIVRE} {{\"session\":\"{id}\",\"keys\":[\"down\",\"enter\"]}}.")
        }
        Etat::EnCours => format!(
            "Still running, do not start it again. {SUIVRE} {{\"session\":\"{id}\"}} waits for the rest; add \"text\" if it silently expects input, or \"stop\":true."
        ),
    })
}

/// Le texte à rendre, secrets masqués, début et fin gardés.
fn lire(session: &Session, lecture: Lecture) -> String {
    let mut interieur = session.interieur();
    let i = &mut *interieur;
    let avant = i.lu.clone();
    let suite = i.ecran.suite(&mut i.lu, &crate::coffre::masquer);
    let mut debut: Vec<String> = Vec::new();
    let mut manquantes = suite.sautees;
    match (lecture, i.ecran.debut_perdu()) {
        (Lecture::Entiere, Some((tete, perdues))) => {
            debut.extend(tete.iter().map(|l| crate::coffre::masquer(l.trim_end())));
            manquantes = perdues;
        }
        // L'écran a été redessiné plus haut que sa dernière ligne.
        _ if suite.sautees == 0 && suite.communes + 1 < avant.cadre().len() => {
            debut.extend_from_slice(contexte(&avant.cadre()[..suite.communes]));
        }
        _ => {}
    }
    let bornes = match lecture {
        Lecture::Entiere => ENTIERE,
        Lecture::Suite => SUITE,
    };
    borner(&debut, manquantes, &suite.lignes, bornes)
}

/// Les dernières lignes d'un même tenant.
fn contexte(lignes: &[String]) -> &[String] {
    let debut = lignes
        .iter()
        .rposition(String::is_empty)
        .map_or(0, |i| i + 1)
        .max(lignes.len().saturating_sub(CONTEXTE));
    &lignes[debut..]
}

/// Garder `tete` caractères du début et `queue` de la fin, coupés entre deux
/// lignes quand c'est possible, et dire combien de lignes manquent.
fn borner(
    debut: &[String],
    manquantes: usize,
    fin: &[String],
    (tete, queue): (usize, usize),
) -> String {
    let (mut avant, mut apres) = (debut.join("\n"), fin.join("\n"));
    let mut total = debut.len() + fin.len() + manquantes;
    if manquantes == 0 {
        let tout = [debut, fin].concat().join("\n");
        let tout = tout.trim_matches('\n');
        if tout.chars().count() <= tete + queue {
            return tout.to_string();
        }
        total = tout.lines().count();
        avant = tout.to_string();
        apres = tout.to_string();
    }
    let gardes = (premiers(&avant, tete), derniers(&apres, queue).trim_end());
    let omises = total.saturating_sub(gardes.0.lines().count() + gardes.1.lines().count());
    let omission = if omises > 0 {
        format!("… {omises} lines omitted …")
    } else {
        "… middle of the line omitted …".to_string()
    };
    format!("{}\n{omission}\n{}", gardes.0, gardes.1)
        .trim_start_matches('\n')
        .to_string()
}

/// Les `n` premiers caractères, sans ligne coupée si possible.
fn premiers(texte: &str, n: usize) -> &str {
    let Some((fin, _)) = texte.char_indices().nth(n) else {
        return texte;
    };
    let court = &texte[..fin];
    court.rfind('\n').map_or(court, |i| &court[..i])
}

/// Les `n` derniers caractères, sans ligne coupée si possible.
fn derniers(texte: &str, n: usize) -> &str {
    let Some((debut, _)) = texte.char_indices().rev().nth(n) else {
        return texte;
    };
    let court = &texte[debut..];
    court
        .find('\n')
        .filter(|i| i + 1 < court.len())
        .map_or(court, |i| &court[i + 1..])
}

#[cfg(test)]
mod tests {
    use super::borner;

    #[test]
    fn une_longue_sortie_garde_son_debut_et_sa_fin() {
        let lignes: Vec<String> = (0..500).map(|i| format!("ligne {i}")).collect();
        let court = borner(&[], 0, &lignes, (100, 200));
        assert!(court.starts_with("ligne 0\nligne 1\n") && court.ends_with("ligne 499"));
        assert!(court.len() < 400);
        let vues = court.matches("ligne ").count();
        assert!(
            court.contains(&format!("… {} lines omitted …", 500 - vues)),
            "{court}"
        );
        assert_eq!(borner(&[], 0, &["court".into()], (100, 200)), "court");
    }

    #[test]
    fn les_lignes_deja_oubliees_sont_comptees() {
        let court = borner(
            &["a".into(), "b".into()],
            1_000,
            &["y".into(), "z".into()],
            (100, 200),
        );
        assert_eq!(court, "a\nb\n… 1000 lines omitted …\ny\nz");
    }

    #[test]
    fn une_ligne_interminable_se_coupe_quand_meme() {
        let court = borner(&[], 0, &["é".repeat(1_000)], (100, 200));
        assert!(court.chars().count() < 340 && court.contains("middle of the line"));
    }
}
