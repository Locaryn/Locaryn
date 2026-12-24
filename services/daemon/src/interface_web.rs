//! L'interface pour navigateur, embarquée à la compilation (`build.rs`).

use axum::http::{header, Method, StatusCode, Uri};
use axum::response::{IntoResponse, Response};

type Fichier = (&'static str, &'static [u8]);

static FICHIERS: &[Fichier] = include!(concat!(env!("OUT_DIR"), "/interface_web.rs"));

/// Cette compilation porte-t-elle l'interface ?
pub fn presente() -> bool {
    trouver("index.html").is_some()
}

/// Sert un fichier de l'interface ; toute autre adresse rend la page, qui
/// choisit elle-même l'écran.
pub async fn servir(methode: Method, uri: Uri) -> Response {
    if methode != Method::GET && methode != Method::HEAD {
        return StatusCode::METHOD_NOT_ALLOWED.into_response();
    }
    let demande = uri.path().trim_start_matches('/');
    let Some((nom, contenu)) = trouver(demande).or_else(|| page(demande)) else {
        return StatusCode::NOT_FOUND.into_response();
    };
    (
        [
            (header::CONTENT_TYPE, type_de(nom)),
            (header::CACHE_CONTROL, duree(nom)),
        ],
        contenu,
    )
        .into_response()
}

fn trouver(nom: &str) -> Option<Fichier> {
    FICHIERS.iter().find(|(n, _)| *n == nom).copied()
}

/// La page, sauf pour un fichier d'une version passée : du HTML rendu à la
/// place d'un script laisserait un écran blanc sans explication.
fn page(demande: &str) -> Option<Fichier> {
    if demande.starts_with("assets/") {
        return None;
    }
    trouver("index.html")
}

/// Les fichiers de `assets/` portent leur empreinte dans leur nom ; les autres
/// gardent le même d'une version à l'autre.
fn duree(nom: &str) -> &'static str {
    if nom.starts_with("assets/") {
        "public, max-age=31536000, immutable"
    } else {
        "no-cache"
    }
}

fn type_de(nom: &str) -> &'static str {
    match nom.rsplit('.').next().unwrap_or_default() {
        "html" => "text/html; charset=utf-8",
        "js" => "text/javascript; charset=utf-8",
        "css" => "text/css; charset=utf-8",
        "json" => "application/json",
        "webmanifest" => "application/manifest+json",
        "svg" => "image/svg+xml",
        "png" => "image/png",
        "ico" => "image/x-icon",
        "woff2" => "font/woff2",
        "txt" => "text/plain; charset=utf-8",
        _ => "application/octet-stream",
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    async fn demander(methode: Method, chemin: &str) -> (StatusCode, String, String) {
        let r = servir(methode, chemin.parse().expect("adresse")).await;
        let lire = |nom| {
            r.headers()
                .get(nom)
                .and_then(|v: &axum::http::HeaderValue| v.to_str().ok())
                .unwrap_or_default()
                .to_string()
        };
        (
            r.status(),
            lire(header::CONTENT_TYPE),
            lire(header::CACHE_CONTROL),
        )
    }

    #[tokio::test]
    async fn sert_la_page_les_fichiers_et_refuse_le_reste() {
        let (statut, _, _) = demander(Method::POST, "/").await;
        assert_eq!(statut, StatusCode::METHOD_NOT_ALLOWED);
        let (statut, _, _) = demander(Method::GET, "/assets/ancien-0000.js").await;
        assert_eq!(statut, StatusCode::NOT_FOUND);
        if !presente() {
            return;
        }
        for chemin in ["/", "/index.html", "/conversations/abc"] {
            let (statut, nature, garde) = demander(Method::GET, chemin).await;
            assert_eq!(statut, StatusCode::OK, "{chemin}");
            assert!(nature.starts_with("text/html"), "{chemin} : {nature}");
            assert_eq!(garde, "no-cache", "{chemin}");
        }
        for (nom, _) in FICHIERS {
            assert_ne!(type_de(nom), "application/octet-stream", "{nom}");
        }
        let script = FICHIERS
            .iter()
            .find(|(n, _)| n.starts_with("assets/") && n.ends_with(".js"))
            .expect("un script");
        let (statut, nature, garde) = demander(Method::GET, &format!("/{}", script.0)).await;
        assert_eq!(statut, StatusCode::OK);
        assert!(nature.starts_with("text/javascript"));
        assert!(garde.contains("immutable"));
    }
}
