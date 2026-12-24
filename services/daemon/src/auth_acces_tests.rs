//! Qui entre où : la table des routes du service, et les gardes qui
//! précèdent les gestionnaires (secret de l'hôte, rôles, CORS, nom demandé).

use super::*;
use axum::http::Method;
use locaryn_shared_types::TrustLevel;
use tower::ServiceExt as _;

/// Chaque route du service et qui y a droit.
///
/// - `public` : sans jeton, et le gestionnaire ne donne rien de secret ;
/// - `hote` : sans jeton, mais le gestionnaire exige le secret de l'hôte ;
/// - `handler` : tout compte passe la garde, le gestionnaire exige un
///   administrateur ;
/// - `admin` : la garde refuse un membre ;
/// - `membre` : tout compte connecté.
#[rustfmt::skip]
const ROUTES: &[(&str, &str, &str)] = &[
    ("public", "GET", "/health"),
    ("public", "GET", "/v1/info"),
    ("public", "GET", "/v1/pairing"),
    ("public", "GET", "/v1/pairing/ca"),
    ("public", "GET", "/v1/pairing/cert"),
    ("public", "POST", "/v1/auth/pair/announce"),
    ("public", "POST", "/v1/auth/pair/confirm"),
    ("public", "POST", "/v1/auth/login-code"),
    ("public", "POST", "/v1/auth/login"),
    ("hote", "GET", "/v1/travel"),
    ("hote", "POST", "/v1/travel"),
    ("hote", "GET", "/v1/travel/home"),
    ("hote", "GET", "/v1/pairing/state"),
    ("hote", "POST", "/v1/pairing/reject"),
    ("handler", "GET", "/v1/users/:id/login-qr"),
    ("handler", "POST", "/v1/auth/tokens"),
    ("handler", "GET", "/v1/users"),
    ("handler", "POST", "/v1/users"),
    ("handler", "DELETE", "/v1/users/:id"),
    ("admin", "POST", "/v1/assistance/default-trust"),
    ("admin", "POST", "/v1/assistance/micro-model"),
    ("admin", "POST", "/v1/extensions/install"),
    ("admin", "POST", "/v1/extensions/reload"),
    ("admin", "POST", "/v1/extensions/:name/enable"),
    ("admin", "POST", "/v1/extensions/:name/activate"),
    ("admin", "POST", "/v1/extensions/:name/disable"),
    ("admin", "DELETE", "/v1/extensions/:name"),
    ("admin", "GET", "/v1/extensions/config"),
    ("admin", "GET", "/v1/extensions/:name/config"),
    ("admin", "POST", "/v1/extensions/:name/config"),
    ("admin", "POST", "/v1/extensions/:name/permissions"),
    ("admin", "POST", "/v1/cores/:id/start"),
    ("admin", "POST", "/v1/cores/:id/stop"),
    ("admin", "POST", "/v1/cores/:id/skills/install"),
    ("admin", "GET", "/v1/mcp/servers"),
    ("admin", "POST", "/v1/mcp/servers"),
    ("admin", "DELETE", "/v1/mcp/servers/:name"),
    ("admin", "POST", "/v1/mcp/servers/:name/start"),
    ("admin", "POST", "/v1/mcp/servers/:name/stop"),
    ("admin", "GET", "/v1/mcp/servers/:name/discover"),
    ("admin", "POST", "/v1/mcp/servers/:name/tools/:tool"),
    ("admin", "POST", "/v1/models/pull"),
    ("admin", "DELETE", "/v1/models/*name"),
    ("admin", "DELETE", "/v1/memory"),
    ("admin", "POST", "/v1/providers/active"),
    ("admin", "POST", "/v1/supervisor/start"),
    ("admin", "POST", "/v1/supervisor/stop"),
    ("membre", "GET", "/v1/projects"),
    ("membre", "POST", "/v1/projects"),
    ("membre", "GET", "/v1/projects/:pid/sessions"),
    ("membre", "POST", "/v1/projects/:pid/sessions"),
    ("membre", "GET", "/v1/sessions/:id"),
    ("membre", "DELETE", "/v1/sessions/:id"),
    ("membre", "GET", "/v1/sessions/:id/messages"),
    ("membre", "POST", "/v1/sessions/:id/messages"),
    ("membre", "POST", "/v1/sessions/:id/cancel"),
    ("membre", "POST", "/v1/sessions/:id/mailbox"),
    ("membre", "GET", "/v1/sessions/:id/live"),
    ("membre", "GET", "/v1/sessions/:id/agents"),
    ("membre", "GET", "/v1/sessions/:id/commands/:commande"),
    ("membre", "POST", "/v1/sessions/:id/commands/:commande"),
    ("membre", "DELETE", "/v1/sessions/:id/commands/:commande"),
    ("membre", "POST", "/v1/sessions/:id/rewind"),
    ("membre", "POST", "/v1/documents/text"),
    ("membre", "POST", "/v1/suggestions"),
    ("membre", "GET", "/v1/sessions/:id/context"),
    ("membre", "POST", "/v1/sessions/:id/compress"),
    ("membre", "DELETE", "/v1/sessions/:id/mailbox/:mid"),
    ("membre", "GET", "/v1/sessions/:id/trust"),
    ("membre", "POST", "/v1/sessions/:id/trust"),
    ("membre", "GET", "/v1/assistance/default-trust"),
    ("membre", "POST", "/v1/sessions/:id/title"),
    ("membre", "POST", "/v1/sessions/:id/archive"),
    ("membre", "POST", "/v1/sessions/:id/project"),
    ("membre", "GET", "/v1/sessions/:id/suggest-project"),
    ("membre", "POST", "/v1/sessions/:id/merge"),
    ("membre", "GET", "/v1/projects/:pid/archived"),
    ("membre", "GET", "/v1/figures"),
    ("membre", "POST", "/v1/figures"),
    ("membre", "DELETE", "/v1/figures/:id"),
    ("membre", "GET", "/v1/figures/:id/sessions"),
    ("membre", "POST", "/v1/sessions/:id/figure"),
    ("membre", "GET", "/v1/assistance/micro-model"),
    ("membre", "GET", "/v1/sessions/:id/artifacts"),
    ("membre", "POST", "/v1/sessions/:id/artifacts"),
    ("membre", "GET", "/v1/tasks/:id"),
    ("membre", "POST", "/v1/tasks/:id/cancel"),
    ("membre", "POST", "/v1/tasks/:id/approve"),
    ("membre", "POST", "/v1/approvals"),
    ("membre", "GET", "/v1/attention"),
    ("membre", "POST", "/v1/attention/:id"),
    ("membre", "DELETE", "/v1/attention/:id"),
    ("membre", "GET", "/v1/artifacts/:id"),
    ("membre", "GET", "/v1/artifacts/:id/raw"),
    ("membre", "GET", "/v1/extensions"),
    ("membre", "GET", "/v1/extensions/catalog"),
    ("membre", "POST", "/v1/extensions/asset"),
    ("membre", "GET", "/v1/extension-assets"),
    ("membre", "GET", "/v1/extensions/:name/permissions"),
    ("membre", "GET", "/v1/capabilities"),
    ("membre", "GET", "/v1/cores"),
    ("membre", "GET", "/v1/cores/:id"),
    ("membre", "GET", "/v1/cores/:id/skills"),
    ("membre", "GET", "/v1/auth/my-cert"),
    ("membre", "POST", "/v1/tools/:tool"),
    ("membre", "GET", "/v1/metrics/models"),
    ("membre", "GET", "/v1/marketplace"),
    ("membre", "GET", "/v1/media/models"),
    ("membre", "POST", "/v1/media/audio"),
    ("membre", "GET", "/v1/memory"),
    ("membre", "POST", "/v1/memory"),
    ("membre", "DELETE", "/v1/memory/:id"),
    ("membre", "PUT", "/v1/memory/:id/summary"),
    ("membre", "PUT", "/v1/memory/:id/title"),
    ("membre", "PUT", "/v1/memory/:id/details"),
    ("membre", "GET", "/v1/models"),
    ("membre", "POST", "/v1/chat/completions"),
    ("membre", "POST", "/v1/messages"),
    ("membre", "GET", "/v1/provider-api"),
    ("membre", "GET", "/v1/providers"),
    ("membre", "GET", "/v1/supervisor/status"),
    ("membre", "GET", "/v1/auth/me"),
    ("membre", "POST", "/v1/auth/password"),
    ("membre", "GET", "/v1/auth/tokens"),
    ("membre", "DELETE", "/v1/auth/tokens/:id"),
    ("membre", "GET", "/v1/auth/devices"),
    ("membre", "DELETE", "/v1/auth/session"),
];

/// Les routes écrites dans `main.rs`, méthode par méthode.
fn routes_du_service() -> Vec<(String, String)> {
    let source = include_str!("main.rs");
    let debut = source.find("let app = Router::new()").expect("routeur");
    let fin = source
        .find("let app = if interface_web")
        .expect("fin du routeur");
    let mut routes = Vec::new();
    for bloc in source[debut..fin].split(".route(").skip(1) {
        let chemin = bloc.split('"').nth(1).expect("chemin").to_string();
        for methode in ["get", "post", "put", "delete"] {
            let appel = format!("{methode}(");
            let nomme = bloc
                .match_indices(&appel)
                .any(|(i, _)| !bloc[..i].ends_with(|c: char| c.is_alphanumeric() || c == '_'));
            if nomme && chemin != "/v1/*rest" {
                routes.push((methode.to_uppercase(), chemin.clone()));
            }
        }
    }
    routes
}

/// Un chemin réel pour une route à paramètres.
fn exemple(route: &str) -> String {
    route
        .split('/')
        .map(|s| if s.starts_with([':', '*']) { "x" } else { s })
        .collect::<Vec<_>>()
        .join("/")
}

/// Une route ajoutée sans dire qui y a droit fait échouer ce test : c'est
/// ainsi qu'un compte membre avait pu déclarer un serveur MCP.
#[test]
fn chaque_route_dit_qui_y_a_droit() {
    for (methode, chemin) in routes_du_service() {
        let connue = ROUTES.iter().any(|(_, m, c)| *m == methode && *c == chemin);
        assert!(
            connue,
            "{methode} {chemin} : dites dans ROUTES qui y a droit"
        );
    }
    for (acces, methode, route) in ROUTES {
        let chemin = exemple(route);
        let sans_jeton = matches!(*acces, "public" | "hote");
        assert_eq!(is_public(&chemin), sans_jeton, "{methode} {route}");
        if !sans_jeton {
            let m = Method::from_bytes(methode.as_bytes()).unwrap();
            assert_eq!(
                reserve_admin(&m, &chemin),
                *acces == "admin",
                "{methode} {route}"
            );
        }
    }
}

async fn comptes() -> (UserRepo, String, String) {
    let repo = UserRepo::new(locaryn_storage::open_in_memory().await.unwrap());
    let mut jetons = Vec::new();
    for (nom, role) in [("chef", Role::Admin), ("proche", Role::Member)] {
        let u = repo
            .create(nom, "un-mot-de-passe-solide", role)
            .await
            .unwrap();
        jetons.push(repo.issue_token(u.id, None, 30).await.unwrap().plaintext);
    }
    let membre = jetons.pop().unwrap();
    (repo, jetons.pop().unwrap(), membre)
}

/// Un service dont chaque route rend le compte que la garde a reconnu.
fn service(etat: AuthState) -> axum::Router {
    let qui = |u: Option<axum::extract::Extension<User>>| async move {
        u.map(|u| u.0.username).unwrap_or_default()
    };
    axum::Router::new()
        .fallback(qui)
        .layer(axum::middleware::from_fn_with_state(
            Arc::new(etat),
            require_token,
        ))
}

struct Appel<'a> {
    methode: &'a str,
    chemin: &'a str,
    depuis: [u8; 4],
    entetes: Vec<(&'a str, String)>,
}

async fn appeler(app: &axum::Router, a: Appel<'_>) -> (StatusCode, String) {
    let mut b = Request::builder().method(a.methode).uri(a.chemin);
    for (nom, valeur) in a.entetes {
        b = b.header(nom, valeur);
    }
    let mut req = b.body(Body::empty()).unwrap();
    let pair = std::net::SocketAddr::from((a.depuis, 50000));
    req.extensions_mut()
        .insert(axum::extract::ConnectInfo(pair));
    let r = app.clone().oneshot(req).await.unwrap();
    let statut = r.status();
    let corps = axum::body::to_bytes(r.into_body(), 1 << 16).await.unwrap();
    (statut, String::from_utf8_lossy(&corps).into_owned())
}

const ICI: [u8; 4] = [127, 0, 0, 1];
const RESEAU: [u8; 4] = [192, 168, 1, 20];

fn secret() -> String {
    let d = std::env::temp_dir().join(format!("locaryn-acces-{}", uuid::Uuid::new_v4()));
    crate::hote::initialiser(&d).unwrap();
    let secret = std::fs::read_to_string(crate::hote::fichier(&d)).unwrap();
    std::fs::remove_dir_all(d).unwrap();
    secret
}

/// L'application de cette machine n'envoie que son secret : elle doit pouvoir
/// appeler ce qu'elle appelle (outil d'une extension, réunion de deux
/// conversations, QR d'un compte). Le tunnel, qui arrive aussi de 127.0.0.1,
/// et le réseau n'y gagnent rien.
#[tokio::test]
async fn le_secret_de_l_hote_vaut_l_administrateur_ici_seulement() {
    let (repo, _, _) = comptes().await;
    let app = service(AuthState::new(repo, true));
    let secret = secret();
    let essai = |depuis, entetes| Appel {
        methode: "POST",
        chemin: "/v1/tools/x",
        depuis,
        entetes,
    };
    let avec = || vec![(crate::hote::EN_TETE, secret.clone())];
    assert_eq!(
        appeler(&app, essai(ICI, avec())).await,
        (StatusCode::OK, "chef".into())
    );
    assert_eq!(
        appeler(&app, essai(RESEAU, avec())).await.0,
        StatusCode::UNAUTHORIZED
    );
    assert_eq!(
        appeler(&app, essai(ICI, vec![])).await.0,
        StatusCode::UNAUTHORIZED
    );
    let faux = vec![(crate::hote::EN_TETE, "0".repeat(64))];
    assert_eq!(
        appeler(&app, essai(ICI, faux)).await.0,
        StatusCode::UNAUTHORIZED
    );
    // Le terminal de cette machine envoie le même secret en jeton.
    let jeton = || vec![("authorization", format!("Bearer {secret}"))];
    assert_eq!(appeler(&app, essai(ICI, jeton())).await.1, "chef");
    assert_eq!(
        appeler(&app, essai(RESEAU, jeton())).await.0,
        StatusCode::UNAUTHORIZED
    );
    // Un relais qui prétend venir de la boucle locale n'est pas cru.
    let relais = vec![("x-forwarded-for", "127.0.0.1".to_string())];
    assert_eq!(
        appeler(&app, essai(RESEAU, relais)).await.0,
        StatusCode::UNAUTHORIZED
    );
}

/// Un administrateur connecté d'ailleurs affiche le QR d'un compte : la route
/// était publique, donc son jeton n'était jamais lu.
#[tokio::test]
async fn le_role_se_lit_sur_les_routes_d_administration() {
    let (repo, chef, proche) = comptes().await;
    let app = service(AuthState::new(repo, true));
    fn essai<'a>(methode: &'a str, chemin: &'a str, jeton: &str) -> Appel<'a> {
        Appel {
            methode,
            chemin,
            depuis: RESEAU,
            entetes: vec![("authorization", format!("Bearer {jeton}"))],
        }
    }
    let qr = "/v1/users/x/login-qr";
    assert_eq!(appeler(&app, essai("GET", qr, &chef)).await.1, "chef");
    for (acces, methode, route) in ROUTES {
        let chemin = exemple(route);
        let statut = appeler(&app, essai(methode, &chemin, &proche)).await.0;
        let attendu = if *acces == "admin" {
            StatusCode::FORBIDDEN
        } else {
            StatusCode::OK
        };
        assert_eq!(statut, attendu, "membre : {methode} {route}");
        let statut = appeler(&app, essai(methode, &chemin, &chef)).await.0;
        assert_eq!(statut, StatusCode::OK, "administrateur : {methode} {route}");
    }
}

/// Le navigateur sonde sans clé : seules les routes des modèles répondent.
#[tokio::test]
async fn la_sonde_cors_passe_sans_jeton_sur_les_seuls_modeles() {
    let (repo, _, _) = comptes().await;
    let app = service(AuthState::new(repo, true));
    let sonde = |chemin| Appel {
        methode: "OPTIONS",
        chemin,
        depuis: RESEAU,
        entetes: vec![],
    };
    assert_eq!(
        appeler(&app, sonde("/v1/chat/completions")).await.0,
        StatusCode::OK
    );
    assert_eq!(appeler(&app, sonde("/v1/models")).await.0, StatusCode::OK);
    assert_eq!(
        appeler(&app, sonde("/v1/projects")).await.0,
        StatusCode::UNAUTHORIZED
    );
}

/// Une page web qui fait pointer son nom vers 127.0.0.1 garde ce nom dans
/// `Host` : sans compte exigé, c'est la seule chose qui la trahit.
#[tokio::test]
async fn sans_compte_un_nom_de_site_ne_joint_pas_le_service() {
    let (repo, _, _) = comptes().await;
    let app = service(AuthState::new(repo, false));
    let appel = |hote: &str| Appel {
        methode: "POST",
        chemin: "/v1/mcp/servers",
        depuis: ICI,
        entetes: vec![("host", hote.to_string())],
    };
    for bon in [
        "127.0.0.1:7474",
        "localhost:7474",
        "[::1]:7474",
        "host.docker.internal:7474",
    ] {
        assert_eq!(appeler(&app, appel(bon)).await.0, StatusCode::OK, "{bon}");
    }
    for mauvais in [
        "attaquant.exemple:7474",
        "127.0.0.1.attaquant.exemple",
        "localhost.fr.",
    ] {
        let (statut, _) = appeler(&app, appel(mauvais)).await;
        assert_eq!(statut, StatusCode::FORBIDDEN, "{mauvais}");
    }
}

#[tokio::test]
async fn un_membre_ne_depasse_pas_la_confiance_choisie_par_l_administrateur() {
    let (repo, chef, proche) = comptes().await;
    let chef = repo.user_for_token(&chef).await.unwrap().unwrap();
    let proche = repo.user_for_token(&proche).await.unwrap().unwrap();
    let defaut = TrustLevel::Untrusted;
    assert!(confiance_permise(
        Some(&proche),
        TrustLevel::Trusted,
        defaut
    ));
    assert!(!confiance_permise(
        Some(&proche),
        TrustLevel::Autonomous,
        defaut
    ));
    assert!(!confiance_permise(
        Some(&proche),
        TrustLevel::Unrestricted,
        TrustLevel::Autonomous
    ));
    assert!(confiance_permise(
        Some(&proche),
        TrustLevel::Autonomous,
        TrustLevel::Autonomous
    ));
    assert!(confiance_permise(
        Some(&chef),
        TrustLevel::Unrestricted,
        defaut
    ));
    // Service local, sans compte : la personne au clavier.
    assert!(confiance_permise(None, TrustLevel::Unrestricted, defaut));
}

/// Dix mots de passe faux par la route du certificat ouvrent le même frein que
/// la connexion : elle n'en avait aucun.
#[tokio::test]
async fn le_frein_vaut_pour_toute_route_qui_prend_un_mot_de_passe() {
    let (repo, _, _) = comptes().await;
    let pair = Some(std::net::SocketAddr::from(([203, 0, 113, 77], 1)));
    let mut statuts = Vec::new();
    for _ in 0..6 {
        let refus = verifier_mot_de_passe(&repo, pair, "inconnu-du-frein", "faux").await;
        statuts.push(refus.expect_err("mot de passe faux").status());
    }
    assert_eq!(statuts[4], StatusCode::UNAUTHORIZED);
    assert_eq!(statuts[5], StatusCode::TOO_MANY_REQUESTS);
}
