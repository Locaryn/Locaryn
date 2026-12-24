//! Les questions du modèle, posées à la personne par le client qui la sert.
//!
//! Le service n'a pas d'écran, mais le navigateur ou le téléphone qui a envoyé
//! le message en a un. Un client qui sait poser une question le dit en envoyant
//! son message (`questions: true`) : `ask_user` attend alors ici, le client lit
//! ce qui attend et rapporte la réponse. Un client qui ne le dit pas garde
//! l'ancien comportement — le modèle apprend qu'il n'y a personne à qui
//! demander —, sinon sa réponse resterait suspendue sans que rien ne s'affiche.
//!
//!   GET    /v1/attention        — ce qui attend, du plus ancien au plus récent
//!   POST   /v1/attention/:id    — répondre {choice?, text?}
//!   DELETE /v1/attention/:id    — passer
//!
//! Même forme que l'îlot du bureau : un seul composant l'affiche partout.

use axum::extract::Path;
use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use axum::Json;
use locaryn_agent_runtime::question::{QuestionGate, QuestionOutcome, QuestionRequest, Urgency};
use serde::{Deserialize, Serialize};
use std::sync::{LazyLock, Mutex, MutexGuard};
use tokio::sync::oneshot;
use uuid::Uuid;

#[derive(Debug, Clone, Serialize)]
struct Choix {
    id: String,
    label: String,
    hint: Option<String>,
}

/// Une question en attente, telle que l'interface la lit.
#[derive(Debug, Clone, Serialize)]
pub struct Question {
    id: String,
    project_id: Option<String>,
    session_id: Option<String>,
    urgency: &'static str,
    title: String,
    detail: Option<String>,
    choices: Vec<Choix>,
    free_text: Option<String>,
    /// Secondes Unix.
    asked_at: String,
    blocking: bool,
    secret: bool,
}

#[derive(Debug, Default, Deserialize)]
pub struct Reponse {
    #[serde(default)]
    choice: Option<String>,
    #[serde(default)]
    text: Option<String>,
}

struct EnAttente {
    question: Question,
    repondeur: oneshot::Sender<QuestionOutcome>,
}

/// En mémoire, dans l'ordre d'arrivée : au redémarrage du service, le travail
/// qui attendait la réponse n'existe plus.
static ATTENTES: LazyLock<Mutex<Vec<EnAttente>>> = LazyLock::new(|| Mutex::new(Vec::new()));

fn verrou() -> MutexGuard<'static, Vec<EnAttente>> {
    ATTENTES.lock().unwrap_or_else(|e| e.into_inner())
}

fn retirer(id: &str) -> Option<EnAttente> {
    let mut attentes = verrou();
    let rang = attentes.iter().position(|a| a.question.id == id)?;
    Some(attentes.remove(rang))
}

/// Remet l'issue à l'outil qui attend. Faux quand plus personne n'attend.
fn regler(id: &str, issue: QuestionOutcome) -> bool {
    retirer(id).is_some_and(|a| a.repondeur.send(issue).is_ok())
}

/// La réponse de cette conversation est arrêtée : ses questions tombent, sinon
/// l'outil attendrait encore et l'arrêt ne ferait rien.
pub fn abandonner_la_session(session: Uuid) {
    let session = session.to_string();
    let ids: Vec<String> = verrou()
        .iter()
        .filter(|a| a.question.session_id.as_deref() == Some(session.as_str()))
        .map(|a| a.question.id.clone())
        .collect();
    for id in ids {
        regler(
            &id,
            QuestionOutcome::Unanswered {
                reason: "l'utilisateur a arrêté la réponse".into(),
            },
        );
    }
}

fn question(req: QuestionRequest) -> Question {
    Question {
        id: req.id,
        project_id: req.project_id,
        session_id: req.session_id,
        urgency: match req.urgency {
            Urgency::Question => "question",
            Urgency::Erreur => "erreur",
        },
        title: req.title,
        detail: req.detail,
        choices: req
            .choices
            .into_iter()
            .map(|c| Choix {
                id: c.id,
                label: c.label,
                hint: c.hint,
            })
            .collect(),
        free_text: req.free_text,
        asked_at: chrono::Utc::now().timestamp().to_string(),
        blocking: true,
        secret: req.secret,
    }
}

/// Efface la question quand plus rien ne l'attend : la page fermée emporte la
/// réponse en cours, et sa question ne doit pas rester à l'écran des autres.
struct Ecriteau(String);

impl Drop for Ecriteau {
    fn drop(&mut self) {
        retirer(&self.0);
    }
}

/// La porte des clients qui savent poser une question.
pub struct PorteDuClient;

#[async_trait::async_trait]
impl QuestionGate for PorteDuClient {
    async fn ask(&self, req: QuestionRequest) -> QuestionOutcome {
        let (repondeur, reponse) = oneshot::channel();
        let question = question(req);
        let _ecriteau = Ecriteau(question.id.clone());
        verrou().push(EnAttente {
            question,
            repondeur,
        });
        reponse
            .await
            .unwrap_or_else(|_| QuestionOutcome::Unanswered {
                reason: "la question a été retirée sans réponse".into(),
            })
    }
}

/// GET /v1/attention
pub async fn lister() -> Json<Vec<Question>> {
    Json(verrou().iter().map(|a| a.question.clone()).collect())
}

fn issue_http(reglee: bool) -> Response {
    if reglee {
        return StatusCode::NO_CONTENT.into_response();
    }
    (
        StatusCode::NOT_FOUND,
        Json(serde_json::json!({ "error": {
            "code": "not_found",
            "message": "cette question n'attend plus de réponse"
        } })),
    )
        .into_response()
}

/// POST /v1/attention/:id
pub async fn repondre(Path(id): Path<String>, Json(r): Json<Reponse>) -> Response {
    issue_http(regler(
        &id,
        QuestionOutcome::Answered {
            choice: r.choice,
            text: r.text,
        },
    ))
}

/// DELETE /v1/attention/:id
pub async fn passer(Path(id): Path<String>) -> Response {
    issue_http(regler(
        &id,
        QuestionOutcome::Unanswered {
            reason: "l'utilisateur a écarté la question sans répondre : continuez avec l'option \
                     la plus prudente, et dites ce que vous avez supposé"
                .into(),
        },
    ))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn demande(session: Uuid) -> QuestionRequest {
        QuestionRequest {
            id: Uuid::new_v4().to_string(),
            project_id: None,
            session_id: Some(session.to_string()),
            urgency: Urgency::Question,
            title: "Quel format ?".into(),
            detail: None,
            choices: Vec::new(),
            free_text: Some("Autre".into()),
            secret: false,
        }
    }

    fn en_attente(id: &str) -> bool {
        verrou().iter().any(|a| a.question.id == id)
    }

    async fn poser(req: QuestionRequest) -> tokio::task::JoinHandle<QuestionOutcome> {
        let id = req.id.clone();
        let tache = tokio::spawn(async move { PorteDuClient.ask(req).await });
        while !en_attente(&id) {
            tokio::task::yield_now().await;
        }
        tache
    }

    #[tokio::test]
    async fn la_reponse_arrive_a_l_outil_une_seule_fois() {
        let req = demande(Uuid::new_v4());
        let id = req.id.clone();
        let tache = poser(req).await;
        let reponse = || Reponse {
            choice: Some("JSON".into()),
            text: None,
        };
        let premiere = repondre(Path(id.clone()), Json(reponse())).await;
        assert_eq!(premiere.status(), StatusCode::NO_CONTENT);
        assert!(tache.await.expect("tâche").is_answered());
        let seconde = repondre(Path(id), Json(reponse())).await;
        assert_eq!(seconde.status(), StatusCode::NOT_FOUND);
    }

    #[tokio::test]
    async fn arreter_la_reponse_libere_ses_questions_et_elles_seules() {
        let (ici, ailleurs) = (Uuid::new_v4(), Uuid::new_v4());
        let autre = demande(ailleurs);
        let id_autre = autre.id.clone();
        let tache = poser(demande(ici)).await;
        let tache_autre = poser(autre).await;
        abandonner_la_session(ici);
        assert!(!tache.await.expect("tâche").is_answered());
        assert!(en_attente(&id_autre));
        tache_autre.abort();
    }

    #[tokio::test]
    async fn un_client_parti_emporte_sa_question() {
        let req = demande(Uuid::new_v4());
        let id = req.id.clone();
        let tache = poser(req).await;
        tache.abort();
        assert!(tache.await.is_err());
        assert!(!en_attente(&id));
    }
}
