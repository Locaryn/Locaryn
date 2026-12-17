//! Who is allowed to talk to this daemon.
//!
//! Authentication is tied to the listening address rather than to a setting.
//! On loopback the only caller is the person at the keyboard, and demanding a
//! token there would be friction with no benefit. The moment the daemon is
//! reachable from the network, every request must carry one — a server exposed
//! without protection should not be reachable through a forgotten checkbox.

use axum::{
    body::Body,
    extract::State,
    http::{Request, StatusCode},
    middleware::Next,
    response::{IntoResponse, Response},
    Json,
};
use locaryn_config::api_fournisseur;
use locaryn_storage::users::{Role, TokenKind, User, UserRepo};
use serde::Deserialize;
use std::sync::Arc;

/// Endpoints reachable without a token.
///
/// Health is needed for discovery; login issues the first token; pairing is a public onboarding payload without credentials.
///
/// Paths a browser may reach without a token. The web client itself (served
/// by the daemon) holds no secret: it is static assets plus a login form, so
/// it must stay reachable before authentication on an exposed server.
fn is_public(path: &str) -> bool {
    path == "/health"
        || path == "/v1/info"
        || path == "/v1/auth/login"
        // Le QR ne contient aucun jeton : il porte seulement l'adresse et
        // l'autorité publique du déploiement. Il doit donc être demandable par
        // le desktop lui-même avant qu'il ait pu obtenir un jeton utilisateur.
        || path == "/v1/pairing"
        // L'état de l'appairage et le rejet : consultés par l'hôte en boucle
        // locale pour afficher le code à 6 chiffres quand un appareil frappe.
        // Protégés en interne par `sur_cette_machine` (réservé à l'hôte).
        || path == "/v1/pairing/state"
        || path == "/v1/pairing/reject"
        // Le confirm d'appairage EST le second facteur : il porte un code
        // affiché à l'écran de l'hôte, pas un secret stocké. Il doit donc
        // être joignable par un appareil qui n'a pas encore de token.
        || path == "/v1/auth/pair/confirm"
        // L'annonce ne donne rien — ni code, ni jeton. Elle dit seulement
        // « j'ai scanne, je suis la », ce qui fait apparaitre le code sur
        // l'ecran de l'hote. Un appareil qui s'appaire n'a pas encore de
        // jeton : exiger une authentification ici interdirait l'appairage.
        || path == "/v1/auth/pair/announce"
        // Le code de connexion d'un compte EST la preuve : affiché sur l'écran
        // de l'hôte, valable 90 s, une seule fois. L'appareil qui l'échange
        // n'a pas encore de jeton.
        || path == "/v1/auth/login-code"
        // Le QR de connexion d'un compte (code temporaire) : demandé par l'hôte
        // depuis l'écran des réglages pour afficher le QR de connexion d'un compte.
        // Protégé en interne par `sur_cette_machine` ou administrateur authentifié.
        || (path.starts_with("/v1/users/") && path.ends_with("/login-qr"))
        // État et contrôle du mode voyage : consultés par l'hôte en local.
        || path == "/v1/travel"
        || path == "/v1/travel/home"
        // Les téléchargements d'appairage. L'autorité est publique par
        // construction ; le paquet client, lui, est un secret — mais il
        // vérifie ses propres identifiants Basic dans son handler, et exiger
        // un Bearer ici interdirait l'appairage d'un appareil qui n'a pas
        // encore de jeton. Un 401 reste la réponse à toute Basic incorrecte.
        || path == "/v1/pairing/ca"
        || path == "/v1/pairing/cert"
        || path == "/"
        || path == "/index.html"
        || path == "/manifest.webmanifest"
        || path == "/sw.js"
        || path.starts_with("/assets/")
        || path.starts_with("/icons/")
        || path.starts_with("/fonts/")
}

#[derive(Clone)]
pub struct AuthState {
    pub users: UserRepo,
    /// False on loopback: the local user is already trusted by the OS.
    pub required: bool,
    /// L'API fournisseur est-elle allumée ? Relu à chaque requête (le réglage
    /// change sans redémarrer le service) ; remplaçable dans les tests.
    pub api_active: fn() -> bool,
    /// Le jeton du poste (voir [`jeton_du_poste`]) : accepté depuis la boucle
    /// locale seulement, au nom du premier administrateur.
    pub jeton_poste: Option<String>,
    /// La base de géolocalisation locale, si la personne l'a installée.
    pub geo_base: Option<std::path::PathBuf>,
}

impl AuthState {
    pub fn new(users: UserRepo, required: bool) -> Self {
        AuthState {
            users,
            required,
            api_active: api_fournisseur::active,
            jeton_poste: None,
            geo_base: None,
        }
    }
}

/// Écrire un nouveau jeton du poste dans `<données>/cli-token` et le rendre.
///
/// En mode serveur chaque requête demande un compte — y compris celles de
/// `locaryn` tapé dans un terminal de cette machine, qui ne pouvait alors plus
/// rien faire. Le bureau, lui, lit la base directement. Ce fichier donne au
/// terminal le même accès : seul qui peut lire le dossier de données (la
/// session qui l'a créé) le connaît, et il ne vaut que depuis 127.0.0.1.
pub fn jeton_du_poste(data_dir: &std::path::Path) -> Option<String> {
    use rand::RngCore as _;
    let mut octets = [0u8; 32];
    rand::thread_rng().fill_bytes(&mut octets);
    let jeton: String = octets.iter().map(|o| format!("{o:02x}")).collect();
    let chemin = locaryn_config::cli_token_file(data_dir);
    if let Err(e) = std::fs::write(&chemin, &jeton) {
        tracing::warn!(error = %e, chemin = %chemin.display(), "jeton du poste non écrit — `locaryn` devra se connecter avec un compte");
        return None;
    }
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt as _;
        let _ = std::fs::set_permissions(&chemin, std::fs::Permissions::from_mode(0o600));
    }
    Some(jeton)
}

/// Comparer deux jetons sans que la durée trahisse où ils diffèrent.
fn memes_octets(a: &str, b: &str) -> bool {
    a.len() == b.len()
        && a.bytes()
            .zip(b.bytes())
            .fold(0u8, |acc, (x, y)| acc | (x ^ y))
            == 0
}

fn depuis_la_boucle_locale(req: &Request<Body>) -> bool {
    req.extensions()
        .get::<axum::extract::ConnectInfo<std::net::SocketAddr>>()
        .is_some_and(|c| c.0.ip().to_canonical().is_loopback())
}

/// Le bureau de cette machine suit en direct une réponse servie ici (lancée
/// depuis le téléphone). Il n'a pas de jeton : il lit déjà la même base. Seule
/// la boucle locale est exemptée, et seulement pour regarder.
fn suivi_depuis_cette_machine(req: &Request<Body>) -> bool {
    let chemin = req.uri().path();
    let suivi = chemin.starts_with("/v1/sessions/") && chemin.ends_with("/live");
    // La boucle seule ne prouve rien : le tunnel du mode voyage arrive de
    // 127.0.0.1. Il faut aussi le secret de l'hôte (voir `crate::hote`).
    suivi
        && req.method() == axum::http::Method::GET
        && crate::hote::est_hote(req.headers())
        && req
            .extensions()
            .get::<axum::extract::ConnectInfo<std::net::SocketAddr>>()
            .is_some_and(|c| c.0.ip().to_canonical().is_loopback())
}

/// Ce qu'un compte « membre » ne peut pas faire : tout ce qui exécute un
/// programme sur l'hôte (serveurs MCP, extensions, moteurs), l'expose
/// (mode voyage), ou change sa configuration, son niveau de confiance et ses
/// modèles pour tous. Lire et converser reste ouvert à chacun.
///
/// Sans cette liste, un membre — un proche appairé avec son téléphone —
/// déclarait un serveur MCP, c'est-à-dire faisait lancer la commande de son
/// choix sur la machine hôte, ou passait l'assistance en « tout autoriser ».
fn reserve_admin(methode: &axum::http::Method, chemin: &str) -> bool {
    use axum::http::Method;
    let lecture = methode == Method::GET || methode == Method::HEAD;
    chemin.starts_with("/v1/mcp/")
        || chemin.starts_with("/v1/travel")
        || (chemin.starts_with("/v1/supervisor/") && !lecture)
        || (chemin.starts_with("/v1/extensions") && !lecture)
        || chemin.starts_with("/v1/extensions/config")
        || (chemin.starts_with("/v1/extensions/") && chemin.ends_with("/config"))
        || (chemin.starts_with("/v1/cores") && !lecture)
        || (chemin.starts_with("/v1/providers") && !lecture)
        || (chemin.starts_with("/v1/assistance/") && !lecture)
        || chemin == "/v1/models/pull"
        || (chemin.starts_with("/v1/models/") && methode == Method::DELETE)
}

/// Extract a bearer token from the `Authorization` header — or from
/// `x-api-key`, where the Anthropic dialect (Claude Code) puts its key.
fn bearer(req: &Request<Body>) -> Option<String> {
    let entete = |nom| {
        req.headers()
            .get(nom)
            .and_then(|v| v.to_str().ok())
            .map(str::trim)
            .filter(|v| !v.is_empty())
    };
    if let Some(raw) = entete(axum::http::header::AUTHORIZATION.as_str()) {
        let rest = raw
            .strip_prefix("Bearer ")
            .or_else(|| raw.strip_prefix("bearer "))?;
        let t = rest.trim();
        return (!t.is_empty()).then(|| t.to_string());
    }
    entete("x-api-key").map(str::to_string)
}

/// Les routes des modèles, celles que l'API fournisseur ouvre aux autres
/// applications.
fn route_des_modeles(chemin: &str) -> bool {
    matches!(
        chemin,
        "/v1/models" | "/v1/chat/completions" | "/v1/messages"
    )
}

fn interdit(code: &str, detail: &str) -> Response {
    (
        StatusCode::FORBIDDEN,
        Json(serde_json::json!({ "error": code, "detail": detail })),
    )
        .into_response()
}

fn api_eteinte() -> Response {
    interdit(
        "provider_api_disabled",
        "L'API fournisseur de ce Locaryn est désactivée. Un administrateur peut l'allumer \
         dans Réglages → Serveur → API fournisseur.",
    )
}

fn unauthorised(detail: &str) -> Response {
    (
        StatusCode::UNAUTHORIZED,
        Json(serde_json::json!({ "error": "unauthorized", "detail": detail })),
    )
        .into_response()
}

/// Reject anything without a valid token once authentication is required.
pub async fn require_token(
    State(state): State<Arc<AuthState>>,
    mut req: Request<Body>,
    next: Next,
) -> Response {
    let chemin = req.uri().path().to_string();
    if is_public(&chemin) || suivi_depuis_cette_machine(&req) {
        return next.run(req).await;
    }
    // Service local, sans compte exigé : seule la personne au clavier peut
    // appeler. Les routes des modèles restent fermées aux autres
    // applications tant que l'API fournisseur est éteinte.
    if !state.required {
        if route_des_modeles(&chemin) && !(state.api_active)() {
            return api_eteinte();
        }
        return next.run(req).await;
    }

    let Some(token) = bearer(&req) else {
        return unauthorised(
            "Jeton manquant. Authentifiez-vous sur /v1/auth/login, puis envoyez \
             l'en-tête « Authorization: Bearer <jeton> ».",
        );
    };

    // `locaryn` lancé sur cette machine, avec le jeton du poste.
    if let Some(attendu) = state.jeton_poste.as_deref() {
        if memes_octets(&token, attendu) && depuis_la_boucle_locale(&req) {
            return match state.users.first_admin().await {
                Some(admin) => {
                    req.extensions_mut().insert(admin);
                    next.run(req).await
                }
                None => unauthorised("Aucun administrateur actif sur ce serveur."),
            };
        }
    }

    match state.users.token_owner_with_id(&token).await {
        Ok(Some((user, _, _)))
            if user.role != Role::Admin && reserve_admin(req.method(), &chemin) =>
        {
            tracing::info!(user = %user.username, path = %chemin, "réservé à un administrateur");
            interdit(
                "admin_required",
                "Réservé à un compte administrateur de ce serveur.",
            )
        }
        Ok(Some((user, kind, token_id))) => {
            if kind == TokenKind::Api {
                // Une clé d'API ne sert que les modèles : confiée à un
                // éditeur, elle n'ouvre ni les conversations, ni les
                // fichiers, ni les comptes.
                if !api_fournisseur::est_route_api(&chemin) && chemin != "/v1/auth/me" {
                    return interdit(
                        "api_key_scope",
                        "Une clé d'API ne donne accès qu'aux modèles : /v1/models, \
                         /v1/chat/completions et /v1/messages.",
                    );
                }
                if route_des_modeles(&chemin) && !(state.api_active)() {
                    return api_eteinte();
                }
            }
            if kind == TokenKind::Session {
                let pair = req
                    .extensions()
                    .get::<axum::extract::ConnectInfo<std::net::SocketAddr>>()
                    .map(|c| c.0);
                let ua = crate::connexions::user_agent(req.headers());
                crate::connexions::noter_activite(
                    &state.users.connections(),
                    user.id,
                    token_id,
                    crate::connexions::adresse(pair).as_deref(),
                    ua.as_deref(),
                )
                .await;
            }
            req.extensions_mut()
                .insert(crate::connexions::JetonCourant(token_id));
            // Downstream handlers can scope work to the caller — which is what
            // will keep one user's distributed tasks off another user's machines.
            req.extensions_mut().insert(user);
            next.run(req).await
        }
        Ok(None) => unauthorised("Jeton invalide, expiré ou révoqué."),
        Err(e) => {
            // A storage failure must not open the door.
            tracing::error!(error = %e, "vérification du jeton impossible");
            unauthorised("Vérification impossible.")
        }
    }
}

#[derive(Deserialize)]
pub struct CreateApiTokenBody {
    /// Le nom qui permettra de reconnaître cette clé dans la liste.
    #[serde(default)]
    pub label: Option<String>,
    /// 7, 30 ou 90 jours. Absent ou 0 : la clé n'expire jamais.
    #[serde(default)]
    pub expires_in_days: Option<i64>,
}

#[derive(Deserialize)]
pub struct LoginBody {
    pub username: String,
    pub password: String,
    /// Optional label to recognise this session later ("portable", "téléphone").
    #[serde(default)]
    pub label: Option<String>,
}

/// Le frein des connexions, partagé par toutes les requêtes du service.
fn frein() -> &'static crate::frein_connexion::Frein {
    static FREIN: std::sync::OnceLock<crate::frein_connexion::Frein> = std::sync::OnceLock::new();
    FREIN.get_or_init(Default::default)
}

/// Trop d'échecs rapprochés : 429, et dans combien de secondes réessayer.
fn trop_d_essais(attente: std::time::Duration) -> Response {
    let secondes = attente.as_secs().max(1);
    let mut r = (
        StatusCode::TOO_MANY_REQUESTS,
        Json(serde_json::json!({
            "error": "too_many_attempts",
            "detail": format!("Trop d'essais de connexion. Réessayez dans {secondes} s."),
        })),
    )
        .into_response();
    if let Ok(v) = axum::http::HeaderValue::from_str(&secondes.to_string()) {
        r.headers_mut().insert(axum::http::header::RETRY_AFTER, v);
    }
    r
}

/// Exchange a username and password for a token.
///
/// The reply is identical for a wrong password and an unknown account: telling
/// them apart would let someone enumerate who has an account here.
pub async fn login(
    State(state): State<Arc<AuthState>>,
    pair: Option<axum::extract::ConnectInfo<std::net::SocketAddr>>,
    headers: axum::http::HeaderMap,
    Json(body): Json<LoginBody>,
) -> Response {
    let ip = crate::connexions::adresse(pair.as_ref().map(|p| p.0));
    let cles = match pair {
        Some(axum::extract::ConnectInfo(a)) => crate::frein_connexion::cles(a.ip(), &body.username),
        None => vec![format!("compte:{}", body.username.trim().to_lowercase())],
    };
    let maintenant = std::time::Instant::now();
    if let Some(attente) = frein().attente(&cles, maintenant) {
        return trop_d_essais(attente);
    }
    match state
        .users
        .authenticate(&body.username, &body.password)
        .await
    {
        Ok(Some(user)) => {
            frein().reussite(&cles);
            match state
                .users
                .issue_token(user.id, body.label.as_deref(), 30)
                .await
            {
                Ok(tok) => {
                    crate::connexions::noter(
                        &state.users.connections(),
                        user.id,
                        tok.id,
                        ip.as_deref(),
                        crate::connexions::user_agent(&headers).as_deref(),
                        locaryn_storage::connexions::Method::Password,
                    )
                    .await;
                    (
                        StatusCode::OK,
                        Json(serde_json::json!({
                            "token": tok.plaintext,
                            "expires_at": tok.expires_at,
                            "user": {
                                "id": user.id,
                                "username": user.username,
                                "role": if user.role == Role::Admin { "admin" } else { "member" },
                            }
                        })),
                    )
                        .into_response()
                }
                Err(e) => {
                    tracing::error!(error = %e, "émission du jeton impossible");
                    (
                        StatusCode::INTERNAL_SERVER_ERROR,
                        Json(serde_json::json!({ "error": "token_issue_failed" })),
                    )
                        .into_response()
                }
            }
        }
        Ok(None) => {
            tracing::info!(user = %body.username, "échec d'authentification");
            frein().echec(&cles, maintenant);
            unauthorised("Identifiants incorrects.")
        }
        Err(e) => {
            tracing::error!(error = %e, "authentification impossible");
            (
                StatusCode::INTERNAL_SERVER_ERROR,
                Json(serde_json::json!({ "error": "auth_unavailable" })),
            )
                .into_response()
        }
    }
}

/// Who the current token belongs to.
pub async fn me(user: Option<axum::extract::Extension<User>>) -> Response {
    match user {
        Some(axum::extract::Extension(u)) => (
            StatusCode::OK,
            Json(serde_json::json!({
                "id": u.id,
                "username": u.username,
                "role": if u.role == Role::Admin { "admin" } else { "member" },
            })),
        )
            .into_response(),
        // Only reachable on loopback, where no token is demanded.
        None => (
            StatusCode::OK,
            Json(serde_json::json!({ "username": "local", "role": "admin", "local": true })),
        )
            .into_response(),
    }
}

#[derive(Deserialize)]
pub struct ChangePasswordBody {
    pub current: String,
    pub nouveau: String,
}

/// Change the caller's own password.
///
/// The caller must know the current password: on a loopback-only daemon there
/// is no token, and the request arrives from the web client itself — the
/// person at the keyboard. A wrong current password answers 403, indistinct
/// from a rejected token, so an attacker cannot tell the two apart.
pub async fn change_password(
    State(state): State<Arc<AuthState>>,
    user: Option<axum::extract::Extension<User>>,
    Json(body): Json<ChangePasswordBody>,
) -> Response {
    let user_id = match user {
        Some(axum::extract::Extension(u)) => u.id,
        None => {
            // Loopback without auth: there is no account to change.
            return (
                StatusCode::FORBIDDEN,
                Json(serde_json::json!({ "error": "no_account" })),
            )
                .into_response();
        }
    };
    match state
        .users
        .change_password(user_id, &body.current, &body.nouveau)
        .await
    {
        Ok(true) => (StatusCode::OK, Json(serde_json::json!({ "changed": true }))).into_response(),
        Ok(false) => (
            StatusCode::FORBIDDEN,
            Json(serde_json::json!({ "error": "current_password_wrong" })),
        )
            .into_response(),
        Err(e) => (
            StatusCode::CONFLICT,
            Json(serde_json::json!({ "error": "password_refused", "detail": e.to_string() })),
        )
            .into_response(),
    }
}

/// ---- Circuit A (clés API) et Circuit B (sessions appareils) ---------------
///
/// Deux listes distinctes pour deux circuits distincts : l'écran « Clés API »
/// ne montre que ce que l'utilisateur a frappé à la main, l'écran « Appareils
/// connectés » que ce qui s'est connecté tout seul. Le plaintext d'une clé
/// n'existe qu'au moment de sa création ; après, il n'y a que le hint.
fn token_info_json(t: &locaryn_storage::users::TokenInfo) -> serde_json::Value {
    serde_json::json!({
        "id": t.id,
        "kind": t.kind.as_str(),
        "label": t.label,
        "hint": t.hint,
        "created_at": t.created_at,
        "last_used_at": t.last_used_at,
        "expires_at": t.expires_at,
        "revoked_at": t.revoked_at,
    })
}

/// GET /v1/auth/tokens — les deux circuits de l'appelant, séparés par kind.
pub async fn list_tokens(
    State(state): State<Arc<AuthState>>,
    user: Option<axum::extract::Extension<User>>,
) -> Response {
    let Some(axum::extract::Extension(u)) = user else {
        // Loopback sans compte : rien à lister, et le dire proprement.
        return (
            StatusCode::FORBIDDEN,
            Json(serde_json::json!({ "error": "no_account" })),
        )
            .into_response();
    };
    match state.users.list_tokens(u.id).await {
        Ok(tokens) => {
            let out: Vec<serde_json::Value> = tokens.iter().map(token_info_json).collect();
            (StatusCode::OK, Json(out)).into_response()
        }
        Err(e) => {
            tracing::error!(error = %e, "liste des jetons impossible");
            (
                StatusCode::INTERNAL_SERVER_ERROR,
                Json(serde_json::json!({ "error": "tokens_unavailable" })),
            )
                .into_response()
        }
    }
}

/// POST /v1/auth/tokens — crée une clé développeur. Le plaintext part une
/// seule fois, dans cette réponse ; le serveur n'en garde que le hash.
pub async fn create_api_token(
    State(state): State<Arc<AuthState>>,
    user: Option<axum::extract::Extension<User>>,
    Json(body): Json<CreateApiTokenBody>,
) -> Response {
    let Some(axum::extract::Extension(u)) = user else {
        return (
            StatusCode::FORBIDDEN,
            Json(serde_json::json!({ "error": "no_account" })),
        )
            .into_response();
    };
    // Les clés d'API se créent par un administrateur, une fois l'API
    // fournisseur allumée : un membre n'ouvre pas les modèles de la machine à
    // d'autres applications.
    if u.role != Role::Admin {
        return interdit(
            "admin_required",
            "Seul un administrateur peut créer une clé d'API.",
        );
    }
    if !(state.api_active)() {
        return api_eteinte();
    }
    let label = body.label.as_deref().filter(|l| !l.trim().is_empty());
    let expires_days = body.expires_in_days.filter(|d| *d > 0);
    match state.users.issue_api_token(u.id, label, expires_days).await {
        Ok(tok) => {
            tracing::info!(user = %u.username, "clé API créée");
            (
                StatusCode::CREATED,
                Json(serde_json::json!({
                    "id": tok.id,
                    "token": tok.plaintext,
                    "expires_at": tok.expires_at,
                })),
            )
                .into_response()
        }
        Err(e) => {
            tracing::error!(error = %e, "création de la clé impossible");
            (
                StatusCode::INTERNAL_SERVER_ERROR,
                Json(serde_json::json!({ "error": "token_issue_failed" })),
            )
                .into_response()
        }
    }
}

/// DELETE /v1/auth/session — se déconnecter : le jeton présenté cesse de
/// valoir ici et maintenant, au lieu de rester valable 30 à 180 jours dans un
/// fichier effacé.
pub async fn revoke_current(State(state): State<Arc<AuthState>>, req: Request<Body>) -> Response {
    let Some(token) = bearer(&req) else {
        return unauthorised("Jeton manquant.");
    };
    match state.users.revoke_plaintext(&token).await {
        Ok(r) => (StatusCode::OK, Json(serde_json::json!({ "revoked": r }))).into_response(),
        Err(e) => {
            tracing::error!(error = %e, "déconnexion impossible");
            (
                StatusCode::INTERNAL_SERVER_ERROR,
                Json(serde_json::json!({ "error": "revoke_failed" })),
            )
                .into_response()
        }
    }
}

/// DELETE /v1/auth/tokens/:id — révoque une clé ou déconnecte un appareil.
pub async fn revoke_token(
    State(state): State<Arc<AuthState>>,
    user: Option<axum::extract::Extension<User>>,
    axum::extract::Path(token_id): axum::extract::Path<String>,
) -> Response {
    let Some(axum::extract::Extension(u)) = user else {
        return (
            StatusCode::FORBIDDEN,
            Json(serde_json::json!({ "error": "no_account" })),
        )
            .into_response();
    };
    let Ok(token_id) = uuid::Uuid::parse_str(&token_id) else {
        return (
            StatusCode::BAD_REQUEST,
            Json(serde_json::json!({ "error": "invalid_token_id" })),
        )
            .into_response();
    };
    // Seulement les jetons du compte appelant : un membre ne déconnecte pas
    // les appareils d'un autre en devinant un identifiant.
    match state.users.revoke_own_token(u.id, token_id).await {
        Ok(true) => {
            tracing::info!(user = %u.username, "jeton révoqué");
            (StatusCode::OK, Json(serde_json::json!({ "revoked": true }))).into_response()
        }
        Ok(false) => (
            StatusCode::NOT_FOUND,
            Json(serde_json::json!({ "error": "token_not_found" })),
        )
            .into_response(),
        Err(e) => {
            tracing::error!(error = %e, "révocation impossible");
            (
                StatusCode::INTERNAL_SERVER_ERROR,
                Json(serde_json::json!({ "error": "revoke_failed" })),
            )
                .into_response()
        }
    }
}

/// Liste les comptes utilisateurs existants (administrateur requis si auth active).
pub async fn list_users(
    State(state): State<Arc<AuthState>>,
    user: Option<axum::extract::Extension<User>>,
) -> Response {
    if state.required && !user.as_ref().is_some_and(|u| u.0.role == Role::Admin) {
        return (
            StatusCode::FORBIDDEN,
            Json(serde_json::json!({ "error": "admin_required" })),
        )
            .into_response();
    }
    match state.users.list().await {
        Ok(users) => {
            let out: Vec<serde_json::Value> = users
                .into_iter()
                .map(|u| {
                    serde_json::json!({
                        "id": u.id,
                        "username": u.username,
                        "role": if u.role == Role::Admin { "admin" } else { "member" },
                        "disabled": u.disabled,
                    })
                })
                .collect();
            (StatusCode::OK, Json(out)).into_response()
        }
        Err(e) => (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(serde_json::json!({ "error": e.to_string() })),
        )
            .into_response(),
    }
}

#[derive(Deserialize)]
pub struct CreateUserBody {
    pub username: String,
    pub password: String,
    #[serde(default)]
    pub is_admin: bool,
}

/// Créer un nouvel identifiant / compte utilisateur.
pub async fn create_user(
    State(state): State<Arc<AuthState>>,
    user: Option<axum::extract::Extension<User>>,
    Json(body): Json<CreateUserBody>,
) -> Response {
    let count = state.users.count().await.unwrap_or(0);
    // Si aucun compte n'existe, on autorise le premier compte admin initial (bootstrap)
    if state.required && count > 0 && !user.as_ref().is_some_and(|u| u.0.role == Role::Admin) {
        return (
            StatusCode::FORBIDDEN,
            Json(serde_json::json!({ "error": "admin_required" })),
        )
            .into_response();
    }
    let role = if body.is_admin || count == 0 {
        Role::Admin
    } else {
        Role::Member
    };
    match state
        .users
        .create(&body.username, &body.password, role)
        .await
    {
        Ok(u) => (
            StatusCode::CREATED,
            Json(serde_json::json!({
                "id": u.id,
                "username": u.username,
                "role": if u.role == Role::Admin { "admin" } else { "member" },
            })),
        )
            .into_response(),
        Err(e) => (
            StatusCode::CONFLICT,
            Json(serde_json::json!({ "error": e.to_string() })),
        )
            .into_response(),
    }
}

/// Supprimer un compte utilisateur.
pub async fn delete_user(
    State(state): State<Arc<AuthState>>,
    user: Option<axum::extract::Extension<User>>,
    axum::extract::Path(user_id_str): axum::extract::Path<String>,
) -> Response {
    if state.required && !user.as_ref().is_some_and(|u| u.0.role == Role::Admin) {
        return (
            StatusCode::FORBIDDEN,
            Json(serde_json::json!({ "error": "admin_required" })),
        )
            .into_response();
    }
    let Ok(user_id) = uuid::Uuid::parse_str(&user_id_str) else {
        return (
            StatusCode::BAD_REQUEST,
            Json(serde_json::json!({ "error": "invalid_user_id" })),
        )
            .into_response();
    };
    match state.users.delete(user_id).await {
        Ok(true) => (StatusCode::OK, Json(serde_json::json!({ "deleted": true }))).into_response(),
        Ok(false) => (
            StatusCode::NOT_FOUND,
            Json(serde_json::json!({ "error": "user_not_found" })),
        )
            .into_response(),
        Err(e) => (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(serde_json::json!({ "error": e.to_string() })),
        )
            .into_response(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use locaryn_storage::users::Role;

    #[tokio::test]
    async fn password_changes_only_for_the_caller_with_the_right_current_password() {
        let pool = locaryn_storage::open_in_memory().await.unwrap();
        let repo = UserRepo::new(pool);
        let user = repo
            .create("Marie", "un-mot-de-passe-solide", Role::Admin)
            .await
            .unwrap();
        let state = Arc::new(AuthState::new(repo.clone(), true));

        // Mauvais mot de passe actuel : 403, et le compte n'a pas bougé.
        let resp = change_password(
            State(state.clone()),
            Some(axum::extract::Extension(user.clone())),
            Json(ChangePasswordBody {
                current: "mauvais".into(),
                nouveau: "tout-neuf-et-solide".into(),
            }),
        )
        .await;
        assert_eq!(resp.status(), StatusCode::FORBIDDEN);
        assert!(repo
            .authenticate("Marie", "un-mot-de-passe-solide")
            .await
            .unwrap()
            .is_some());

        // Bon mot de passe : 200, et le nouveau prend effet.
        let resp = change_password(
            State(state),
            Some(axum::extract::Extension(user.clone())),
            Json(ChangePasswordBody {
                current: "un-mot-de-passe-solide".into(),
                nouveau: "tout-neuf-et-solide".into(),
            }),
        )
        .await;
        assert_eq!(resp.status(), StatusCode::OK);
        assert!(repo
            .authenticate("Marie", "tout-neuf-et-solide")
            .await
            .unwrap()
            .is_some());
    }

    /// Le service, une route de modèles et une route ordinaire derrière
    /// l'authentification, l'API fournisseur allumée ou non.
    fn routeur(state: Arc<AuthState>) -> axum::Router {
        axum::Router::new()
            .route("/v1/models", axum::routing::get(|| async { "modeles" }))
            .route("/v1/sessions", axum::routing::get(|| async { "sessions" }))
            .layer(axum::middleware::from_fn_with_state(state, require_token))
    }

    async fn appeler(
        app: &axum::Router,
        chemin: &str,
        entete: Option<(&str, String)>,
    ) -> StatusCode {
        use tower::ServiceExt as _;
        let mut req = Request::builder().uri(chemin);
        if let Some((nom, valeur)) = entete {
            req = req.header(nom, valeur);
        }
        app.clone()
            .oneshot(req.body(Body::empty()).unwrap())
            .await
            .unwrap()
            .status()
    }

    #[tokio::test]
    async fn le_jeton_du_poste_ne_vaut_que_depuis_cette_machine() {
        use tower::ServiceExt as _;
        let pool = locaryn_storage::open_in_memory().await.unwrap();
        let repo = UserRepo::new(pool);
        repo.create("Admin", "un-mot-de-passe-solide", Role::Admin)
            .await
            .unwrap();
        let mut etat = AuthState::new(repo, true);
        etat.jeton_poste = Some("a".repeat(64));
        let app = routeur(Arc::new(etat));
        let depuis = |ip: [u8; 4], jeton: &str| {
            let mut req = Request::builder()
                .uri("/v1/sessions")
                .header("authorization", format!("Bearer {jeton}"))
                .body(Body::empty())
                .unwrap();
            req.extensions_mut()
                .insert(axum::extract::ConnectInfo(std::net::SocketAddr::from((
                    ip, 50000,
                ))));
            req
        };
        let statut = |req: Request<Body>| {
            let app = app.clone();
            async move { app.oneshot(req).await.unwrap().status() }
        };
        let jeton = "a".repeat(64);
        assert_eq!(statut(depuis([127, 0, 0, 1], &jeton)).await, StatusCode::OK);
        // Le même jeton venu du réseau ne vaut rien.
        assert_eq!(
            statut(depuis([192, 168, 1, 20], &jeton)).await,
            StatusCode::UNAUTHORIZED
        );
        assert_eq!(
            statut(depuis([127, 0, 0, 1], &"b".repeat(64))).await,
            StatusCode::UNAUTHORIZED
        );
    }

    #[tokio::test]
    async fn une_nouvelle_adresse_entre_au_journal_et_seul_le_proprietaire_deconnecte() {
        use tower::ServiceExt as _;
        let pool = locaryn_storage::open_in_memory().await.unwrap();
        let repo = UserRepo::new(pool);
        let alice = repo
            .create("alice", "un-mot-de-passe-solide", Role::Admin)
            .await
            .unwrap();
        repo.create("bruno", "un-mot-de-passe-solide", Role::Member)
            .await
            .unwrap();
        let tel = repo
            .issue_token(alice.id, Some("téléphone"), 30)
            .await
            .unwrap();
        let etat = Arc::new(AuthState::new(repo.clone(), true));
        let app = axum::Router::new()
            .route("/v1/sessions", axum::routing::get(|| async { "sessions" }))
            .route(
                "/v1/auth/devices",
                axum::routing::get(crate::connexions::appareils),
            )
            .route("/v1/auth/login", axum::routing::post(login))
            .route("/v1/auth/tokens/:id", axum::routing::delete(revoke_token))
            .with_state(etat.clone())
            .layer(axum::middleware::from_fn_with_state(etat, require_token));
        let requete = |methode: &str, uri: &str, jeton: Option<&str>, ip: [u8; 4], corps: &str| {
            let mut b = Request::builder()
                .method(methode)
                .uri(uri)
                .header("user-agent", "Locaryn-Mobile/0.4.72 (android)")
                .header("content-type", "application/json");
            if let Some(j) = jeton {
                b = b.header("authorization", format!("Bearer {j}"));
            }
            let mut req = b.body(Body::from(corps.to_string())).unwrap();
            req.extensions_mut()
                .insert(axum::extract::ConnectInfo(std::net::SocketAddr::from((
                    ip, 4000,
                ))));
            req
        };
        for ip in [[192, 168, 1, 5], [192, 168, 1, 5], [203, 0, 113, 9]] {
            let r = app
                .clone()
                .oneshot(requete("GET", "/v1/sessions", Some(&tel.plaintext), ip, ""))
                .await
                .unwrap();
            assert_eq!(r.status(), StatusCode::OK);
        }
        let r = app
            .clone()
            .oneshot(requete(
                "GET",
                "/v1/auth/devices",
                Some(&tel.plaintext),
                [203, 0, 113, 9],
                "",
            ))
            .await
            .unwrap();
        let corps = axum::body::to_bytes(r.into_body(), 1 << 20).await.unwrap();
        let v: serde_json::Value = serde_json::from_slice(&corps).unwrap();
        let appareil = &v["devices"][0];
        assert_eq!(appareil["current"], true);
        assert_eq!(appareil["client"], "mobile");
        let historique = appareil["history"].as_array().unwrap();
        assert_eq!(
            historique.len(),
            2,
            "une ligne par adresse, pas par requête"
        );
        assert_eq!(historique[0]["ip"], "203.0.113.9");
        assert_eq!(historique[1]["location"], "Réseau local");

        // Bruno se connecte et tente de déconnecter le téléphone d'Alice.
        let r = app
            .clone()
            .oneshot(requete(
                "POST",
                "/v1/auth/login",
                None,
                [10, 0, 0, 3],
                r#"{"username":"bruno","password":"un-mot-de-passe-solide"}"#,
            ))
            .await
            .unwrap();
        let corps = axum::body::to_bytes(r.into_body(), 1 << 20).await.unwrap();
        let v: serde_json::Value = serde_json::from_slice(&corps).unwrap();
        let jeton_bruno = v["token"].as_str().unwrap().to_string();
        let r = app
            .clone()
            .oneshot(requete(
                "DELETE",
                &format!("/v1/auth/tokens/{}", tel.id),
                Some(&jeton_bruno),
                [10, 0, 0, 3],
                "",
            ))
            .await
            .unwrap();
        assert_eq!(r.status(), StatusCode::NOT_FOUND);
        assert!(repo.token_owner(&tel.plaintext).await.unwrap().is_some());
    }

    #[tokio::test]
    async fn une_cle_d_api_ne_sert_que_les_modeles_et_seulement_api_allumee() {
        let pool = locaryn_storage::open_in_memory().await.unwrap();
        let repo = UserRepo::new(pool);
        let admin = repo
            .create("Admin", "un-mot-de-passe-solide", Role::Admin)
            .await
            .unwrap();
        let cle = repo
            .issue_api_token(admin.id, Some("Cursor"), None)
            .await
            .unwrap()
            .plaintext;
        let session = repo
            .issue_token(admin.id, Some("téléphone"), 30)
            .await
            .unwrap()
            .plaintext;

        let mut etat = AuthState::new(repo.clone(), true);
        etat.api_active = || true;
        let allumee = routeur(Arc::new(etat.clone()));
        let bearer = |t: &str| Some(("authorization", format!("Bearer {t}")));
        assert_eq!(
            appeler(&allumee, "/v1/models", bearer(&cle)).await,
            StatusCode::OK
        );
        // La forme d'Anthropic (Claude Code) : `x-api-key`.
        assert_eq!(
            appeler(&allumee, "/v1/models", Some(("x-api-key", cle.clone()))).await,
            StatusCode::OK
        );
        // Une clé d'API n'ouvre pas le reste du compte.
        assert_eq!(
            appeler(&allumee, "/v1/sessions", bearer(&cle)).await,
            StatusCode::FORBIDDEN
        );
        // Une session d'appareil, si.
        assert_eq!(
            appeler(&allumee, "/v1/sessions", bearer(&session)).await,
            StatusCode::OK
        );
        assert_eq!(
            appeler(&allumee, "/v1/models", None).await,
            StatusCode::UNAUTHORIZED
        );

        etat.api_active = || false;
        let eteinte = routeur(Arc::new(etat));
        assert_eq!(
            appeler(&eteinte, "/v1/models", bearer(&cle)).await,
            StatusCode::FORBIDDEN
        );
        // Les clients de Locaryn gardent leurs routes.
        assert_eq!(
            appeler(&eteinte, "/v1/models", bearer(&session)).await,
            StatusCode::OK
        );

        // Service local sans compte : les modèles restent fermés, API éteinte.
        let mut local = AuthState::new(repo, false);
        local.api_active = || false;
        let local = routeur(Arc::new(local));
        assert_eq!(
            appeler(&local, "/v1/models", None).await,
            StatusCode::FORBIDDEN
        );
        assert_eq!(appeler(&local, "/v1/sessions", None).await, StatusCode::OK);
    }

    #[tokio::test]
    async fn seul_un_administrateur_cree_une_cle_d_api() {
        let pool = locaryn_storage::open_in_memory().await.unwrap();
        let repo = UserRepo::new(pool);
        let membre = repo
            .create("Membre", "un-mot-de-passe-solide", Role::Member)
            .await
            .unwrap();
        let admin = repo
            .create("Admin", "un-autre-mot-de-passe", Role::Admin)
            .await
            .unwrap();
        let mut etat = AuthState::new(repo, true);
        etat.api_active = || true;
        let etat = Arc::new(etat);
        let corps = || {
            Json(CreateApiTokenBody {
                label: Some("Cursor".into()),
                expires_in_days: None,
            })
        };
        let r = create_api_token(
            State(etat.clone()),
            Some(axum::extract::Extension(membre)),
            corps(),
        )
        .await;
        assert_eq!(r.status(), StatusCode::FORBIDDEN);
        let r = create_api_token(State(etat), Some(axum::extract::Extension(admin)), corps()).await;
        assert_eq!(r.status(), StatusCode::CREATED);
    }

    #[test]
    fn un_membre_ne_touche_pas_a_ce_qui_execute_ou_expose() {
        use axum::http::Method;
        let admin = |m: Method, p: &str| reserve_admin(&m, p);
        assert!(admin(Method::POST, "/v1/mcp/servers"));
        assert!(admin(Method::GET, "/v1/mcp/servers"));
        assert!(admin(Method::POST, "/v1/travel"));
        assert!(admin(Method::POST, "/v1/extensions/install"));
        assert!(admin(Method::GET, "/v1/extensions/config"));
        assert!(admin(Method::POST, "/v1/providers"));
        assert!(admin(Method::POST, "/v1/assistance/default-trust"));
        assert!(admin(Method::POST, "/v1/models/pull"));
        assert!(admin(Method::DELETE, "/v1/models/qwen"));
        assert!(admin(Method::POST, "/v1/supervisor/start"));
        // Lire et converser reste ouvert.
        assert!(!admin(Method::GET, "/v1/extensions"));
        assert!(!admin(Method::GET, "/v1/providers"));
        assert!(!admin(Method::GET, "/v1/supervisor/status"));
        assert!(!admin(Method::POST, "/v1/sessions"));
        assert!(!admin(Method::POST, "/v1/chat/completions"));
        assert!(!admin(Method::GET, "/v1/projects"));
    }

    #[test]
    fn only_discovery_login_and_pairing_are_public() {
        assert!(is_public("/health"));
        assert!(is_public("/v1/info"));
        assert!(is_public("/v1/auth/login"));
        assert!(is_public("/v1/pairing"));
        // L'annonce doit rester ouverte : un appareil qui s'appaire n'a pas
        // encore de jeton, et c'est elle qui fait apparaitre le code sur
        // l'ecran de l'hote.
        assert!(is_public("/v1/auth/pair/announce"));
        // L'etat et le refus passent sans jeton, mais leurs handlers ne
        // repondent qu'a la boucle locale (`sur_cette_machine`) : l'hote les
        // lit pour afficher le code avant d'avoir un jeton utilisateur.
        assert!(is_public("/v1/pairing/state"));
        assert!(is_public("/v1/pairing/reject"));
        for guarded in [
            "/v1/projects",
            "/v1/sessions",
            "/v1/auth/me",
            "/v1/providers",
            "/v1/extensions",
            // A near-miss must not slip through a prefix check.
            "/v1/auth/login/../projects",
            "/health/../v1/projects",
        ] {
            assert!(!is_public(guarded), "{guarded} ne doit pas être public");
        }
    }

    #[test]
    fn bearer_is_read_only_from_a_well_formed_header() {
        let with = |v: &str| {
            let mut r = Request::new(Body::empty());
            r.headers_mut()
                .insert(axum::http::header::AUTHORIZATION, v.parse().unwrap());
            r
        };
        assert_eq!(bearer(&with("Bearer abc123")).as_deref(), Some("abc123"));
        // Some clients lowercase the scheme.
        assert_eq!(bearer(&with("bearer abc123")).as_deref(), Some("abc123"));
        assert_eq!(
            bearer(&with("Bearer   spaced  ")).as_deref(),
            Some("spaced")
        );

        assert!(
            bearer(&with("Bearer ")).is_none(),
            "un jeton vide n'est pas un jeton"
        );
        assert!(bearer(&with("Basic abc123")).is_none(), "mauvais schéma");
        assert!(bearer(&with("abc123")).is_none(), "sans schéma");
        assert!(bearer(&Request::new(Body::empty())).is_none());
    }
}
