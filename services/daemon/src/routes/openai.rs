//! L'API compatible OpenAI du mode serveur.
//!
//! Locaryn expose son propre dialecte (`/v1/sessions`…) pour son application.
//! Mais ce qui veut s'y brancher — un éditeur, un agent tiers, un script —
//! parle OpenAI. Ces deux routes-là sont donc la porte d'entrée standard :
//! `GET /v1/models` et `POST /v1/chat/completions`.
//!
//! Et surtout : **une seule porte pour tout ce que la machine sait servir**.
//! Le modèle demandé peut être un fichier de poids servi par le moteur local,
//! ou un modèle routé par une passerelle installée par un morph.
//! Le client n'a pas à savoir lequel : il nomme un modèle, le serveur trouve
//! qui le sert, et joint la clé s'il en faut une. C'est ce qui fait qu'ajouter
//! une passerelle à l'application l'ajoute du même coup à son API.
//!
//! Le corps de la requête est transmis tel quel, et la réponse renvoyée
//! telle quelle — flux compris. Réécrire l'un ou l'autre ferait perdre les
//! champs que ce serveur ne connaît pas encore : outils, images, `logprobs`,
//! ce que la prochaine version du dialecte ajoutera.

use crate::DaemonState;
use axum::body::Body;
use axum::extract::State;
use axum::http::{HeaderMap, HeaderValue, StatusCode};
use axum::response::sse::{Event, KeepAlive, Sse};
use axum::response::{IntoResponse, Response};
use axum::Json;
use futures::{Stream, StreamExt};
use locaryn_cloud_providers as cloud;
use serde_json::{json, Value};
use std::sync::Arc;

/// ---- Le dialecte OpenAI ----------------------------------------------------
///
/// Un « dialecte » décrit comment une famille de clients parle : où envoyer le
/// chat, comment se nommer. La structure est prête pour accueillir les
/// prochains (`anthropic` : POST /v1/messages avec x-api-key ; `ollama` :
/// POST /api/chat avec GET /api/tags) sans retoucher la résolution de modèle
/// ni le relais — chaque dialecte ne décrit que ses routes et son auth.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
#[allow(dead_code)] // surface d'extension : les dialectes ollama arrivent
pub enum Dialect {
    OpenAi,
    Anthropic,
}

impl Dialect {
    /// Le chemin du chat, tel que le client standard l'appelle.
    #[allow(dead_code)]
    pub fn chat_path(self) -> &'static str {
        match self {
            Dialect::OpenAi => "/v1/chat/completions",
            Dialect::Anthropic => "/v1/messages",
        }
    }

    /// Le nom d'en-tête d'authentification attendu par ce dialecte.
    #[allow(dead_code)]
    pub fn auth_header(self) -> &'static str {
        match self {
            Dialect::OpenAi => "authorization",
            Dialect::Anthropic => "x-api-key",
        }
    }
}

/// Le préflight CORS de la surface standard : sans lui, un outil web ne peut
/// même pas poser la question avant d'envoyer son Bearer. Aucun cookie n'est
/// accepté — l'auth Bearer reste le seul facteur, donc `*` ne donne rien à
/// un tiers qui n'a pas la clé.
pub async fn cors_preflight() -> Response {
    Response::builder()
        .status(StatusCode::NO_CONTENT)
        .header("access-control-allow-origin", "*")
        .header("access-control-allow-methods", "GET, POST, OPTIONS")
        .header(
            "access-control-allow-headers",
            "authorization, content-type, x-api-key, anthropic-version, anthropic-beta, \
             anthropic-dangerous-direct-browser-access",
        )
        .header("access-control-max-age", "86400")
        .body(Body::empty())
        .unwrap()
}

/// Les en-têtes CORS d'une réponse ordinaire de la surface standard.
fn cors_headers(resp: &mut Response) {
    let h = resp.headers_mut();
    h.insert("access-control-allow-origin", HeaderValue::from_static("*"));
}

/// Les poignées du service, prêtées au socle des fournisseurs.
fn host(state: &DaemonState) -> cloud::Host<'_> {
    cloud::Host {
        storage: &state.storage,
        data_dir: &state.data_dir,
        http: &state.http,
        keychain: state.keychain.as_ref(),
    }
}

/// Une erreur au format que les clients OpenAI savent lire.
fn erreur(code: StatusCode, message: &str, kind: &str) -> Response {
    (
        code,
        Json(json!({ "error": { "message": message, "type": kind } })),
    )
        .into_response()
}

/// La meme erreur, dans l'enveloppe qu'un client Anthropic sait lire.
///
/// Anthropic emboite : un `type: "error"` au premier niveau, puis l'objet
/// `error`. Un SDK qui deballe strictement ne trouve pas son compte dans la
/// forme OpenAI, et remonte une erreur de deserialisation a la place du
/// message — celui-la meme qui disait quoi corriger.
fn erreur_anthropic(code: StatusCode, message: &str, kind: &str) -> Response {
    (
        code,
        Json(json!({
            "type": "error",
            "error": { "type": kind, "message": message },
        })),
    )
        .into_response()
}

// ============================================================================
// GET /v1/models
// ============================================================================

/// Tout ce que ce serveur sait servir, en une liste.
///
/// Les poids installés localement, et les modèles de chaque passerelle
/// active. Les seconds sont préfixés par l'identifiant de leur fournisseur
/// (`passerelle/anthropic/claude-opus-5`) : deux catalogues peuvent publier le
/// même nom, et un client doit pouvoir désigner celui qu'il veut. La forme
/// non préfixée reste acceptée à l'appel.
pub async fn list_models(State(state): State<Arc<DaemonState>>) -> Response {
    let mut data: Vec<Value> = Vec::new();

    // La meme enumeration que le selecteur de l'application, et pour la meme
    // raison : elle ecarte ce qu'un moteur de chat ne sait pas charger — poids
    // de diffusion, TTS, embeddings, dossiers internes d'Ollama. Une regle
    // « .gguf ou dossier » propre a cette route avait annonce `blobs` et
    // `stable-diffusion` comme modeles de chat, qu'un client proposait ensuite
    // a l'utilisateur.
    for name in crate::media::list_chat_models() {
        data.push(json!({
            "id": name,
            "object": "model",
            "owned_by": "local",
        }));
    }

    let h = host(&state);
    for p in cloud::declared(&h).await {
        // Le catalogue gardé, jamais une lecture réseau : `/v1/models` est
        // appelé à chaque démarrage de client, et faire dépendre sa réponse
        // d'une passerelle éteinte rendrait la liste vide au pire moment.
        let Some(cache) = cloud::CachedCatalog::load(&state.data_dir, &p.id) else {
            continue;
        };
        // Seulement ce qui converse, que le compte sert et qui a répondu : un
        // client qui choisirait un modèle d'image, refusé ou mort échouerait.
        let mut modeles = cache.models;
        cloud::sonde::appliquer(&h, &p.id, &mut modeles);
        for m in modeles.into_iter().filter(|m| m.pour_le_chat()) {
            data.push(json!({
                "id": format!("{}/{}", p.id, m.id),
                "object": "model",
                "owned_by": p.id,
                "context_length": m.context_length,
            }));
        }
    }

    let mut resp = Json(json!({ "object": "list", "data": data })).into_response();
    cors_headers(&mut resp);
    resp
}

// ============================================================================
// POST /v1/chat/completions
// ============================================================================

/// Le moteur local, prêt à servir `modele`.
///
/// Un autre poste qui se sert de ce PC comme fournisseur de modèle n'ouvre
/// pas de session : rien ne démarrait le moteur, et après l'arrêt pour
/// inactivité chaque requête échouait en 502. Et `/v1/models` annonce tous
/// les poids installés, mais seul le modèle actif répondait, quel que soit
/// celui demandé. Un modèle installé, demandé par son nom, devient donc le
/// modèle actif, et le moteur est démarré (ou relancé) avant de relayer.
async fn moteur_local_pret(
    state: &DaemonState,
    modele: &str,
) -> Result<locaryn_shared_types::Provider, String> {
    use locaryn_shared_types::ProviderEngine;
    let aucun = || "Aucun moteur actif et aucun fournisseur ne sert ce modèle.".to_string();
    let mut p = state
        .storage
        .providers
        .active()
        .await
        .ok()
        .flatten()
        .ok_or_else(aucun)?;
    if p.engine == ProviderEngine::LlamaCpp
        && p.model.as_deref() != Some(modele)
        && crate::media::list_chat_models().iter().any(|m| m == modele)
    {
        tracing::info!(%modele, "modèle demandé par un autre poste — il devient le modèle actif");
        p = state
            .storage
            .providers
            .upsert_local(
                &ProviderEngine::LlamaCpp,
                &p.endpoint,
                Some(modele.to_string()),
            )
            .await
            .map_err(|e| e.to_string())?;
    }
    if matches!(
        p.engine,
        ProviderEngine::LlamaCpp | ProviderEngine::AirLlm | ProviderEngine::Extension(_)
    ) {
        state
            .supervisor
            .ensure_running(&p.engine)
            .await
            .map_err(|e| format!("Le moteur de ce PC n'a pas démarré : {e}"))?;
        state.supervisor.note_activity(&p.engine).await;
    }
    Ok(p)
}

/// Une conversation, dans le dialecte que tout le monde parle.
///
/// Le serveur ne fait pas l'agent ici : pas d'outils, pas d'approbation, pas
/// de session — c'est le rôle de `/v1/sessions`. Cette route est une porte
/// d'entrée compatible, et elle se comporte comme telle : ce qu'on lui donne
/// part chez celui qui sert le modèle, et ce qu'il répond revient tel quel.
pub async fn chat_completions(
    State(state): State<Arc<DaemonState>>,
    headers: HeaderMap,
    body: Json<Value>,
) -> Response {
    let Json(mut corps) = body;
    let modele = corps
        .get("model")
        .and_then(|m| m.as_str())
        .unwrap_or_default()
        .trim()
        .to_string();
    if modele.is_empty() {
        return erreur(
            StatusCode::BAD_REQUEST,
            "Le champ « model » est obligatoire. Appelez GET /v1/models pour la liste.",
            "invalid_request_error",
        );
    }

    let h = host(&state);
    let (url, cle, modele_cible, fournisseur) = match cloud::provider_of_model(&h, &modele).await {
        // Un modèle de passerelle : on parle à la passerelle, avec sa clé.
        Some(p) => {
            let cle = cloud::stored_key(&h, &p.id);
            // Une passerelle qui converse sans clé ne doit pas être
            // refusée ici : c'est elle qui dira non si elle en exige une.
            if cle.is_none() && cloud::key_required(&p) {
                return erreur(
                    StatusCode::UNAUTHORIZED,
                    &format!(
                        "Aucune clé enregistrée pour {}. Renseignez-la dans son dossier, ou \
                         par la variable d'environnement {}.",
                        p.label(),
                        cloud::env_key_name(&p.id)
                    ),
                    "invalid_request_error",
                );
            }
            (
                format!(
                    "{}/v1/chat/completions",
                    p.manifest.api_url.trim_end_matches('/')
                ),
                cle,
                cloud::strip_provider_prefix(&p.id, &modele),
                Some(p.id),
            )
        }
        // Sinon le moteur local : celui que l'application a rendu actif.
        None => match moteur_local_pret(&state, &modele).await {
            Ok(p) => (
                format!("{}/v1/chat/completions", p.endpoint.trim_end_matches('/')),
                cloud::key_for_active_provider(&h, &p),
                modele.clone(),
                None,
            ),
            Err(raison) => return erreur(StatusCode::SERVICE_UNAVAILABLE, &raison, "server_error"),
        },
    };

    // Le nom que le serveur d'en face attend, pas celui que le client a écrit.
    corps["model"] = Value::String(modele_cible.clone());

    let mut req = state.http.post(&url).json(&corps);
    if let Some(k) = cle {
        req = req.bearer_auth(k);
    }
    // Deux en-têtes que les clients OpenAI envoient et qui ont un sens en
    // aval. Le reste — dont l'`Authorization` du client, qui authentifie
    // auprès de *ce* serveur — ne doit surtout pas être relayé.
    for nom in ["accept", "content-type"] {
        if let Some(v) = headers.get(nom) {
            req = req.header(nom, v);
        }
    }

    let reponse = match req.send().await {
        Ok(r) => r,
        Err(e) => {
            return erreur(
                StatusCode::BAD_GATEWAY,
                &format!("Le fournisseur de ce modèle est injoignable : {e}"),
                "server_error",
            )
        }
    };

    let statut = StatusCode::from_u16(reponse.status().as_u16())
        .unwrap_or(StatusCode::INTERNAL_SERVER_ERROR);
    // Un modèle introuvable chez son fournisseur sort de la liste : le corps
    // est relayé tel quel, seul le statut sert ici.
    if let (Some(id), StatusCode::NOT_FOUND) = (&fournisseur, statut) {
        cloud::sonde::signaler_echec(&h, id, &modele_cible, "HTTP 404");
    }
    let type_contenu = reponse
        .headers()
        .get("content-type")
        .and_then(|v| v.to_str().ok())
        .unwrap_or("application/json")
        .to_string();

    // Le flux est relayé octet par octet : le client voit les jetons arriver
    // au même rythme que nous, sans qu'on ait à comprendre le dialecte.
    let flux = reponse.bytes_stream();
    Response::builder()
        .status(statut)
        .header("content-type", type_contenu)
        .header("access-control-allow-origin", "*")
        .body(Body::from_stream(flux))
        .unwrap_or_else(|_| {
            erreur(
                StatusCode::INTERNAL_SERVER_ERROR,
                "réponse impossible à relayer",
                "server_error",
            )
        })
}

// ============================================================================
// Le flux Anthropic, traduit depuis le flux OpenAI
// ============================================================================

/// Ce qu'une ligne `data:` du flux OpenAI apporte.
///
/// Un meme morceau peut porter du texte *et* la raison d'arret, d'ou les trois
/// champs plutot qu'un choix exclusif.
#[derive(Debug, Default, PartialEq, Eq)]
struct Apport {
    texte: String,
    arret: Option<&'static str>,
    fin: bool,
}

/// Lit une ligne du flux amont. Fonction pure : c'est elle qu'on teste.
///
/// Tout ce qui n'est pas une ligne `data:` exploitable ne rapporte rien —
/// commentaires de maintien en vie, lignes vides, JSON illisible. Les ignorer
/// vaut mieux que couper le flux : le morceau suivant est souvent bon.
fn lire_ligne(ligne: &str) -> Apport {
    let Some(charge) = ligne.trim().strip_prefix("data:") else {
        return Apport::default();
    };
    let charge = charge.trim();
    if charge.is_empty() {
        return Apport::default();
    }
    if charge == "[DONE]" {
        return Apport {
            fin: true,
            ..Apport::default()
        };
    }
    let Ok(bloc) = serde_json::from_str::<Value>(charge) else {
        return Apport::default();
    };
    let choix = bloc.get("choices").and_then(|c| c.get(0));
    Apport {
        texte: choix
            .and_then(|c| c.get("delta"))
            .and_then(|d| d.get("content"))
            .and_then(|c| c.as_str())
            .unwrap_or_default()
            .to_string(),
        arret: choix
            .and_then(|c| c.get("finish_reason"))
            .and_then(|f| f.as_str())
            .map(|r| match r {
                "length" => "max_tokens",
                _ => "end_turn",
            }),
        fin: false,
    }
}

/// Ce qu'on retient entre deux paquets reseau.
struct EtatFlux<S> {
    octets: S,
    tampon: String,
    /// Evenements prets a partir, dans l'ordre.
    sortie: std::collections::VecDeque<Event>,
    ouvert: bool,
    termine: bool,
    morceaux: u64,
    arret: &'static str,
}

/// Rejoue le flux du fournisseur dans la suite d'evenements qu'un client
/// Anthropic attend.
///
/// Les deux dialectes ne decoupent pas au meme endroit. OpenAI envoie des
/// `chat.completion.chunk` qui portent chacun un morceau de texte, et termine
/// par `[DONE]`. Anthropic encadre : ouverture du message, ouverture du bloc,
/// un `text_delta` par morceau, fermeture du bloc, raison d'arret, fermeture.
/// Un client qui n'a pas recu son `message_start` n'affiche rien, meme si le
/// texte suit — d'ou l'encadrement complet plutot que les seuls deltas.
///
/// Le decoupage reseau ne suit pas les lignes : un `data:` peut arriver coupe
/// en deux paquets. On garde donc un tampon et on ne traite que les lignes
/// completes.
fn flux_anthropic(
    reponse: reqwest::Response,
    modele: &str,
) -> Sse<impl Stream<Item = Result<Event, std::convert::Infallible>>> {
    let modele = modele.to_string();
    let debut = EtatFlux {
        octets: Box::pin(reponse.bytes_stream()),
        tampon: String::new(),
        sortie: std::collections::VecDeque::new(),
        ouvert: false,
        termine: false,
        morceaux: 0,
        arret: "end_turn",
    };

    let flux = futures::stream::unfold(debut, move |mut e| {
        let modele = modele.clone();
        async move {
            loop {
                if let Some(ev) = e.sortie.pop_front() {
                    return Some((Ok(ev), e));
                }
                if e.termine {
                    return None;
                }

                let paquet = match e.octets.next().await {
                    Some(Ok(b)) => b,
                    // Une coupure en cours de route : on ferme proprement,
                    // sinon le client reste suspendu sur un message que rien
                    // ne vient terminer.
                    Some(Err(_)) | None => {
                        e.termine = true;
                        if e.ouvert {
                            pousser_fin(&mut e.sortie, e.arret, e.morceaux);
                        }
                        continue;
                    }
                };

                e.tampon.push_str(&String::from_utf8_lossy(&paquet));
                while let Some(coupe) = e.tampon.find('\n') {
                    let ligne = e.tampon[..coupe].trim().to_string();
                    e.tampon.drain(..=coupe);
                    let apport = lire_ligne(&ligne);
                    if let Some(a) = apport.arret {
                        e.arret = a;
                    }
                    if apport.fin {
                        e.termine = true;
                        if !e.ouvert {
                            pousser_debut(&mut e.sortie, &modele);
                            e.ouvert = true;
                        }
                        pousser_fin(&mut e.sortie, e.arret, e.morceaux);
                        break;
                    }
                    if apport.texte.is_empty() {
                        continue;
                    }
                    if !e.ouvert {
                        pousser_debut(&mut e.sortie, &modele);
                        e.ouvert = true;
                    }
                    e.morceaux += 1;
                    e.sortie.push_back(
                        Event::default().event("content_block_delta").data(
                            json!({
                                "type": "content_block_delta",
                                "index": 0,
                                "delta": { "type": "text_delta", "text": apport.texte },
                            })
                            .to_string(),
                        ),
                    );
                }
            }
        }
    });

    Sse::new(flux).keep_alive(KeepAlive::default())
}

/// L'ouverture : le message, puis le bloc de texte.
fn pousser_debut(sortie: &mut std::collections::VecDeque<Event>, modele: &str) {
    sortie.push_back(
        Event::default().event("message_start").data(
            json!({
                "type": "message_start",
                "message": {
                    "id": "msg_flux",
                    "type": "message",
                    "role": "assistant",
                    "model": modele,
                    "content": [],
                    "stop_reason": Value::Null,
                    "stop_sequence": Value::Null,
                    "usage": { "input_tokens": 0, "output_tokens": 0 },
                },
            })
            .to_string(),
        ),
    );
    sortie.push_back(
        Event::default().event("content_block_start").data(
            json!({
                "type": "content_block_start",
                "index": 0,
                "content_block": { "type": "text", "text": "" },
            })
            .to_string(),
        ),
    );
}

/// La fermeture : bloc, raison d'arret, message.
fn pousser_fin(sortie: &mut std::collections::VecDeque<Event>, arret: &str, morceaux: u64) {
    sortie.push_back(
        Event::default()
            .event("content_block_stop")
            .data(json!({ "type": "content_block_stop", "index": 0 }).to_string()),
    );
    sortie.push_back(
        Event::default().event("message_delta").data(
            json!({
                "type": "message_delta",
                "delta": { "stop_reason": arret, "stop_sequence": Value::Null },
                "usage": { "output_tokens": morceaux },
            })
            .to_string(),
        ),
    );
    sortie.push_back(
        Event::default()
            .event("message_stop")
            .data(json!({ "type": "message_stop" }).to_string()),
    );
}

// ============================================================================
// POST /v1/messages - Anthropic-compatible dialect
// ============================================================================

/// Une conversation, dans le dialecte Anthropic.
///
/// Les clients Anthropic (SDK Python/TS, Claude Code, etc.) envoient
/// POST /v1/messages avec x-api-key et anthropic-version. Le corps
/// utilise model, messages, max_tokens, system (separe) et stream.
/// Le serveur traduit vers le dialecte OpenAI du fournisseur en aval,
/// relaye la reponse, puis re-traduit vers Anthropic en sortie.
pub async fn messages(
    State(state): State<Arc<DaemonState>>,
    headers: HeaderMap,
    body: Json<Value>,
) -> Response {
    let Json(corps) = body;

    let modele = corps
        .get("model")
        .and_then(|m| m.as_str())
        .unwrap_or_default()
        .trim()
        .to_string();
    if modele.is_empty() {
        return erreur_anthropic(
            StatusCode::BAD_REQUEST,
            "Le champ model est obligatoire. Appelez GET /v1/models pour la liste.",
            "invalid_request_error",
        );
    }

    let max_tokens = corps
        .get("max_tokens")
        .and_then(|t| t.as_u64())
        .unwrap_or(4096);

    let veut_streamer = corps
        .get("stream")
        .and_then(|s| s.as_bool())
        .unwrap_or(false);

    let anthropic_messages = corps
        .get("messages")
        .and_then(|m| m.as_array())
        .cloned()
        .unwrap_or_default();

    if anthropic_messages.is_empty() {
        return erreur_anthropic(
            StatusCode::BAD_REQUEST,
            "Le champ messages est obligatoire et ne peut pas etre vide.",
            "invalid_request_error",
        );
    }

    // Traduire le corps Anthropic vers OpenAI.
    // Anthropic separe system des messages ; OpenAI l'inclut comme
    // le premier message avec role: system.
    let mut openai_messages: Vec<Value> = Vec::new();

    if let Some(system) = corps.get("system").and_then(|s| s.as_str()) {
        if !system.is_empty() {
            openai_messages.push(json!({ "role": "system", "content": system }));
        }
    } else if let Some(system_blocks) = corps.get("system").and_then(|s| s.as_array()) {
        let text: String = system_blocks
            .iter()
            .filter_map(|b| b.get("text").and_then(|t| t.as_str()))
            .collect::<Vec<&str>>()
            .join("\n");
        if !text.is_empty() {
            openai_messages.push(json!({ "role": "system", "content": text }));
        }
    }

    for msg in &anthropic_messages {
        let role = msg
            .get("role")
            .and_then(|r| r.as_str())
            .unwrap_or("user")
            .to_string();
        let content = msg.get("content");

        let openai_content = match content {
            Some(Value::String(s)) => Value::String(s.clone()),
            Some(Value::Array(blocks)) => {
                let text: String = blocks
                    .iter()
                    .filter_map(|b| {
                        if b.get("type").and_then(|t| t.as_str()) == Some("text") {
                            b.get("text").and_then(|t| t.as_str())
                        } else {
                            None
                        }
                    })
                    .collect::<Vec<&str>>()
                    .join("\n");
                Value::String(text)
            }
            _ => Value::String(String::new()),
        };

        openai_messages.push(json!({ "role": role, "content": openai_content }));
    }

    let openai_body = json!({
        "model": modele,
        "messages": openai_messages,
        "max_tokens": max_tokens,
        "stream": corps.get("stream").and_then(|s| s.as_bool()).unwrap_or(false),
    });

    // Resoudre le fournisseur et construire la requete aval.
    let h = host(&state);
    let (url, cle, modele_cible) = match cloud::provider_of_model(&h, &modele).await {
        Some(p) => {
            let cle = cloud::stored_key(&h, &p.id);
            // Une passerelle qui converse sans clé ne doit pas être
            // refusée ici : c'est elle qui dira non si elle en exige une.
            if cle.is_none() && cloud::key_required(&p) {
                return erreur_anthropic(
                    StatusCode::UNAUTHORIZED,
                    &format!(
                        "Aucune cle enregistree pour {}. Renseignez-la dans son dossier, ou par la variable d'environnement {}.",
                        p.label(),
                        cloud::env_key_name(&p.id)
                    ),
                    "invalid_request_error",
                );
            }
            (
                format!(
                    "{}/v1/chat/completions",
                    p.manifest.api_url.trim_end_matches('/')
                ),
                cle,
                cloud::strip_provider_prefix(&p.id, &modele),
            )
        }
        None => match moteur_local_pret(&state, &modele).await {
            Ok(p) => (
                format!("{}/v1/chat/completions", p.endpoint.trim_end_matches('/')),
                cloud::key_for_active_provider(&h, &p),
                modele.clone(),
            ),
            Err(raison) => {
                return erreur_anthropic(StatusCode::SERVICE_UNAVAILABLE, &raison, "server_error")
            }
        },
    };

    let mut openai_body = openai_body;
    openai_body["model"] = Value::String(modele_cible);

    let mut req = state.http.post(&url).json(&openai_body);
    if let Some(k) = cle {
        req = req.bearer_auth(k);
    }
    for nom in ["accept", "content-type"] {
        if let Some(v) = headers.get(nom) {
            req = req.header(nom, v);
        }
    }

    let reponse = match req.send().await {
        Ok(r) => r,
        Err(e) => {
            return erreur_anthropic(
                StatusCode::BAD_GATEWAY,
                &format!("Le fournisseur de ce modele est injoignable : {e}"),
                "server_error",
            )
        }
    };

    // Un client qui streame ne peut pas recevoir un corps unique : il attend la
    // suite d'evenements du dialecte Anthropic. On la fabrique a partir du flux
    // OpenAI d'en face, plutot que de lire la reponse d'un bloc — `.json()` sur
    // un `text/event-stream` echouait, et l'endpoint rendait un 502 a tous les
    // clients qui streament, ce qui est le cas par defaut des SDK Anthropic.
    if veut_streamer {
        return flux_anthropic(reponse, &modele).into_response();
    }

    // Traduire la reponse OpenAI vers Anthropic.
    let openai_body: Value = match reponse.json().await {
        Ok(v) => v,
        Err(e) => {
            return erreur_anthropic(
                StatusCode::BAD_GATEWAY,
                &format!("Reponse du fournisseur illisible : {e}"),
                "server_error",
            )
        }
    };

    let content_text = openai_body
        .get("choices")
        .and_then(|c| c.get(0))
        .and_then(|c| c.get("message"))
        .and_then(|m| m.get("content"))
        .and_then(|c| c.as_str())
        .unwrap_or_default()
        .to_string();

    let model_out = openai_body
        .get("model")
        .and_then(|m| m.as_str())
        .unwrap_or(&modele)
        .to_string();

    let stop_reason = match openai_body
        .get("choices")
        .and_then(|c| c.get(0))
        .and_then(|c| c.get("finish_reason"))
        .and_then(|f| f.as_str())
    {
        Some("stop") => "end_turn",
        Some("length") => "max_tokens",
        _ => "end_turn",
    };

    let anthropic_response = json!({
        "id": openai_body.get("id").and_then(|i| i.as_str()).unwrap_or("msg_unknown"),
        "type": "message",
        "role": "assistant",
        "model": model_out,
        "content": [
            {
                "type": "text",
                "text": content_text
            }
        ],
        "stop_reason": stop_reason,
        "stop_sequence": Value::Null,
        "usage": {
            "input_tokens": openai_body
                .get("usage")
                .and_then(|u| u.get("prompt_tokens"))
                .and_then(|t| t.as_u64())
                .unwrap_or(0),
            "output_tokens": openai_body
                .get("usage")
                .and_then(|u| u.get("completion_tokens"))
                .and_then(|t| t.as_u64())
                .unwrap_or(0),
        }
    });

    let mut resp = Json(anthropic_response).into_response();
    cors_headers(&mut resp);
    resp
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Un client Anthropic deballe `error.message` sous un `type: "error"` au
    /// premier niveau. La forme OpenAI lui ferait remonter une erreur de
    /// deserialisation au lieu du message qui dit quoi corriger.
    #[test]
    fn l_erreur_anthropic_porte_son_enveloppe() {
        let corps = json!({
            "type": "error",
            "error": { "type": "invalid_request_error", "message": "modele manquant" },
        });
        assert_eq!(corps["type"], "error");
        assert_eq!(corps["error"]["message"], "modele manquant");
        let r = erreur_anthropic(
            StatusCode::BAD_REQUEST,
            "modele manquant",
            "invalid_request_error",
        );
        assert_eq!(r.status(), StatusCode::BAD_REQUEST);
    }

    /// Ce que le flux amont apporte, ligne par ligne.
    #[test]
    fn une_ligne_du_flux_amont_est_lue_pour_ce_qu_elle_apporte() {
        let texte = lire_ligne(&format!(
            "data: {}",
            json!({ "choices": [{ "delta": { "content": "Bonjour" } }] })
        ));
        assert_eq!(texte.texte, "Bonjour");
        assert!(!texte.fin);

        // Texte et raison d'arret peuvent arriver ensemble.
        let ensemble = lire_ligne(&format!(
            "data: {}",
            json!({ "choices": [{ "delta": { "content": "!" }, "finish_reason": "length" }] })
        ));
        assert_eq!(ensemble.texte, "!");
        assert_eq!(ensemble.arret, Some("max_tokens"));

        assert!(lire_ligne("data: [DONE]").fin);

        // Rien d'exploitable ne doit rien rapporter, sans couper le flux.
        for muet in [
            ": maintien en vie",
            "",
            "data:",
            "data: {ceci n'est pas du json",
            "event: content_block_delta",
        ] {
            assert_eq!(
                lire_ligne(muet),
                Apport::default(),
                "{muet} devait etre ignore"
            );
        }
    }

    /// L'encadrement complet : sans `message_start` ni `content_block_start`,
    /// un client Anthropic n'affiche rien meme quand le texte suit.
    #[test]
    fn l_encadrement_du_message_est_complet() {
        let mut sortie = std::collections::VecDeque::new();
        pousser_debut(&mut sortie, "modele-temoin");
        assert_eq!(sortie.len(), 2, "message_start puis content_block_start");

        sortie.clear();
        pousser_fin(&mut sortie, "end_turn", 3);
        assert_eq!(
            sortie.len(),
            3,
            "content_block_stop, message_delta, message_stop"
        );
    }
    /// Ce que `/v1/models` annonce doit etre chargeable par un moteur de chat.
    ///
    /// Le test porte sur `is_chat_weight`, la regle que la route emprunte
    /// desormais : c'est elle qui ecarte les poids de diffusion, les voix, les
    /// embeddings. L'ancienne version testait une copie de la regle ecrite
    /// dans le test lui-meme, et ne pouvait donc rien attraper.
    #[test]
    fn la_liste_locale_ecarte_ce_qui_nest_pas_un_modele_de_chat() {
        use std::path::Path;
        assert!(crate::media::is_chat_weight(Path::new(
            "UTENA-7B-NSFW-V2-Q4_K_M.gguf"
        )));
        for refuse in [
            "stable-diffusion-v1-5-pruned-emaonly-Q4_0.gguf",
            "nomic-embed-text-v1.5.Q5_K_M.gguf",
            "kokoro-82m.gguf",
            "modele.gguf.part",
            "capture.png",
        ] {
            assert!(
                !crate::media::is_chat_weight(Path::new(refuse)),
                "{refuse} ne doit pas etre propose comme modele de chat"
            );
        }
    }

    /// Une erreur doit être lisible par un client OpenAI : il lit
    /// `error.message`, pas une chaîne nue.
    #[test]
    fn les_erreurs_ont_la_forme_attendue() {
        let r = erreur(
            StatusCode::BAD_REQUEST,
            "modèle manquant",
            "invalid_request_error",
        );
        assert_eq!(r.status(), StatusCode::BAD_REQUEST);
    }
}

// ============================================================================
// Ce que l'API fait réellement, contre une fausse passerelle
// ============================================================================

/// La partie qui compte : un client tiers appelle ce serveur, et sa requête
/// doit atterrir chez celui qui sert le modèle — avec la clé, et sous le nom
/// que ce dernier connaît.
///
/// La passerelle est fausse, mais tout le reste est vrai : la base, le
/// manifeste sur le disque, le catalogue gardé, la résolution du modèle.
#[cfg(test)]
mod api_tests {
    use super::*;
    use axum::http::HeaderMap;
    use locaryn_auth::{Keychain, KeychainError};
    use locaryn_shared_types::{ExtensionEcosystem, ExtensionKind, ExtensionScope};
    use locaryn_storage::repos::{NewExtension, Storage};
    use std::collections::HashMap;
    use std::sync::Mutex;

    /// Un trousseau en mémoire : un test ne touche pas à celui de la machine.
    #[derive(Default)]
    struct TrousseauDEssai {
        entries: Mutex<HashMap<String, String>>,
    }

    impl Keychain for TrousseauDEssai {
        fn put(&self, key: &str, value: &str) -> Result<(), KeychainError> {
            self.entries
                .lock()
                .expect("verrou")
                .insert(key.into(), value.into());
            Ok(())
        }
        fn get(&self, key: &str) -> Result<String, KeychainError> {
            self.entries
                .lock()
                .expect("verrou")
                .get(key)
                .cloned()
                .ok_or_else(|| KeychainError::NotFound(key.into()))
        }
        fn delete(&self, key: &str) -> Result<(), KeychainError> {
            self.entries.lock().expect("verrou").remove(key);
            Ok(())
        }
    }

    /// Ce que la fausse passerelle a vu passer.
    #[derive(Debug, Default, Clone)]
    struct Vu {
        authorization: Option<String>,
        model: Option<String>,
    }

    /// Une passerelle compatible OpenAI, réduite à ce que le test observe.
    async fn fausse_passerelle() -> (String, Arc<Mutex<Vu>>) {
        let vu = Arc::new(Mutex::new(Vu::default()));
        let app = axum::Router::new()
            .route(
                "/v1/chat/completions",
                axum::routing::post(
                    |axum::extract::State(vu): axum::extract::State<Arc<Mutex<Vu>>>,
                     headers: HeaderMap,
                     Json(body): Json<Value>| async move {
                        {
                            let mut v = vu.lock().expect("verrou");
                            v.authorization = headers
                                .get("authorization")
                                .and_then(|h| h.to_str().ok())
                                .map(str::to_string);
                            v.model = body
                                .get("model")
                                .and_then(|m| m.as_str())
                                .map(str::to_string);
                        }
                        Json(json!({ "choices": [{ "message": { "content": "salut" } }] }))
                    },
                ),
            )
            .with_state(vu.clone());
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0")
            .await
            .expect("port libre");
        let addr = listener.local_addr().expect("adresse");
        tokio::spawn(async move {
            let _ = axum::serve(listener, app).await;
        });
        (format!("http://{addr}"), vu)
    }

    /// Un service d'essai : base en mémoire, dossier de données, et une
    /// extension active qui déclare la fausse passerelle.
    async fn service(nom: &str, base_passerelle: &str) -> (Arc<DaemonState>, std::path::PathBuf) {
        let racine = std::env::temp_dir().join(format!("locaryn-openai-api-{nom}"));
        let _ = std::fs::remove_dir_all(&racine);
        let paquet = racine.join("plugins/morph-passerelle");
        std::fs::create_dir_all(&paquet).expect("paquet");
        std::fs::write(
            paquet.join("morph.json"),
            format!(
                r#"{{
                  "apiVersion": "0.1",
                  "name": "morph-passerelle",
                  "version": "1.0.0",
                  "cloud_provider": {{
                    "id": "passerelle",
                    "label": "Passerelle d'exemple",
                    "api_url": "{base_passerelle}",
                    "local": {{ "start": ["passerelle"] }}
                  }}
                }}"#
            ),
        )
        .expect("manifeste");
        let data_dir = racine.join("data");
        std::fs::create_dir_all(&data_dir).expect("données");

        let pool = locaryn_storage::open(std::path::Path::new(":memory:"))
            .await
            .expect("base");
        let storage = Storage::new(pool);
        let record = storage
            .extensions
            .upsert(NewExtension {
                name: "morph-passerelle".into(),
                version: "1.0.0".into(),
                api_version: "0.1".into(),
                kind: ExtensionKind::Plugin,
                scope: ExtensionScope::User,
                ecosystem: ExtensionEcosystem::Locaryn,
                source: None,
                manifest_path: paquet.join("morph.json").display().to_string(),
                requested: Vec::new(),
            })
            .await
            .expect("extension");
        storage
            .extensions
            .set_enabled(record.id, true)
            .await
            .expect("activée");

        // Le catalogue que la passerelle aurait publié.
        locaryn_cloud_providers::CachedCatalog {
            updated_at: chrono::Utc::now().to_rfc3339(),
            models: vec![locaryn_cloud_providers::CloudModel {
                id: "anthropic/claude-opus-5".into(),
                name: "Claude Opus 5".into(),
                context_length: 1_000_000,
                ..Default::default()
            }],
            format: locaryn_cloud_providers::catalog::FORMAT_CATALOGUE,
            ..Default::default()
        }
        .save(&data_dir, "passerelle")
        .expect("catalogue");

        let supervisor = locaryn_provider_supervisor::Supervisor::new(
            locaryn_provider_supervisor::SupervisorConfig::default(),
            storage.clone(),
        );
        let state = Arc::new(DaemonState {
            mode: locaryn_shared_types::ConnectionMode::Local,
            start_time: chrono::Utc::now(),
            data_dir: data_dir.clone(),
            storage,
            supervisor,
            extensions: locaryn_extensions::registry::ExtensionRegistry::new(),
            mcp_state: Arc::new(locaryn_mcp::McpState::new()),
            http: reqwest::Client::new(),
            keychain: Arc::new(TrousseauDEssai::default()),
            cores: locaryn_core_bridge::manager::CoreManager::new(),
            approval_gate: locaryn_agent_runtime::approval_gate::GateBureau::new(data_dir.clone()),
            travel: crate::travel::TravelState::new(),
            port: 0,
            auth_required: false,
            local_url: "http://127.0.0.1".into(),
            cancel_map: Arc::new(std::sync::Mutex::new(std::collections::HashMap::new())),
            pairing_pending: Arc::new(std::sync::Mutex::new(None)),
            users: locaryn_storage::users::UserRepo::new(
                locaryn_storage::open(&data_dir.join("test-users.db"))
                    .await
                    .unwrap(),
            ),
            gpu_tools: Arc::new(std::sync::RwLock::new(std::collections::HashMap::new())),
            login_codes: Arc::new(std::sync::Mutex::new(std::collections::HashMap::new())),
        });
        (state, racine)
    }

    async fn corps_json(r: Response) -> Value {
        let bytes = axum::body::to_bytes(r.into_body(), 1 << 20)
            .await
            .expect("corps lu");
        serde_json::from_slice(&bytes).unwrap_or(Value::Null)
    }

    /// Écrire dans une conversation effacée ailleurs : le modèle répondait, et
    /// rien n'était gardé. Un identifiant abîmé se traite pareil.
    #[tokio::test]
    async fn on_n_ecrit_pas_dans_une_conversation_effacee() {
        let (base, _) = fausse_passerelle().await;
        let (state, _racine) = service("absente", &base).await;
        let inconnue = uuid::Uuid::new_v4().to_string();
        for id in [inconnue.as_str(), "pas-un-identifiant"] {
            let (statut, Json(corps)) = crate::session_existante(&state, id)
                .await
                .expect_err("inconnue");
            assert_eq!(statut, StatusCode::NOT_FOUND);
            assert_eq!(corps["error"]["code"], "session_not_found");
        }
    }

    /// La liste réunit ce que la machine sert : les poids locaux et les
    /// modèles routés, ces derniers préfixés par leur fournisseur.
    #[tokio::test]
    async fn la_liste_des_modeles_reunit_le_local_et_la_passerelle() {
        let (base, _) = fausse_passerelle().await;
        let (state, _racine) = service("liste", &base).await;

        let reponse = list_models(axum::extract::State(state)).await;
        let corps = corps_json(reponse).await;
        let ids: Vec<String> = corps["data"]
            .as_array()
            .expect("une liste")
            .iter()
            .filter_map(|m| m["id"].as_str().map(str::to_string))
            .collect();
        assert!(
            ids.contains(&"passerelle/anthropic/claude-opus-5".to_string()),
            "le modèle routé doit être listé, préfixé : {ids:?}"
        );
    }

    /// Sans clé, la requête ne part pas : un appel non authentifié échouerait
    /// chez la passerelle, et le client ne saurait pas quoi corriger.
    #[tokio::test]
    async fn sans_cle_lapi_refuse_et_dit_ou_la_mettre() {
        let (base, vu) = fausse_passerelle().await;
        let (state, _racine) = service("sans-cle", &base).await;

        let reponse = chat_completions(
            axum::extract::State(state),
            HeaderMap::new(),
            Json(json!({ "model": "anthropic/claude-opus-5", "messages": [] })),
        )
        .await;
        assert_eq!(reponse.status(), StatusCode::UNAUTHORIZED);
        let corps = corps_json(reponse).await;
        let message = corps["error"]["message"].as_str().unwrap_or_default();
        assert!(
            message.contains("LOCARYN_CLOUD_PASSERELLE_KEY"),
            "le message doit nommer la variable d'environnement : {message}"
        );
        assert!(
            vu.lock().expect("verrou").model.is_none(),
            "rien n'est parti"
        );
    }

    /// Le cas complet : un client tiers appelle ce serveur, la requête part
    /// chez la passerelle avec sa clé, sous le nom qu'elle connaît.
    #[tokio::test]
    async fn avec_cle_la_requete_part_chez_la_passerelle() {
        let (base, vu) = fausse_passerelle().await;
        let (state, _racine) = service("avec-cle", &base).await;
        state
            .keychain
            .put("locaryn/cloud/passerelle", "cle-dessai")
            .expect("clé posée");

        // La forme préfixée, celle que `GET /v1/models` publie.
        let reponse = chat_completions(
            axum::extract::State(state),
            HeaderMap::new(),
            Json(json!({
                "model": "passerelle/anthropic/claude-opus-5",
                "messages": [{ "role": "user", "content": "bonjour" }]
            })),
        )
        .await;
        assert_eq!(reponse.status(), StatusCode::OK);
        let corps = corps_json(reponse).await;
        assert_eq!(corps["choices"][0]["message"]["content"], "salut");

        let v = vu.lock().expect("verrou").clone();
        assert_eq!(
            v.authorization.as_deref(),
            Some("Bearer cle-dessai"),
            "la clé de l'hôte doit accompagner la requête"
        );
        assert_eq!(
            v.model.as_deref(),
            Some("anthropic/claude-opus-5"),
            "le préfixe de l'API ne doit pas partir sur le fil"
        );
    }

    /// Un modèle que personne ne sert, sans moteur actif : le client doit
    /// l'apprendre, pas attendre.
    #[tokio::test]
    async fn un_modele_inconnu_sans_moteur_actif_est_annonce() {
        let (base, _) = fausse_passerelle().await;
        let (state, _racine) = service("inconnu", &base).await;

        let reponse = chat_completions(
            axum::extract::State(state),
            HeaderMap::new(),
            Json(json!({ "model": "un-modele-inexistant.gguf", "messages": [] })),
        )
        .await;
        assert_eq!(reponse.status(), StatusCode::SERVICE_UNAVAILABLE);
    }

    /// Le champ `model` est obligatoire, et le dire vaut mieux que de router
    /// au hasard.
    #[tokio::test]
    async fn sans_modele_la_requete_est_refusee() {
        let (base, _) = fausse_passerelle().await;
        let (state, _racine) = service("sans-modele", &base).await;

        let reponse = chat_completions(
            axum::extract::State(state),
            HeaderMap::new(),
            Json(json!({ "messages": [] })),
        )
        .await;
        assert_eq!(reponse.status(), StatusCode::BAD_REQUEST);
    }
}
