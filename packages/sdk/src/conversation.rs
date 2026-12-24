//! Ce qu'un client de conversation demande au service : l'historique, la boîte
//! aux lettres d'une réponse en cours, sa reprise depuis un autre écran, la
//! fenêtre de contexte et les questions du modèle.

use crate::{LocarynClient, SdkError, STREAM_TIMEOUT};
use futures::TryStreamExt as _;
use locaryn_events::StreamEvent;
use locaryn_shared_types::{Message, TrustLevel};
use std::pin::Pin;
use std::time::Duration;

/// La réponse du modèle, événement par événement.
pub type FluxReponse =
    Pin<Box<dyn futures::Stream<Item = Result<StreamEvent, SdkError>> + Send + 'static>>;

/// Résumer une longue conversation occupe le modèle un bon moment.
const COMPRESSION_TIMEOUT: Duration = Duration::from_secs(600);

/// Un choix proposé par une question du modèle.
#[derive(Debug, Clone, PartialEq, Eq, serde::Deserialize)]
pub struct Choix {
    pub id: String,
    pub label: String,
    #[serde(default)]
    pub hint: Option<String>,
}

/// Une question du modèle qui attend une réponse (`GET /v1/attention`).
#[derive(Debug, Clone, PartialEq, Eq, serde::Deserialize)]
pub struct Question {
    pub id: String,
    #[serde(default)]
    pub session_id: Option<String>,
    pub title: String,
    #[serde(default)]
    pub detail: Option<String>,
    #[serde(default)]
    pub choices: Vec<Choix>,
    /// L'invite du champ libre, quand une réponse écrite est acceptée.
    #[serde(default)]
    pub free_text: Option<String>,
    /// La réponse est un secret : elle se tape masquée.
    #[serde(default)]
    pub secret: bool,
}

/// Ce que la conversation occupe de la fenêtre du modèle.
#[derive(Debug, Clone, Default, PartialEq, Eq, serde::Deserialize)]
pub struct Contexte {
    pub used: u64,
    #[serde(default)]
    pub window: Option<u64>,
    pub messages: usize,
    pub compressible: bool,
    #[serde(default)]
    pub parts: Option<Vec<locaryn_events::ContextPart>>,
}

/// Une commande que le modèle a laissée ouverte, telle qu'elle est à l'écran.
#[derive(Debug, Clone, PartialEq, Eq, serde::Deserialize)]
pub struct CommandeOuverte {
    pub session: String,
    /// `running`, `waiting` ou `exited`.
    pub state: String,
    #[serde(default)]
    pub code: Option<i32>,
    pub seconds: u64,
    #[serde(default)]
    pub question: Option<String>,
    /// La réponse attendue est un mot de passe.
    #[serde(default)]
    pub secret: bool,
    /// Un menu : des flèches plutôt qu'un texte.
    #[serde(default)]
    pub menu: bool,
    pub output: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, serde::Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum EtatSousAgent {
    EnCours,
    AttendUnAccord,
    Fini,
    Echec,
}

/// Un sous-agent de la réponse en cours. Son fil se suit comme celui d'une
/// conversation : [`LocarynClient::suivre`] avec son identifiant.
#[derive(Debug, Clone, serde::Deserialize)]
pub struct SousAgent {
    pub id: String,
    pub nom: String,
    #[serde(default)]
    pub etape: Option<String>,
    pub etat: EtatSousAgent,
    pub actions: usize,
    /// Le dernier outil utilisé : `{tool, args}`.
    #[serde(default)]
    pub outil: Option<serde_json::Value>,
    /// La demande d'accord qui l'arrête.
    #[serde(default)]
    pub accord: Option<StreamEvent>,
    pub secondes: u64,
}

#[derive(serde::Deserialize)]
struct PermissionParDefaut {
    default_trust: TrustLevel,
}

#[derive(serde::Deserialize)]
struct Retires {
    removed: u64,
}

#[derive(serde::Deserialize)]
struct Repris {
    withdrawn: bool,
}

#[derive(serde::Deserialize)]
struct PermissionEffective {
    effective: TrustLevel,
}

impl LocarynClient {
    async fn json<T: serde::de::DeserializeOwned>(
        &self,
        requete: reqwest::RequestBuilder,
    ) -> Result<T, SdkError> {
        let reponse = self.add_auth(requete).send().await?;
        if reponse.status().is_success() {
            Ok(reponse.json().await?)
        } else {
            Err(Self::decode_error(reponse).await)
        }
    }

    async fn sans_corps(&self, requete: reqwest::RequestBuilder) -> Result<(), SdkError> {
        let reponse = self.add_auth(requete).send().await?;
        if reponse.status().is_success() {
            Ok(())
        } else {
            Err(Self::decode_error(reponse).await)
        }
    }

    /// Les messages d'une conversation, du plus ancien au plus récent.
    pub async fn list_messages(&self, session_id: &str) -> Result<Vec<Message>, SdkError> {
        self.json(
            self.http
                .get(self.url(&format!("/v1/sessions/{session_id}/messages"))),
        )
        .await
    }

    /// Envoyer un message et suivre la réponse. `questions` : ce client sait
    /// afficher les questions du modèle et y répondre ([`Self::questions`]).
    pub async fn converser(
        &self,
        session_id: &str,
        contenu: &str,
        questions: bool,
    ) -> Result<FluxReponse, SdkError> {
        // Ses conversations sont celles du service : une réponse que rien ne
        // garderait vaut moins qu'un refus.
        self.envoyer(
            session_id,
            serde_json::json!({ "content": contenu, "questions": questions, "must_exist": true }),
        )
        .await
    }

    pub(crate) async fn envoyer(
        &self,
        session_id: &str,
        corps: serde_json::Value,
    ) -> Result<FluxReponse, SdkError> {
        let reponse = self
            .add_auth(
                self.http
                    .post(self.url(&format!("/v1/sessions/{session_id}/messages")))
                    // Le délai du client couvre la requête *et* la lecture du
                    // flux : à 30 s, toute réponse un peu longue était coupée,
                    // et un premier message qui attend le chargement du modèle
                    // annulait ce chargement.
                    .timeout(STREAM_TIMEOUT)
                    .json(&corps),
            )
            .send()
            .await?;
        if !reponse.status().is_success() {
            return Err(Self::decode_error(reponse).await);
        }
        Ok(Box::pin(
            locaryn_events::sse_stream(reponse.bytes_stream()).map_err(SdkError::from),
        ))
    }

    /// La réponse en cours d'une conversation, depuis son début. `None` quand
    /// rien ne s'y écrit.
    pub async fn suivre(&self, session_id: &str) -> Result<Option<FluxReponse>, SdkError> {
        let reponse = self
            .add_auth(
                self.http
                    .get(self.url(&format!("/v1/sessions/{session_id}/live")))
                    .timeout(STREAM_TIMEOUT),
            )
            .send()
            .await?;
        if reponse.status() == reqwest::StatusCode::NO_CONTENT {
            return Ok(None);
        }
        if !reponse.status().is_success() {
            return Err(Self::decode_error(reponse).await);
        }
        Ok(Some(Box::pin(
            locaryn_events::sse_stream(reponse.bytes_stream()).map_err(SdkError::from),
        )))
    }

    /// Remettre un message au modèle qui travaille : il le lit à sa prochaine
    /// étape, et le flux l'annonce par `mail_read`.
    pub async fn deposer(&self, session_id: &str, id: &str, texte: &str) -> Result<(), SdkError> {
        let corps = serde_json::json!({ "id": id, "text": texte });
        self.sans_corps(
            self.http
                .post(self.url(&format!("/v1/sessions/{session_id}/mailbox")))
                .json(&corps),
        )
        .await
    }

    /// Reprendre un message pas encore lu. Faux : le modèle l'a déjà lu.
    pub async fn reprendre(&self, session_id: &str, id: &str) -> Result<bool, SdkError> {
        let repris: Repris = self
            .json(
                self.http
                    .delete(self.url(&format!("/v1/sessions/{session_id}/mailbox/{id}"))),
            )
            .await?;
        Ok(repris.withdrawn)
    }

    pub async fn contexte(&self, session_id: &str) -> Result<Contexte, SdkError> {
        self.json(
            self.http
                .get(self.url(&format!("/v1/sessions/{session_id}/context"))),
        )
        .await
    }

    /// Résumer les échanges anciens. Rend le nombre de messages remplacés.
    pub async fn compresser(&self, session_id: &str) -> Result<u64, SdkError> {
        let retires: Retires = self
            .json(
                self.http
                    .post(self.url(&format!("/v1/sessions/{session_id}/compress")))
                    .timeout(COMPRESSION_TIMEOUT),
            )
            .await?;
        Ok(retires.removed)
    }

    /// La permission effective d'une conversation : la sienne, ou celle du projet.
    pub async fn permission(&self, session_id: &str) -> Result<TrustLevel, SdkError> {
        let p: PermissionEffective = self
            .json(
                self.http
                    .get(self.url(&format!("/v1/sessions/{session_id}/trust"))),
            )
            .await?;
        Ok(p.effective)
    }

    /// La permission des nouvelles conversations.
    pub async fn permission_par_defaut(&self) -> Result<TrustLevel, SdkError> {
        let p: PermissionParDefaut = self
            .json(self.http.get(self.url("/v1/assistance/default-trust")))
            .await?;
        Ok(p.default_trust)
    }

    /// Les sous-agents au travail pour cette conversation.
    pub async fn sous_agents(&self, session_id: &str) -> Result<Vec<SousAgent>, SdkError> {
        self.json(
            self.http
                .get(self.url(&format!("/v1/sessions/{session_id}/agents"))),
        )
        .await
    }

    /// Une commande encore ouverte. `None` : elle est finie.
    pub async fn commande(
        &self,
        conversation: &str,
        commande: &str,
    ) -> Result<Option<CommandeOuverte>, SdkError> {
        let adresse = self.adresse_de_commande(conversation, commande);
        let lue = self.json(self.http.get(adresse)).await;
        match lue {
            Ok(c) => Ok(Some(c)),
            Err(SdkError::Api { status: 404, .. }) => Ok(None),
            Err(e) => Err(e),
        }
    }

    fn adresse_de_commande(&self, conversation: &str, commande: &str) -> String {
        self.url(&format!("/v1/sessions/{conversation}/commands/{commande}"))
    }

    /// Répondre soi-même à une commande : un texte validé par Entrée, ou des
    /// touches (`up`, `enter`, `ctrl+c`…).
    pub async fn repondre_commande(
        &self,
        conversation: &str,
        commande: &str,
        texte: Option<&str>,
        touches: &[&str],
    ) -> Result<(), SdkError> {
        let corps = serde_json::json!({ "text": texte, "keys": touches });
        let adresse = self.adresse_de_commande(conversation, commande);
        self.sans_corps(self.http.post(adresse).json(&corps)).await
    }

    pub async fn arreter_commande(
        &self,
        conversation: &str,
        commande: &str,
    ) -> Result<(), SdkError> {
        let adresse = self.adresse_de_commande(conversation, commande);
        self.sans_corps(self.http.delete(adresse)).await
    }

    /// Les questions du modèle en attente, toutes conversations confondues.
    pub async fn questions(&self) -> Result<Vec<Question>, SdkError> {
        self.json(self.http.get(self.url("/v1/attention"))).await
    }

    pub async fn repondre_question(
        &self,
        id: &str,
        choix: Option<&str>,
        texte: Option<&str>,
    ) -> Result<(), SdkError> {
        let corps = serde_json::json!({ "choice": choix, "text": texte });
        self.sans_corps(
            self.http
                .post(self.url(&format!("/v1/attention/{id}")))
                .json(&corps),
        )
        .await
    }

    /// Écarter une question : le modèle continue avec l'option la plus prudente.
    pub async fn passer_question(&self, id: &str) -> Result<(), SdkError> {
        self.sans_corps(self.http.delete(self.url(&format!("/v1/attention/{id}"))))
            .await
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn une_question_du_service_se_lit() {
        let q: Question = serde_json::from_str(
            r#"{"id":"a","project_id":null,"session_id":"s","urgency":"question",
                "title":"Quel format ?","detail":null,
                "choices":[{"id":"1","label":"JSON","hint":null}],
                "free_text":"Autre","asked_at":"0","blocking":true,"secret":false}"#,
        )
        .expect("question lisible");
        assert_eq!(q.choices[0].label, "JSON");
        assert_eq!(q.free_text.as_deref(), Some("Autre"));
    }

    #[test]
    fn un_contexte_sans_fenetre_connue_se_lit() {
        let c: Contexte = serde_json::from_str(
            r#"{"used":12,"window":null,"messages":2,"compressible":false,"parts":null,
                "deferred_tokens":0,"deferred_count":0}"#,
        )
        .expect("contexte lisible");
        assert_eq!((c.used, c.window), (12, None));
    }
}
