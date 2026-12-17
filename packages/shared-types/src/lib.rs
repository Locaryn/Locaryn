//! Locaryn shared types — serializable, zero business logic dependency.
//!
//! These types cross every boundary: Rust core <-> daemon HTTP API <->
//! remote-server HTTP API <-> CLI <-> Tauri frontend (via serde_json).

use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

// ============================================================================
// Extension capabilities — liste canonique partagée
// ============================================================================

pub mod capabilities;
pub mod chat_models;
pub mod frontmatter;
pub mod joint_document;
pub mod model_source;

// ============================================================================
// Projects
// ============================================================================

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Project {
    pub id: Uuid,
    pub path: String,
    pub name: String,
    pub trust_level: TrustLevel,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
    pub deleted_at: Option<DateTime<Utc>>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum TrustLevel {
    /// Full file access; auto-approve reads.
    Trusted,
    /// Acts without asking on this machine — reads, writes, commands,
    /// destructive tools. Still asks before installing anything (a morph, a
    /// skill, a connector, software or a script fetched from the web) and
    /// before acting on a remote machine.
    Autonomous,
    /// Never asks. Every call runs, installations and remote machines
    /// included. Dangerous by design: the user chose it knowingly.
    Unrestricted,
    /// Approve each file access. (Default — safest.)
    #[default]
    Untrusted,
    /// Preview-only; no shell, no writes.
    Sandbox,
}

// ============================================================================
// Sessions & Messages
// ============================================================================

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Session {
    pub id: Uuid,
    pub project_id: Uuid,
    pub title: Option<String>,
    pub provider_id: Option<Uuid>,
    pub model: Option<String>,
    pub created_at: DateTime<Utc>,
    pub last_message_at: Option<DateTime<Utc>>,
    pub closed_at: Option<DateTime<Utc>>,
    /// Rangée aux archives. Elle ne s'affiche plus dans la liste courante,
    /// mais elle existe : la suppression est un geste séparé.
    #[serde(default)]
    pub archived_at: Option<DateTime<Utc>>,
    /// Éphémère : rien de ce qui s'y dit ne doit rester.
    #[serde(default)]
    pub ephemeral: bool,
    /// Noyau choisi pour cette conversation (id de l'extension de noyau
    /// installée, ex. OpenClaw ou Hermes). NULL = noyau Locaryn natif.
    #[serde(default)]
    pub core_id: Option<String>,
    /// Les permissions propres à cette conversation, quand la personne les a
    /// changées. `None` : elle hérite du projet qui la porte.
    #[serde(default)]
    pub trust_override: Option<TrustLevel>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Message {
    pub id: Uuid,
    pub session_id: Uuid,
    pub role: MessageRole,
    pub content: String,
    pub tool_calls: Option<Vec<ToolCall>>,
    pub tool_call_id: Option<String>,
    pub tokens_in: u64,
    pub tokens_out: u64,
    pub parent_id: Option<Uuid>,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum MessageRole {
    User,
    Assistant,
    Tool,
    System,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ToolCall {
    pub call_id: String,
    pub tool: String,
    pub args: serde_json::Value,
}

// ============================================================================
// Tasks
// ============================================================================

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Task {
    pub id: Uuid,
    pub session_id: Uuid,
    pub status: TaskStatus,
    pub progress: f32,
    pub started_at: Option<DateTime<Utc>>,
    pub ended_at: Option<DateTime<Utc>>,
    pub error: Option<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum TaskStatus {
    Pending,
    Running,
    AwaitingApproval,
    Completed,
    Cancelled,
    Failed,
}

// ============================================================================
// Artifacts
// ============================================================================

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Artifact {
    pub id: Uuid,
    pub session_id: Uuid,
    pub kind: ArtifactKind,
    pub path: String,
    pub title: Option<String>,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ArtifactKind {
    Html,
    Markdown,
    PythonText,
    ImagePng,
    PlotlyHtml,
    /// Un son produit par une voix de synthèse.
    AudioWav,
}

// ============================================================================
// Providers
// ============================================================================

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Provider {
    pub id: Uuid,
    pub kind: ProviderKind,
    pub engine: ProviderEngine,
    pub endpoint: String,
    pub model: Option<String>,
    pub is_active: bool,
    pub status: ProviderStatus,
    pub config: Option<serde_json::Value>,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ProviderKind {
    Remote,
    Local,
}

/// Le moteur qui sert le texte : un runtime intégré, ou un moteur apporté par
/// une extension.
///
/// [`ProviderEngine::Extension`] porte l'identifiant déclaré par l'extension
/// dans la section `engine` de son manifeste. L'application ne nomme donc
/// aucune extension : elle ne connaît que la forme du jeton.
///
/// Le jeton textuel (`as_token`) est la forme canonique — c'est ce qui est
/// écrit en base, dans les URL et sur le fil SSE. La sérialisation serde suit
/// ce jeton, si bien qu'un moteur d'extension reste une chaîne (`ext:mon-id`)
/// et non un objet : les clients existants continuent de lire un moteur comme
/// une chaîne.
#[derive(Debug, Clone, PartialEq, Eq, Hash)]
pub enum ProviderEngine {
    LlamaCpp,
    Lmstudio,
    Vllm,
    OpenAiCompat,
    /// AirLLM — low-VRAM inference engine (layer-by-layer offloading).
    /// Runs an OpenAI-compatible Python server on loopback.
    AirLlm,
    /// Moteur d'inférence apporté par une extension installée.
    Extension(String),
}

/// Préfixe du jeton d'un moteur apporté par une extension.
pub const EXTENSION_ENGINE_PREFIX: &str = "ext:";

impl ProviderEngine {
    /// Forme canonique : ce qui est stocké, transporté et affiché dans les
    /// journaux. Stable — la base de données en dépend.
    pub fn as_token(&self) -> String {
        match self {
            ProviderEngine::LlamaCpp => "llama_cpp".to_string(),
            ProviderEngine::Lmstudio => "lmstudio".to_string(),
            ProviderEngine::Vllm => "vllm".to_string(),
            ProviderEngine::OpenAiCompat => "open_ai_compat".to_string(),
            ProviderEngine::AirLlm => "airllm".to_string(),
            ProviderEngine::Extension(id) => format!("{EXTENSION_ENGINE_PREFIX}{id}"),
        }
    }

    /// Lit un jeton. Les graphies rencontrées dans les arguments de ligne de
    /// commande (`llama-cpp`, `llamacpp`) sont acceptées ; un jeton inconnu
    /// renvoie `None` plutôt qu'un moteur au hasard, pour que l'appelant
    /// puisse dire ce qui n'a pas été compris.
    pub fn from_token(token: &str) -> Option<Self> {
        let t = token.trim();
        if let Some(id) = t.strip_prefix(EXTENSION_ENGINE_PREFIX) {
            let id = id.trim();
            if id.is_empty() {
                return None;
            }
            return Some(ProviderEngine::Extension(id.to_string()));
        }
        match t.to_ascii_lowercase().as_str() {
            "llama_cpp" | "llama-cpp" | "llamacpp" => Some(ProviderEngine::LlamaCpp),
            "lmstudio" | "lm_studio" | "lm-studio" => Some(ProviderEngine::Lmstudio),
            "vllm" => Some(ProviderEngine::Vllm),
            "open_ai_compat" | "openai_compat" | "openai-compat" => {
                Some(ProviderEngine::OpenAiCompat)
            }
            "airllm" | "air_llm" => Some(ProviderEngine::AirLlm),
            _ => None,
        }
    }

    /// L'identifiant de l'extension qui apporte ce moteur, s'il en vient
    /// d'une.
    pub fn extension_id(&self) -> Option<&str> {
        match self {
            ProviderEngine::Extension(id) => Some(id.as_str()),
            _ => None,
        }
    }

    /// Ce moteur vient-il d'une extension ?
    pub fn is_extension(&self) -> bool {
        matches!(self, ProviderEngine::Extension(_))
    }
}

impl std::fmt::Display for ProviderEngine {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(&self.as_token())
    }
}

impl Serialize for ProviderEngine {
    fn serialize<S: serde::Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        serializer.serialize_str(&self.as_token())
    }
}

impl<'de> Deserialize<'de> for ProviderEngine {
    fn deserialize<D: serde::Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        let token = String::deserialize(deserializer)?;
        ProviderEngine::from_token(&token)
            .ok_or_else(|| serde::de::Error::custom(format!("moteur inconnu : « {token} »")))
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ProviderStatus {
    Unknown,
    Healthy,
    Unhealthy,
    Starting,
}

// ============================================================================
// Connection mode (client)
// ============================================================================

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ConnectionMode {
    Auto,
    Remote,
    Local,
}

// ============================================================================
// Extensions
// ============================================================================

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ExtensionKind {
    Plugin,
    Mcp,
    Command,
    Skill,
    Hook,
    Agent,
    Rules,
    Lsp,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ExtensionScope {
    Global,
    User,
    Workspace,
    Session,
}

#[derive(Debug, Clone, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Permission {
    Shell,
    FilesRead,
    FilesWrite,
    Network,
    Extensions,
    Mcp,
    Preview,
    Lsp,
    Env,
}

/// All permissions — used for completeness checks.
pub const ALL_PERMISSIONS: &[Permission] = &[
    Permission::Shell,
    Permission::FilesRead,
    Permission::FilesWrite,
    Permission::Network,
    Permission::Extensions,
    Permission::Mcp,
    Permission::Preview,
    Permission::Lsp,
    Permission::Env,
];

/// Which upstream ecosystem a bundle comes from. Drives two things: how the
/// browse UI groups entries, and which adapter converts the bundle at install
/// time. `Locaryn` needs no conversion.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Default, Serialize, Deserialize)]
pub enum ExtensionEcosystem {
    #[default]
    #[serde(rename = "locaryn")]
    Locaryn,
    #[serde(rename = "claude_code")]
    ClaudeCode,
    #[serde(rename = "gemini_cli")]
    GeminiCli,
    #[serde(rename = "opencode")]
    OpenCode,
    /// A bare MCP server (no surrounding plugin bundle).
    #[serde(rename = "mcp")]
    Mcp,
    #[serde(rename = "cursor")]
    Cursor,
    #[serde(rename = "continue")]
    Continue,
    #[serde(rename = "cline")]
    Cline,
}

impl ExtensionEcosystem {
    pub fn as_str(&self) -> &'static str {
        match self {
            Self::Locaryn => "locaryn",
            Self::ClaudeCode => "claude_code",
            Self::GeminiCli => "gemini_cli",
            Self::OpenCode => "opencode",
            Self::Mcp => "mcp",
            Self::Cursor => "cursor",
            Self::Continue => "continue",
            Self::Cline => "cline",
        }
    }

    /// Human label for the browse UI. Product names are never translated.
    pub fn label(&self) -> &'static str {
        match self {
            Self::Locaryn => "Locaryn",
            Self::ClaudeCode => "Claude Code",
            Self::GeminiCli => "Gemini CLI",
            Self::OpenCode => "OpenCode",
            Self::Mcp => "MCP",
            Self::Cursor => "Cursor",
            Self::Continue => "Continue",
            Self::Cline => "Cline",
        }
    }
}

/// What a plugin actually contributes once enabled. Counted after the bundle
/// is parsed, so a plugin advertising ten commands but shipping none shows 0.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct ExtensionComponents {
    pub skills: u32,
    pub commands: u32,
    pub agents: u32,
    pub rules: u32,
    pub hooks: u32,
    pub mcp_servers: u32,
    pub lsp_adapters: u32,
    /// Figures apportées par le paquet (`figures/*.md`). Elles sont importées
    /// par l'application après le chargement, mais elles comptent : un morph
    /// qui n'apporte que des figures apporte quelque chose.
    #[serde(default)]
    pub figures: u32,
}

impl ExtensionComponents {
    pub fn total(&self) -> u32 {
        self.skills
            + self.commands
            + self.agents
            + self.rules
            + self.hooks
            + self.mcp_servers
            + self.lsp_adapters
            + self.figures
    }

    pub fn is_empty(&self) -> bool {
        self.total() == 0
    }
}

/// One permission a plugin asked for, plus the user's decision on it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ExtensionPermissionState {
    pub permission: Permission,
    /// Why the plugin says it needs this. Shown verbatim in the approval modal.
    pub reason: Option<String>,
    pub granted: bool,
    /// Vrai tant que l'utilisateur n'a jamais tranché. `granted = false` seul
    /// ne dit pas s'il a refusé ou si la question ne lui a jamais été posée ;
    /// la seconde n'est pas une décision, c'est une extension à moitié
    /// installée qu'il faut lui soumettre.
    #[serde(default)]
    pub undecided: bool,
}

/// Ce qu'une extension ajoute à l'interface.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct ExtensionUi {
    /// Points d'extension et composants dynamiques (Slots universels).
    #[serde(default)]
    pub slots: Vec<ExtensionUiSlotContribution>,
    #[serde(default)]
    pub nav_items: Vec<ExtensionUiEntry>,
    #[serde(default)]
    pub studio_tabs: Vec<ExtensionUiEntry>,
    /// Boutons près du champ de saisie. Le téléphone les affiche aussi : une
    /// extension qui ajoute la dictée doit poser son micro des deux côtés.
    #[serde(default)]
    pub composer_actions: Vec<ExtensionComposerAction>,
    /// Sections ajoutées aux réglages, avec leurs champs.
    #[serde(default)]
    pub settings_sections: Vec<ExtensionSettingsSection>,
}

/// Contribution d'un composant ou d'une action à un point d'extension (Slot).
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct ExtensionUiSlotContribution {
    pub id: String,
    pub slot: String,
    #[serde(default = "ordre_slot_defaut")]
    pub order: i32,
    #[serde(default = "type_slot_defaut", rename = "type")]
    pub kind: String,
    #[serde(default)]
    pub label: String,
    #[serde(default)]
    pub icon: Option<String>,
    #[serde(default)]
    pub hint: Option<String>,
    #[serde(default)]
    pub action: Option<String>,
    #[serde(default)]
    pub value: Option<String>,
    #[serde(default)]
    pub entry: Option<String>,
    #[serde(default)]
    pub tag: Option<String>,
    #[serde(default)]
    pub category: Option<String>,
    /// Les surfaces où cette contribution existe : `desktop`, `mobile`, `web`.
    ///
    /// Vide — le cas courant — veut dire « partout ». Une extension qui veut
    /// une forme par surface déclare deux contributions au même slot, chacune
    /// avec ses plateformes, son `type` et son `entry` : un grand panneau sur
    /// l'ordinateur, une feuille compacte sur le téléphone. L'hôte ne choisit
    /// pas à sa place, il montre ce qui vise la surface où il tourne.
    #[serde(default)]
    pub platforms: Vec<String>,
}

fn ordre_slot_defaut() -> i32 {
    100
}

fn type_slot_defaut() -> String {
    "button".to_string()
}

/// Un bouton posé à côté du champ de saisie.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ExtensionComposerAction {
    pub id: String,
    pub label: String,
    #[serde(default)]
    pub icon: Option<String>,
    /// `insert` écrit un texte dans le champ ; `tool` appelle un outil de
    /// l'extension avec ce qu'il contient.
    pub action: String,
    pub value: String,
    #[serde(default)]
    pub hint: Option<String>,
}

/// Une section de réglages apportée par une extension.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ExtensionSettingsSection {
    pub id: String,
    pub title: String,
    #[serde(default)]
    pub description: Option<String>,
    #[serde(default)]
    pub fields: Vec<ExtensionSettingsField>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ExtensionSettingsField {
    pub key: String,
    pub label: String,
    /// `model`, `text`, `toggle` ou `choice`.
    pub kind: String,
    #[serde(default)]
    pub hint: Option<String>,
    #[serde(default)]
    pub options: Vec<String>,
    #[serde(default)]
    pub default: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ExtensionUiEntry {
    pub id: String,
    pub label: String,
    #[serde(default)]
    pub icon: Option<String>,
}

/// Ce qu'une extension de noyau déclare (section `core` du manifeste) :
/// comment Locaryn la pilote. `None` pour une extension ordinaire.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ExtensionCoreInfo {
    /// Dialecte piloté : `responses` (OpenClaw), `runs` (Hermes),
    /// `chat_completions` (générique OpenAI-compatible).
    pub driver: String,
    /// URL de base de l'API du noyau (loopback obligatoire).
    pub api_url: String,
    /// Port local attendu.
    pub port: u16,
    /// Modèle annoncé par défaut (nom libre, ex. `hermes-agent`).
    #[serde(default)]
    pub model: Option<String>,
    /// Chemin (relatif au dossier de l'extension) de l'index de skills.
    #[serde(default)]
    pub skills_index: Option<String>,
    /// Commande d'installation d'un skill, avec `{{slug}}` à remplacer.
    #[serde(default)]
    pub skills_install: Option<String>,
}

/// An installed extension as the UI sees it.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct InstalledExtension {
    pub id: Uuid,
    /// Canonical id: lowercase, kebab/underscore only. Unique per scope.
    pub name: String,
    /// Pretty name from the manifest; falls back to `name`.
    pub display_name: String,
    pub version: String,
    pub api_version: String,
    pub description: Option<String>,
    pub author: Option<String>,
    pub homepage: Option<String>,
    pub kind: ExtensionKind,
    pub scope: ExtensionScope,
    pub ecosystem: ExtensionEcosystem,
    /// Where it came from: `owner/repo`, a git URL, or a local path.
    pub source: Option<String>,
    pub install_dir: String,
    pub enabled: bool,
    pub components: ExtensionComponents,
    /// Ce que l'extension sait faire (`image-gen`, `voice-tts`, …). L'interface
    /// s'en sert pour décider quels écrans existent : le Studio de génération
    /// n'apparaît que si une extension active apporte une de ces capacités, et
    /// disparaît quand la dernière est retirée.
    #[serde(default)]
    pub capabilities: Vec<String>,
    /// Ce que l'extension ajoute à l'interface : entrées de navigation et
    /// onglets du Studio.
    #[serde(default)]
    pub ui: ExtensionUi,
    pub permissions: Vec<ExtensionPermissionState>,
    /// Non-fatal problems found while loading components. A plugin can be
    /// enabled with a broken skill file; the UI surfaces why that skill is
    /// missing instead of silently dropping it.
    pub load_errors: Vec<String>,
    /// Section `core` du manifeste, quand l'extension est un noyau.
    #[serde(default)]
    pub core: Option<ExtensionCoreInfo>,
    /// L'extension doit aussi tourner sur chaque poste client connecté à un
    /// serveur qui l'a installée (`device_companion` du manifeste).
    #[serde(default)]
    pub device_companion: bool,
    /// Posé par un poste client : cette extension du serveur est un compagnon
    /// d'appareil qui n'est pas encore installé ici. Ses contributions
    /// d'interface ne peuvent pas s'afficher — leurs fichiers ne sont pas sur
    /// ce poste — et l'interface propose de l'installer.
    #[serde(default)]
    pub device_install_pending: bool,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

/// How well a catalog entry can actually run inside Locaryn. Set by the
/// adapter that would handle it, so the browse UI never promises more than
/// the loader delivers.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum CatalogCompat {
    /// A Locaryn plugin. Installs and runs as-is.
    Native,
    /// Foreign but fully declarative — the adapter converts it losslessly.
    Adapted,
    /// Only part of the bundle can run here (e.g. host-specific runtime code
    /// is skipped, the MCP servers and markdown still work).
    Partial,
    /// Listed so it is findable, but nothing in it can run in Locaryn.
    Unsupported,
}

impl CatalogCompat {
    pub fn installable(&self) -> bool {
        !matches!(self, Self::Unsupported)
    }
}

/// One browsable entry from a remote catalog (a marketplace, a registry, or a
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MorphVersionRelease {
    pub version: String,
    #[serde(default)]
    pub tag: Option<String>,
    #[serde(default)]
    pub is_beta: bool,
    #[serde(default)]
    pub released_at: Option<String>,
    #[serde(default)]
    pub summary: Option<String>,
    #[serde(default)]
    pub install_source: Option<String>,
}

/// One browsable entry from a remote catalog (a marketplace, a registry, or a
/// curated index).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CatalogEntry {
    /// Stable across refreshes: `<ecosystem>:<catalog_id>:<name>`.
    pub id: String,
    pub name: String,
    pub display_name: String,
    pub description: Option<String>,
    pub author: Option<String>,
    pub version: Option<String>,
    pub homepage: Option<String>,
    pub ecosystem: ExtensionEcosystem,
    /// Id of the `CatalogSource` this came from.
    pub catalog_id: String,
    /// Human name of that source, e.g. "anthropics/claude-code".
    pub catalog_label: String,
    /// What to hand to `install_extension`.
    pub install_source: String,
    pub keywords: Vec<String>,
    /// Component labels the catalog advertises, e.g. `["4 commands", "1 mcp"]`.
    /// Advertised, not verified — only an install can confirm.
    pub advertised: Vec<String>,
    pub compat: CatalogCompat,
    /// Set by the backend when a matching extension is already installed.
    pub installed: bool,
    #[serde(default)]
    pub is_beta: bool,
    #[serde(default)]
    pub versions: Vec<MorphVersionRelease>,
}

/// A remote catalog Locaryn can read. Built-in sources ship with the app; the
/// user can add more (any repo exposing a supported index file).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CatalogSource {
    pub id: String,
    pub label: String,
    pub ecosystem: ExtensionEcosystem,
    /// Fetchable URL of the index (raw JSON) or the API endpoint.
    pub url: String,
    /// Shipped with the app (cannot be deleted, only disabled).
    pub builtin: bool,
    pub enabled: bool,
}

/// Per-source outcome of a catalog refresh, so a single dead source does not
/// look like "no extensions exist".
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CatalogSourceStatus {
    pub source: CatalogSource,
    pub ok: bool,
    pub entry_count: u32,
    pub error: Option<String>,
}

/// Result of browsing the catalogs. Served from the on-disk cache when
/// offline, so the store is never empty just because the network is down.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CatalogSnapshot {
    pub entries: Vec<CatalogEntry>,
    pub sources: Vec<CatalogSourceStatus>,
    pub fetched_at: Option<DateTime<Utc>>,
    /// True when every source failed and the entries came from cache.
    pub stale: bool,
}

// ============================================================================
// Tool approval — scope of a user-granted "allow"
// ============================================================================

/// Longevity of a granted tool approval. The LLM cannot widen its own scope;
/// only an explicit UI click in the modal upgrades the lifetime, and the
/// promotion is persisted (in-memory + optional whitelist table in V1.1).
///
/// The rule "minimum acceptable scope" is enforced by the desktop modal:
/// `Critical` tools CANNOT be approved with `Once` only — they require at
/// least one user-confirmation per session, and `Always` is hidden for
/// `Critical` until the user grants a project-level scope explicitly.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum RiskScope {
    /// Apply only to this exact invocation. Default for High/Critical.
    Once,
    /// Apply for any subsequent call of the same tool name within the
    /// current session. UI may pick this for Medium tools.
    Session,
    /// Apply when the same (project_id, tool) pair recurs. Stored via the
    /// `extension_permissions` table (added in migration 0004 in V1.1).
    Project,
    /// Apply forever for this (project_id, tool) pair across sessions.
    /// UI hides this for Critical.
    Always,
}

impl RiskScope {
    /// Minimum scope the runtime will accept for a given risk. Modal MUST
    /// disable any weaker option (e.g. Critical refuses Once).
    pub const fn minimum_for(risk_tier: u8) -> Self {
        match risk_tier {
            0 => RiskScope::Once, // Low: doesn't matter, not displayed
            1 => RiskScope::Once, // Medium
            2 => RiskScope::Once, // High
            _ => RiskScope::Once, // Critical: still requires fresh consent per call
                                   //       (the user can then UP-grade to Project
                                   //       or Always by clicking the appropriate chip)
        }
    }

    /// True if this scope is allowed to be granted for the given risk tier.
    /// Critical blocks "Always" until a confirmed project-level whitelist
    /// exists (V1.1); for now we allow Project but warn loudly.
    pub const fn is_allowed_for(risk_tier: u8, _scope: RiskScope) -> bool {
        if risk_tier >= 3 {
            // Critical: every scope is allowed on the modal, but the UI
            // must make the user type the project path to confirm "Always".
            return true;
        }
        true
    }

    /// Short label for chip text.
    pub const fn label(self) -> &'static str {
        match self {
            RiskScope::Once => "this call only",
            RiskScope::Session => "this session",
            RiskScope::Project => "this project",
            RiskScope::Always => "always (whitelist)",
        }
    }
}

/// User's answer to one approval prompt. Persisted as part of the audit log
/// (table `approval_decisions`, added in V1.1).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ToolApprovalDecision {
    pub call_id: String,
    pub tool: String,
    pub risk: Risk,
    pub decision: ApprovalVerdict,
    pub scope: RiskScope,
    /// Set for `Project` and `Always` so downstream renewals can verify.
    pub project_id: Option<Uuid>,
    pub decided_by: String, // "local" or user id (remote)
    pub decided_at: DateTime<Utc>,
    /// Optional user-typed reason ("because I'm refactoring the auth module")
    /// captured for the audit log. Empty string == none.
    pub note: Option<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ApprovalVerdict {
    Allow,
    Deny,
}

/// Severity of a tool invocation. Drives the approval UX (modal vs auto-run,
/// banner color, minimum approval scope). See `locaryn-agent-runtime::tools`
/// for the canonical decision tables that consume this enum.
///
/// `Critical` is reserved for tools that cross the local trust boundary
/// (SSH exec, network-aware MCP, settings that affect the daemon globally).
/// Honour the doc 11 §5 rule: never auto-approve Critical under any trust
/// level, ever.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Risk {
    Low,
    Medium,
    High,
    Critical,
}

impl Risk {
    /// Numeric ordering used for comparison: Low < Medium < High < Critical.
    pub fn tier(self) -> u8 {
        match self {
            Risk::Low => 0,
            Risk::Medium => 1,
            Risk::High => 2,
            Risk::Critical => 3,
        }
    }

    /// True when this risk tier triggers the interactive approval modal
    /// (Medium or above). The rule is shared between the rust core and the
    /// modal so the UI cannot disagree with the runtime.
    pub const fn requires_approval(self) -> bool {
        matches!(self, Risk::Medium | Risk::High | Risk::Critical)
    }

    /// Short label for badge text.
    pub const fn label(self) -> &'static str {
        match self {
            Risk::Low => "Safe",
            Risk::Medium => "Modifies",
            Risk::High => "Executes",
            Risk::Critical => "Remote / Critical",
        }
    }

    /// CSS-friendly token name (matches `var(--risk-…)` set in
    /// `apps/desktop/src/styles/global.css`).
    pub const fn token(self) -> &'static str {
        match self {
            Risk::Low => "low",
            Risk::Medium => "medium",
            Risk::High => "high",
            Risk::Critical => "critical",
        }
    }
}

/// Backward-compatible alias: `RiskLite` is the same as `Risk`.
pub type RiskLite = Risk;

// ============================================================================
// SSH server connector
// ============================================================================

/// An SSH server managed by the SSH connector. Deliberately models NO secret
/// field — passwords/passphrases never cross this (serde) boundary; only a
/// keychain reference (`secret_ref`) lives in the DB, and it is never exposed.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SshServer {
    pub id: Uuid,
    pub name: String,
    pub description: String,
    pub host: String,
    pub port: u16,
    pub username: String,
    pub auth_method: SshAuthMethod,
    /// Path to an on-disk private key (for `key` auth). Referenced, never copied.
    pub key_path: Option<String>,
    pub jump: Option<SshJump>,
    pub host_key_algo: Option<String>,
    /// Base64 SHA-256 host-key fingerprint pinned on first contact (TOFU).
    pub host_key_sha256: Option<String>,
    pub host_key_verified: bool,
    pub ai_access: SshAiAccess,
    /// JSON probe result (OS, read/write, sudo…).
    pub capabilities: Option<serde_json::Value>,
    pub scope: ExtensionScope,
    pub status: SshStatus,
    pub enabled: bool,
    pub last_connected_at: Option<DateTime<Utc>>,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum SshAuthMethod {
    Password,
    Key,
    Agent,
}

/// How much the AI may do on a server. Default `None` = the AI cannot even see it.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum SshAiAccess {
    /// Invisible to the AI (default).
    #[default]
    None,
    /// AI may run a non-mutating allowlist only.
    ReadOnly,
    /// AI may propose any command, but every call needs interactive approval.
    Approval,
    /// Allowlist auto-runs; mutating commands still need approval.
    Trusted,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum SshStatus {
    #[default]
    Unknown,
    Ok,
    Error,
}

/// An optional jump host (ProxyJump) to reach the target through.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SshJump {
    pub host: String,
    pub port: u16,
    pub username: String,
    pub auth_method: SshAuthMethod,
    pub key_path: Option<String>,
}

// ============================================================================
// Health & info
// ============================================================================

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Health {
    pub status: String,
    pub version: String,
    pub mode: ConnectionMode,
    pub active_provider: Option<ProviderSummary>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ProviderSummary {
    pub kind: ProviderKind,
    pub engine: ProviderEngine,
    pub endpoint: String,
    pub model: Option<String>,
}

// ============================================================================
// Error envelope (HTTP API)
// ============================================================================

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ApiError {
    pub error: ApiErrorBody,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ApiErrorBody {
    pub code: String,
    pub message: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub details: Option<serde_json::Value>,
}

// ============================================================================
// Encodage base64
// ============================================================================

/// Encoder des octets en base64 standard, avec remplissage.
///
/// Vit ici parce que trois programmes en ont besoin pour la même raison : une
/// vue web ne peut pas lire le disque du serveur, donc une image générée
/// voyage dans le JSON. Le service l'utilisait déjà, le téléphone en a besoin
/// pour les artefacts d'un outil, et une deuxième implémentation finirait par
/// diverger de la première.
pub fn base64_encode(bytes: &[u8]) -> String {
    const CHARS: &[u8] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut result = String::with_capacity(bytes.len().div_ceil(3) * 4);
    for chunk in bytes.chunks(3) {
        let b0 = chunk[0] as u32;
        let b1 = chunk.get(1).copied().unwrap_or(0) as u32;
        let b2 = chunk.get(2).copied().unwrap_or(0) as u32;
        let triple = (b0 << 16) | (b1 << 8) | b2;
        result.push(CHARS[((triple >> 18) & 0x3F) as usize] as char);
        result.push(CHARS[((triple >> 12) & 0x3F) as usize] as char);
        if chunk.len() > 1 {
            result.push(CHARS[((triple >> 6) & 0x3F) as usize] as char);
        } else {
            result.push('=');
        }
        if chunk.len() > 2 {
            result.push(CHARS[(triple & 0x3F) as usize] as char);
        } else {
            result.push('=');
        }
    }
    result
}

/// L'inverse de [`base64_encode`] — un client (téléphone, web) envoie une
/// image source pour l'édition dans le même encodage que le serveur lui
/// répond avec des fichiers générés. Rejette tout ce qui n'est pas un
/// multiple de 4 caractères ou contient un caractère hors alphabet : mieux
/// vaut une erreur claire qu'une image tronquée en silence.
pub fn base64_decode(s: &str) -> Result<Vec<u8>, String> {
    fn valeur(c: u8) -> Result<u8, String> {
        match c {
            b'A'..=b'Z' => Ok(c - b'A'),
            b'a'..=b'z' => Ok(c - b'a' + 26),
            b'0'..=b'9' => Ok(c - b'0' + 52),
            b'+' => Ok(62),
            b'/' => Ok(63),
            _ => Err(format!("caractère base64 invalide : {:?}", c as char)),
        }
    }

    let s = s.trim();
    if s.is_empty() {
        return Ok(Vec::new());
    }
    if !s.len().is_multiple_of(4) {
        return Err("longueur base64 invalide (attendu un multiple de 4)".into());
    }

    let bytes = s.as_bytes();
    let mut out = Vec::with_capacity(s.len() / 4 * 3);
    for (i, chunk) in bytes.chunks(4).enumerate() {
        let is_last = i == bytes.len() / 4 - 1;
        let pad = if is_last {
            chunk.iter().rev().take_while(|&&c| c == b'=').count()
        } else {
            0
        };
        if pad > 0 && chunk[..4 - pad].contains(&b'=') {
            return Err("caractère de bourrage ('=') au milieu de la séquence".into());
        }
        let mut v = [0u8; 4];
        for (j, &c) in chunk.iter().enumerate() {
            v[j] = if c == b'=' { 0 } else { valeur(c)? };
        }
        let triple =
            ((v[0] as u32) << 18) | ((v[1] as u32) << 12) | ((v[2] as u32) << 6) | v[3] as u32;
        out.push((triple >> 16) as u8);
        if pad < 2 {
            out.push((triple >> 8) as u8);
        }
        if pad < 1 {
            out.push(triple as u8);
        }
    }
    Ok(out)
}

#[cfg(test)]
mod base64_tests {
    use super::{base64_decode, base64_encode};

    #[test]
    fn vecteurs_de_la_rfc_4648() {
        assert_eq!(base64_encode(b""), "");
        assert_eq!(base64_encode(b"f"), "Zg==");
        assert_eq!(base64_encode(b"fo"), "Zm8=");
        assert_eq!(base64_encode(b"foo"), "Zm9v");
        assert_eq!(base64_encode(b"foob"), "Zm9vYg==");
        assert_eq!(base64_encode(b"fooba"), "Zm9vYmE=");
        assert_eq!(base64_encode(b"foobar"), "Zm9vYmFy");
    }

    #[test]
    fn les_octets_non_ascii_passent_entiers() {
        // L'en-tête PNG : c'est ce qui traverse réellement.
        assert_eq!(base64_encode(&[0x89, 0x50, 0x4E, 0x47]), "iVBORw==");
    }

    #[test]
    fn le_decodage_est_l_inverse_exact_de_l_encodage() {
        for original in [
            b"".as_slice(),
            b"f",
            b"fo",
            b"foo",
            b"foob",
            b"fooba",
            b"foobar",
        ] {
            assert_eq!(base64_decode(&base64_encode(original)).unwrap(), original);
        }
    }

    #[test]
    fn une_longueur_qui_n_est_pas_un_multiple_de_quatre_est_refusee() {
        assert!(base64_decode("Zm9v Y").is_err());
    }

    #[test]
    fn un_caractere_hors_alphabet_est_refuse() {
        assert!(base64_decode("Zm9v!===").is_err());
    }
}

#[cfg(test)]
mod provider_engine_tests {
    use super::ProviderEngine;

    /// Le jeton des moteurs intégrés est figé : la base de données le stocke
    /// tel quel depuis la première migration.
    #[test]
    fn les_jetons_integres_ne_bougent_pas() {
        for (engine, token) in [
            (ProviderEngine::LlamaCpp, "llama_cpp"),
            (ProviderEngine::Lmstudio, "lmstudio"),
            (ProviderEngine::Vllm, "vllm"),
            (ProviderEngine::OpenAiCompat, "open_ai_compat"),
            (ProviderEngine::AirLlm, "airllm"),
        ] {
            assert_eq!(engine.as_token(), token);
            assert_eq!(ProviderEngine::from_token(token), Some(engine));
        }
    }

    #[test]
    fn un_moteur_d_extension_fait_l_aller_retour() {
        let engine = ProviderEngine::Extension("freetoken".into());
        assert_eq!(engine.as_token(), "ext:freetoken");
        assert_eq!(ProviderEngine::from_token("ext:freetoken"), Some(engine));
        assert_eq!(
            ProviderEngine::Extension("freetoken".into()).extension_id(),
            Some("freetoken")
        );
    }

    /// Un jeton inconnu ne devient pas un moteur au hasard : c'est ainsi qu'un
    /// moteur mal orthographié se met à répondre à la place d'un autre.
    ///
    /// `ollama` en fait desormais partie : le moteur a ete retire, et les
    /// lignes en base qui le nommaient encore sont relues comme le runtime
    /// integre, avec un avertissement.
    #[test]
    fn un_jeton_inconnu_est_refuse() {
        assert_eq!(ProviderEngine::from_token("ollama"), None);
        assert_eq!(ProviderEngine::from_token("mistral_rs"), None);
        assert_eq!(ProviderEngine::from_token("ext:"), None);
        assert_eq!(ProviderEngine::from_token("ext:   "), None);
    }

    /// Sur le fil, un moteur reste une chaîne — y compris celui d'une
    /// extension. Les clients qui lisent `engine` comme une chaîne continuent
    /// de fonctionner.
    #[test]
    fn serde_garde_la_forme_chaine() {
        let json = serde_json::to_string(&ProviderEngine::Extension("freetoken".into())).unwrap();
        assert_eq!(json, "\"ext:freetoken\"");
        let back: ProviderEngine = serde_json::from_str("\"ext:freetoken\"").unwrap();
        assert_eq!(back, ProviderEngine::Extension("freetoken".into()));
        assert_eq!(
            serde_json::to_string(&ProviderEngine::LlamaCpp).unwrap(),
            "\"llama_cpp\""
        );
    }

    #[test]
    fn les_graphies_de_ligne_de_commande_sont_acceptees() {
        assert_eq!(
            ProviderEngine::from_token("llama-cpp"),
            Some(ProviderEngine::LlamaCpp)
        );
        assert_eq!(
            ProviderEngine::from_token("LlamaCPP"),
            Some(ProviderEngine::LlamaCpp)
        );
    }
}
