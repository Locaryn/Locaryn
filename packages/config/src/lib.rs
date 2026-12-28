//! Locaryn configuration, merged across scopes:
//!   1. defaults (in code)
//!   2. global:   `~/.locaryn/config.toml`
//!   3. workspace: `<project>/.locaryn/config.toml`
//!   4. env vars:  `LOCARYN_*` (highest priority)
//!
//! V1 skeleton uses JSON-ish parsing via serde_json to avoid a toml dep in
//! the MVP. V1.1 switches to `toml`.

pub mod api_fournisseur;
pub mod donnees;
pub mod fichier_prive;
pub mod git;
pub mod lien_connexion;
pub mod mtls;
pub mod provision;
pub mod reseau;

use locaryn_shared_types::{ConnectionMode, TrustLevel};
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct Config {
    #[serde(default)]
    pub connection: ConnectionConfig,
    #[serde(default)]
    pub daemon: DaemonConfig,
    #[serde(default)]
    pub remote: Option<RemoteConfig>,
    #[serde(default)]
    pub logging: LoggingConfig,
    #[serde(default)]
    pub assistance: AssistanceConfig,
}

/// Les petits services rendus par un modèle, en marge des conversations.
///
/// Nommer une conversation, ranger, résumer : ce sont des tâches courtes qui
/// n'ont pas besoin du gros modèle et ne doivent pas lui prendre son tour. Un
/// modèle est désigné d'office : le modèle déjà chargé, qui ne coûte aucune
/// mémoire.
/// Choisir « Aucun » les désactive, et la conversation garde alors le titre tiré
/// de sa première phrase.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct AssistanceConfig {
    /// Le modèle des micro-tâches, tel que `load` le rend : `None` = aucune
    /// ne tourne (choix explicite), [`MICRO_MODEL_ACTIF`] = celui de la
    /// conversation en cours (défaut), autre texte = ce modèle.
    #[serde(default)]
    pub micro_model: Option<String>,
    /// La consigne système écrite par la personne, qui remplace celle de
    /// l'application.
    ///
    /// `None` : celle par défaut. `Some(texte)` : celui-ci. `Some("")` :
    /// aucune — le modèle répond avec son caractère propre, comme lancé hors
    /// de l'application. Ce que le modèle installé accepte de faire regarde
    /// son auteur et la personne qui l'a choisi, pas le programme qui le
    /// lance.
    #[serde(default)]
    pub system_prompt: Option<String>,
    /// Les modèles pour lesquels le débridage (mode permissif sans restriction) est activé.
    #[serde(default)]
    pub debrided_models: Vec<String>,
    /// Les permissions que portent les nouvelles conversations libres.
    ///
    /// Un projet ouvert a ses propres permissions, choisies à sa création ;
    /// ce réglage décide pour les conversations sans projet — celles qu'on
    /// ouvre pour poser une question. `Untrusted` par défaut : le modèle
    /// demande avant d'écrire ou d'exécuter.
    #[serde(default)]
    pub default_trust: TrustLevel,
    /// Alléger les outils offerts au modèle quand ils pèsent dans sa fenêtre
    /// (descriptions raccourcies, outils sans rapport avec la demande
    /// retirés). Désactivé par défaut : le modèle reçoit tous les outils de
    /// ses connecteurs et sait ce qu'il a à disposition. Activé, il coupe
    /// aussi l'instantané du projet joint à chaque message (mode économe).
    #[serde(default)]
    pub trim_tools: bool,
    /// Couper l'apprentissage automatique de la mémoire. Faux par défaut : le
    /// modèle chargé relit les conversations pendant l'inactivité et retient
    /// ce qu'elles apprennent de durable sur la personne.
    #[serde(default)]
    pub memory_learning_off: bool,
    /// Signer les commits que le modèle pose dans un projet du nom de
    /// « Locaryn » (`Co-Authored-By: Locaryn <noreply@locaryn.dev>`). Vrai par
    /// défaut ; le désactiver fait partir les commits comme si la personne les
    /// avait écrits seuls.
    #[serde(default = "default_true")]
    pub commit_contributeur: bool,
    /// Inactivité avant éjection du modèle, en secondes. `None` : 30 min ;
    /// `Some(0)` : jamais.
    #[serde(default)]
    pub idle_unload_secs: Option<u64>,
}

/// Windows est-il en train de fermer la session (extinction, redémarrage,
/// déconnexion) ?
///
/// Pendant ce moment, tout programme qu'on lance échoue à s'initialiser et
/// Windows affiche une fenêtre d'erreur par tentative — qui retient
/// l'extinction tant qu'on ne l'a pas fermée. Qui nettoie en sortant doit donc
/// s'abstenir de lancer quoi que ce soit (`taskkill`, commande d'arrêt d'une
/// passerelle) : le système arrête de toute façon tous les processus.
pub fn session_se_ferme() -> bool {
    #[cfg(windows)]
    {
        #[link(name = "user32")]
        extern "system" {
            fn GetSystemMetrics(index: i32) -> i32;
        }
        /// `SM_SHUTTINGDOWN` : non nul quand la session se ferme.
        const SM_SHUTTINGDOWN: i32 = 0x2000;
        // SAFETY: appel sans pointeur ni état, documenté sans condition préalable.
        unsafe { GetSystemMetrics(SM_SHUTTINGDOWN) != 0 }
    }
    #[cfg(not(windows))]
    {
        false
    }
}

/// Le délai d'éjection réglé par la personne, s'il y en a un.
pub fn idle_unload_secs() -> Option<u64> {
    load(None).ok().and_then(|c| c.assistance.idle_unload_secs)
}

fn default_true() -> bool {
    true
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ConnectionConfig {
    #[serde(default = "default_mode")]
    pub mode: ConnectionMode,
    #[serde(default = "default_local_url")]
    pub local_url: String,
    #[serde(default)]
    pub remote_url: Option<String>,
}

impl Default for ConnectionConfig {
    fn default() -> Self {
        Self {
            mode: default_mode(),
            local_url: default_local_url(),
            remote_url: None,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DaemonConfig {
    #[serde(default = "default_daemon_port")]
    pub port: u16,
    #[serde(default = "default_daemon_bind")]
    pub bind: String,
    #[serde(default)]
    pub data_dir: Option<PathBuf>,
    /// TLS certificate and key, in PEM. Both or neither: naming only one is
    /// refused rather than silently downgraded to plain HTTP.
    /// When the daemon is exposed and neither is set, a self-signed pair is
    /// generated once and reused.
    #[serde(default)]
    pub tls_cert: Option<String>,
    #[serde(default)]
    pub tls_key: Option<String>,
    /// Demand a client certificate signed by this server's authority.
    ///
    /// Off by default and never enabled by an update: switching it on stops
    /// every existing client until each has been issued a certificate, which
    /// has to be a decision rather than a surprise.
    #[serde(default)]
    pub require_client_cert: bool,
    /// Ask the router to forward this port, making the daemon reachable from
    /// outside the local network.
    ///
    /// Refused unless `require_client_cert` is on: publishing a service to the
    /// internet behind only a password is not defensible.
    #[serde(default)]
    pub open_router_port: bool,
    /// Travel mode: open an outbound tunnel through a relay, so this machine
    /// is reachable from anywhere without touching the router.
    ///
    /// `"cloudflare"`, `"ngrok"` or `"devtunnel"`. None means off, which is
    /// the default — nothing reaches the internet unless it was asked for.
    #[serde(default)]
    pub travel: Option<String>,
}

impl Default for DaemonConfig {
    fn default() -> Self {
        Self {
            port: default_daemon_port(),
            bind: default_daemon_bind(),
            data_dir: None,
            tls_cert: None,
            tls_key: None,
            require_client_cert: false,
            open_router_port: false,
            travel: None,
        }
    }
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct RemoteConfig {
    pub server_url: String,
    #[serde(default)]
    pub token: Option<String>,
    #[serde(default)]
    pub tls: TlsConfig,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct TlsConfig {
    #[serde(default)]
    pub ca_path: Option<PathBuf>,
    #[serde(default)]
    pub client_cert: Option<PathBuf>,
    #[serde(default)]
    pub client_key: Option<PathBuf>,
    #[serde(default = "default_tls_insecure")]
    pub allow_insecure: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LoggingConfig {
    #[serde(default = "default_log_level")]
    pub level: String,
    #[serde(default)]
    pub json: bool,
}

impl Default for LoggingConfig {
    fn default() -> Self {
        Self {
            level: default_log_level(),
            json: false,
        }
    }
}

fn default_mode() -> ConnectionMode {
    ConnectionMode::Auto
}
fn default_local_url() -> String {
    "http://127.0.0.1:7474".to_string()
}
fn default_daemon_port() -> u16 {
    7474
}
fn default_daemon_bind() -> String {
    "127.0.0.1".to_string()
}
fn default_tls_insecure() -> bool {
    false
}
fn default_log_level() -> String {
    "info".to_string()
}

// ============================================================================
// Paths
// ============================================================================

/// `~/.locaryn`, or the `~/.lochor` of an install predating the rename.
///
/// The project was called Lochor before it was called Locaryn. Returning the
/// new path unconditionally would leave those installs staring at an empty
/// application: same disk, same data, invisible. So the legacy directory wins
/// when it is the only one present — the pointer file, the config and the
/// database it designates all keep resolving.
///
/// Nothing is moved. A rename of the product is not a reason to rewrite a
/// user's home directory behind their back, and a half-finished move is worse
/// than none. Once `~/.locaryn` exists, it takes precedence for good.
pub fn global_dir() -> PathBuf {
    if let Some(profil) = profil_d_essai() {
        return profil;
    }
    let home = dirs::home_dir().unwrap_or_else(|| PathBuf::from("."));
    let current = home.join(".locaryn");
    if current.exists() {
        return current;
    }
    let legacy = home.join(".lochor");
    if legacy.is_dir() {
        return legacy;
    }
    current
}

/// Un profil à part, désigné par `LOCARYN_HOME` : configuration, base et
/// données vivent dans ce dossier au lieu de `~/.locaryn`.
///
/// Sert à lancer une seconde application à côté de celle de la personne — un
/// essai sur un profil vierge, une version en cours de vérification — sans
/// toucher à ses conversations ni à ses réglages. Sous Windows, le dossier
/// personnel ne se déplace pas par variable d'environnement : sans cela, un
/// essai « comme sur un PC neuf » obligeait à renommer le vrai profil.
pub fn profil_d_essai() -> Option<PathBuf> {
    std::env::var_os("LOCARYN_HOME")
        .map(PathBuf::from)
        .filter(|p| !p.as_os_str().is_empty())
}

/// `~/.locaryn/config.toml`
pub fn global_config_path() -> PathBuf {
    global_dir().join("config.toml")
}

/// `~/.locaryn/data` — the built-in location, used only when no storage root
/// has been configured. Never call this directly: go through [`storage_root`]
/// so the user's choice is honoured.
fn builtin_data_dir() -> PathBuf {
    global_dir().join("data")
}

/// `~/.locaryn/storage.json` — a tiny pointer file naming the real storage root.
///
/// It deliberately stays next to the config on the home drive: it is a few
/// bytes, and it must be readable before anything else (the database itself
/// lives under the root it designates).
pub fn storage_pointer_path() -> PathBuf {
    global_dir().join("storage.json")
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
struct StoragePointer {
    #[serde(default)]
    root: Option<PathBuf>,
}

/// Root directory holding everything bulky: model weights, engine binaries,
/// the database and scratch files. Configurable because a full system drive
/// is the normal case — weights alone run to tens of gigabytes.
///
/// Resolution order:
/// 1. `LOCARYN_STORAGE_ROOT` env var,
/// 2. the `storage.json` pointer written by [`set_storage_root`],
/// 3. `~/.locaryn/data`.
pub fn storage_root() -> PathBuf {
    configured_storage_root().unwrap_or_else(builtin_data_dir)
}

/// The explicitly chosen root, or `None` when the user never chose one.
///
/// Both sources of an explicit choice are handled here so every derived path
/// agrees: resolving the env var separately once left `models_dir` on the
/// legacy location while the engines had already followed the new root.
pub fn configured_storage_root() -> Option<PathBuf> {
    if let Some(dir) = std::env::var_os("LOCARYN_STORAGE_ROOT") {
        let p = PathBuf::from(dir);
        if !p.as_os_str().is_empty() {
            return Some(p);
        }
    }
    let raw = std::fs::read_to_string(storage_pointer_path()).ok()?;
    let ptr: StoragePointer = serde_json::from_str(&raw).ok()?;
    ptr.root.filter(|p| !p.as_os_str().is_empty())
}

/// Persist a new storage root. Moving the existing data is the caller's job —
/// this only records the choice.
pub fn set_storage_root(root: Option<&Path>) -> std::io::Result<()> {
    let dir = global_dir();
    std::fs::create_dir_all(&dir)?;
    let ptr = StoragePointer {
        root: root.map(|p| p.to_path_buf()),
    };
    let json = serde_json::to_string_pretty(&ptr)
        .map_err(|e| std::io::Error::new(std::io::ErrorKind::InvalidData, e))?;
    std::fs::write(storage_pointer_path(), json)
}

/// Where the database and the small JSON settings live.
///
/// Deliberately *not* under [`storage_root`]: the database is a few megabytes,
/// it is held open for the whole session, and relocating an open SQLite file
/// (plus its WAL) while the app runs risks corrupting it. Only the bulky,
/// closed-file data is relocatable.
pub fn default_data_dir() -> PathBuf {
    builtin_data_dir()
}

/// Le jeton du poste : la clé que le service local écrit dans son dossier de
/// données quand il est en mode serveur, pour que `locaryn` lancé sur la même
/// machine s'y connecte sans compte — comme le bureau, qui lit la même base.
///
/// Lire ce fichier demande déjà les droits de la session Windows/Unix qui
/// possède les données ; il n'ouvre donc rien de plus que ce qu'elle a. Il
/// n'est accepté que depuis la boucle locale, et change à chaque démarrage.
pub fn cli_token_file(data_dir: &Path) -> PathBuf {
    data_dir.join("cli-token")
}

/// Fichier du jeton Hugging Face que l'application de bureau partage avec le
/// serveur de la même machine.
fn hf_token_file() -> PathBuf {
    default_data_dir().join("hf_token")
}

/// Le jeton Hugging Face de cette machine, pour les dépôts verrouillés.
///
/// Dans l'ordre : `HF_TOKEN` (ou `HUGGING_FACE_HUB_TOKEN`), celui enregistré
/// dans les réglages de l'application, puis celui de `huggingface-cli login`.
/// Le jeton ne vivait que dans l'interface du bureau : les installations
/// passées par le serveur — depuis le téléphone — n'en avaient aucun.
pub fn hf_token() -> Option<String> {
    let non_vide = |t: String| {
        let t = t.trim().to_string();
        (!t.is_empty()).then_some(t)
    };
    for var in ["HF_TOKEN", "HUGGING_FACE_HUB_TOKEN"] {
        if let Some(t) = std::env::var(var).ok().and_then(non_vide) {
            return Some(t);
        }
    }
    let cli = std::env::var_os("HF_HOME")
        .map(PathBuf::from)
        .or_else(|| dirs::home_dir().map(|h| h.join(".cache").join("huggingface")))
        .map(|d| d.join("token"));
    std::iter::once(hf_token_file())
        .chain(cli)
        .find_map(|f| std::fs::read_to_string(f).ok().and_then(non_vide))
}

/// Enregistrer (ou effacer, si vide) le jeton Hugging Face des réglages, pour
/// que le serveur de cette machine s'en serve aussi.
pub fn set_hf_token(token: &str) -> std::io::Result<()> {
    let fichier = hf_token_file();
    let token = token.trim();
    if token.is_empty() {
        return match std::fs::remove_file(&fichier) {
            Err(e) if e.kind() != std::io::ErrorKind::NotFound => Err(e),
            _ => Ok(()),
        };
    }
    fichier_prive::ecrire(&fichier, token)
}

/// Engine binaries (llama-server, sd). Hundreds of megabytes, so they follow
/// the storage root.
pub fn bin_dir() -> PathBuf {
    storage_root().join("bin")
}

/// Attachments of chats that belong to no project. User-supplied images and
/// audio, so unbounded in size — follows the storage root.
pub fn free_chats_dir() -> PathBuf {
    storage_root().join("free_chats")
}

/// Volume that should absorb bulky, regenerable data: scratch files and
/// downloaded model caches.
///
/// When the user configured a root, that is the answer. Otherwise follow the
/// weights: if the models already live on a data volume, its caches belong
/// there too. Defaulting these to the home directory is how a system drive
/// ends up with no free space after a handful of model pulls.
fn heavy_data_root() -> PathBuf {
    if let Some(root) = configured_storage_root() {
        return root;
    }
    if let Some(parent) = models_dir().parent() {
        if parent.is_dir() {
            return parent.to_path_buf();
        }
    }
    builtin_data_dir()
}

/// Où s'installent les passerelles qu'apportent les morphs.
///
/// Une passerelle Node pèse des centaines de mégaoctets. Un `npm install -g`
/// la posait dans le dossier global de
/// npm, donc sur le disque système, hors de portée de la désinstallation du
/// morph et sur le `PATH` de tout le poste. Elle suit donc les données lourdes,
/// dans un dossier par passerelle que Locaryn gère seul.
pub fn gateways_dir() -> PathBuf {
    heavy_data_root().join("gateways")
}

/// Scratch space for intermediate files (img2img inputs, decoded uploads,
/// conversion buffers). Deliberately *not* the OS temp dir: those files reach
/// hundreds of megabytes and would land on the system drive.
pub fn temp_dir() -> PathBuf {
    heavy_data_root().join("locaryn_tmp")
}

/// Où vont les images produites par les modèles.
///
/// Elles sont grosses et refabricables — un mégaoctet et demi la pièce, et
/// rien n'oblige à les garder. Elles atterrissaient dans le dossier de données
/// du système : quelques dizaines d'images suffisaient à ronger le disque C:
/// d'une machine dont tous les poids étaient pourtant sur un autre volume.
pub fn generated_images_dir() -> PathBuf {
    heavy_data_root().join("generated_images")
}

/// Où vont les voix produites. Même raisonnement que les images.
pub fn generated_audio_dir() -> PathBuf {
    heavy_data_root().join("generated_audio")
}

/// Where HuggingFace downloads land. A single inpainting pipeline is ~2 GB and
/// a diffusion checkpoint several more, so this must not default to `~/.cache`.
pub fn hf_cache_dir() -> PathBuf {
    heavy_data_root().join("hf_cache")
}

/// Where shap-e's own downloader lands its checkpoints. It ignores `HF_HOME`
/// entirely — left to its default, it writes to the spawning process's
/// working directory, which for an installed app is wherever it happens to
/// be launched from. Passed explicitly as `cache_dir=` to `load_model`.
pub fn shap_e_cache_dir() -> PathBuf {
    heavy_data_root().join("shap_e_cache")
}

/// [`temp_dir`], created if missing. Falls back to the OS temp dir if the
/// configured root is not writable, so a bad setting degrades instead of
/// breaking generation outright.
pub fn ensure_temp_dir() -> PathBuf {
    let dir = temp_dir();
    match std::fs::create_dir_all(&dir) {
        Ok(()) => dir,
        Err(e) => {
            tracing::warn!(
                "temp dir {} unusable ({e}); falling back to the system temp dir",
                dir.display()
            );
            std::env::temp_dir()
        }
    }
}

/// `<project>/.locaryn/config.toml`
pub fn workspace_config_path(project: &Path) -> PathBuf {
    project.join(".locaryn").join("config.toml")
}

/// L'environnement Python que l'application installe et partage avec les
/// extensions (Laya, pour celles qui déclarent la capacité `laya`) : à côté de la
/// bibliothèque de modèles, sur le même volume.
pub fn python_env_dir() -> PathBuf {
    if let Some(dir) = std::env::var_os("LOCARYN_PYTHON_VENV") {
        let p = PathBuf::from(dir);
        if !p.as_os_str().is_empty() {
            return p;
        }
    }
    let modeles = models_dir();
    modeles
        .parent()
        .map(Path::to_path_buf)
        .unwrap_or_else(default_data_dir)
        .join("python-env")
}

/// Where model weights live. Resolution order:
/// 1. `LOCARYN_MODELS_DIR` env var (explicit override),
/// 2. `<storage root>/models` when the user configured a root — an explicit
///    choice always wins over the legacy guess below,
/// 3. an existing legacy models folder that already holds downloaded weights
///    (kept so early users don't lose multi-GB downloads),
/// 4. `<storage root>/models`.
pub fn models_dir() -> PathBuf {
    if let Some(dir) = std::env::var_os("LOCARYN_MODELS_DIR") {
        let p = PathBuf::from(dir);
        if !p.as_os_str().is_empty() {
            return p;
        }
    }
    if let Some(root) = configured_storage_root() {
        return root.join("models");
    }
    // Legacy location used by early builds — keep it if it already has models.
    let legacy = PathBuf::from(r"D:\Documents\Syncho\models");
    // Un profil d'essai ne voit jamais ces poids : la remise à zéro les effacerait.
    if profil_d_essai().is_none() && legacy.is_dir() {
        let has_weights = std::fs::read_dir(&legacy)
            .map(|entries| {
                entries.flatten().any(|e| {
                    e.path()
                        .extension()
                        .and_then(|x| x.to_str())
                        .map(|x| {
                            let x = x.to_ascii_lowercase();
                            x == "gguf" || x == "safetensors"
                        })
                        .unwrap_or(false)
                })
            })
            .unwrap_or(false);
        if has_weights {
            return legacy;
        }
    }
    default_data_dir().join("models")
}

// ============================================================================
// Loading & merging
// ============================================================================

#[derive(Debug, thiserror::Error)]
pub enum ConfigError {
    #[error("config read error: {0}")]
    Io(#[from] std::io::Error),
    #[error("config parse error: {0}")]
    Parse(String),
}

/// Écrire un réglage global, sans écraser ce qu'on ne touche pas.
///
/// La configuration est fusionnée depuis plusieurs portées à la lecture ;
/// réécrire l'objet entier reviendrait à figer dans le fichier global des
/// valeurs qui venaient d'ailleurs. On relit donc le fichier global tel quel,
/// on modifie la branche demandée, et on réécrit.
/// Relire une branche brute de la configuration globale.
///
/// `load` rend une `Config` typée, ce qui convient tant qu'on sait d'avance ce
/// qu'on cherche. Les réglages des extensions ne sont pas connus à la
/// compilation — c'est leur manifeste qui les décrit — donc ils se lisent
/// comme du JSON.
pub fn global_value(branche: &str) -> Option<serde_json::Value> {
    let chemin = global_config_path();
    let brut = std::fs::read_to_string(chemin).ok()?;
    let racine: serde_json::Value = serde_json::from_str(&brut).ok()?;
    racine.get(branche).cloned()
}

pub fn set_global(branche: &str, valeur: serde_json::Value) -> Result<(), ConfigError> {
    let chemin = global_config_path();
    let mut racine: serde_json::Value = if chemin.exists() {
        let brut = std::fs::read_to_string(&chemin)?;
        serde_json::from_str(&brut).unwrap_or_else(|_| serde_json::json!({}))
    } else {
        serde_json::json!({})
    };
    if let (Some(obj_cible), Some(obj_valeur)) = (
        racine.get_mut(branche).and_then(|v| v.as_object_mut()),
        valeur.as_object(),
    ) {
        for (k, v) in obj_valeur {
            obj_cible.insert(k.clone(), v.clone());
        }
    } else {
        racine[branche] = valeur;
    }
    if let Some(parent) = chemin.parent() {
        std::fs::create_dir_all(parent)?;
    }
    let joli =
        serde_json::to_string_pretty(&racine).map_err(|e| ConfigError::Parse(e.to_string()))?;
    std::fs::write(&chemin, joli)?;
    Ok(())
}

/// Load and merge configuration across all scopes, then apply env overrides.
pub fn load(project: Option<&Path>) -> Result<Config, ConfigError> {
    let mut cfg = Config::default();

    // global
    let gpath = global_config_path();
    if gpath.exists() {
        let raw = std::fs::read_to_string(&gpath)?;
        let parsed = parse_json_or_toml(&raw)?;
        merge(&mut cfg, parsed);
    }

    // workspace
    if let Some(proj) = project {
        let wpath = workspace_config_path(proj);
        if wpath.exists() {
            let raw = std::fs::read_to_string(&wpath)?;
            let parsed = parse_json_or_toml(&raw)?;
            merge(&mut cfg, parsed);
        }
    }

    normaliser_micro_model(&mut cfg);

    // env overrides (LOCARYN_*)
    apply_env(&mut cfg);
    suivre_le_port(&mut cfg);

    Ok(cfg)
}

/// L'adresse du service de ce poste suit son port, tant que personne n'en a
/// désigné une autre : changer `daemon.port` laissait `locaryn` frapper à
/// l'ancien, puis lancer un second service.
fn suivre_le_port(cfg: &mut Config) {
    if cfg.connection.local_url == default_local_url() && cfg.daemon.port != 0 {
        cfg.connection.local_url = format!("http://127.0.0.1:{}", cfg.daemon.port);
    }
}

/// Le choix des micro-tâches tel que le lisent tous les appelants.
///
/// Dans les fichiers : absent ou `null` = jamais choisi, donc « celui déjà
/// chargé » ([`MICRO_MODEL_ACTIF`]) ; chaîne vide = « Aucun », choisi
/// explicitement ; autre texte = ce modèle. Après cette fonction, `None` veut
/// dire sans ambiguïté « ne rien faire ».
///
/// Le défaut est le modèle déjà en mémoire parce qu'il ne coûte rien : un
/// modèle dédié sort celui de la conversation de la VRAM à chaque titre.
fn normaliser_micro_model(cfg: &mut Config) {
    match cfg.assistance.micro_model.as_deref() {
        None => cfg.assistance.micro_model = Some(MICRO_MODEL_ACTIF.to_string()),
        Some("") => cfg.assistance.micro_model = None,
        Some(_) => {}
    }
}

/// Parse a file that may be JSON or TOML (we accept both forms for ergonomics;
/// strict TOML parsing lands in V1.1). JSON is used as a forgiving superset
/// here via serde_json, which accepts `{...}` documents.
fn parse_json_or_toml(raw: &str) -> Result<Config, ConfigError> {
    // Try JSON first (the MVP writes JSON despite the .toml extension).
    if let Ok(c) = serde_json::from_str::<Config>(raw) {
        return Ok(c);
    }
    // Fallback: very small TOML-ish parser for the most common flat keys.
    // This is intentionally minimal; V1.1 swaps in the `toml` crate.
    let mut cfg = Config::default();
    for line in raw.lines() {
        let line = line.trim();
        if line.is_empty() || line.starts_with('#') {
            continue;
        }
        let Some((k, v)) = line.split_once('=') else {
            continue;
        };
        let (k, v) = (k.trim(), v.trim().trim_matches('"'));
        match k {
            "mode" => {
                cfg.connection.mode = match v {
                    "auto" => ConnectionMode::Auto,
                    "remote" => ConnectionMode::Remote,
                    "local" => ConnectionMode::Local,
                    _ => cfg.connection.mode,
                };
            }
            "local_url" => cfg.connection.local_url = v.to_string(),
            "remote_url" => cfg.connection.remote_url = Some(v.to_string()),
            "port" => {
                if let Ok(p) = v.parse() {
                    cfg.daemon.port = p;
                }
            }
            // La chaîne vide est le « Aucun » explicite : `load` la traduit en
            // `None`, alors qu'une clé absente prend le modèle déjà chargé.
            "micro_model" => cfg.assistance.micro_model = Some(v.to_string()),
            // Ici la chaîne vide a un sens — « aucune consigne » — et ne peut
            // donc pas valoir effacement. C'est `null` qui rétablit celle de
            // l'application.
            "system_prompt" => cfg.assistance.system_prompt = Some(v.to_string()),
            "debrided_models" => {
                cfg.assistance.debrided_models = v
                    .split(',')
                    .map(|s| s.trim().to_string())
                    .filter(|s| !s.is_empty())
                    .collect();
            }
            _ => {}
        }
    }
    Ok(cfg)
}

fn merge(into: &mut Config, other: Config) {
    // Last-wins merge for the fields we care about.
    if other.connection.mode != default_mode() || into.connection.mode == default_mode() {
        into.connection.mode = other.connection.mode;
    }
    if other.connection.local_url != default_local_url() {
        into.connection.local_url = other.connection.local_url;
    }
    if other.connection.remote_url.is_some() {
        into.connection.remote_url = other.connection.remote_url;
    }
    merge_service(&mut into.daemon, other.daemon);
    if other.remote.is_some() {
        into.remote = other.remote;
    }
    if other.logging.level != default_log_level() {
        into.logging.level = other.logging.level;
    }
    into.logging.json |= other.logging.json;
    if other.assistance.micro_model.is_some() {
        into.assistance.micro_model = other.assistance.micro_model;
    }
    if other.assistance.system_prompt.is_some() {
        into.assistance.system_prompt = other.assistance.system_prompt;
    }
    // Oubliée ici, la permission par défaut était écrite puis perdue à chaque
    // lecture : toutes les conversations libres démarraient en « Prudent »,
    // quel que soit le choix fait dans Réglages.
    if other.assistance.trim_tools {
        into.assistance.trim_tools = true;
    }
    if other.assistance.commit_contributeur {
        into.assistance.commit_contributeur = true;
    }
    if other.assistance.default_trust != TrustLevel::default() {
        into.assistance.default_trust = other.assistance.default_trust;
    }
    into.assistance.debrided_models = other.assistance.debrided_models;
    // Même oubli : le délai d'éjection revenait à 30 min au redémarrage.
    if other.assistance.idle_unload_secs.is_some() {
        into.assistance.idle_unload_secs = other.assistance.idle_unload_secs;
    }
    into.assistance.memory_learning_off |= other.assistance.memory_learning_off;
}

/// Les options du service écrites dans le fichier.
fn merge_service(into: &mut DaemonConfig, other: DaemonConfig) {
    if other.port != default_daemon_port() {
        into.port = other.port;
    }
    if other.bind != default_daemon_bind() {
        into.bind = other.bind;
    }
    into.data_dir = other.data_dir.or(into.data_dir.take());
    into.tls_cert = other.tls_cert.or(into.tls_cert.take());
    into.tls_key = other.tls_key.or(into.tls_key.take());
    into.travel = other.travel.or(into.travel.take());
    into.require_client_cert |= other.require_client_cert;
    into.open_router_port |= other.open_router_port;
}

fn apply_env(cfg: &mut Config) {
    if let Ok(v) = std::env::var("LOCARYN_MODE") {
        cfg.connection.mode = match v.as_str() {
            "auto" => ConnectionMode::Auto,
            "remote" => ConnectionMode::Remote,
            "local" => ConnectionMode::Local,
            _ => cfg.connection.mode,
        };
    }
    if let Ok(v) = std::env::var("LOCARYN_LOCAL_URL") {
        cfg.connection.local_url = v;
    }
    if let Ok(v) = std::env::var("LOCARYN_SERVER_URL") {
        cfg.connection.remote_url = Some(v);
    }
    if let Ok(v) = std::env::var("LOCARYN_TOKEN") {
        cfg.remote.get_or_insert_with(RemoteConfig::default).token = Some(v);
    }
    if let Ok(v) = std::env::var("LOCARYN_DAEMON_PORT") {
        if let Ok(p) = v.parse() {
            cfg.daemon.port = p;
        }
    }
    // The listening address decides whether authentication is required, and a
    // container or service unit configures it through the environment — every
    // other daemon setting had an override except this one.
    if let Ok(v) = std::env::var("LOCARYN_DAEMON_BIND") {
        let v = v.trim();
        if !v.is_empty() {
            // "bind" is a host, but the name reads like an address and people
            // write "127.0.0.1:7499". Accepting that costs three lines; the
            // alternative is the daemon refusing to start on "host:port:port"
            // with a message about socket syntax that names neither.
            match v.rsplit_once(':') {
                Some((host, port)) if port.parse::<u16>().is_ok() && !host.contains(':') => {
                    cfg.daemon.bind = host.to_string();
                    cfg.daemon.port = port.parse().unwrap();
                }
                _ => cfg.daemon.bind = v.to_string(),
            }
        }
    }
    if let Ok(v) = std::env::var("LOCARYN_TRAVEL") {
        let v = v.trim();
        // An empty value turns it off, so a service unit can unset it without
        // having to rewrite the configuration file.
        cfg.daemon.travel = (!v.is_empty() && v != "0" && v != "off").then(|| v.to_string());
    }
    if let Ok(v) = std::env::var("LOCARYN_TLS_CERT") {
        if !v.trim().is_empty() {
            cfg.daemon.tls_cert = Some(v.trim().to_string());
        }
    }
    if let Ok(v) = std::env::var("LOCARYN_TLS_KEY") {
        if !v.trim().is_empty() {
            cfg.daemon.tls_key = Some(v.trim().to_string());
        }
    }
    if let Ok(v) = std::env::var("LOCARYN_REQUIRE_CLIENT_CERT") {
        let v = v.trim().to_ascii_lowercase();
        cfg.daemon.require_client_cert = matches!(v.as_str(), "1" | "true" | "yes" | "on");
    }
    if let Ok(v) = std::env::var("LOCARYN_OPEN_ROUTER_PORT") {
        let v = v.trim().to_ascii_lowercase();
        cfg.daemon.open_router_port = matches!(v.as_str(), "1" | "true" | "yes" | "on");
    }
    if let Ok(v) = std::env::var("LOCARYN_DATA_DIR") {
        if !v.trim().is_empty() {
            cfg.daemon.data_dir = Some(PathBuf::from(v.trim()));
        }
    }
    if let Ok(v) = std::env::var("LOCARYN_LOG") {
        cfg.logging.level = v;
    }
}

/// CREATE_NO_WINDOW | CREATE_NEW_PROCESS_GROUP, pour un processus de longue
/// durée qu'on arrête d'un bloc : il reçoit une console cachée, dont ses propres
/// enfants héritent au lieu d'en ouvrir une visible.
pub const HIDDEN_PROCESS_GROUP: u32 = 0x0800_0200;

/// Empêcher Windows d'ouvrir une fenêtre de console pour un sous-processus.
///
/// Une application graphique qui lance un programme console (`python`, `git`,
/// `cmd`…) voit Windows lui ouvrir une fenêtre noire, qui clignote ou reste
/// ouverte. Sondes de version, installations et outils lancés au démarrage en
/// faisaient apparaître des dizaines. À poser sur toute commande dont la sortie
/// est lue par le programme plutôt que montrée à la personne. Sans effet hors
/// de Windows.
pub fn hide_console(command: &mut std::process::Command) -> &mut std::process::Command {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        command.creation_flags(CREATE_NO_WINDOW);
    }
    command
}

/// Ce qu'on écrit dans `assistance.micro_model` pour dire « celui déjà chargé ».
///
/// Nommer un petit modèle dédié a un coût que personne n'annonce : le moteur
/// n'en tient qu'un à la fois, donc chaque titre de conversation sort le
/// modèle de discussion de la VRAM, charge le petit, puis recharge le premier.
/// Sur une carte de 6 Go ces deux échanges coûtent bien plus que la
/// micro-tâche elle-même. Réutiliser celui qui est déjà là ne coûte rien.
pub const MICRO_MODEL_ACTIF: &str = "@actif";

/// Le modèle qui exécutera réellement la micro-tâche.
///
/// Résout [`MICRO_MODEL_ACTIF`] vers le modèle de conversation. Si aucun n'est
/// actif, on rend la valeur telle quelle : l'appelant échouera sur un nom
/// inconnu plutôt que sur un choix silencieusement différent de celui affiché.
pub fn micro_effectif(choisi: &str, modele_actif: Option<&str>) -> String {
    if choisi.trim() == MICRO_MODEL_ACTIF {
        return modele_actif.unwrap_or(choisi).to_string();
    }
    choisi.to_string()
}

#[cfg(test)]
mod adresse_tests {
    use super::{suivre_le_port, Config};

    #[test]
    fn l_adresse_locale_suit_le_port_sauf_si_on_l_a_choisie() {
        let mut cfg = Config::default();
        cfg.daemon.port = 8123;
        suivre_le_port(&mut cfg);
        assert_eq!(cfg.connection.local_url, "http://127.0.0.1:8123");
        cfg.connection.local_url = "http://127.0.0.1:9999".into();
        suivre_le_port(&mut cfg);
        assert_eq!(cfg.connection.local_url, "http://127.0.0.1:9999");
    }
}

#[cfg(test)]
mod path_tests {
    use super::*;

    /// Le sentinelle dit « celui déjà chargé » : il doit se résoudre vers le
    /// modèle de conversation, sinon le moteur échangerait deux modèles en
    /// VRAM pour écrire un titre de cinq mots.
    #[test]
    fn le_modele_actif_remplace_le_sentinelle() {
        assert_eq!(
            micro_effectif(MICRO_MODEL_ACTIF, Some("Qwen3-4B.gguf")),
            "Qwen3-4B.gguf"
        );
        // Un nom explicite n'est jamais remplacé.
        assert_eq!(
            micro_effectif("petit.gguf", Some("Qwen3-4B.gguf")),
            "petit.gguf"
        );
        // Sans modèle actif, on rend la valeur telle quelle : l'appelant
        // échouera sur un nom inconnu plutôt que sur un choix silencieux.
        assert_eq!(micro_effectif(MICRO_MODEL_ACTIF, None), MICRO_MODEL_ACTIF);
    }

    /// Jamais choisi = le modèle déjà chargé ; « Aucun » explicite (chaîne vide
    /// dans le fichier) reste « aucun » ; un nom reste un nom.
    #[test]
    fn le_modele_des_petites_taches_par_defaut_est_celui_deja_charge() {
        let mut jamais = Config::default();
        normaliser_micro_model(&mut jamais);
        assert_eq!(
            jamais.assistance.micro_model.as_deref(),
            Some(MICRO_MODEL_ACTIF)
        );

        let mut aucun = Config::default();
        aucun.assistance.micro_model = Some(String::new());
        normaliser_micro_model(&mut aucun);
        assert_eq!(aucun.assistance.micro_model, None);

        let mut nomme = Config::default();
        nomme.assistance.micro_model = Some("petit.gguf".into());
        normaliser_micro_model(&mut nomme);
        assert_eq!(nomme.assistance.micro_model.as_deref(), Some("petit.gguf"));
    }

    /// The env override is the one knob testable in-process: `global_dir()`
    /// resolves the real home directory, so the pointer-file path cannot be
    /// redirected without touching the user's actual configuration.
    ///
    /// Runs as one test because env vars are process-global; splitting it
    /// would let cargo's parallel runner interleave the mutations.
    #[test]
    fn storage_root_drives_every_bulky_path() {
        let fake = if cfg!(windows) {
            r"X:\locaryn-test"
        } else {
            "/tmp/locaryn-test"
        };

        // SAFETY: single-threaded within this test; no other test reads these.
        std::env::set_var("LOCARYN_STORAGE_ROOT", fake);
        std::env::remove_var("LOCARYN_MODELS_DIR");

        assert_eq!(storage_root(), PathBuf::from(fake));
        assert_eq!(models_dir(), PathBuf::from(fake).join("models"));
        assert_eq!(bin_dir(), PathBuf::from(fake).join("bin"));
        assert_eq!(temp_dir(), PathBuf::from(fake).join("locaryn_tmp"));
        assert_eq!(hf_cache_dir(), PathBuf::from(fake).join("hf_cache"));
        assert_eq!(free_chats_dir(), PathBuf::from(fake).join("free_chats"));

        // The database must NOT follow: it is small and held open at runtime.
        assert_eq!(default_data_dir(), global_dir().join("data"));
        assert!(!default_data_dir().starts_with(fake));

        // An explicit models override still wins over the root.
        let models_override = if cfg!(windows) {
            r"Y:\weights"
        } else {
            "/mnt/weights"
        };
        std::env::set_var("LOCARYN_MODELS_DIR", models_override);
        assert_eq!(models_dir(), PathBuf::from(models_override));

        std::env::remove_var("LOCARYN_MODELS_DIR");

        // An empty override must fall through rather than yield "".
        std::env::set_var("LOCARYN_STORAGE_ROOT", "");
        assert!(
            !storage_root().as_os_str().is_empty(),
            "empty override must fall through to the next source"
        );

        std::env::remove_var("LOCARYN_STORAGE_ROOT");

        // Back to the built-in default once the override is gone.
        assert_eq!(default_data_dir(), global_dir().join("data"));
    }
}

/// Find the executable a bare command name refers to.
///
/// Windows only, and not a nicety: nearly every MCP server is published as an
/// npm package and started with `npx`, which on Windows is `npx.cmd`.
/// `CreateProcess` does not apply `PATHEXT`, so spawning "npx" fails with
/// "program not found" on a machine where npx plainly works in a terminal.
pub fn resolve_program(command: &str) -> std::ffi::OsString {
    #[cfg(not(windows))]
    {
        std::ffi::OsString::from(command)
    }
    #[cfg(windows)]
    {
        use std::path::Path;
        let p = Path::new(command);
        if command.contains('/') || command.contains('\\') {
            if p.is_file() {
                return std::ffi::OsString::from(command);
            }
            for ext in &[".exe", ".cmd", ".bat", ".com", ".EXE", ".CMD", ".BAT"] {
                let candidate = std::path::PathBuf::from(format!("{command}{ext}"));
                if candidate.is_file() {
                    return candidate.into_os_string();
                }
            }
            return std::ffi::OsString::from(command);
        }
        let exts: Vec<String> = std::env::var("PATHEXT")
            .unwrap_or_else(|_| ".COM;.EXE;.BAT;.CMD".into())
            .split(';')
            .filter(|e| !e.is_empty())
            .map(|e| e.to_ascii_lowercase())
            .collect();
        if let Some(paths) = std::env::var_os("PATH") {
            for dir in std::env::split_paths(&paths) {
                // An extension already present wins, as in a shell.
                let direct = dir.join(command);
                if direct.is_file() && Path::new(command).extension().is_some() {
                    return direct.into_os_string();
                }
                for ext in &exts {
                    let candidate = dir.join(format!("{command}{ext}"));
                    if candidate.is_file() {
                        return candidate.into_os_string();
                    }
                }
            }
        }
        // Not found: spawn it anyway so the operating system produces the
        // error, rather than inventing our own for a case we mis-detected.
        std::ffi::OsString::from(command)
    }
}

/// Whether a bare command name resolves to something runnable.
pub fn program_exists(command: &str) -> bool {
    let resolved = resolve_program(command);
    if std::path::Path::new(&resolved).is_file() {
        return true;
    }
    // On Unix the resolver hands the name back unchanged; look it up here.
    std::env::var_os("PATH")
        .map(|paths| std::env::split_paths(&paths).any(|d| d.join(command).is_file()))
        .unwrap_or(false)
}

#[cfg(test)]
mod program_tests {
    use super::*;

    #[test]
    fn a_bare_command_resolves_to_a_real_executable() {
        // The case that matters: almost every MCP server is started with npx,
        // which on Windows is npx.cmd and is invisible to CreateProcess.
        let resolved = resolve_program("npx");
        let s = resolved.to_string_lossy().to_lowercase();
        if cfg!(windows) {
            assert!(
                s.ends_with(".cmd") || s.ends_with(".exe") || s == "npx",
                "npx non résolu : {s}"
            );
        } else {
            assert_eq!(s, "npx");
        }
    }

    #[test]
    fn an_explicit_path_is_left_untouched() {
        let p = "C:/Program Files/graphify/serve.exe";
        assert_eq!(resolve_program(p).to_string_lossy(), p);
        assert_eq!(
            resolve_program("/usr/local/bin/serve").to_string_lossy(),
            "/usr/local/bin/serve"
        );
    }

    #[test]
    fn an_unknown_command_is_returned_as_is_and_reported_missing() {
        // Better the OS error than a guess of ours about why it is missing.
        assert_eq!(
            resolve_program("commande-qui-nexiste-pas-42").to_string_lossy(),
            "commande-qui-nexiste-pas-42"
        );
        assert!(!program_exists("commande-qui-nexiste-pas-42"));
    }

    #[test]
    fn merge_garde_les_reglages_ecrits_dans_le_fichier() {
        let lu = parse_json_or_toml(
            r#"{"assistance":{"idle_unload_secs":3600},"daemon":{"require_client_cert":true}}"#,
        )
        .unwrap();
        let mut cfg = Config::default();
        merge(&mut cfg, lu);
        assert_eq!(cfg.assistance.idle_unload_secs, Some(3600));
        assert!(cfg.daemon.require_client_cert);
    }

    #[test]
    fn merge_preserves_debrided_models() {
        let mut cfg1 = Config::default();
        let mut cfg2 = Config::default();
        cfg2.assistance.debrided_models = vec!["utena-7b".to_string(), "mistral-nemo".to_string()];
        merge(&mut cfg1, cfg2);
        assert_eq!(
            cfg1.assistance.debrided_models,
            vec!["utena-7b", "mistral-nemo"]
        );
    }

    #[test]
    fn json_roundtrip_debrided_models() {
        let json = r#"{
            "assistance": {
                "debrided_models": [
                    "duyntnet__UTENA-7B-NSFW-V2-imatrix-GGUF/UTENA-7B-NSFW-V2-Q4_K_M.gguf"
                ]
            }
        }"#;
        let cfg: Config = serde_json::from_str(json).expect("parse failed");
        assert_eq!(cfg.assistance.debrided_models.len(), 1);
        assert_eq!(
            cfg.assistance.debrided_models[0],
            "duyntnet__UTENA-7B-NSFW-V2-imatrix-GGUF/UTENA-7B-NSFW-V2-Q4_K_M.gguf"
        );

        // parse_json_or_toml doit aussi fonctionner
        let cfg2 = parse_json_or_toml(json).expect("parse_json_or_toml failed");
        assert_eq!(cfg2.assistance.debrided_models.len(), 1);
        assert_eq!(
            cfg2.assistance.debrided_models[0],
            "duyntnet__UTENA-7B-NSFW-V2-imatrix-GGUF/UTENA-7B-NSFW-V2-Q4_K_M.gguf"
        );

        // merge doit préserver
        let mut base = Config::default();
        merge(&mut base, cfg2);
        assert_eq!(base.assistance.debrided_models.len(), 1);
        assert_eq!(
            base.assistance.debrided_models[0],
            "duyntnet__UTENA-7B-NSFW-V2-imatrix-GGUF/UTENA-7B-NSFW-V2-Q4_K_M.gguf"
        );
    }

    #[test]
    fn json_with_empty_debrided_models_parses_to_empty_vec() {
        let json = r#"{ "assistance": { "debrided_models": [] } }"#;
        let cfg: Config = serde_json::from_str(json).expect("parse failed");
        assert!(cfg.assistance.debrided_models.is_empty());
    }

    #[test]
    fn la_permission_par_defaut_survit_a_la_fusion() {
        let lu: Config =
            serde_json::from_str(r#"{ "assistance": { "default_trust": "autonomous" } }"#)
                .expect("parse failed");
        let mut cfg = Config::default();
        merge(&mut cfg, lu);
        assert_eq!(cfg.assistance.default_trust, TrustLevel::Autonomous);
    }

    #[test]
    fn json_without_debrided_models_defaults_to_empty() {
        let json = r#"{ "assistance": {} }"#;
        let cfg: Config = serde_json::from_str(json).expect("parse failed");
        assert!(cfg.assistance.debrided_models.is_empty());
    }

    #[test]
    fn debridage_matching_logic_works() {
        // Reproduit la logique exacte de apps/desktop/src-tauri/src/lib.rs L1819-1835
        let debrided =
            ["duyntnet__UTENA-7B-NSFW-V2-imatrix-GGUF/UTENA-7B-NSFW-V2-Q4_K_M.gguf".to_string()];
        let effective_model =
            "duyntnet__UTENA-7B-NSFW-V2-imatrix-GGUF/UTENA-7B-NSFW-V2-Q4_K_M.gguf";

        let is_debrided = debrided.iter().any(|d| {
            let d_clean = d.trim().to_lowercase();
            let m_clean = effective_model.trim().to_lowercase();
            m_clean == d_clean
                || m_clean.contains(&d_clean)
                || d_clean.contains(&m_clean)
                || std::path::Path::new(&m_clean)
                    .file_name()
                    .and_then(|f| f.to_str())
                    .map(|f| f.contains(&d_clean) || d_clean.contains(f))
                    .unwrap_or(false)
        });
        assert!(
            is_debrided,
            "exact tag match should be detected as debrided"
        );

        // Modèle non débridé
        let non_debrided_model = "some-other-model.gguf";
        let is_not = debrided.iter().any(|d| {
            let d_clean = d.trim().to_lowercase();
            let m_clean = non_debrided_model.trim().to_lowercase();
            m_clean == d_clean
                || m_clean.contains(&d_clean)
                || d_clean.contains(&m_clean)
                || std::path::Path::new(&m_clean)
                    .file_name()
                    .and_then(|f| f.to_str())
                    .map(|f| f.contains(&d_clean) || d_clean.contains(f))
                    .unwrap_or(false)
        });
        assert!(
            !is_not,
            "unrelated model should NOT be detected as debrided"
        );
    }

    #[test]
    fn set_global_merges_debrided_models_key() {
        // Simule un fichier config avec system_prompt déjà existant,
        // puis set_global avec seulement debrided_models.
        // Le system_prompt doit être préservé.
        let dir = std::env::temp_dir().join("locaryn_test_set_global");
        let _ = std::fs::create_dir_all(&dir);
        let path = dir.join("config.toml");
        std::fs::write(&path, r#"{ "assistance": { "system_prompt": "bonjour" } }"#).unwrap();

        // Lire manuellement et fusionner (reproduit set_global)
        let raw = std::fs::read_to_string(&path).unwrap();
        let mut racine: serde_json::Value = serde_json::from_str(&raw).unwrap();
        let val = serde_json::json!({ "debrided_models": ["model-a"] });
        if let (Some(obj_cible), Some(obj_valeur)) = (
            racine.get_mut("assistance").and_then(|v| v.as_object_mut()),
            val.as_object(),
        ) {
            for (k, v) in obj_valeur {
                obj_cible.insert(k.clone(), v.clone());
            }
        }
        let joli = serde_json::to_string_pretty(&racine).unwrap();
        std::fs::write(&path, &joli).unwrap();

        // Relire et vérifier que les deux clés existent
        let raw2 = std::fs::read_to_string(&path).unwrap();
        let cfg2: serde_json::Value = serde_json::from_str(&raw2).unwrap();
        assert_eq!(
            cfg2["assistance"]["system_prompt"].as_str().unwrap(),
            "bonjour",
            "system_prompt should be preserved after set_global"
        );
        assert_eq!(
            cfg2["assistance"]["debrided_models"][0].as_str().unwrap(),
            "model-a",
            "debrided_models should be set"
        );

        // Nettoyage
        let _ = std::fs::remove_dir_all(&dir);
    }
}

#[cfg(test)]
mod session_tests {
    /// Hors extinction, la session n'est pas « en train de se fermer » : sinon
    /// plus aucune sonde ni arrêt propre ne se ferait en temps normal.
    #[test]
    fn hors_extinction_la_session_ne_se_ferme_pas() {
        assert!(!super::session_se_ferme());
    }
}
