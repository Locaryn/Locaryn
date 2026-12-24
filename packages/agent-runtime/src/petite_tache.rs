//! Les petites demandes faites au modèle à côté de la conversation : titre,
//! résumé, juge d'objectif, suggestions, plan.
//!
//! Elles coupent la réflexion avec des réglages propres à llama.cpp. Un
//! fournisseur distant strict les refuse (« Unsupported parameter(s) :
//! `reasoning_budget` ») : titres, résumés et suggestions disparaissaient sans
//! un mot. La demande repart alors sans eux, et ce refus est retenu pour ne pas
//! payer deux requêtes à chaque fois.

use serde_json::{Value, json};
use std::collections::HashSet;
use std::sync::{LazyLock, Mutex, PoisonError};

const REGLAGES_LOCAUX: [&str; 2] = ["reasoning_budget", "chat_template_kwargs"];
/// Sans ces réglages, un modèle qui raisonne d'office a besoin de place avant
/// d'écrire sa réponse.
const JETONS_MIN: u64 = 600;

static REFUSES: LazyLock<Mutex<HashSet<String>>> = LazyLock::new(|| Mutex::new(HashSet::new()));

/// Envoie `corps` par `requete` (adresse, clé et délai déjà posés, sans corps).
/// Un refus dû aux réglages locaux donne lieu à un second envoi sans eux.
pub async fn envoyer(
    requete: reqwest::RequestBuilder,
    corps: Value,
) -> Result<reqwest::Response, reqwest::Error> {
    let Some(copie) = requete.try_clone() else {
        return requete.json(&corps).send().await;
    };
    let cible = cible(&requete, &corps);
    let connu = REFUSES
        .lock()
        .unwrap_or_else(PoisonError::into_inner)
        .contains(&cible);
    if connu {
        return requete.json(&sans_reglages_locaux(corps)).send().await;
    }
    let reponse = requete.json(&corps).send().await?;
    let refus = matches!(reponse.status().as_u16(), 400 | 422);
    if !refus || !REGLAGES_LOCAUX.iter().any(|r| corps.get(r).is_some()) {
        return Ok(reponse);
    }
    let seconde = copie.json(&sans_reglages_locaux(corps)).send().await?;
    if seconde.status().is_success() {
        tracing::info!(
            cible,
            "réglages de réflexion refusés : demandes faites sans eux"
        );
        REFUSES
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .insert(cible);
    }
    Ok(seconde)
}

/// Adresse et modèle : un même service peut accepter ces réglages pour un
/// modèle et les refuser pour un autre.
fn cible(requete: &reqwest::RequestBuilder, corps: &Value) -> String {
    let adresse = requete
        .try_clone()
        .and_then(|r| r.build().ok())
        .map(|r| r.url().to_string())
        .unwrap_or_default();
    format!("{adresse} {}", corps["model"].as_str().unwrap_or(""))
}

fn sans_reglages_locaux(mut corps: Value) -> Value {
    if let Some(objet) = corps.as_object_mut() {
        for reglage in REGLAGES_LOCAUX {
            objet.remove(reglage);
        }
        let place = objet
            .get("max_tokens")
            .and_then(Value::as_u64)
            .map(|jetons| jetons.max(JETONS_MIN));
        if let Some(place) = place {
            objet.insert("max_tokens".into(), json!(place));
        }
    }
    corps
}

#[cfg(test)]
mod tests {
    use super::envoyer;
    use axum::{Json, Router, http::StatusCode, routing::post};
    use serde_json::{Value, json};
    use std::sync::{Arc, Mutex};

    /// Un service qui refuse `reasoning_budget`, et note ce qu'il reçoit.
    async fn service_strict() -> (String, Arc<Mutex<Vec<Value>>>) {
        let recus = Arc::new(Mutex::new(Vec::new()));
        let journal = recus.clone();
        let app = Router::new().route(
            "/v1/chat/completions",
            post(move |Json(corps): Json<Value>| {
                let journal = journal.clone();
                async move {
                    let refuse = corps.get("reasoning_budget").is_some();
                    journal.lock().unwrap().push(corps);
                    if refuse {
                        StatusCode::BAD_REQUEST
                    } else {
                        StatusCode::OK
                    }
                }
            }),
        );
        let ecoute = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let adresse = format!(
            "http://{}/v1/chat/completions",
            ecoute.local_addr().unwrap()
        );
        tokio::spawn(async move { axum::serve(ecoute, app).await.unwrap() });
        (adresse, recus)
    }

    #[tokio::test]
    async fn un_fournisseur_strict_recoit_la_demande_sans_les_reglages_locaux() {
        let (adresse, recus) = service_strict().await;
        let client = reqwest::Client::new();
        let corps = json!({ "model": "m", "max_tokens": 40, "reasoning_budget": 0,
            "chat_template_kwargs": { "enable_thinking": false } });
        for _ in 0..2 {
            let reponse = envoyer(client.post(&adresse), corps.clone()).await.unwrap();
            assert!(reponse.status().is_success());
        }
        let recus = recus.lock().unwrap();
        // Un seul refus : la seconde demande part directement sans les réglages.
        assert_eq!(recus.len(), 3);
        assert_eq!(recus[2], json!({ "model": "m", "max_tokens": 600 }));
    }

    #[tokio::test]
    async fn un_refus_sans_rapport_reste_un_refus() {
        let (adresse, recus) = service_strict().await;
        let corps = json!({ "model": "autre", "messages": [] });
        let client = reqwest::Client::new();
        assert!(
            envoyer(client.post(&adresse), corps)
                .await
                .unwrap()
                .status()
                .is_success()
        );
        assert_eq!(recus.lock().unwrap().len(), 1);
    }
}
