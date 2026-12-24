//! Les commandes que le modèle a laissées ouvertes, vues depuis le fil.
//!
//! Une commande qui pose une question rend la main au modèle, qui y répond.
//! La personne peut aussi répondre elle-même sous l'appel d'outil, ou arrêter
//! la commande : c'est ce que ces trois liaisons permettent.

use locaryn_agent_runtime::commande::{self, EtatVu};
use uuid::Uuid;

/// Où en est la commande `session` ; `None` quand elle est finie.
#[tauri::command(async)]
pub fn commande_ouverte(conversation: Uuid, session: String) -> Option<EtatVu> {
    commande::a_l_ecran(&session, conversation)
}

/// Taper dans la commande : un texte validé par Entrée, ou des touches.
#[tauri::command]
pub async fn repondre_commande(
    conversation: Uuid,
    session: String,
    text: Option<String>,
    keys: Vec<String>,
) -> Result<(), String> {
    commande::repondre(&session, conversation, text.as_deref(), &keys).await
}

/// Arrêter la commande et tout ce qu'elle a lancé.
#[tauri::command(async)]
pub fn arreter_commande(conversation: Uuid, session: String) -> Result<(), String> {
    commande::arreter(&session, conversation)
}
