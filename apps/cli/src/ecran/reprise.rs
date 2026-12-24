//! Une conversation d'avant, relue dans l'historique du terminal.

use super::journal::{Genre, Journal};
use super::markdown;
use super::outils::verbe;
use super::style::{accent, doux, simple, style_doux};
use super::texte::{envelopper, paragraphe, pluriel, propre};
use locaryn_agent_runtime::compaction::{sans_marqueurs, PREFIXE_RESUME};
use locaryn_shared_types::{Message, MessageRole};
use ratatui::text::Line;

/// Messages remontrés à la reprise ; le modèle, lui, les a tous.
const MONTRES: usize = 12;
/// Un très long message se rappelle par son début.
const LIGNES_PAR_DEMANDE: usize = 12;
/// La marque des consignes que l'interface envoie elle-même au modèle.
const INTERNE: &str = "<!--locaryn-interne-->";

/// Ce que la personne a tapé, sans les consignes internes.
pub fn demandes(messages: &[Message]) -> Vec<String> {
    messages
        .iter()
        .filter(|m| m.role == MessageRole::User && !m.content.trim_start().starts_with(INTERNE))
        .map(|m| sans_marqueurs(&m.content))
        .filter(|t| !t.is_empty())
        .collect()
}

/// Le message de la personne, tel qu'il reste dans l'historique.
pub fn demande(texte: &str, colonnes: usize) -> Vec<Line<'static>> {
    let texte = propre(texte.trim());
    let mut lignes = envelopper(
        &[simple(texte)],
        colonnes,
        vec![accent("› ")],
        &[simple("  ")],
    );
    if lignes.len() > LIGNES_PAR_DEMANDE {
        let reste = lignes.len() - LIGNES_PAR_DEMANDE + 1;
        lignes.truncate(LIGNES_PAR_DEMANDE - 1);
        lignes.push(Line::from(doux(format!(
            "  … {} de plus",
            pluriel(reste, "ligne")
        ))));
    }
    lignes
}

/// Remontrer la fin d'une conversation.
pub fn remontrer(messages: &[Message], journal: &mut Journal, colonnes: usize) {
    let parlants: Vec<&Message> = messages
        .iter()
        .filter(|m| matches!(m.role, MessageRole::User | MessageRole::Assistant))
        .filter(|m| !m.content.trim_start().starts_with(INTERNE))
        .collect();
    let avant = parlants.len().saturating_sub(MONTRES);
    if avant > 0 {
        let note = format!("  … {} avant ceux-ci", pluriel(avant, "message"));
        journal.poser(Genre::Note, vec![Line::from(doux(note))]);
    }
    for m in &parlants[avant..] {
        match m.role {
            MessageRole::User => {
                journal.poser(
                    Genre::Personne,
                    demande(&sans_marqueurs(&m.content), colonnes),
                );
            }
            _ => reponse(m, journal, colonnes),
        }
    }
}

fn reponse(m: &Message, journal: &mut Journal, colonnes: usize) {
    if let Some(outils) = outils_utilises(m) {
        journal.poser(Genre::Outil, paragraphe(&outils, colonnes, 2, style_doux()));
    }
    let texte = sans_marqueurs(&m.content);
    match texte.strip_prefix(PREFIXE_RESUME.trim_end()) {
        Some(_) => {
            let note = "Échanges anciens résumés pour le modèle.";
            journal.poser(Genre::Note, paragraphe(note, colonnes, 2, style_doux()));
        }
        None => journal.poser(Genre::Texte, markdown::rendre(&texte, colonnes)),
    }
}

/// « Lu 3 fois, exécuté 1 fois » : l'ordre exact n'est pas enregistré.
fn outils_utilises(m: &Message) -> Option<String> {
    let mut comptes: Vec<(&str, usize)> = Vec::new();
    for a in m.tool_calls.iter().flatten() {
        let v = verbe(&a.tool, true);
        match comptes.iter_mut().find(|(nom, _)| *nom == v) {
            Some((_, n)) => *n += 1,
            None => comptes.push((v, 1)),
        }
    }
    if comptes.is_empty() {
        return None;
    }
    let dits: Vec<String> = comptes
        .iter()
        .map(|(v, n)| format!("{v} {n} fois"))
        .collect();
    Some(dits.join(", "))
}

#[cfg(test)]
mod tests {
    use super::*;
    use locaryn_shared_types::ToolCall;

    fn message(role: MessageRole, content: &str, outils: &[&str]) -> Message {
        let appels: Vec<ToolCall> = outils
            .iter()
            .map(|o| ToolCall {
                call_id: String::new(),
                tool: o.to_string(),
                args: serde_json::Value::Null,
            })
            .collect();
        serde_json::from_value::<Message>(serde_json::json!({
            "id": "00000000-0000-0000-0000-000000000001",
            "session_id": "00000000-0000-0000-0000-000000000002",
            "role": role, "content": content, "tool_calls": appels,
            "tool_call_id": null, "tokens_in": 0, "tokens_out": 0, "parent_id": null,
            "created_at": "2026-01-01T00:00:00Z"
        }))
        .expect("message valide")
    }

    fn vu(messages: &[Message]) -> Vec<String> {
        let mut j = Journal::default();
        remontrer(messages, &mut j, 60);
        j.prendre().iter().map(|l| l.to_string()).collect()
    }

    #[test]
    fn une_conversation_se_relit_sans_reflexion_ni_consigne_interne() {
        let m = [
            message(MessageRole::User, "bonjour", &[]),
            message(MessageRole::User, "<!--locaryn-interne-->[Étape 1/2]", &[]),
            message(MessageRole::Tool, "contenu", &[]),
            message(
                MessageRole::Assistant,
                "<think>hum</think>**Voilà**",
                &["read_file", "read_file", "run_command"],
            ),
        ];
        assert_eq!(
            vu(&m),
            [
                "› bonjour",
                "",
                "  Lu 2 fois, Exécuté 1 fois",
                "",
                "  Voilà"
            ]
        );
        assert_eq!(demandes(&m), ["bonjour"]);
    }

    #[test]
    fn une_longue_conversation_ne_montre_que_sa_fin() {
        let m: Vec<Message> = (0..30)
            .map(|i| message(MessageRole::User, &format!("m{i}"), &[]))
            .collect();
        let l = vu(&m);
        assert_eq!(l[0], "  … 18 messages avant ceux-ci");
        assert_eq!(l.last().map(String::as_str), Some("› m29"));
    }
}
