//! La passerelle qui tourne sur la machine : l'installer, la sonder, la
//! démarrer, l'arrêter.
//!
//! Rien n'est deviné. Les commandes viennent du manifeste de l'extension,
//! jamais de l'interface ni du panneau : une commande choisie ailleurs qu'au
//! manifeste ferait de l'application un exécuteur de commandes arbitraires.
//!
//! Une passerelle absente est le premier cas d'échec du dossier — catalogue
//! vide, choix de modèle refusé, sans qu'un écran dise pourquoi. D'où les
//! réponses tenues ici : est-elle installée, répond-elle, et sinon comment y
//! remédier.
//!
//! # Trois choses que l'hôte fait à la place de l'utilisateur
//!
//! **L'installer chez Locaryn.** Un paquet npm va dans un dossier réservé à la
//! passerelle ([`gateway_dir`]), sur le volume des données lourdes, et non dans
//! le dossier global de npm. Une passerelle Node pèse des centaines de Mo : `-g` la posait sur le
//! disque système, sur le `PATH` de tout le poste, et hors de portée de la
//! désinstallation du morph.
//!
//! **Lui donner ses propres secrets.** Une passerelle publiée avec des secrets
//! par défaut est ouverte à qui connaît le paquet. Ceux que le manifeste nomme
//! sont générés une fois, gardés dans le trousseau, et passés à chaque
//! démarrage.
//!
//! **Obtenir sa clé.** Quand la passerelle sait en émettre une depuis sa ligne
//! de commande, l'hôte la demande et la range lui-même : sans elle, la liste
//! des modèles reste fermée et le dossier s'ouvre vide.
//!
//! # Windows
//!
//! `Command::new("npm")` y échoue sur « program not found » : npm n'est pas un
//! exécutable mais `npm.cmd`, et la bibliothèque standard ne cherche que les
//! `.exe`. Le bouton « Installer » ne pouvait donc jamais fonctionner sous
//! Windows, ni « Démarrer » une passerelle installée par npm. D'où
//! [`programme`], et le lancement direct du script du paquet par `node`.

use crate::node::{self, Node, Trouve};
use crate::pannes::{self, Genre, Panne};
use crate::{set_key, stored_key, DeclaredProvider, Host};
use locaryn_extensions::manifest::{CloudLocalInstall, CloudLocalRuntime};
use serde::Serialize;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::time::Duration;

/// L'état d'une passerelle locale, sondé à la demande.
#[derive(Debug, Clone, Serialize)]
pub struct CloudProviderStatus {
    pub running: bool,
    /// Le programme est-il présent sur la machine ?
    pub installed: bool,
    /// Ce qu'il faut faire — jamais un code.
    pub detail: String,
    pub dashboard_url: Option<String>,
    /// Un démarrage est-il en cours ? Une passerelle Node peut mettre
    /// plusieurs minutes à servir sa première requête : sans ce drapeau,
    /// l'écran qui revient pendant ce temps la croyait éteinte et proposait
    /// de la démarrer encore (Locaryn/Locaryn#89).
    pub starting: bool,
}

// ============================================================================
// Démarrages en cours
// ============================================================================

/// Ce que l'hôte est en train de faire pour une passerelle.
#[derive(Debug, Clone)]
pub struct Activite {
    /// L'étape de l'écran concernée (`node`, `installation`, `demarrage`).
    pub etape: &'static str,
    pub detail: String,
    pub debut: std::time::Instant,
}

/// Les passerelles en préparation, quel qu'en soit l'auteur : le lancement de
/// l'application, un clic, une mise à jour du morph.
fn activites() -> std::sync::MutexGuard<'static, std::collections::HashMap<String, Activite>> {
    static EN_COURS: std::sync::OnceLock<
        std::sync::Mutex<std::collections::HashMap<String, Activite>>,
    > = std::sync::OnceLock::new();
    EN_COURS
        .get_or_init(Default::default)
        .lock()
        .unwrap_or_else(|e| e.into_inner())
}

/// Une préparation tant que cette valeur vit : la sortie de `start` ou
/// d'`install`, par n'importe quel chemin, la retire.
struct Demarrage(String);

impl Demarrage {
    fn inscrire(id: &str) -> Self {
        noter_activite(id, "demarrage", "Vérification…");
        Self(id.to_string())
    }
}

impl Drop for Demarrage {
    fn drop(&mut self) {
        activites().remove(&self.0);
    }
}

/// Dire où en est la préparation. L'heure de début suit l'étape : elle ne
/// repart pas à chaque avancée d'un téléchargement.
fn noter_activite(id: &str, etape: &'static str, detail: &str) {
    let mut en_cours = activites();
    let debut = en_cours
        .get(id)
        .filter(|a| a.etape == etape)
        .map_or_else(std::time::Instant::now, |a| a.debut);
    en_cours.insert(
        id.to_string(),
        Activite {
            etape,
            detail: detail.to_string(),
            debut,
        },
    );
}

/// Ce que l'hôte fait pour cette passerelle en ce moment.
pub fn activite(id: &str) -> Option<Activite> {
    activites().get(id).cloned()
}

/// Un démarrage de cette passerelle est-il en cours ?
pub fn demarrage_en_cours(id: &str) -> bool {
    activites().contains_key(id)
}

// ============================================================================
// Où elle vit
// ============================================================================

/// Le dossier que Locaryn réserve à cette passerelle.
///
/// L'identifiant vient d'un manifeste : il est filtré avant de devenir un
/// chemin, pour qu'un `../` ne fasse pas installer ailleurs.
pub fn gateway_dir(provider_id: &str) -> PathBuf {
    let sur: String = provider_id
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || c == '-' || c == '_' {
                c
            } else {
                '_'
            }
        })
        .collect();
    locaryn_config::gateways_dir().join(if sur.is_empty() { "_".into() } else { sur })
}

/// Le dossier du morph qui déclare chaque passerelle, par dossier de
/// passerelle. Un morph peut ainsi lancer un script qu'il apporte lui-même
/// (`{{morph_dir}}/bridge/server.mjs`) sans le publier sur npm.
static DOSSIERS_DES_MORPHS: std::sync::LazyLock<
    std::sync::Mutex<std::collections::HashMap<PathBuf, PathBuf>>,
> = std::sync::LazyLock::new(Default::default);

/// Le dossier de la passerelle de `p`, en retenant celui de son morph.
pub(crate) fn dossier_de(p: &DeclaredProvider) -> PathBuf {
    let dir = gateway_dir(&p.id);
    if let Ok(mut m) = DOSSIERS_DES_MORPHS.lock() {
        m.insert(dir.clone(), p.plugin_root.clone());
    }
    dir
}

/// Remplacer les marqueurs d'une commande ou d'une valeur d'environnement.
fn interpoler(texte: &str, dir: &Path) -> String {
    let mut t = texte
        .replace("{{gateway_dir}}", &dir.display().to_string())
        .replace("{{data_dir}}", &dir.join("data").display().to_string());
    // La bibliothèque de modèles de la personne : une passerelle locale y
    // range les siens au lieu d'ouvrir un dossier à part.
    if t.contains("{{models_dir}}") {
        t = t.replace(
            "{{models_dir}}",
            &locaryn_config::models_dir().display().to_string(),
        );
    }
    if t.contains("{{morph_dir}}") {
        let morph = DOSSIERS_DES_MORPHS
            .lock()
            .ok()
            .and_then(|m| m.get(dir).cloned())
            .unwrap_or_else(|| dir.to_path_buf());
        t = t.replace("{{morph_dir}}", &morph.display().to_string());
    }
    t
}

/// Le script qu'expose un paquet npm installé dans `dir`.
///
/// Lu dans son `package.json` : `bin` est soit une chaîne, soit une table dont
/// on prend l'entrée nommée comme l'exécutable sondé, sinon la première.
fn script_du_paquet(dir: &Path, install: &CloudLocalInstall) -> Option<PathBuf> {
    if install.kind != "npm" {
        return None;
    }
    let paquet = install.package.as_deref()?.trim();
    if paquet.is_empty() {
        return None;
    }
    let racine = dir.join("node_modules").join(paquet);
    let manifeste: serde_json::Value =
        serde_json::from_str(&std::fs::read_to_string(racine.join("package.json")).ok()?).ok()?;
    let relatif = match manifeste.get("bin")? {
        serde_json::Value::String(s) => s.clone(),
        serde_json::Value::Object(table) => {
            let voulu = install.probe_bin.as_deref().unwrap_or(paquet);
            table
                .get(voulu)
                .or_else(|| table.values().next())?
                .as_str()?
                .to_string()
        }
        _ => return None,
    };
    let script = racine.join(relatif);
    script.is_file().then_some(script)
}

/// Le dossier d'installation est-il complet ?
///
/// npm écrit `node_modules/.package-lock.json` en tout dernier : son absence
/// trahit une installation coupée. Sans cette vérification, elle passait pour
/// faite — l'exécutable y est, ses dépendances non — et la passerelle mourait
/// au démarrage sur un module introuvable. Notre propre repère couvre une
/// version d'npm qui ne l'écrirait pas.
fn installation_complete(dir: &Path) -> bool {
    dir.join("node_modules/.package-lock.json").is_file() || dir.join(REPERE).is_file()
}

/// Posé quand l'installation a réussi jusqu'au bout.
const REPERE: &str = ".installee";

/// Une installation commencée, jamais finie.
pub fn installation_partielle(dir: &Path, local: &CloudLocalRuntime) -> bool {
    local
        .install
        .as_ref()
        .is_some_and(|i| i.kind == "npm" && !script_present_et_complet(dir, i))
        && dir.join("node_modules").is_dir()
}

fn script_present_et_complet(dir: &Path, install: &CloudLocalInstall) -> bool {
    script_du_paquet(dir, install).is_some() && installation_complete(dir)
}

/// La version du paquet installé.
pub fn version_installee(dir: &Path, local: &CloudLocalRuntime) -> Option<String> {
    let paquet = local.install.as_ref()?.package.as_deref()?.trim();
    let texte =
        std::fs::read_to_string(dir.join("node_modules").join(paquet).join("package.json")).ok()?;
    serde_json::from_str::<serde_json::Value>(&texte)
        .ok()?
        .get("version")?
        .as_str()
        .map(str::to_string)
}

/// Le Node qui convient à cette passerelle, s'il y en a un.
fn node_de(local: &CloudLocalRuntime, dir: &Path) -> Option<Node> {
    match node::chercher(&node::exigence(local, dir)) {
        Trouve::Convient(n) => Some(n),
        Trouve::Refuse(_) | Trouve::Absent => None,
    }
}

/// Le nom sous lequel lancer un programme.
///
/// Sous Windows, npm et consorts sont des scripts `.cmd` que la bibliothèque
/// standard ne trouve pas sous leur nom nu.
fn programme(nom: &str) -> String {
    if cfg!(windows)
        && Path::new(nom).extension().is_none()
        && matches!(nom, "npm" | "npx" | "pnpm" | "yarn" | "corepack")
    {
        format!("{nom}.cmd")
    } else {
        nom.to_string()
    }
}

/// Une commande du manifeste, prête à lancer.
///
/// Quand elle nomme l'exécutable d'un paquet npm installé dans le dossier de
/// la passerelle, c'est son script qui est lancé par `node` : aucun raccourci
/// `.cmd` à chercher, aucun `PATH` à modifier.
fn resoudre(
    commande: &[String],
    local: &CloudLocalRuntime,
    dir: &Path,
) -> Option<(String, Vec<String>)> {
    let (tete, reste) = commande.split_first()?;
    let args: Vec<String> = reste.iter().map(|a| interpoler(a, dir)).collect();
    if let Some(install) = &local.install {
        let noms = [install.probe_bin.as_deref(), install.package.as_deref()];
        if noms.iter().flatten().any(|n| n == tete) {
            if let Some(script) = script_du_paquet(dir, install) {
                let mut tout = vec![script.display().to_string()];
                tout.extend(args);
                return Some(("node".into(), tout));
            }
        }
    }
    Some((programme(&interpoler(tete, dir)), args))
}

/// La commande prête à lancer : `node` y est remplacé par celui qui convient à
/// la passerelle, mis aussi en tête du `PATH` pour ce qu'elle lance elle-même.
fn preparer(
    programme_: &str,
    arguments: &[String],
    env: &[(String, String)],
    local: &CloudLocalRuntime,
    dir: &Path,
) -> Command {
    let node = node::necessaire(local)
        .then(|| node_de(local, dir))
        .flatten();
    let mut command = match &node {
        Some(n) if programme_ == "node" => Command::new(&n.programme),
        _ => Command::new(programme_),
    };
    command.args(arguments);
    if dir.is_dir() {
        command.current_dir(dir);
    }
    for (k, v) in env {
        command.env(k, v);
    }
    if let Some(n) = &node {
        node::en_tete_du_path(&mut command, n);
    }
    quiet(&mut command);
    command
}

/// Lancer une commande du manifeste et attendre sa sortie.
async fn executer(
    commande: (String, Vec<String>),
    env: Vec<(String, String)>,
    local: &CloudLocalRuntime,
    dir: &Path,
) -> std::io::Result<std::process::Output> {
    let (local, dir) = (local.clone(), dir.to_path_buf());
    tokio::task::spawn_blocking(move || {
        preparer(&commande.0, &commande.1, &env, &local, &dir).output()
    })
    .await
    .map_err(std::io::Error::other)?
}

/// Empêcher une console noire d'apparaître derrière chaque commande.
pub(crate) fn quiet(command: &mut Command) {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt as _;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        command.creation_flags(CREATE_NO_WINDOW);
    }
    #[cfg(not(windows))]
    let _ = command;
}

/// Ce programme est-il sur le chemin ?
///
/// `where` sous Windows, `which` ailleurs : les deux répondent par leur code
/// de sortie, ce qui suffit et évite d'analyser une sortie localisée.
fn on_path(bin: &str) -> bool {
    let bin = bin.trim();
    if bin.is_empty() {
        return false;
    }
    // Un chemin explicite se vérifie directement : `which` ne le trouverait pas.
    let p = Path::new(bin);
    if p.is_absolute() || bin.contains('/') || bin.contains('\\') {
        return p.exists();
    }
    // L'état d'une passerelle est sondé toutes les quelques secondes par
    // plusieurs écrans : lancer `where` à chaque fois ouvrait un processus par
    // sonde. Une réponse positive vaut dix secondes ; une négative est
    // toujours revérifiée, pour voir une installation dès qu'elle aboutit.
    if let Ok(vus) = PRESENTS.lock() {
        if vus
            .get(bin)
            .is_some_and(|quand| quand.elapsed() < Duration::from_secs(10))
        {
            return true;
        }
    }
    let mut command = Command::new(if cfg!(windows) { "where" } else { "which" });
    command.arg(bin);
    quiet(&mut command);
    let present = command
        .stdout(std::process::Stdio::null())
        .stderr(std::process::Stdio::null())
        .status()
        .map(|s| s.success())
        .unwrap_or(false);
    if let Ok(mut vus) = PRESENTS.lock() {
        if present {
            vus.insert(bin.to_string(), std::time::Instant::now());
        } else {
            vus.remove(bin);
        }
    }
    present
}

/// Les programmes trouvés sur le chemin, et quand.
static PRESENTS: std::sync::LazyLock<
    std::sync::Mutex<std::collections::HashMap<String, std::time::Instant>>,
> = std::sync::LazyLock::new(Default::default);

/// La passerelle est-elle installée ?
///
/// Dans son dossier d'abord ; sinon on cherche l'exécutable déclaré
/// (`probe_bin`), ou le premier mot de la commande de démarrage, sur le chemin
/// — une passerelle installée à la main reste reconnue. Sans rien à sonder, on
/// répond « oui » : refuser de démarrer sur une supposition serait pire.
pub fn is_installed(dir: &Path, local: &CloudLocalRuntime) -> bool {
    if local
        .install
        .as_ref()
        .is_some_and(|i| script_present_et_complet(dir, i))
    {
        return true;
    }
    let bin = local
        .install
        .as_ref()
        .and_then(|i| i.probe_bin.clone())
        .or_else(|| local.start.first().cloned());
    // Les marqueurs d'abord : `{{morph_dir}}/bin/…` n'existe pas tel quel.
    match bin {
        Some(b) => on_path(&interpoler(&b, dir)),
        None => true,
    }
}

// ============================================================================
// Secrets
// ============================================================================

fn entree_secrete(provider_id: &str, nom: &str) -> String {
    format!("locaryn/cloud/{provider_id}/secret/{nom}")
}

/// Une valeur secrète neuve : deux UUID v4, soit 244 bits tirés du
/// générateur du système, en 64 caractères hexadécimaux.
///
/// La longueur compte autant que l'aléa : une passerelle peut refuser de
/// démarrer avec un secret de moins de 32 caractères — et le dire dans son
/// journal, pas à l'écran de celui qui a cliqué sur « Démarrer ».
fn nouveau_secret() -> String {
    format!(
        "{}{}",
        uuid::Uuid::new_v4().simple(),
        uuid::Uuid::new_v4().simple()
    )
}

/// Les secrets déclarés, créés au premier démarrage.
///
/// Refuser de démarrer quand le trousseau refuse est volontaire : lancer la
/// passerelle sans eux la ferait tourner avec les valeurs publiques de son
/// paquet, ce qui est exactement ce qu'on veut éviter.
fn secrets(
    host: &Host<'_>,
    p: &DeclaredProvider,
    local: &CloudLocalRuntime,
) -> Result<Vec<(String, String)>, String> {
    let mut out = Vec::new();
    for nom in &local.secrets {
        let entree = entree_secrete(&p.id, nom);
        let valeur = match host.keychain.get(&entree) {
            Ok(v) if !v.trim().is_empty() => v,
            _ => {
                let neuf = nouveau_secret();
                host.keychain.put(&entree, &neuf).map_err(|e| {
                    format!(
                        "Le trousseau du système a refusé le secret {nom} de {} ({e}) : sans \
                         lui, la passerelle démarrerait avec les valeurs publiques de son paquet.",
                        p.label()
                    )
                })?;
                neuf
            }
        };
        out.push((nom.clone(), valeur));
    }
    Ok(out)
}

/// Le mot de passe du tableau de bord, s'il a déjà été généré.
///
/// Réservé à l'écran de l'hôte : c'est le mot de passe de l'utilisateur, pas
/// celui d'une extension.
pub fn dashboard_password(host: &Host<'_>, p: &DeclaredProvider) -> Option<String> {
    let nom = p.manifest.local.as_ref()?.dashboard_password.clone()?;
    host.keychain
        .get(&entree_secrete(&p.id, &nom))
        .ok()
        .filter(|v| !v.trim().is_empty())
}

/// L'environnement d'une commande de la passerelle : celui du manifeste, puis
/// les secrets, qui priment.
fn environnement(
    host: &Host<'_>,
    p: &DeclaredProvider,
    local: &CloudLocalRuntime,
    dir: &Path,
) -> Result<Vec<(String, String)>, String> {
    let mut env: Vec<(String, String)> = local
        .env
        .iter()
        .map(|(k, v)| (k.clone(), interpoler(v, dir)))
        .collect();
    env.extend(secrets(host, p, local)?);
    Ok(env)
}

// ============================================================================
// Sonde et état
// ============================================================================

/// Une requête courte : la passerelle est-elle là ?
pub async fn probe(host: &Host<'_>, url: &str, key: Option<&str>) -> bool {
    probe_patient(host, url, key, Duration::from_secs(3)).await
}

/// Le délai d'une sonde au démarrage. Une passerelle Node vient de finir de
/// démarrer qu'elle met encore plus de vingt secondes à servir sa première
/// requête : sondée à 3 s, elle passait pour éteinte, et l'application en
/// lançait une seconde sur le même port. Rien n'écoute : la connexion est
/// refusée aussitôt, ce délai ne coûte rien.
const SONDE_DEMARRAGE: Duration = Duration::from_secs(30);

/// Sonder avec un délai choisi.
async fn probe_patient(host: &Host<'_>, url: &str, key: Option<&str>, delai: Duration) -> bool {
    let mut req = host.http.get(url).timeout(delai);
    if let Some(k) = key {
        req = req.bearer_auth(k);
    }
    match req.send().await {
        // Une passerelle qui exige une clé répond 401 : elle est bien là, et
        // la traiter comme éteinte enverrait l'utilisateur réinstaller ce qui
        // tourne déjà.
        Ok(r) => r.status().is_success() || r.status().as_u16() == 401,
        Err(_) => false,
    }
}

/// L'URL à sonder : celle déclarée, sinon la liste des modèles — si elle
/// répond, tout le reste suit.
fn health_url(p: &DeclaredProvider, local: &CloudLocalRuntime) -> String {
    local
        .health_url
        .clone()
        .filter(|u| !u.trim().is_empty())
        .unwrap_or_else(|| p.manifest.effective_models_url())
}

/// L'état complet d'un fournisseur.
pub async fn status(host: &Host<'_>, p: &DeclaredProvider) -> CloudProviderStatus {
    let Some(local) = p.manifest.local.clone() else {
        // Un service distant est joignable ou ne l'est pas ; c'est la lecture
        // du catalogue qui le dira, pas une sonde de plus.
        return CloudProviderStatus {
            running: true,
            installed: true,
            detail: format!(
                "{} est un service distant : rien à démarrer ici.",
                p.label()
            ),
            dashboard_url: None,
            starting: false,
        };
    };

    let dir = dossier_de(p);
    let installed = is_installed(&dir, &local);
    let url = health_url(p, &local);
    let running = probe(host, &url, stored_key(host, &p.id).as_deref()).await;
    if running {
        rattraper_cle(host, p, &local, &dir).await;
    }

    let starting = !running && demarrage_en_cours(&p.id);
    let detail = if running {
        format!("{} répond sur {}.", p.label(), p.manifest.api_url)
    } else if starting {
        format!(
            "{} démarre. La première fois après le lancement, elle peut mettre quelques minutes \
             à répondre : vous pouvez quitter cette page, le démarrage continue.",
            p.label()
        )
    } else if let Some(panne) = pannes::derniere(&p.id) {
        panne.message
    } else if !installed {
        match local.install.as_ref().filter(|i| i.is_runnable()) {
            Some(_) => format!(
                "{} n'est pas installée. Locaryn peut l'installer dans {} — plusieurs centaines \
                 de mégaoctets, et quelques minutes.",
                p.label(),
                dir.display()
            ),
            None => local
                .install_hint
                .clone()
                .unwrap_or_else(|| format!("{} n'est pas installée sur cette machine.", p.label())),
        }
    } else if local.start.is_empty() {
        local.install_hint.clone().unwrap_or_else(|| {
            format!("{} ne répond pas. Démarrez-la, puis actualisez.", p.label())
        })
    } else {
        format!(
            "{} est installée mais ne répond pas sur {}. Démarrez-la depuis ce dossier.",
            p.label(),
            p.manifest.api_url
        )
    };

    CloudProviderStatus {
        running,
        installed,
        detail,
        dashboard_url: local.dashboard_url,
        starting,
    }
}

// ============================================================================
// Installer
// ============================================================================

/// Les dernières lignes d'une sortie : c'est là qu'un gestionnaire de paquets
/// dit ce qui manque.
fn queue(sortie: &[u8]) -> String {
    let texte = String::from_utf8_lossy(sortie);
    let lignes: Vec<&str> = texte.trim().lines().collect();
    lignes[lignes.len().saturating_sub(6)..].join("\n")
}

/// Le cache d'npm pendant l'installation. À côté de la passerelle plutôt que
/// dans le profil de la personne : des centaines de mégaoctets y passent, et
/// le disque système est souvent plus petit que celui des données. Gardé après
/// un échec, il évite de tout retélécharger.
const CACHE_NPM: &str = ".npm-cache";

/// Installer la passerelle avec la commande déclarée par le manifeste.
///
/// Bloquante et longue — une passerelle Node met plusieurs minutes. L'échec
/// dit quoi faire ; la sortie complète reste dans `install.log`.
pub async fn install(host: &Host<'_>, p: &DeclaredProvider) -> Result<String, String> {
    let verrou = verrou_de_demarrage(&p.id);
    let _garde = verrou.lock().await;
    let _demarrage = Demarrage::inscrire(&p.id);
    pannes::oublier(&p.id);
    poser(host, p).await.map_err(|panne| {
        pannes::retenir(&p.id, &panne);
        panne.message
    })
}

/// Le Node de la passerelle, posé s'il manque et si elle en a besoin.
async fn assurer_node(
    host: &Host<'_>,
    p: &DeclaredProvider,
    local: &CloudLocalRuntime,
    dir: &Path,
) -> Result<Option<Node>, Panne> {
    if !node::necessaire(local) {
        return Ok(None);
    }
    noter_activite(&p.id, "node", "Recherche de Node.js…");
    let id = p.id.clone();
    let avancement = move |recus: u64, total: Option<u64>| {
        let mo = |o: u64| o / 1_000_000;
        let detail = match total {
            Some(t) => format!("Téléchargement de Node.js : {} Mo sur {}", mo(recus), mo(t)),
            None => format!("Téléchargement de Node.js : {} Mo", mo(recus)),
        };
        noter_activite(&id, "node", &detail);
    };
    node::obtenir(host.http, &node::exigence(local, dir), &avancement)
        .await
        .map(Some)
}

/// Installer, une fois le verrou pris.
async fn poser(host: &Host<'_>, p: &DeclaredProvider) -> Result<String, Panne> {
    let autre = |message: String| Panne::nouvelle(Genre::Autre, message, "");
    let local = p.manifest.local.clone().ok_or_else(|| {
        autre(format!(
            "{} est un service distant : rien à installer.",
            p.label()
        ))
    })?;
    let dir = dossier_de(p);

    if is_installed(&dir, &local) {
        return Ok(format!("{} est déjà installée.", p.label()));
    }

    let install = local.install.clone().unwrap_or_default();
    let cmd = install.command_line(&dir).ok_or_else(|| {
        autre(local.install_hint.clone().unwrap_or_else(|| {
            format!(
                "{} ne déclare pas comment s'installer. Installez-la à la main.",
                p.label()
            )
        }))
    })?;
    std::fs::create_dir_all(&dir).map_err(|e| Panne::ecriture(&dir, &e))?;
    assurer_node(host, p, &local, &dir).await?;

    // Une installation interrompue laisse un `node_modules` à moitié posé, que
    // npm n'arrive plus à remplacer (« ENOTEMPTY: directory not empty, rmdir »).
    // Il ne contient rien d'autre que ce que npm va reposer : on repart propre.
    let npm = install.kind == "npm";
    if npm {
        retirer_installation_partielle(&dir);
    }

    noter_activite(
        &p.id,
        "installation",
        &format!("Installation de {} : quelques minutes…", p.label()),
    );
    tracing::info!(fournisseur = %p.id, commande = %cmd.join(" "), "installation de la passerelle");
    let mut sortie = lancer_installation(&cmd, &dir, &local).await?;
    // Sous Windows, un antivirus ou un indexeur tient parfois un fichier le
    // temps que npm veuille le déplacer : une seconde tentative, sur un dossier
    // remis à plat, passe.
    if npm && !sortie.status.success() {
        let erreurs = String::from_utf8_lossy(&sortie.stderr).into_owned();
        if ["ENOTEMPTY", "EPERM", "EBUSY"]
            .iter()
            .any(|c| erreurs.contains(c))
        {
            tracing::warn!(fournisseur = %p.id, "npm bloqué par un fichier tenu : nouvelle tentative");
            tokio::time::sleep(Duration::from_secs(5)).await;
            retirer_installation_partielle(&dir);
            sortie = lancer_installation(&cmd, &dir, &local).await?;
        }
    }

    if !sortie.status.success() {
        let erreurs = String::from_utf8_lossy(&sortie.stderr);
        return Err(pannes::expliquer(&erreurs).unwrap_or_else(|| {
            Panne::nouvelle(
                Genre::Autre,
                format!(
                    "L'installation de {} a échoué. Réessayez ; si cela recommence, copiez le \
                     diagnostic.",
                    p.label()
                ),
                &format!("{}\n{}", sortie.status, pannes::fin(&erreurs, 12)),
            )
        }));
    }
    if npm {
        terminer_installation(&dir);
    }
    if !is_installed(&dir, &local) {
        // npm peut sortir en succès sans avoir posé l'exécutable attendu —
        // un paquet renommé, un `bin` changé. Le dire vaut mieux qu'un
        // « installée » suivi d'un démarrage impossible.
        return Err(autre(format!(
            "L'installation de {} s'est terminée, mais son exécutable est introuvable dans {}.",
            p.label(),
            dir.display()
        )));
    }
    Ok(format!(
        "{} est installée dans {}.",
        p.label(),
        dir.display()
    ))
}

/// Une installation réussie : la marquer, et rendre la place du cache.
fn terminer_installation(dir: &Path) {
    if let Err(e) = std::fs::write(dir.join(REPERE), "") {
        tracing::warn!(erreur = %e, "repère d'installation non posé");
    }
    let cache = dir.join(CACHE_NPM);
    if cache.is_dir() {
        if let Err(e) = std::fs::remove_dir_all(&cache) {
            tracing::warn!(chemin = %cache.display(), erreur = %e, "cache d'npm non retiré");
        }
    }
}

/// Lancer la commande d'installation dans le dossier de la passerelle.
async fn lancer_installation(
    cmd: &[String],
    dir: &Path,
    local: &CloudLocalRuntime,
) -> Result<std::process::Output, Panne> {
    let npm = local.install.as_ref().is_some_and(|i| i.kind == "npm");
    let mut env: Vec<(String, String)> = Vec::new();
    let mut commande = (programme(&cmd[0]), cmd[1..].to_vec());
    if npm {
        // Sur un réseau lent, un paquet mettait plus de cinq minutes, le
        // délai de npm : l'installation de plusieurs centaines de
        // mégaoctets s'arrêtait au bout de huit minutes, à recommencer.
        // Les reprises, elles, sont rapprochées : celles d'npm faisaient
        // attendre onze minutes avant de dire que le réseau est coupé.
        // `NODE_USE_SYSTEM_CA` : croire les autorités du système, dont celle
        // d'un antivirus ou d'un proxy d'entreprise qui inspecte le trafic.
        let cache = dir.join(CACHE_NPM).display().to_string();
        for (nom, valeur) in [
            ("npm_config_fetch_timeout", "600000"),
            ("npm_config_fetch_retries", "4"),
            ("npm_config_fetch_retry_factor", "3"),
            ("npm_config_fetch_retry_mintimeout", "2000"),
            ("npm_config_fetch_retry_maxtimeout", "60000"),
            ("npm_config_cache", cache.as_str()),
            ("NODE_USE_SYSTEM_CA", "1"),
        ] {
            env.push((nom.into(), valeur.into()));
        }
        if let Some(script) = node_de(local, dir).as_ref().and_then(node::script_npm) {
            commande.0 = "node".into();
            commande.1.insert(0, script.display().to_string());
        }
    }
    let sortie = executer(commande, env, local, dir).await.map_err(|e| {
        Panne::nouvelle(
            Genre::Autre,
            local
                .install_hint
                .clone()
                .unwrap_or_else(|| "Le gestionnaire de paquets est-il installé ?".into()),
            &format!("« {} » n'a pas pu être lancé : {e}", cmd.join(" ")),
        )
    })?;
    let journal = [
        cmd.join(" ").as_bytes(),
        b"\n",
        &sortie.stdout,
        b"\n",
        &sortie.stderr,
    ]
    .concat();
    if let Err(e) = std::fs::write(dir.join(JOURNAL_INSTALLATION), journal) {
        tracing::warn!(erreur = %e, "journal d'installation non écrit");
    }
    Ok(sortie)
}

/// Ce qu'a dit le gestionnaire de paquets, à côté de `gateway.log`.
pub const JOURNAL_INSTALLATION: &str = "install.log";
/// Ce que dit la passerelle depuis son dernier démarrage.
pub const JOURNAL: &str = "gateway.log";

/// Retirer ce qu'une installation npm interrompue a laissé (le programme, pas
/// les données de la passerelle, qui vivent dans `data`).
fn retirer_installation_partielle(dir: &std::path::Path) {
    for nom in [REPERE, "node_modules", "package-lock.json"] {
        let chemin = dir.join(nom);
        if !chemin.exists() {
            continue;
        }
        let resultat = if chemin.is_dir() {
            std::fs::remove_dir_all(&chemin)
        } else {
            std::fs::remove_file(&chemin)
        };
        match resultat {
            Ok(()) => tracing::info!(chemin = %chemin.display(), "installation partielle retirée"),
            Err(e) => {
                tracing::warn!(chemin = %chemin.display(), error = %e, "installation partielle non retirée")
            }
        }
    }
}

/// Retirer le programme de la passerelle, en gardant ses données.
///
/// Appelé à la désinstallation du morph : 450 Mo n'ont pas à survivre à
/// l'extension qui les a posés. Le dossier `data` reste — il contient les
/// fournisseurs que l'utilisateur a connectés et leurs clés chiffrées, qu'une
/// réinstallation retrouve.
pub async fn uninstall(host: &Host<'_>, p: &DeclaredProvider) -> Result<(), String> {
    let _ = stop(host, p).await;
    let dir = dossier_de(p);
    for nom in [
        REPERE,
        "node_modules",
        "package.json",
        "package-lock.json",
        CACHE_NPM,
    ] {
        let chemin = dir.join(nom);
        let resultat = if chemin.is_dir() {
            std::fs::remove_dir_all(&chemin)
        } else if chemin.exists() {
            std::fs::remove_file(&chemin)
        } else {
            Ok(())
        };
        resultat.map_err(|e| format!("{} n'a pas pu être retiré : {e}", chemin.display()))?;
    }
    pannes::oublier(&p.id);
    retirer_node_inutile();
    Ok(())
}

/// Retirer le Node posé par Locaryn quand plus aucune passerelle n'est
/// installée : il ne sert qu'à elles.
fn retirer_node_inutile() {
    let encore = std::fs::read_dir(locaryn_config::gateways_dir())
        .map(|d| d.flatten().any(|e| e.path().join("node_modules").is_dir()))
        .unwrap_or(true);
    let dossier = node::dossier_prive();
    if encore || !dossier.is_dir() {
        return;
    }
    if let Err(e) = std::fs::remove_dir_all(&dossier) {
        tracing::warn!(chemin = %dossier.display(), erreur = %e, "Node des passerelles non retiré");
    }
}

// ============================================================================
// Démarrer, arrêter
// ============================================================================

/// Démarrer la passerelle.
///
/// Installe d'abord ce qui manque, Node compris : demander à l'utilisateur de
/// cliquer deux fois pour un enchaînement qui n'a qu'une issue possible ne
/// rendrait service à personne. Une fois qu'elle répond, sa clé est obtenue si
/// le manifeste sait comment. L'échec est retenu : l'écran l'explique, même
/// quand le démarrage venait du lancement de l'application.
pub async fn start(host: &Host<'_>, p: &DeclaredProvider) -> Result<CloudProviderStatus, String> {
    let local = p
        .manifest
        .local
        .clone()
        .ok_or_else(|| format!("{} est un service distant : rien à démarrer.", p.label()))?;
    if local.start.is_empty() {
        return Err(local
            .install_hint
            .clone()
            .unwrap_or_else(|| format!("{} ne déclare aucune commande de démarrage.", p.label())));
    }

    // Un seul démarrage à la fois par passerelle : deux clics, ou le
    // démarrage automatique plus un clic, en lançaient deux sur le même port.
    let verrou = verrou_de_demarrage(&p.id);
    let _garde = verrou.lock().await;
    let demarrage = Demarrage::inscrire(&p.id);
    pannes::oublier(&p.id);

    let issue = match demarrer(host, p, &local).await {
        // Des fichiers manquants se réparent sans rien demander, une fois.
        Err(panne) if panne.genre == Genre::Incomplete && local.install.is_some() => {
            tracing::warn!(fournisseur = %p.id, technique = %panne.technique, "passerelle incomplète : réinstallation");
            retirer_installation_partielle(&dossier_de(p));
            demarrer(host, p, &local).await
        }
        autre => autre,
    };
    drop(demarrage);
    match issue {
        Ok(()) => Ok(status(host, p).await),
        Err(panne) => {
            pannes::retenir(&p.id, &panne);
            Err(panne.message)
        }
    }
}

/// Un démarrage, une fois le verrou pris.
async fn demarrer(
    host: &Host<'_>,
    p: &DeclaredProvider,
    local: &CloudLocalRuntime,
) -> Result<(), Panne> {
    let dir = dossier_de(p);
    let url = health_url(p, local);
    let cle = stored_key(host, &p.id);
    if probe_patient(host, &url, cle.as_deref(), SONDE_DEMARRAGE).await {
        obtenir_cle(host, p, local, &dir).await;
        verifier_cle(host, p, local, &dir).await;
        return Ok(());
    }
    liberer_le_port(p, &url, &dir).await?;
    assurer_node(host, p, local, &dir).await?;
    if !is_installed(&dir, local) {
        poser(host, p).await?;
    }
    noter_activite(
        &p.id,
        "demarrage",
        "La première fois, elle prépare sa base de données : quelques minutes.",
    );
    let journal = dir.join(JOURNAL);
    let mut enfant = lancer(host, p, local, &dir, &journal)?;

    // Rendre la main avant qu'elle réponde ferait afficher « éteinte » à
    // l'écran qui vient de la démarrer.
    let delai = Duration::from_secs(u64::from(local.start_timeout_seconds.max(1)));
    match attendre_reponse(host, p, &url, &mut enfant, delai).await {
        Attente::Repond => {
            tracing::info!(fournisseur = %p.id, "passerelle locale démarrée");
            obtenir_cle(host, p, local, &dir).await;
            verifier_cle(host, p, local, &dir).await;
            apres_demarrage(host, p, local, &dir).await;
            Ok(())
        }
        Attente::Morte(code) => {
            let dit = std::fs::read(&journal).unwrap_or_default();
            let dit = String::from_utf8_lossy(&dit);
            // Le port pris entre-temps : dire par qui.
            if pannes::expliquer(&dit).is_some_and(|p| p.genre == Genre::Port) {
                liberer_le_port(p, &url, &dir).await?;
            }
            Err(pannes::expliquer(&dit).unwrap_or_else(|| {
                Panne::nouvelle(
                    Genre::Autre,
                    format!(
                        "{} s'est arrêtée au démarrage. Réessayez ; si cela recommence, copiez le \
                         diagnostic.",
                        p.label()
                    ),
                    &format!("{code}\n{}", pannes::fin(&dit, 12)),
                )
            }))
        }
        Attente::Muette => Err(Panne::nouvelle(
            Genre::Autre,
            format!(
                "{} a été lancée mais ne répond toujours pas après {} min. Arrêtez-la puis \
                 redémarrez-la ; si cela recommence, copiez le diagnostic.",
                p.label(),
                PATIENCE_MAX.as_secs() / 60
            ),
            &pannes::fin(
                &String::from_utf8_lossy(&std::fs::read(&journal).unwrap_or_default()),
                12,
            ),
        )),
    }
}

/// Lancer le processus de la passerelle, sa sortie dans son journal.
fn lancer(
    host: &Host<'_>,
    p: &DeclaredProvider,
    local: &CloudLocalRuntime,
    dir: &Path,
    journal: &Path,
) -> Result<std::process::Child, Panne> {
    let autre = |message: String| Panne::nouvelle(Genre::Autre, message, "");
    let (programme_, arguments) = resoudre(&local.start, local, dir).ok_or_else(|| {
        autre(format!(
            "{} ne déclare aucune commande de démarrage.",
            p.label()
        ))
    })?;
    let env = environnement(host, p, local, dir).map_err(autre)?;

    // Le journal plutôt que le néant : une passerelle qui meurt au démarrage
    // n'a que sa sortie pour dire pourquoi.
    std::fs::create_dir_all(dir).map_err(|e| Panne::ecriture(dir, &e))?;
    let fichier = std::fs::File::create(journal).map_err(|e| Panne::ecriture(journal, &e))?;
    let erreurs = fichier
        .try_clone()
        .map_err(|e| Panne::ecriture(journal, &e))?;

    let mut command = preparer(&programme_, &arguments, &env, local, dir);
    command.stdout(fichier).stderr(erreurs);
    command.spawn().map_err(|e| {
        Panne::nouvelle(
            Genre::Autre,
            local
                .install_hint
                .clone()
                .unwrap_or_else(|| "La passerelle est-elle installée ?".into()),
            &format!("« {programme_} » n'a pas pu être lancé : {e}"),
        )
    })
}

/// Le port de la boucle locale que vise une adresse.
fn port_de(url: &str) -> Option<u16> {
    let u = reqwest::Url::parse(url).ok()?;
    matches!(u.host_str(), Some("127.0.0.1" | "localhost" | "[::1]"))
        .then(|| u.port_or_known_default())
        .flatten()
}

/// Quelque chose écoute-t-il sur ce port ? S'y connecter ne suffit pas : un
/// programme figé, sa file d'attente pleine, refuse les connexions et garde le
/// port. L'ouvrir non plus : Windows laisse ouvrir `127.0.0.1` à côté d'un
/// programme qui écoute partout.
fn port_occupe(port: u16) -> bool {
    let adresse = std::net::SocketAddr::from(([127, 0, 0, 1], port));
    std::net::TcpStream::connect_timeout(&adresse, Duration::from_millis(500)).is_ok()
        || std::net::TcpListener::bind(adresse).is_err()
}

/// Le port de cette passerelle est-il libre ? L'écran s'en sert pour
/// redémarrer seul quand le programme gênant s'est fermé.
pub fn port_libre(p: &DeclaredProvider) -> bool {
    p.manifest
        .local
        .as_ref()
        .and_then(|l| port_de(&health_url(p, l)))
        .is_some_and(|port| !port_occupe(port))
}

/// Le processus qui écoute sur ce port, d'après l'outil du système.
fn processus_du_port(port: u16) -> Option<u32> {
    let mut command = if cfg!(windows) {
        let mut c = Command::new("netstat");
        c.args(["-ano", "-p", "TCP"]);
        c
    } else {
        let mut c = Command::new("lsof");
        c.args(["-nP", "-t", "-sTCP:LISTEN"])
            .arg(format!("-iTCP:{port}"));
        c
    };
    quiet(&mut command);
    let sortie = command.output().ok()?;
    let texte = String::from_utf8_lossy(&sortie.stdout);
    if cfg!(windows) {
        pid_dans_netstat(&texte, port)
    } else {
        texte.lines().next()?.trim().parse().ok()
    }
}

/// La colonne d'état de `netstat` est traduite ; l'adresse distante d'un port
/// en écoute, elle, finit toujours par `:0`.
fn pid_dans_netstat(texte: &str, port: u16) -> Option<u32> {
    let fin = format!(":{port}");
    texte.lines().find_map(|l| {
        let colonnes: Vec<&str> = l.split_whitespace().collect();
        let [_, locale, distante, .., pid] = colonnes[..] else {
            return None;
        };
        (locale.ends_with(&fin) && distante.ends_with(":0"))
            .then(|| pid.parse().ok())
            .flatten()
    })
}

/// La passerelle ne répond pas, mais son port est pris : par qui ?
///
/// Par une passerelle de Locaryn restée d'une session précédente, figée : elle
/// est arrêtée. Par un autre programme : on le nomme, et on n'y touche pas.
async fn liberer_le_port(p: &DeclaredProvider, url: &str, dir: &Path) -> Result<(), Panne> {
    let Some(port) = port_de(url) else {
        return Ok(());
    };
    let dossier = dir.to_path_buf();
    let occupant = tokio::task::spawn_blocking(move || {
        if !port_occupe(port) {
            return None;
        }
        let pid = processus_du_port(port);
        let qui = pid.and_then(|pid| locaryn_mcp::arbre::decrire(pid, &dossier));
        if qui.as_ref().is_some_and(|(_, a_nous)| *a_nous) {
            locaryn_mcp::arbre::liberer_dossier(&dossier);
            if !port_occupe(port) {
                return None;
            }
        }
        Some((pid, qui.map(|(nom, _)| nom)))
    })
    .await
    .map_err(|e| {
        Panne::nouvelle(
            Genre::Autre,
            "Le port de la passerelle n'a pas pu être vérifié.",
            &e.to_string(),
        )
    })?;
    let Some((pid, nom)) = occupant else {
        return Ok(());
    };
    let qui = match (nom, pid) {
        (Some(nom), Some(pid)) => format!("« {nom} » (processus {pid})"),
        (None, Some(pid)) => format!("le processus {pid}"),
        _ => "un autre programme".into(),
    };
    Err(Panne::nouvelle(
        Genre::Port,
        format!(
            "Le port {port}, celui de {}, est déjà pris par {qui}. Fermez ce programme : la \
             passerelle démarrera ensuite toute seule.",
            p.label()
        ),
        "",
    ))
}

/// Ce qu'a donné l'attente d'une passerelle qu'on vient de lancer.
enum Attente {
    Repond,
    /// Son processus est sorti : inutile d'attendre la fin du délai.
    Morte(std::process::ExitStatus),
    Muette,
}

/// L'attente au-delà du délai déclaré, tant que le processus lancé vit.
///
/// Une passerelle peut préparer son catalogue avant de servir quoi que ce soit : 20 s
/// d'habitude, plus de trois minutes au lancement de l'application quand tout
/// démarre en même temps. Abandonner à la fin du délai déclaré laissait une
/// passerelle qui finissait par répondre sans clé ni réglages
/// (Locaryn/Locaryn#89).
const PATIENCE_MAX: Duration = Duration::from_secs(10 * 60);

/// Sonder jusqu'à la réponse, la mort du processus, ou la fin du délai —
/// prolongé tant que le processus vit encore.
async fn attendre_reponse(
    host: &Host<'_>,
    p: &DeclaredProvider,
    url: &str,
    enfant: &mut std::process::Child,
    delai: Duration,
) -> Attente {
    let debut = std::time::Instant::now();
    let mut fin = debut + delai;
    let mut vivant = true;
    loop {
        if std::time::Instant::now() >= fin {
            if vivant && fin < debut + PATIENCE_MAX {
                fin = debut + PATIENCE_MAX;
                tracing::info!(fournisseur = %p.id, "passerelle lente à répondre : l'attente continue tant qu'elle vit");
            } else {
                return Attente::Muette;
            }
        }
        tokio::time::sleep(Duration::from_secs(1)).await;
        // Le lanceur peut sortir en succès après avoir confié la passerelle à
        // un autre processus : seul un échec dit qu'elle est morte.
        if let Ok(Some(code)) = enfant.try_wait() {
            if !code.success() {
                return Attente::Morte(code);
            }
            vivant = false;
        }
        let restant = fin.saturating_duration_since(std::time::Instant::now());
        let sonde = SONDE_DEMARRAGE.min(restant.max(Duration::from_secs(1)));
        if probe_patient(host, url, stored_key(host, &p.id).as_deref(), sonde).await {
            return Attente::Repond;
        }
    }
}

/// Le verrou de démarrage d'une passerelle, partagé par tous les appelants.
fn verrou_de_demarrage(id: &str) -> std::sync::Arc<tokio::sync::Mutex<()>> {
    static VERROUS: std::sync::OnceLock<
        std::sync::Mutex<std::collections::HashMap<String, std::sync::Arc<tokio::sync::Mutex<()>>>>,
    > = std::sync::OnceLock::new();
    let carte = VERROUS.get_or_init(Default::default);
    let mut carte = match carte.lock() {
        Ok(c) => c,
        Err(empoisonne) => empoisonne.into_inner(),
    };
    carte.entry(id.to_string()).or_default().clone()
}

/// Un compte branché sur la passerelle, tel que son morph le rapporte.
#[derive(Debug, Clone, Default, PartialEq, Serialize, serde::Deserialize)]
pub struct Compte {
    #[serde(default)]
    pub id: String,
    #[serde(default)]
    pub label: String,
    /// `ok`, `pending` ou `error`.
    #[serde(default)]
    pub state: String,
    /// Où il en est, en une phrase montrée telle quelle.
    #[serde(default)]
    pub detail: String,
    #[serde(default)]
    pub models: u64,
}

/// Ce que rend la commande `available_models`.
#[derive(Debug, Clone, Default, PartialEq)]
pub struct Disponibles {
    pub ids: std::collections::HashSet<String>,
    /// Ceux que le morph dit gratuits : un catalogue ne publie pas toujours
    /// de prix, et sans prix un modèle gratuit ne se voyait pas comme tel.
    pub gratuits: std::collections::HashSet<String>,
    /// Les modèles dont l'essai n'est pas terminé.
    pub en_attente: u64,
    /// `None` : le morph ne parle pas des comptes.
    pub comptes: Option<Vec<Compte>>,
}

/// Les identifiants des modèles que la passerelle sert vraiment, d'après la
/// commande `available_models` du manifeste. `None` : pas de commande, ou
/// une sortie illisible — l'appelant ne marque alors rien.
pub async fn modeles_disponibles(host: &Host<'_>, p: &DeclaredProvider) -> Option<Disponibles> {
    let local = p.manifest.local.clone()?;
    let decl = local.available_models.clone()?;
    let dir = dossier_de(p);
    let commande = resoudre(&decl.command, &local, &dir)?;
    let env = environnement(host, p, &local, &dir).ok()?;
    let sortie = match executer(commande, env, &local, &dir).await {
        Ok(s) => s,
        Err(e) => {
            tracing::warn!(fournisseur = %p.id, erreur = %e, "commande du morph non lancée");
            return None;
        }
    };
    let texte = String::from_utf8_lossy(&sortie.stdout);
    let liste = lire_disponibles(&texte, &decl);
    if liste.is_none() {
        tracing::warn!(fournisseur = %p.id, sortie = %queue(&sortie.stdout), erreurs = %queue(&sortie.stderr), "liste des modèles disponibles illisible");
    }
    liste
}

/// Les limites d'utilisation d'après la commande `usage_command` du
/// manifeste. `None` : pas de commande, ou une sortie illisible.
pub async fn usage_par_commande(
    host: &Host<'_>,
    p: &DeclaredProvider,
) -> Option<serde_json::Value> {
    let local = p.manifest.local.clone()?;
    if local.usage_command.is_empty() {
        return None;
    }
    let dir = dossier_de(p);
    let commande = resoudre(&local.usage_command, &local, &dir)?;
    let env = environnement(host, p, &local, &dir).ok()?;
    let sortie = match executer(commande, env, &local, &dir).await {
        Ok(s) => s,
        Err(e) => {
            tracing::warn!(fournisseur = %p.id, erreur = %e, "commande du morph non lancée");
            return None;
        }
    };
    let texte = String::from_utf8_lossy(&sortie.stdout);
    let valeur = premier_objet_json(&texte);
    if valeur.is_none() {
        tracing::warn!(fournisseur = %p.id, sortie = %queue(&sortie.stdout), erreurs = %queue(&sortie.stderr), "limites d'utilisation illisibles");
    }
    valeur
}

/// Le premier objet JSON d'une sortie, entouré ou non des messages de la
/// commande (couleurs comprises).
fn premier_objet_json(sortie: &str) -> Option<serde_json::Value> {
    sortie
        .char_indices()
        .filter(|(_, c)| *c == '{')
        .find_map(|(i, _)| {
            serde_json::Deserializer::from_str(&sortie[i..])
                .into_iter::<serde_json::Value>()
                .next()?
                .ok()
                .filter(serde_json::Value::is_object)
        })
}

/// La liste d'une sortie JSON, entourée ou non des messages de la commande.
fn lire_disponibles(
    sortie: &str,
    decl: &locaryn_extensions::manifest::CloudAvailableModels,
) -> Option<Disponibles> {
    // Une ligne de commande colore ses messages : `\x1b[2m` contient un `[`
    // qui n'ouvre aucun JSON. On essaie chaque début possible, jusqu'au
    // premier document qui se lit.
    let valeur = sortie
        .char_indices()
        .filter(|(_, c)| matches!(c, '{' | '['))
        .find_map(|(i, _)| {
            serde_json::Deserializer::from_str(&sortie[i..])
                .into_iter::<serde_json::Value>()
                .next()?
                .ok()
                .filter(|v| v.is_object() || v.is_array())
        })?;
    let entrees = match decl.list.as_deref().filter(|l| !l.is_empty()) {
        Some(champ) => valeur.get(champ)?.as_array()?.clone(),
        None => valeur.as_array()?.clone(),
    };
    let retenues: Vec<(&serde_json::Value, String)> = entrees
        .iter()
        .filter(|e| {
            decl.flag_field
                .as_deref()
                .and_then(|f| e.get(f))
                .and_then(serde_json::Value::as_bool)
                != Some(false)
        })
        .filter_map(|e| Some((e, e.get(&decl.id_field)?.as_str()?.to_string())))
        .collect();
    let comptes = valeur
        .get("connections")
        .and_then(|c| match serde_json::from_value(c.clone()) {
            Ok(comptes) => Some(comptes),
            Err(e) => {
                tracing::warn!(erreur = %e, "comptes de la passerelle illisibles");
                None
            }
        });
    Some(Disponibles {
        gratuits: retenues
            .iter()
            .filter(|(e, _)| e.get("free").and_then(serde_json::Value::as_bool) == Some(true))
            .map(|(_, id)| id.clone())
            .collect(),
        ids: retenues.into_iter().map(|(_, id)| id).collect(),
        en_attente: valeur
            .get("pending")
            .and_then(serde_json::Value::as_u64)
            .unwrap_or(0),
        comptes,
    })
}

/// Les commandes `after_start` du manifeste, l'une après l'autre. Un échec
/// est noté et n'empêche ni les suivantes ni la passerelle de servir.
async fn apres_demarrage(
    host: &Host<'_>,
    p: &DeclaredProvider,
    local: &CloudLocalRuntime,
    dir: &Path,
) {
    if local.after_start.is_empty() {
        return;
    }
    let env = match environnement(host, p, local, dir) {
        Ok(env) => env,
        Err(e) => {
            tracing::warn!(fournisseur = %p.id, erreur = %e, "réglages d'après démarrage non lancés");
            return;
        }
    };
    for commande in &local.after_start {
        let Some(prete) = resoudre(commande, local, dir) else {
            continue;
        };
        match executer(prete, env.clone(), local, dir).await {
            Ok(s) if s.status.success() => {
                tracing::info!(fournisseur = %p.id, commande = %commande.join(" "), "réglage d'après démarrage appliqué")
            }
            Ok(s) => {
                tracing::warn!(fournisseur = %p.id, commande = %commande.join(" "), erreurs = %queue(&s.stderr), "réglage d'après démarrage en échec")
            }
            Err(e) => {
                tracing::warn!(fournisseur = %p.id, commande = %commande.join(" "), erreur = %e, "réglage d'après démarrage non lancé")
            }
        }
    }
}

/// Lancer la commande d'arrêt que le manifeste déclare.
async fn commande_d_arret(
    host: &Host<'_>,
    p: &DeclaredProvider,
    local: &CloudLocalRuntime,
    dir: &std::path::Path,
) -> Result<(), String> {
    let commande = resoudre(&local.stop, local, dir)
        .ok_or_else(|| format!("{} ne déclare pas comment s'arrêter.", p.label()))?;
    let env = environnement(host, p, local, dir)?;
    let sortie = executer(commande, env, local, dir).await.map_err(|e| {
        format!(
            "La commande d'arrêt de {} n'a pas pu être lancée : {e}",
            p.label()
        )
    })?;
    if sortie.status.success() {
        Ok(())
    } else {
        Err(format!(
            "arrêt signalé en échec : {}",
            queue(&sortie.stderr)
        ))
    }
}

/// Arrêter la passerelle avec la commande déclarée.
pub async fn stop(host: &Host<'_>, p: &DeclaredProvider) -> Result<CloudProviderStatus, String> {
    let local = p
        .manifest
        .local
        .clone()
        .ok_or_else(|| format!("{} est un service distant : rien à arrêter.", p.label()))?;
    let dir = dossier_de(p);
    // La commande déclarée d'abord ; sans elle, ou si elle échoue, l'arrêt
    // par le dossier plus bas fait le travail.
    if let Err(e) = commande_d_arret(host, p, &local, &dir).await {
        tracing::warn!(fournisseur = %p.id, erreur = %e, "commande d'arrêt sans effet : arrêt par le dossier");
    }
    let url = health_url(p, &local);
    for _ in 0..15 {
        if !probe(host, &url, stored_key(host, &p.id).as_deref()).await {
            break;
        }
        tokio::time::sleep(Duration::from_secs(1)).await;
    }
    // La commande d'arrêt ne voit pas toujours tout : un serveur lancé par
    // `node` laisse son processus de travail derrière lui, qui garde le
    // dossier ouvert — et la désinstallation échouait ensuite.
    let restants = tokio::task::spawn_blocking(move || locaryn_mcp::arbre::liberer_dossier(&dir))
        .await
        .unwrap_or_default();
    if restants > 0 {
        tracing::info!(fournisseur = %p.id, restants, "processus de la passerelle arrêtés après sa commande d'arrêt");
    }
    Ok(status(host, p).await)
}

// ============================================================================
// La clé
// ============================================================================

/// La clé dans la sortie d'une commande qui imprime un objet JSON.
///
/// Une ligne de commande bavarde écrit volontiers ses propres messages autour
/// de l'objet : on lit de la première accolade ouvrante à la dernière fermante.
fn extraire_cle(sortie: &str, champ: &str) -> Option<String> {
    let debut = sortie.find('{')?;
    let fin = sortie.rfind('}')?;
    if fin <= debut {
        return None;
    }
    let objet: serde_json::Value = serde_json::from_str(&sortie[debut..=fin]).ok()?;
    let cle = objet
        .get(champ)
        .or_else(|| objet.get("data").and_then(|d| d.get(champ)))?
        .as_str()?
        .trim()
        .to_string();
    (!cle.is_empty()).then_some(cle)
}

/// Obtenir la clé de la passerelle quand il n'y en a pas encore.
///
/// Jamais bloquant : une clé qu'on n'a pas pu obtenir ne doit pas faire
/// échouer un démarrage réussi. L'écran dira qu'elle manque.
async fn obtenir_cle(host: &Host<'_>, p: &DeclaredProvider, local: &CloudLocalRuntime, dir: &Path) {
    if stored_key(host, &p.id).is_none() {
        demander_cle(host, p, local, dir).await;
    }
}

/// La passerelle accepte-t-elle encore la clé gardée ?
///
/// Ses données effacées, restaurées ou déplacées, la clé du trousseau ne vaut
/// plus rien : chaque lecture répondait 401, et rien ne la redemandait
/// puisqu'il y en avait une.
async fn verifier_cle(
    host: &Host<'_>,
    p: &DeclaredProvider,
    local: &CloudLocalRuntime,
    dir: &Path,
) {
    let Some(cle) = stored_key(host, &p.id).filter(|_| local.provision_key.is_some()) else {
        return;
    };
    let reponse = host
        .http
        .get(p.manifest.effective_models_url())
        .timeout(SONDE_DEMARRAGE)
        .bearer_auth(cle)
        .send()
        .await;
    match reponse {
        Ok(r) if matches!(r.status().as_u16(), 401 | 403) => {
            tracing::warn!(fournisseur = %p.id, "clé gardée refusée par la passerelle : nouvelle demande");
            demander_cle(host, p, local, dir).await;
        }
        Ok(_) => {}
        Err(e) => {
            tracing::info!(fournisseur = %p.id, erreur = %e, "clé non vérifiée : la passerelle n'a pas répondu")
        }
    }
}

/// Remplacer une clé que la passerelle vient de refuser. Vrai : une nouvelle
/// est gardée.
pub async fn renouveler_cle(host: &Host<'_>, p: &DeclaredProvider) -> bool {
    let Some(local) = p
        .manifest
        .local
        .clone()
        .filter(|l| l.provision_key.is_some())
    else {
        return false;
    };
    demande_permise(&p.id) && demander_cle(host, p, &local, &dossier_de(p)).await
}

/// Les passerelles qui n'ont pas donné de clé à la dernière demande.
static SANS_CLE: std::sync::Mutex<std::collections::BTreeSet<String>> =
    std::sync::Mutex::new(std::collections::BTreeSet::new());

/// La dernière demande de clé a-t-elle échoué ? L'écran cesse alors de dire
/// « en cours » et propose un redémarrage.
pub fn cle_non_obtenue(id: &str) -> bool {
    SANS_CLE
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .contains(id)
}

/// Demander une clé à la passerelle, et retenir si elle est venue.
async fn demander_cle(
    host: &Host<'_>,
    p: &DeclaredProvider,
    local: &CloudLocalRuntime,
    dir: &Path,
) -> bool {
    let obtenue = recevoir_cle(host, p, local, dir).await;
    let mut sans = SANS_CLE.lock().unwrap_or_else(|e| e.into_inner());
    if obtenue {
        sans.remove(&p.id);
    } else {
        sans.insert(p.id.clone());
    }
    obtenue
}

/// Lancer la commande de clé jusqu'à ce qu'elle en rende une, et la garder.
async fn recevoir_cle(
    host: &Host<'_>,
    p: &DeclaredProvider,
    local: &CloudLocalRuntime,
    dir: &Path,
) -> bool {
    let Some(prov) = local.provision_key.clone() else {
        return false;
    };
    let Some(commande) = resoudre(&prov.command, local, dir) else {
        return false;
    };
    let env = match environnement(host, p, local, dir) {
        Ok(env) => env,
        Err(e) => {
            tracing::warn!(fournisseur = %p.id, erreur = %e, "clé non obtenue");
            return false;
        }
    };
    // La passerelle répond (401) avant que son API de clés soit prête : la
    // première demande échouait, et rien ne la refaisait — la clé restait « en
    // attente » pour toujours. On réessaie le temps qu'elle finisse de démarrer.
    for essai in 1..=TENTATIVES_CLE {
        let sortie = match executer(commande.clone(), env.clone(), local, dir).await {
            Ok(s) => s,
            Err(e) => {
                tracing::warn!(fournisseur = %p.id, erreur = %e, "la commande de clé n'a pas pu être lancée");
                return false;
            }
        };
        let texte = String::from_utf8_lossy(&sortie.stdout);
        if let Some(cle) = extraire_cle(&texte, &prov.field) {
            return match set_key(host, &p.id, &cle) {
                Ok(()) => {
                    tracing::info!(fournisseur = %p.id, essai, "clé obtenue auprès de la passerelle");
                    true
                }
                Err(e) => {
                    tracing::warn!(fournisseur = %p.id, erreur = %e, "clé obtenue mais non gardée");
                    false
                }
            };
        }
        // La sortie standard peut porter la clé sous une forme non reconnue :
        // elle ne va pas au journal.
        tracing::warn!(
            fournisseur = %p.id,
            essai,
            erreurs = %queue(&sortie.stderr),
            "la passerelle n'a pas rendu de clé"
        );
        if essai < TENTATIVES_CLE {
            tokio::time::sleep(Duration::from_secs(5)).await;
        }
    }
    false
}

/// Combien de fois demander la clé à une passerelle qui finit de démarrer.
const TENTATIVES_CLE: u32 = 6;

/// La dernière demande de clé faite depuis l'état, par fournisseur : l'écran
/// relit l'état souvent, et chaque demande lance un processus.
static DERNIERE_DEMANDE: std::sync::LazyLock<
    std::sync::Mutex<std::collections::HashMap<String, std::time::Instant>>,
> = std::sync::LazyLock::new(Default::default);

/// La passerelle tourne mais Locaryn n'a pas sa clé (demande ratée au
/// démarrage, ou passerelle lancée à la main) : la redemander, au plus une fois
/// par minute.
async fn rattraper_cle(
    host: &Host<'_>,
    p: &DeclaredProvider,
    local: &CloudLocalRuntime,
    dir: &Path,
) {
    if local.provision_key.is_none() || stored_key(host, &p.id).is_some() {
        return;
    }
    // Un démarrage en cours demande déjà la clé : deux demandes en créaient deux.
    if !demarrage_en_cours(&p.id) && demande_permise(&p.id) {
        obtenir_cle(host, p, local, dir).await;
    }
}

/// Une demande de clé par minute au plus, par passerelle.
fn demande_permise(id: &str) -> bool {
    let mut dernieres = DERNIERE_DEMANDE.lock().unwrap_or_else(|e| e.into_inner());
    if dernieres
        .get(id)
        .is_some_and(|t| t.elapsed() < Duration::from_secs(60))
    {
        return false;
    }
    dernieres.insert(id.to_string(), std::time::Instant::now());
    true
}

#[cfg(test)]
mod tests_usage {
    #[test]
    fn l_objet_se_lit_apres_les_messages() {
        let v = super::premier_objet_json(
            "[2m[info][0m prêt
{\"windows\":[]}
",
        )
        .unwrap();
        assert!(v.get("windows").is_some());
        assert!(super::premier_objet_json("rien").is_none());
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use locaryn_extensions::manifest::CloudLocalInstall;

    fn dossier_d_essai(nom: &str) -> PathBuf {
        let d =
            std::env::temp_dir().join(format!("locaryn-passerelle-{nom}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&d);
        std::fs::create_dir_all(&d).expect("dossier d'essai");
        d
    }

    fn npm(paquet: &str) -> CloudLocalInstall {
        CloudLocalInstall {
            kind: "npm".into(),
            package: Some(paquet.into()),
            probe_bin: Some(paquet.into()),
            ..Default::default()
        }
    }

    /// Poser un paquet npm factice, comme `npm install --prefix` l'aurait fait.
    fn poser_paquet(dir: &Path, paquet: &str, bin: serde_json::Value) {
        let racine = dir.join("node_modules").join(paquet);
        std::fs::create_dir_all(racine.join("bin")).unwrap();
        std::fs::write(
            racine.join("package.json"),
            serde_json::json!({ "name": paquet, "bin": bin }).to_string(),
        )
        .unwrap();
        std::fs::write(racine.join("bin").join("cli.mjs"), "").unwrap();
        std::fs::write(dir.join("node_modules/.package-lock.json"), "{}").unwrap();
    }

    /// Une installation coupée a déjà posé l'exécutable, pas ses dépendances :
    /// elle ne passe pas pour faite.
    #[test]
    fn une_installation_coupee_n_est_pas_installee() {
        let dir = dossier_d_essai("partielle");
        poser_paquet(
            &dir,
            "paquet-inexistant-42",
            serde_json::json!("bin/cli.mjs"),
        );
        let local = CloudLocalRuntime {
            install: Some(npm("paquet-inexistant-42")),
            ..Default::default()
        };
        assert!(is_installed(&dir, &local) && !installation_partielle(&dir, &local));
        std::fs::remove_file(dir.join("node_modules/.package-lock.json")).unwrap();
        assert!(!is_installed(&dir, &local) && installation_partielle(&dir, &local));
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// Un paquet npm s'installe dans le dossier de la passerelle, jamais
    /// globalement, et la version épinglée s'y retrouve.
    #[test]
    fn un_paquet_npm_s_installe_dans_son_dossier() {
        let dir = Path::new("D:/donnees/gateways/passerelle");
        let mut i = npm("passerelle");
        i.version = Some("3.8.50".into());
        let cmd = i.command_line(dir).unwrap();
        assert!(
            !cmd.contains(&"-g".to_string()),
            "jamais d'installation globale : {cmd:?}"
        );
        assert_eq!(cmd[..3], ["npm", "install", "--prefix"]);
        assert_eq!(cmd[3], dir.display().to_string());
        assert_eq!(cmd.last().unwrap(), "passerelle@3.8.50");
    }

    #[test]
    fn les_autres_gestionnaires_se_deduisent() {
        let docker = CloudLocalInstall {
            kind: "docker".into(),
            package: Some("org/image".into()),
            version: Some("latest".into()),
            ..Default::default()
        };
        assert_eq!(
            docker.command_line(Path::new(".")).unwrap(),
            vec!["docker", "pull", "org/image:latest"]
        );
    }

    /// Un gestionnaire inconnu ne doit pas produire de commande : mieux vaut
    /// renvoyer l'utilisateur à la phrase d'installation qu'exécuter une
    /// approximation en son nom.
    #[test]
    fn un_gestionnaire_inconnu_ne_produit_rien() {
        let inconnu = CloudLocalInstall {
            kind: "sorcellerie".into(),
            package: Some("truc".into()),
            ..Default::default()
        };
        assert!(inconnu.command_line(Path::new(".")).is_none());
        assert!(!inconnu.is_runnable());

        let sans_paquet = CloudLocalInstall {
            kind: "npm".into(),
            ..Default::default()
        };
        assert!(sans_paquet.command_line(Path::new(".")).is_none());
    }

    /// Une commande explicite prime sur toute déduction.
    #[test]
    fn une_commande_explicite_prime() {
        let explicite = CloudLocalInstall {
            kind: "command".into(),
            command: vec!["cargo".into(), "install".into(), "truc".into()],
            package: Some("ignoré".into()),
            ..Default::default()
        };
        assert_eq!(
            explicite.command_line(Path::new(".")).unwrap(),
            vec!["cargo", "install", "truc"]
        );
    }

    /// Sous Windows, npm s'appelle `npm.cmd` : sous son nom nu, la
    /// bibliothèque standard ne le trouve pas et l'installation échouait
    /// toujours.
    #[test]
    fn npm_porte_son_nom_windows() {
        if cfg!(windows) {
            assert_eq!(programme("npm"), "npm.cmd");
            assert_eq!(programme("npm.cmd"), "npm.cmd");
        } else {
            assert_eq!(programme("npm"), "npm");
        }
        assert_eq!(
            programme("node"),
            "node",
            "un vrai exécutable ne change pas"
        );
    }

    /// L'exécutable d'un paquet installé est lancé par `node`, avec ses
    /// arguments et les marqueurs remplacés.
    #[test]
    fn l_executable_du_paquet_est_lance_par_node() {
        let dir = dossier_d_essai("resolution");
        poser_paquet(
            &dir,
            "passerelle",
            serde_json::json!({ "passerelle": "bin/cli.mjs", "autre": "x" }),
        );
        let local = CloudLocalRuntime {
            install: Some(npm("passerelle")),
            ..Default::default()
        };
        assert!(is_installed(&dir, &local), "le script du paquet suffit");

        let commande: Vec<String> = ["passerelle", "serve", "--data", "{{data_dir}}"]
            .iter()
            .map(|s| s.to_string())
            .collect();
        let (prog, args) = resoudre(&commande, &local, &dir).unwrap();
        assert_eq!(prog, "node");
        assert!(args[0].ends_with("cli.mjs"), "{args:?}");
        assert_eq!(args[1], "serve");
        assert_eq!(args[3], dir.join("data").display().to_string());
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// `bin` en chaîne unique : c'est la forme la plus courante.
    #[test]
    fn un_bin_en_chaine_se_lit() {
        let dir = dossier_d_essai("bin-chaine");
        poser_paquet(&dir, "passerelle", serde_json::json!("bin/cli.mjs"));
        assert!(script_du_paquet(&dir, &npm("passerelle")).is_some());
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// Sans paquet posé, le programme est lancé sous son nom — une passerelle
    /// installée à la main reste utilisable.
    #[test]
    fn sans_paquet_le_programme_garde_son_nom() {
        let dir = dossier_d_essai("sans-paquet");
        let local = CloudLocalRuntime {
            install: Some(npm("passerelle")),
            ..Default::default()
        };
        let (prog, _) = resoudre(&["passerelle".to_string()], &local, &dir).unwrap();
        assert_eq!(prog, "passerelle");
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// Sans rien à sonder, on suppose l'installation faite : refuser de
    /// démarrer sur une supposition serait pire que d'essayer.
    #[test]
    fn sans_binaire_a_sonder_on_suppose_installe() {
        assert!(is_installed(Path::new("."), &CloudLocalRuntime::default()));
    }

    /// Un exécutable qui n'existe pas ne doit pas passer pour installé.
    #[test]
    fn un_binaire_absent_nest_pas_installe() {
        let local = CloudLocalRuntime {
            start: vec!["ce-programme-nexiste-vraiment-pas-42".into()],
            ..Default::default()
        };
        assert!(!is_installed(Path::new("."), &local));
    }

    /// Un identifiant de manifeste ne sort pas du dossier des passerelles.
    #[test]
    fn un_identifiant_ne_remonte_pas_l_arborescence() {
        let d = gateway_dir("../../windows");
        assert!(d.starts_with(locaryn_config::gateways_dir()));
        assert!(!d.display().to_string().contains(".."), "{}", d.display());
    }

    /// Un secret généré passe la validation usuelle des passerelles (32
    /// caractères au moins), et deux ne se ressemblent jamais.
    #[test]
    fn un_secret_genere_est_long_et_unique() {
        let a = nouveau_secret();
        let b = nouveau_secret();
        assert_eq!(a.len(), 64);
        assert!(a.chars().all(|c| c.is_ascii_hexdigit()), "{a}");
        assert_ne!(a, b);
    }

    /// La clé est trouvée au milieu d'une sortie bavarde, et à plat ou sous
    /// `data`.
    #[test]
    fn la_cle_se_lit_dans_une_sortie_bavarde() {
        let sortie = "  📋 Loaded env\n{\n \"key\": \"sk-123\",\n \"name\": \"Locaryn\"\n}\n";
        assert_eq!(extraire_cle(sortie, "key").as_deref(), Some("sk-123"));
        assert_eq!(
            extraire_cle("{\"data\":{\"key\":\"sk-9\"}}", "key").as_deref(),
            Some("sk-9")
        );
        assert!(extraire_cle("aucun objet", "key").is_none());
        assert!(
            extraire_cle("{\"key\":\"  \"}", "key").is_none(),
            "une clé vide n'en est pas une"
        );
    }

    /// Un démarrage en cours se voit dans l'état, de n'importe quel écran
    /// (Locaryn/Locaryn#89).
    #[test]
    fn un_demarrage_se_voit_tant_qu_il_dure() {
        assert!(!demarrage_en_cours("essai-demarrage"));
        {
            let _d = Demarrage::inscrire("essai-demarrage");
            assert!(demarrage_en_cours("essai-demarrage"));
        }
        assert!(
            !demarrage_en_cours("essai-demarrage"),
            "quitter start, par n'importe quel chemin, retire le démarrage"
        );
    }

    /// La sortie d'une commande bavarde : la liste est lue dans son champ, et
    /// une entrée marquée indisponible est écartée.
    #[test]
    fn la_liste_des_modeles_disponibles_se_lit() {
        let decl = locaryn_extensions::manifest::CloudAvailableModels {
            command: vec![],
            list: Some("models".into()),
            id_field: "fullModel".into(),
            flag_field: Some("available".into()),
            checked: false,
        };
        // Les codes couleur ANSI d'une ligne de commande contiennent un `[`.
        let sortie = "\u{1b}[2m📋 chargement\u{1b}[0m\n{\"models\":[\
                      {\"fullModel\":\"f/a\",\"available\":true},\
                      {\"fullModel\":\"f/b\",\"available\":false},\
                      {\"fullModel\":\"f/c\",\"free\":true}],\"pending\":2,\
                      \"connections\":[{\"label\":\"F\",\"state\":\"error\",\"detail\":\"clé refusée\"}]}\n";
        let lus = lire_disponibles(sortie, &decl).expect("liste lisible");
        assert!(lus.ids.contains("f/a") && lus.ids.contains("f/c") && !lus.ids.contains("f/b"));
        assert_eq!(lus.gratuits.iter().collect::<Vec<_>>(), ["f/c"]);
        assert_eq!(lus.en_attente, 2);
        assert_eq!(lus.comptes.expect("comptes")[0].state, "error");
        assert!(lire_disponibles("pas de json", &decl).is_none());
    }
}
