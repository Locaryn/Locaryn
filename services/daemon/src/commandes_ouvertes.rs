//! Les commandes que le modèle a laissées ouvertes, vues par un client.
//!
//! Une commande qui pose une question rend la main au modèle, qui y répond. La
//! personne peut aussi répondre elle-même, ou l'arrêter.
//!
//!   GET    /v1/sessions/:id/commands/:commande  — où elle en est ; 404 : finie
//!   POST   …                                    — y taper {text?, keys?}
//!   DELETE …                                    — l'arrêter

use axum::extract::Path;
use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use axum::Json;
use locaryn_agent_runtime::commande;
use serde::Deserialize;
use uuid::Uuid;

#[derive(Debug, Default, Deserialize)]
pub struct Envoi {
    #[serde(default)]
    text: Option<String>,
    #[serde(default)]
    keys: Vec<String>,
}

fn refus(statut: StatusCode, code: &str, message: &str) -> Response {
    let corps = serde_json::json!({ "error": { "code": code, "message": message } });
    (statut, Json(corps)).into_response()
}

fn rendre(fait: Result<(), String>) -> Response {
    match fait {
        Ok(()) => StatusCode::NO_CONTENT.into_response(),
        Err(e) => refus(StatusCode::CONFLICT, "command_failed", &e),
    }
}

pub async fn lire(Path((conversation, id)): Path<(Uuid, String)>) -> Response {
    match commande::a_l_ecran(&id, conversation) {
        Some(etat) => Json(etat).into_response(),
        None => refus(
            StatusCode::NOT_FOUND,
            "not_found",
            "Cette commande est terminée.",
        ),
    }
}

pub async fn repondre(
    Path((conversation, id)): Path<(Uuid, String)>,
    Json(envoi): Json<Envoi>,
) -> Response {
    rendre(commande::repondre(&id, conversation, envoi.text.as_deref(), &envoi.keys).await)
}

pub async fn arreter(Path((conversation, id)): Path<(Uuid, String)>) -> Response {
    rendre(commande::arreter(&id, conversation))
}
