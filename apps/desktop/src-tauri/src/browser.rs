//! Le navigateur intégré : une vraie vue web posée dans la fenêtre, à la place
//! d'un onglet de l'espace de travail.
//!
//! La personne s'en sert comme d'un navigateur ; le modèle le pilote par les
//! outils `browser_*` (voir `app_tools`), sans extension ni morph. C'est la
//! même vue : ce que le modèle ouvre, la personne le voit, et inversement.
//!
//! La vue est un enfant natif de la fenêtre principale. Elle se dessine
//! par-dessus l'interface : l'interface lui donne sa place (`browser_show`,
//! en pixels logiques) et la cache dès qu'autre chose doit passer devant.
//!
//! Chaque conversation a sa propre vue. Quitter une conversation ne fait que
//! cacher la sienne : la page reste chargée et le modèle de cette conversation
//! continue de la lire et d'y cliquer en arrière-plan.
//!
//! Lire la page passe par `eval_with_callback`, qui rend le résultat d'un
//! script sur les trois systèmes. La page n'a aucun accès à l'application :
//! une adresse distante ne reçoit aucune capacité Tauri.

use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::sync::{LazyLock, Mutex};
use std::time::Duration;
use tauri::webview::{NewWindowResponse, PageLoadEvent, WebviewBuilder};
use tauri::{AppHandle, Emitter, LogicalPosition, LogicalSize, Manager, Url, Webview, WebviewUrl};

/// Préfixe du libellé des vues : `locaryn-browser-<conversation>`.
const LABEL: &str = "locaryn-browser";

/// L'état de la page, poussé à l'interface (barre d'adresse, titre d'onglet).
pub const EVENT: &str = "locaryn://browser";

/// Demande à l'interface d'ouvrir l'onglet du navigateur : le modèle s'en sert
/// et la personne doit voir ce qu'il fait.
pub const EVENT_OUVRIR: &str = "locaryn://workspace-open";

/// Moteur de recherche pour ce qui n'est pas une adresse.
const RECHERCHE: &str = "https://duckduckgo.com/?q=";

/// Délai maximal d'un chargement attendu par le modèle.
const ATTENTE_CHARGEMENT: Duration = Duration::from_secs(20);

/// Délai d'un script dans la page.
const ATTENTE_SCRIPT: Duration = Duration::from_secs(10);

/// Où poser la vue, en pixels logiques de la fenêtre.
#[derive(Debug, Clone, Copy, Deserialize)]
pub struct Cadre {
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
}

#[derive(Debug, Clone, Default, Serialize)]
pub struct EtatNavigateur {
    /// La conversation à qui appartient la vue (`""` hors conversation).
    pub session: String,
    pub url: String,
    pub title: String,
    pub loading: bool,
    /// Chargements terminés depuis le lancement : le modèle attend que ce
    /// compteur avance, plutôt qu'un drapeau qu'il aurait pu lire trop tôt.
    #[serde(skip)]
    pub chargements: u64,
    /// La vue est à l'écran. Cachée (onglet fermé, autre conversation), sa
    /// page n'est plus ce que la personne regarde.
    #[serde(skip)]
    pub visible: bool,
}

/// L'état de la vue de chaque conversation.
static ETATS: LazyLock<Mutex<HashMap<String, EtatNavigateur>>> =
    LazyLock::new(|| Mutex::new(HashMap::new()));

/// La page chargée dans le navigateur de `session` : `(titre, adresse)`, ou
/// rien sans vue ou sur une page vide. Cachée (réglages, autre conversation),
/// la vue reste celle de la conversation et ses outils la lisent toujours.
pub fn page_affichee(app: &AppHandle, session: &str) -> Option<(String, String)> {
    vue(app, session)?;
    let e = etat(session);
    let url = e.url.trim();
    if url.is_empty() || url == "about:blank" {
        return None;
    }
    Some((e.title.trim().to_string(), url.to_string()))
}

fn etat_vide(session: &str) -> EtatNavigateur {
    EtatNavigateur {
        session: session.to_string(),
        ..EtatNavigateur::default()
    }
}

fn etat(session: &str) -> EtatNavigateur {
    ETATS
        .lock()
        .ok()
        .and_then(|e| e.get(session).cloned())
        .unwrap_or_else(|| etat_vide(session))
}

fn modifier(app: &AppHandle, session: &str, f: impl FnOnce(&mut EtatNavigateur)) {
    let copie = match ETATS.lock() {
        Ok(mut tous) => {
            let e = tous
                .entry(session.to_string())
                .or_insert_with(|| etat_vide(session));
            f(e);
            e.clone()
        }
        Err(err) => {
            tracing::warn!(erreur = %err, "état du navigateur illisible");
            return;
        }
    };
    if let Err(e) = app.emit(EVENT, &copie) {
        tracing::warn!(erreur = %e, "état du navigateur non transmis");
    }
}

/// Les dossiers dont le navigateur peut afficher les fichiers : ceux des pages
/// locales ouvertes exprès (un site que le modèle vient d'écrire). Une page
/// web ne mène jamais d'elle-même vers un fichier du disque.
static DOSSIERS_LOCAUX: Mutex<Vec<std::path::PathBuf>> = Mutex::new(Vec::new());

/// Un fichier local à afficher : `C:\…\index.html`, `file:///…`, ou un
/// dossier (son `index.html`). Seules les pages et images s'ouvrent ainsi.
fn fichier_local(s: &str) -> Option<Result<Url, String>> {
    let chemin = if s.to_ascii_lowercase().starts_with("file:") {
        Url::parse(s).ok()?.to_file_path().ok()?
    } else {
        let p = std::path::PathBuf::from(s);
        if !p.is_absolute() {
            return None;
        }
        p
    };
    let chemin = if chemin.is_dir() {
        chemin.join("index.html")
    } else {
        chemin
    };
    if !chemin.is_file() {
        return Some(Err(format!(
            "Fichier introuvable : {}. Donne le chemin complet d'un fichier .html existant.",
            chemin.display()
        )));
    }
    let ext = chemin
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();
    if !matches!(
        ext.as_str(),
        "html" | "htm" | "svg" | "png" | "jpg" | "jpeg" | "gif" | "webp" | "pdf" | "txt"
    ) {
        return Some(Err(format!(
            "Le navigateur intégré n'affiche que des pages (.html), images ou PDF, pas « .{ext} »."
        )));
    }
    let chemin = chemin.canonicalize().unwrap_or(chemin);
    if let (Some(dossier), Ok(mut d)) = (chemin.parent(), DOSSIERS_LOCAUX.lock()) {
        if !d.iter().any(|x| x == dossier) {
            d.push(dossier.to_path_buf());
        }
    }
    Some(
        Url::from_file_path(&chemin)
            .map_err(|_| format!("Chemin illisible : {}", chemin.display())),
    )
}

/// Une navigation vers un fichier local reste dans un dossier ouvert exprès.
fn fichier_permis(url: &Url) -> bool {
    let Ok(chemin) = url.to_file_path() else {
        return false;
    };
    let chemin = chemin.canonicalize().unwrap_or(chemin);
    DOSSIERS_LOCAUX
        .lock()
        .map(|d| d.iter().any(|dossier| chemin.starts_with(dossier)))
        .unwrap_or(false)
}

/// Ce que la personne ou le modèle a tapé, en adresse : `exemple.fr` devient
/// `https://exemple.fr`, un chemin de fichier `.html` s'ouvre tel quel (un site
/// écrit dans le projet), le reste est une recherche. Ni `javascript:`, ni
/// schéma de l'application.
pub fn normaliser(saisie: &str) -> Result<Url, String> {
    let s = saisie.trim();
    if s.is_empty() {
        return Err("Adresse vide.".into());
    }
    // Un site écrit sur le disque : le modèle le testait ailleurs, faute de
    // pouvoir l'ouvrir ici, jusqu'à prendre le contrôle du bureau.
    if let Some(local) = fichier_local(s) {
        return local;
    }
    // « localhost:3000 » se lirait comme un schéma « localhost » : seul ce qui
    // porte « :// » ou un schéma connu est pris tel quel.
    let schema_explicite = s.contains("://")
        || ["javascript:", "file:", "data:", "vbscript:", "about:"]
            .iter()
            .any(|p| s.to_ascii_lowercase().starts_with(p));
    if schema_explicite {
        let url = Url::parse(s).map_err(|e| format!("Adresse illisible : {e}"))?;
        return match url.scheme() {
            "http" | "https" => Ok(url),
            // L'aperçu d'une page de la conversation (macOS, Linux).
            s if s == crate::apercu::SCHEMA => Ok(url),
            autre => Err(format!(
                "Le navigateur intégré n'ouvre que des pages web (http, https), pas « {autre}: »."
            )),
        };
    }
    let ressemble_a_un_domaine = !s.contains(char::is_whitespace)
        && (s.contains('.') || s.starts_with("localhost"))
        && !s.starts_with('.');
    let texte = if ressemble_a_un_domaine {
        format!("https://{s}")
    } else {
        let mut recherche = Url::parse(RECHERCHE).map_err(|e| e.to_string())?;
        recherche.query_pairs_mut().clear().append_pair("q", s);
        return Ok(recherche);
    };
    Url::parse(&texte).map_err(|e| format!("Adresse illisible : {e}"))
}

/// Le libellé de la vue d'une conversation : lettres, chiffres et tirets.
fn libelle(session: &str) -> String {
    let propre: String = session
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || c == '-' {
                c
            } else {
                '_'
            }
        })
        .collect();
    if propre.is_empty() {
        format!("{LABEL}-libre")
    } else {
        format!("{LABEL}-{propre}")
    }
}

fn vue(app: &AppHandle, session: &str) -> Option<Webview> {
    app.get_webview(&libelle(session))
}

/// Une seule création à la fois. L'outil `browser_open` demande à
/// l'interface d'ouvrir l'onglet du navigateur (qui crée la vue) et crée la
/// vue lui-même s'il ne la trouve pas : les deux couraient l'une contre
/// l'autre sous le même nom, et WebView2 refusait la seconde
/// (« Paramètre incorrect »).
static CREATION: Mutex<()> = Mutex::new(());

/// Créer la vue (ou rendre celle qu'un autre appel vient de créer), avec un
/// second essai sur une page vide si WebView2 refuse la première fois.
fn creer(
    app: &AppHandle,
    session: &str,
    url: Url,
    cadre: Option<Cadre>,
) -> Result<Webview, String> {
    let _garde = CREATION.lock().unwrap_or_else(|e| e.into_inner());
    if let Some(v) = vue(app, session) {
        // Créée entre-temps par l'autre appel : la page vide de l'interface
        // ne remplace pas celle que le modèle vient d'ouvrir.
        if url.as_str() != "about:blank" {
            v.navigate(url).map_err(|e| e.to_string())?;
        }
        return Ok(v);
    }
    match creer_une_fois(app, session, url.clone(), cadre) {
        Ok(v) => Ok(v),
        Err(e) => {
            tracing::warn!(erreur = %e, adresse = %url, "navigateur intégré non créé — second essai");
            std::thread::sleep(Duration::from_millis(600));
            if let Some(v) = vue(app, session) {
                v.navigate(url).map_err(|e| e.to_string())?;
                return Ok(v);
            }
            let vide = Url::parse("about:blank").map_err(|e| e.to_string())?;
            let v = creer_une_fois(app, session, vide, cadre)?;
            v.navigate(url).map_err(|e| e.to_string())?;
            Ok(v)
        }
    }
}

fn creer_une_fois(
    app: &AppHandle,
    session: &str,
    url: Url,
    cadre: Option<Cadre>,
) -> Result<Webview, String> {
    let fenetre = app
        .get_window("main")
        .ok_or("fenêtre principale introuvable")?;
    let cadre = cadre.unwrap_or_else(|| {
        // Le côté droit de la fenêtre, le temps que l'interface donne la vraie place.
        let taille = fenetre
            .inner_size()
            .ok()
            .zip(fenetre.scale_factor().ok())
            .map(|(t, f)| t.to_logical::<f64>(f));
        let (l, h) = taille.map_or((1200.0, 800.0), |t| (t.width, t.height));
        Cadre {
            x: l * 0.55,
            y: 80.0,
            width: l * 0.45,
            height: (h - 120.0).max(200.0),
        }
    });

    let label = libelle(session);
    let app_chargement = app.clone();
    let app_titre = app.clone();
    let app_fenetre = app.clone();
    let (s_chargement, s_titre, s_fenetre) = (
        session.to_string(),
        session.to_string(),
        session.to_string(),
    );
    let constructeur = WebviewBuilder::new(&label, WebviewUrl::External(url))
        // Une page ne mène qu'à d'autres pages web : un lien `file:` ou vers un
        // schéma d'application n'est pas suivi.
        .on_navigation(|url| match url.scheme() {
            "http" | "https" | "about" | "blob" | "data" => true,
            s if s == crate::apercu::SCHEMA => true,
            // Un fichier, seulement dans un dossier ouvert exprès par
            // `browser_open` (les liens d'un site local entre ses pages).
            "file" => fichier_permis(url),
            _ => false,
        })
        .on_page_load(move |_vue, charge| {
            let url = charge.url().to_string();
            let fini = matches!(charge.event(), PageLoadEvent::Finished);
            modifier(&app_chargement, &s_chargement, |e| {
                e.url = url;
                e.loading = !fini;
                if fini {
                    e.chargements += 1;
                }
            });
        })
        .on_document_title_changed(move |_vue, titre| {
            modifier(&app_titre, &s_titre, |e| e.title = titre);
        })
        // Un lien qui veut une nouvelle fenêtre s'ouvre ici : une fenêtre
        // flottante hors de l'espace de travail échapperait au modèle comme à
        // la personne.
        .on_new_window(move |url, _| {
            if let Some(v) = vue(&app_fenetre, &s_fenetre) {
                if let Err(e) = v.navigate(url) {
                    tracing::warn!(erreur = %e, "nouvelle fenêtre non ouverte dans le navigateur");
                }
            }
            NewWindowResponse::Deny
        });

    let v = fenetre
        .add_child(
            constructeur,
            LogicalPosition::new(cadre.x, cadre.y),
            LogicalSize::new(cadre.width.max(1.0), cadre.height.max(1.0)),
        )
        .map_err(|e| format!("navigateur impossible à créer : {e}"))?;
    crate::webview_natif::epurer_navigateur(&v);
    let app_vue = app.clone();
    v.with_webview(move |vue| crate::permissions_web::brancher(app_vue, label, vue))
        .map_err(|e| e.to_string())?;
    v.hide().map_err(|e| e.to_string())?;
    Ok(v)
}

fn poser(v: &Webview, cadre: Cadre) -> Result<(), String> {
    v.set_position(LogicalPosition::new(cadre.x, cadre.y))
        .map_err(|e| e.to_string())?;
    v.set_size(LogicalSize::new(
        cadre.width.max(1.0),
        cadre.height.max(1.0),
    ))
    .map_err(|e| e.to_string())
}

/// Ouvrir `saisie` : dans la vue existante, ou dans une vue créée cachée.
fn aller(app: &AppHandle, session: &str, saisie: &str) -> Result<(), String> {
    let url = normaliser(saisie)?;
    match vue(app, session) {
        Some(v) => v.navigate(url).map_err(|e| e.to_string()),
        None => creer(app, session, url, None).map(|_| ()),
    }
}

/// Cacher la vue d'une conversation, sans la fermer : sa page reste chargée.
fn cacher(app: &AppHandle, session: &str) -> Result<(), String> {
    if let Ok(mut tous) = ETATS.lock() {
        if let Some(e) = tous.get_mut(session) {
            e.visible = false;
        }
    }
    match vue(app, session) {
        Some(v) => v.hide().map_err(|e| e.to_string()),
        None => Ok(()),
    }
}

/// Les conversations dont la vue a déjà servi.
fn sessions_connues() -> Vec<String> {
    ETATS
        .lock()
        .map(|t| t.keys().cloned().collect())
        .unwrap_or_default()
}

// ── Commandes de l'interface ───────────────────────────────────────────────

/// Montrer la vue à sa place. Elle est créée au premier appel, sur `url` ou une
/// page vide.
///
/// Toutes ces commandes sont asynchrones : synchrones, Tauri les exécute sur le
/// fil principal, et `add_child` attend justement ce fil pour créer la vue —
/// l'application se figeait au premier appel.
#[tauri::command]
pub async fn browser_show(
    app: AppHandle,
    cadre: Cadre,
    url: Option<String>,
    session: Option<String>,
) -> Result<EtatNavigateur, String> {
    let session = session.unwrap_or_default();
    let v = match vue(&app, &session) {
        Some(v) => v,
        None => {
            let depart = match url.as_deref() {
                Some(u) if !u.trim().is_empty() => normaliser(u)?,
                _ => Url::parse("about:blank").map_err(|e| e.to_string())?,
            };
            creer(&app, &session, depart, Some(cadre))?
        }
    };
    // Une seule vue à l'écran : celles des autres conversations se cachent
    // (sans se fermer) avant que celle-ci prenne la place.
    for autre in sessions_connues() {
        if autre != session {
            cacher(&app, &autre)?;
        }
    }
    poser(&v, cadre)?;
    v.show().map_err(|e| e.to_string())?;
    modifier(&app, &session, |e| e.visible = true);
    Ok(etat(&session))
}

/// Cacher la vue d'une conversation : un autre onglet, une autre
/// conversation, une fenêtre par-dessus. La page reste chargée pour le modèle.
#[tauri::command]
pub async fn browser_hide(app: AppHandle, session: Option<String>) -> Result<(), String> {
    cacher(&app, &session.unwrap_or_default())
}

/// Fermer pour de bon la vue d'une conversation supprimée.
#[tauri::command]
pub async fn browser_close(app: AppHandle, session: String) -> Result<(), String> {
    if let Ok(mut tous) = ETATS.lock() {
        tous.remove(&session);
    }
    match vue(&app, &session) {
        Some(v) => v.close().map_err(|e| e.to_string()),
        None => Ok(()),
    }
}

/// Suivre la place de l'onglet (redimensionnement du panneau, de la fenêtre).
#[tauri::command]
pub async fn browser_bounds(
    app: AppHandle,
    cadre: Cadre,
    session: Option<String>,
) -> Result<(), String> {
    match vue(&app, &session.unwrap_or_default()) {
        Some(v) => poser(&v, cadre),
        None => Ok(()),
    }
}

#[tauri::command]
pub async fn browser_navigate(
    app: AppHandle,
    url: String,
    session: Option<String>,
) -> Result<(), String> {
    aller(&app, &session.unwrap_or_default(), &url)
}

/// `back`, `forward` ou `reload`.
#[tauri::command]
pub async fn browser_history(
    app: AppHandle,
    action: String,
    session: Option<String>,
) -> Result<(), String> {
    historique(&app, &session.unwrap_or_default(), &action)
}

fn historique(app: &AppHandle, session: &str, action: &str) -> Result<(), String> {
    let Some(v) = vue(app, session) else {
        return Ok(());
    };
    match action {
        "back" => v.eval("history.back()").map_err(|e| e.to_string()),
        "forward" => v.eval("history.forward()").map_err(|e| e.to_string()),
        "reload" => v.reload().map_err(|e| e.to_string()),
        autre => Err(format!("action inconnue : {autre}")),
    }
}

#[tauri::command]
pub async fn browser_state(session: Option<String>) -> EtatNavigateur {
    etat(&session.unwrap_or_default())
}

// ── Ce dont le modèle se sert ──────────────────────────────────────────────

/// Exécuter `script` dans la page et rendre sa valeur.
async fn evaluer(
    app: &AppHandle,
    session: &str,
    script: &str,
) -> Result<serde_json::Value, String> {
    let v = vue(app, session).ok_or("Aucune page ouverte : commencez par browser_open.")?;
    let (tx, rx) = tokio::sync::oneshot::channel::<String>();
    let tx = Mutex::new(Some(tx));
    v.eval_with_callback(script, move |json| {
        if let Some(tx) = tx.lock().ok().and_then(|mut t| t.take()) {
            // Le récepteur a pu renoncer (délai dépassé) : rien à faire de plus.
            let _ = tx.send(json);
        }
    })
    .map_err(|e| e.to_string())?;
    let json = tokio::time::timeout(ATTENTE_SCRIPT, rx)
        .await
        .map_err(|_| "La page n'a pas répondu à temps.".to_string())?
        .map_err(|_| "La page s'est fermée pendant la lecture.".to_string())?;
    let valeur: serde_json::Value =
        serde_json::from_str(&json).map_err(|e| format!("réponse de la page illisible : {e}"))?;
    match valeur.get("error").and_then(|e| e.as_str()) {
        Some(err) => Err(err.to_string()),
        None if valeur.is_null() => Err("La page a refusé le script.".into()),
        None => Ok(valeur),
    }
}

/// Attendre la fin d'un chargement commencé après `avant` chargements.
async fn attendre_chargement(session: &str, avant: u64, delai: Duration) {
    let debut = tokio::time::Instant::now();
    while tokio::time::Instant::now() - debut < delai {
        let e = etat(session);
        if e.chargements > avant && !e.loading {
            // Laisser une application de page dessiner ce qu'elle charge.
            tokio::time::sleep(Duration::from_millis(250)).await;
            return;
        }
        tokio::time::sleep(Duration::from_millis(100)).await;
    }
}

/// Le script qui lit la page : texte visible et éléments sur lesquels agir,
/// numérotés (`data-locaryn-ref`) pour `browser_click` et `browser_type`.
const SCRIPT_LECTURE: &str = r#"(() => { try {
  const visible = (e) => { const r = e.getBoundingClientRect(); const s = getComputedStyle(e);
    return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none"; };
  document.querySelectorAll("[data-locaryn-ref]").forEach((e) => e.removeAttribute("data-locaryn-ref"));
  const choix = 'a[href],button,input:not([type=hidden]),select,textarea,[role=button],[role=link],[role=tab],[role=menuitem],[role=checkbox],[contenteditable=true],summary';
  const elements = []; let n = 0;
  for (const e of document.querySelectorAll(choix)) {
    if (n >= MAX_ELEMENTS) break;
    if (!visible(e)) continue;
    n += 1; e.setAttribute("data-locaryn-ref", String(n));
    const tag = e.tagName.toLowerCase();
    const libelle = (e.getAttribute("aria-label") || e.innerText || e.value || e.getAttribute("placeholder")
      || e.getAttribute("title") || e.getAttribute("name") || "").trim().replace(/\s+/g, " ").slice(0, 80);
    elements.push({ ref: n, tag, type: e.getAttribute("type") || e.getAttribute("role") || "",
      label: libelle, href: tag === "a" ? String(e.href).slice(0, 160) : "" });
  }
  const tout = (document.body && document.body.innerText) || "";
  return { url: location.href, title: document.title, text: tout.replace(/\n{3,}/g, "\n\n").slice(0, MAX_TEXTE),
    truncated: tout.length > MAX_TEXTE, elements };
} catch (err) { return { error: String(err) }; } })()"#;

/// La page, mise en texte pour le modèle.
pub async fn lire(app: &AppHandle, session: &str, max_texte: usize) -> Result<String, String> {
    let script = SCRIPT_LECTURE
        .replace("MAX_ELEMENTS", "80")
        .replace("MAX_TEXTE", &max_texte.to_string());
    let page = evaluer(app, session, &script).await?;
    let s = |k: &str| {
        page.get(k)
            .and_then(|v| v.as_str())
            .unwrap_or_default()
            .to_string()
    };
    let mut out = format!("Page : {}\nAdresse : {}\n\n", s("title"), s("url"));
    out.push_str(&s("text"));
    if page.get("truncated").and_then(|v| v.as_bool()) == Some(true) {
        out.push_str("\n[… texte coupé …]");
    }
    let elements = page
        .get("elements")
        .and_then(|v| v.as_array())
        .cloned()
        .unwrap_or_default();
    if !elements.is_empty() {
        out.push_str("\n\nÉléments (ref — type — libellé) :\n");
        for e in elements {
            let g = |k: &str| e.get(k).and_then(|v| v.as_str()).unwrap_or_default();
            let genre = match (g("tag"), g("type")) {
                ("a", _) => "lien".to_string(),
                ("button", _) => "bouton".to_string(),
                ("select", _) => "liste".to_string(),
                ("textarea", _) => "zone de texte".to_string(),
                ("input", "") => "champ".to_string(),
                ("input", t) => format!("champ {t}"),
                (tag, "") => tag.to_string(),
                (_, role) => role.to_string(),
            };
            let reference = e.get("ref").and_then(|v| v.as_u64()).unwrap_or_default();
            out.push_str(&format!("[{reference}] {genre} — {}", g("label")));
            if !g("href").is_empty() {
                out.push_str(&format!(" → {}", g("href")));
            }
            out.push('\n');
        }
    }
    Ok(out)
}

/// Ouvrir une adresse, attendre la page, la lire.
pub async fn ouvrir(app: &AppHandle, session: &str, saisie: &str) -> Result<String, String> {
    // L'onglet s'ouvre dans l'espace de cette conversation, même si la
    // personne en regarde une autre.
    let demande = serde_json::json!({ "tab": "browser", "session": session });
    if let Err(e) = app.emit(EVENT_OUVRIR, demande) {
        tracing::warn!(erreur = %e, "onglet du navigateur non ouvert dans l'interface");
    }
    let avant = etat(session).chargements;
    // L'échec dit quoi faire : sans cela, le modèle concluait que « le
    // navigateur s'est fermé » et passait au contrôle du bureau.
    aller(app, session, saisie).map_err(|e| {
        format!(
            "Le navigateur intégré n'a pas pu ouvrir « {saisie} » : {e}. Réessaie browser_open \
             une fois ; s'il échoue encore, dis-le à la personne. Ne passe pas au contrôle du \
             bureau ni au navigateur de la personne sans qu'elle le demande."
        )
    })?;
    attendre_chargement(session, avant, ATTENTE_CHARGEMENT).await;
    // Une page lue en entier remplissait une fenêtre de 8 192 jetons en deux
    // lectures : le modèle perdait ses observations et tournait en rond.
    lire(app, session, 5_000).await
}

/// Après une action : si elle a lancé un chargement, l'attendre, puis relire.
async fn apres_action(app: &AppHandle, session: &str, avant: u64) -> Result<String, String> {
    // Le temps qu'un clic lance un chargement ou redessine la page. Chaque
    // action en attendait 1,2 s fixes avec le glissement du curseur : sur un
    // jeu ou un formulaire, c'était la moitié de la durée d'un coup.
    tokio::time::sleep(Duration::from_millis(350)).await;
    let e = etat(session);
    if e.loading || e.chargements > avant {
        attendre_chargement(session, avant, ATTENTE_CHARGEMENT).await;
    }
    lire(app, session, 3_000).await
}

/// Le curseur de l'IA, posé dans la page une fois pour toutes : une flèche
/// aux couleurs de l'application et une étiquette « IA ». Il glisse jusqu'à
/// l'élément visé, s'enfonce puis grossit au clic avec une onde, et s'efface
/// après quelques secondes sans action. Il ne capte aucun clic de la personne.
const CURSEUR_JS: &str = r##"(() => { try {
  if (window.__locarynCurseur) return;
  const style = document.createElement("style");
  style.textContent = `
    #locaryn-curseur { position: fixed; left: 0; top: 0; z-index: 2147483647; pointer-events: none;
      transform: translate(-100px, -100px); transition: transform 200ms cubic-bezier(.22,1,.36,1), opacity 300ms ease;
      opacity: 0; will-change: transform; }
    #locaryn-curseur.visible { opacity: 1; }
    #locaryn-curseur svg { display: block; filter: drop-shadow(0 2px 4px rgba(0,0,0,.35));
      transform-origin: 3px 3px; transition: transform 160ms ease; }
    #locaryn-curseur.clic svg { transform: scale(.82); }
    #locaryn-curseur.relache svg { transform: scale(1.18); }
    #locaryn-curseur .etiquette { position: absolute; left: 20px; top: 18px; padding: 1px 6px; border-radius: 999px;
      font: 600 10px/16px system-ui, sans-serif; color: #fff; background: #4f7d63; letter-spacing: .02em; }
    .locaryn-onde { position: fixed; z-index: 2147483646; pointer-events: none; width: 14px; height: 14px;
      margin: -7px 0 0 -7px; border-radius: 50%; border: 2px solid #4f7d63; background: rgba(79,125,99,.25);
      animation: locaryn-onde 520ms ease-out forwards; }
    @keyframes locaryn-onde { to { transform: scale(4.2); opacity: 0; } }
    @media (prefers-reduced-motion: reduce) { #locaryn-curseur { transition: opacity 200ms ease; } .locaryn-onde { animation-duration: 1ms; } }`;
  document.documentElement.appendChild(style);
  const c = document.createElement("div");
  c.id = "locaryn-curseur";
  // Nœuds créés un à un : `innerHTML` est refusé par les pages sous Trusted Types.
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("width", "22"); svg.setAttribute("height", "22"); svg.setAttribute("viewBox", "0 0 24 24");
  const fleche = document.createElementNS(ns, "path");
  fleche.setAttribute("d", "M3 2.5 20 11l-7.2 1.8L9 20z");
  fleche.setAttribute("fill", "#4f7d63"); fleche.setAttribute("stroke", "#fff");
  fleche.setAttribute("stroke-width", "1.6"); fleche.setAttribute("stroke-linejoin", "round");
  svg.appendChild(fleche);
  const etiquette = document.createElement("span");
  etiquette.className = "etiquette"; etiquette.textContent = "IA";
  c.appendChild(svg); c.appendChild(etiquette);
  document.documentElement.appendChild(c);
  let veille = null;
  const reveiller = () => {
    c.classList.add("visible");
    clearTimeout(veille);
    veille = setTimeout(() => c.classList.remove("visible"), 4000);
  };
  window.__locarynCurseur = {
    vers(x, y) { reveiller(); c.style.transform = `translate(${x - 3}px, ${y - 3}px)`; },
    clic(x, y) {
      reveiller();
      c.classList.add("clic");
      setTimeout(() => { c.classList.remove("clic"); c.classList.add("relache"); }, 120);
      setTimeout(() => c.classList.remove("relache"), 320);
      const o = document.createElement("div");
      o.className = "locaryn-onde";
      o.style.left = `${x}px`; o.style.top = `${y}px`;
      document.documentElement.appendChild(o);
      setTimeout(() => o.remove(), 600);
    },
  };
} catch (_) { /* le curseur est un plus : son échec ne doit jamais bloquer l'action */ } })();"##;

/// Délai laissé au curseur pour glisser jusqu'à sa cible.
const GLISSEMENT_CURSEUR: Duration = Duration::from_millis(220);

/// Amener le curseur de l'IA sur l'élément `reference`, la page défilée pour
/// qu'il soit visible.
async fn viser(app: &AppHandle, session: &str, reference: u64) -> Result<(), String> {
    let script = format!(
        r#"{CURSEUR_JS}
(() => {{ try {{
  const e = document.querySelector('[data-locaryn-ref="{reference}"]');
  if (!e) return {{ error: "Élément {reference} introuvable : relisez la page (browser_read), les numéros changent à chaque lecture." }};
  e.scrollIntoView({{ block: "center" }});
  const r = e.getBoundingClientRect();
  window.__locarynCurseur?.vers(r.left + Math.min(r.width / 2, 48), r.top + r.height / 2);
  return {{ ok: true }};
}} catch (err) {{ return {{ error: String(err) }}; }} }})()"#
    );
    evaluer(app, session, &script).await?;
    tokio::time::sleep(GLISSEMENT_CURSEUR).await;
    Ok(())
}

/// L'onde et l'enfoncement du curseur à l'endroit de l'élément.
const ONDE_JS: &str = r#"if (window.__locarynCurseur) { const r = e.getBoundingClientRect();
  window.__locarynCurseur.clic(r.left + Math.min(r.width / 2, 48), r.top + r.height / 2); }"#;

pub async fn cliquer(app: &AppHandle, session: &str, reference: u64) -> Result<String, String> {
    let avant = etat(session).chargements;
    viser(app, session, reference).await?;
    let script = format!(
        r#"(() => {{ try {{
  const e = document.querySelector('[data-locaryn-ref="{reference}"]');
  if (!e) return {{ error: "Élément {reference} introuvable : relisez la page (browser_read), les numéros changent à chaque lecture." }};
  e.scrollIntoView({{ block: "center" }}); {ONDE_JS} if (e.focus) e.focus(); e.click();
  return {{ ok: true }};
}} catch (err) {{ return {{ error: String(err) }}; }} }})()"#
    );
    evaluer(app, session, &script).await?;
    apres_action(app, session, avant).await
}

pub async fn saisir(
    app: &AppHandle,
    session: &str,
    reference: u64,
    texte: &str,
    valider: bool,
) -> Result<String, String> {
    let avant = etat(session).chargements;
    viser(app, session, reference).await?;
    let texte_js = serde_json::to_string(texte).map_err(|e| e.to_string())?;
    let script = format!(
        r#"(() => {{ try {{
  const e = document.querySelector('[data-locaryn-ref="{reference}"]');
  if (!e) return {{ error: "Élément {reference} introuvable : relisez la page (browser_read), les numéros changent à chaque lecture." }};
  const texte = {texte_js};
  e.scrollIntoView({{ block: "center" }}); {ONDE_JS} if (e.focus) e.focus();
  if (e.isContentEditable) {{
    e.textContent = texte; e.dispatchEvent(new InputEvent("input", {{ bubbles: true }}));
  }} else {{
    const proto = e instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype
      : e instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
    const champ = Object.getOwnPropertyDescriptor(proto, "value");
    if (!champ || !champ.set) return {{ error: "Cet élément ne se remplit pas." }};
    champ.set.call(e, texte);
    e.dispatchEvent(new Event("input", {{ bubbles: true }}));
    e.dispatchEvent(new Event("change", {{ bubbles: true }}));
  }}
  if ({valider}) {{
    if (e.form && e.form.requestSubmit) e.form.requestSubmit();
    else for (const t of ["keydown", "keypress", "keyup"])
      e.dispatchEvent(new KeyboardEvent(t, {{ key: "Enter", code: "Enter", keyCode: 13, which: 13, bubbles: true }}));
  }}
  return {{ ok: true }};
}} catch (err) {{ return {{ error: String(err) }}; }} }})()"#
    );
    evaluer(app, session, &script).await?;
    apres_action(app, session, avant).await
}

/// Faire défiler la page : `down`, `up` (un écran), `top` ou `bottom`. Rend la
/// position et le texte maintenant à l'écran — la lecture complète s'arrête
/// au début d'une longue page, c'est ce qui manquait pour en voir la fin.
pub async fn defiler(app: &AppHandle, session: &str, direction: &str) -> Result<String, String> {
    let geste = match direction {
        "down" => "window.scrollBy(0, window.innerHeight * 0.9)",
        "up" => "window.scrollBy(0, -window.innerHeight * 0.9)",
        "top" => "window.scrollTo(0, 0)",
        "bottom" => "window.scrollTo(0, document.documentElement.scrollHeight)",
        autre => {
            return Err(format!(
                "Direction « {autre} » inconnue : down, up, top ou bottom."
            ))
        }
    };
    let script = format!(
        r#"(() => {{ try {{
  {geste};
  const vus = []; let taille = 0;
  const marche = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (marche.nextNode() && taille < 6000) {{
    const t = marche.currentNode.textContent.trim();
    const parent = marche.currentNode.parentElement;
    if (!t || !parent) continue;
    const r = parent.getBoundingClientRect();
    if (r.bottom < 0 || r.top > window.innerHeight || r.width === 0) continue;
    vus.push(t); taille += t.length;
  }}
  const max = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
  return {{ position: Math.round(100 * window.scrollY / max), texte: vus.join(" ").replace(/\s+/g, " ").slice(0, 6000) }};
}} catch (err) {{ return {{ error: String(err) }}; }} }})()"#
    );
    let premier = evaluer(app, session, &script).await?;
    let position = premier
        .get("position")
        .and_then(|v| v.as_u64())
        .unwrap_or(0);
    let texte = premier
        .get("texte")
        .and_then(|v| v.as_str())
        .unwrap_or_default();
    Ok(format!(
        "Position : {position} % de la page.\n\nÀ l'écran :\n{texte}\n\n(Les numéros d'éléments de la dernière lecture restent valables ; browser_read les renumérote.)"
    ))
}

pub async fn revenir(app: &AppHandle, session: &str) -> Result<String, String> {
    let avant = etat(session).chargements;
    historique(app, session, "back")?;
    apres_action(app, session, avant).await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn une_saisie_devient_une_adresse_ou_une_recherche() {
        assert_eq!(
            normaliser("exemple.fr").unwrap().as_str(),
            "https://exemple.fr/"
        );
        assert_eq!(
            normaliser("http://localhost:3000/a").unwrap().as_str(),
            "http://localhost:3000/a"
        );
        let r = normaliser("météo à Lyon").unwrap();
        assert!(r.as_str().starts_with(RECHERCHE));
        assert!(r.query().unwrap().contains("m%C3%A9t%C3%A9o"));
    }

    #[test]
    fn seules_les_pages_web_s_ouvrent() {
        assert!(normaliser("file:///C:/Windows/win.ini").is_err());
        assert!(normaliser("javascript:alert(1)").is_err());
        assert!(normaliser("locaryn://install?src=x").is_err());
        assert!(normaliser("  ").is_err());
        assert_eq!(
            normaliser("localhost:3000").unwrap().as_str(),
            "https://localhost:3000/"
        );
    }
}
