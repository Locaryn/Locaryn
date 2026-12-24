//! Les couleurs du terminal : peu, et toujours les mêmes.
//!
//! La palette à 256 couleurs se lit dans tous les terminaux, y compris ceux
//! qui ignorent les couleurs exactes. Le texte ordinaire garde la couleur du
//! terminal : il reste lisible sur fond clair comme sur fond sombre. `NO_COLOR`
//! est respecté par crossterm, qui écrit ces couleurs.

use ratatui::style::{Color, Modifier, Style};
use ratatui::text::Span;

const ACCENT: Color = Color::Indexed(72);
const DOUX: Color = Color::Indexed(245);
const ALERTE: Color = Color::Indexed(172);
const ERREUR: Color = Color::Indexed(167);

pub const fn style_accent() -> Style {
    Style::new().fg(ACCENT)
}
pub const fn style_doux() -> Style {
    Style::new().fg(DOUX)
}
pub const fn style_alerte() -> Style {
    Style::new().fg(ALERTE)
}
pub const fn style_erreur() -> Style {
    Style::new().fg(ERREUR)
}
pub const fn style_gras() -> Style {
    Style::new().add_modifier(Modifier::BOLD)
}

pub fn accent(t: impl Into<String>) -> Span<'static> {
    Span::styled(t.into(), style_accent())
}
pub fn doux(t: impl Into<String>) -> Span<'static> {
    Span::styled(t.into(), style_doux())
}
pub fn alerte(t: impl Into<String>) -> Span<'static> {
    Span::styled(t.into(), style_alerte())
}
pub fn erreur(t: impl Into<String>) -> Span<'static> {
    Span::styled(t.into(), style_erreur())
}
pub fn gras(t: impl Into<String>) -> Span<'static> {
    Span::styled(t.into(), style_gras())
}
pub fn simple(t: impl Into<String>) -> Span<'static> {
    Span::raw(t.into())
}
