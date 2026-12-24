//! Typed repositories over SQLite. Each repo owns a subset of tables.
//!
//! Conventions
//! -----------
//! * UUIDs are stored as `TEXT` (canonical hyphenated form).
//! * Timestamps are stored as `TEXT` (RFC 3339 / ISO 8601, UTC).
//! * Enums are stored as `TEXT` using the same token names `serde` emits
//!   (so the wire format and the on-disk format are identical).
//! * Booleans are stored as `INTEGER` (0/1).
//! * JSON blobs (`tool_calls`, provider `config`) are stored as `TEXT`.
//!
//! Every `create`/`upsert_*` uses `INSERT ... RETURNING *` (SQLite ≥ 3.35,
//! which the bundled sqlx sqlite-sys satisfies).

use crate::error::StorageError;
use locaryn_shared_types::{
    Artifact, ArtifactKind, ExtensionEcosystem, ExtensionKind, ExtensionScope, Message,
    MessageRole, Permission, Project, Provider, ProviderEngine, ProviderKind, ProviderStatus,
    Session, Task, TaskStatus, ToolCall, TrustLevel,
};
#[cfg(feature = "ssh-connector")]
use locaryn_shared_types::{SshAiAccess, SshAuthMethod, SshJump, SshServer, SshStatus};
use sqlx::SqlitePool;
use uuid::Uuid;

// ============================================================================
// Row structs (sqlx::FromRow) — map 1:1 to columns. Conversions from these
// to the shared `locaryn_shared_types::*` happen in small `try_into` helpers.
// ============================================================================

#[derive(sqlx::FromRow)]
struct ProjectRow {
    id: String,
    path: String,
    name: String,
    trust_level: String,
    created_at: String,
    updated_at: String,
    deleted_at: Option<String>,
}

#[derive(sqlx::FromRow)]
struct SessionRow {
    id: String,
    project_id: String,
    title: Option<String>,
    provider_id: Option<String>,
    model: Option<String>,
    created_at: String,
    last_message_at: Option<String>,
    closed_at: Option<String>,
    archived_at: Option<String>,
    ephemeral: i64,
    core_id: Option<String>,
    trust_override: Option<String>,
}

#[derive(sqlx::FromRow)]
struct MessageRow {
    id: String,
    session_id: String,
    role: String,
    content: String,
    tool_calls: Option<String>,
    tool_call_id: Option<String>,
    tokens_in: i64,
    tokens_out: i64,
    parent_id: Option<String>,
    created_at: String,
}

#[derive(sqlx::FromRow)]
struct TaskRow {
    id: String,
    session_id: String,
    status: String,
    progress: f64,
    started_at: Option<String>,
    ended_at: Option<String>,
    error: Option<String>,
}

#[derive(sqlx::FromRow)]
struct ArtifactRow {
    id: String,
    session_id: String,
    kind: String,
    path: String,
    title: Option<String>,
    created_at: String,
}

#[derive(sqlx::FromRow)]
struct ProviderRow {
    id: String,
    kind: String,
    engine: String,
    endpoint: String,
    model: Option<String>,
    is_active: i64,
    status: String,
    config: Option<String>,
    created_at: String,
    updated_at: String,
}

#[derive(sqlx::FromRow)]
struct ExtensionRow {
    id: String,
    name: String,
    version: String,
    api_version: String,
    kind: String,
    scope: String,
    ecosystem: String,
    source: Option<String>,
    manifest_path: String,
    enabled: i64,
    created_at: String,
    updated_at: String,
}

#[derive(sqlx::FromRow)]
struct ExtensionPermissionRow {
    permission: String,
    granted: i64,
    /// `NULL` tant que l'utilisateur n'a rien tranché. Une permission refusée
    /// et une permission jamais soumise se lisent toutes deux `granted = 0` :
    /// seule cette date les distingue.
    decided_at: Option<String>,
}

#[cfg(feature = "ssh-connector")]
#[derive(sqlx::FromRow)]
struct SshServerRow {
    id: String,
    name: String,
    description: String,
    host: String,
    port: i64,
    username: String,
    auth_method: String,
    secret_ref: Option<String>,
    key_path: Option<String>,
    jump_json: Option<String>,
    host_key_algo: Option<String>,
    host_key_sha256: Option<String>,
    host_key_verified: i64,
    ai_access: String,
    capabilities: Option<String>,
    scope: String,
    status: String,
    enabled: i64,
    last_connected_at: Option<String>,
    created_at: String,
    updated_at: String,
}

// ============================================================================
// Helpers
// ============================================================================

fn uid(s: &str) -> Result<Uuid, StorageError> {
    Uuid::parse_str(s).map_err(|e| StorageError::Decode(format!("uuid: {e}")))
}

fn opt_uid(s: Option<&str>) -> Result<Option<Uuid>, StorageError> {
    match s {
        Some(v) => Ok(Some(uid(v)?)),
        None => Ok(None),
    }
}

fn dt(s: &str) -> Result<chrono::DateTime<chrono::Utc>, StorageError> {
    chrono::DateTime::parse_from_rfc3339(s)
        .map(|d| d.with_timezone(&chrono::Utc))
        .map_err(|e| StorageError::Decode(format!("datetime: {e}")))
}

fn opt_dt(s: Option<&str>) -> Result<Option<chrono::DateTime<chrono::Utc>>, StorageError> {
    match s {
        Some(v) => Ok(Some(dt(v)?)),
        None => Ok(None),
    }
}

fn bool_from_i64(v: i64) -> bool {
    v != 0
}

// ============================================================================
// Conversions: row → shared type
// ============================================================================

impl TryFrom<ProjectRow> for Project {
    type Error = StorageError;
    fn try_from(r: ProjectRow) -> Result<Self, Self::Error> {
        Ok(Project {
            id: uid(&r.id)?,
            path: r.path,
            name: r.name,
            trust_level: TrustLevel::from_token(&r.trust_level),
            created_at: dt(&r.created_at)?,
            updated_at: dt(&r.updated_at)?,
            deleted_at: opt_dt(r.deleted_at.as_deref())?,
        })
    }
}

impl TryFrom<SessionRow> for Session {
    type Error = StorageError;
    fn try_from(r: SessionRow) -> Result<Self, Self::Error> {
        Ok(Session {
            id: uid(&r.id)?,
            project_id: uid(&r.project_id)?,
            title: r.title,
            provider_id: opt_uid(r.provider_id.as_deref())?,
            model: r.model,
            created_at: dt(&r.created_at)?,
            last_message_at: opt_dt(r.last_message_at.as_deref())?,
            closed_at: opt_dt(r.closed_at.as_deref())?,
            archived_at: opt_dt(r.archived_at.as_deref())?,
            ephemeral: r.ephemeral != 0,
            core_id: r.core_id,
            trust_override: r.trust_override.as_deref().map(TrustLevel::from_token),
        })
    }
}

impl TryFrom<MessageRow> for Message {
    type Error = StorageError;
    fn try_from(r: MessageRow) -> Result<Self, Self::Error> {
        let tool_calls = match r.tool_calls.as_deref() {
            Some(s) if !s.is_empty() => Some(
                serde_json::from_str::<Vec<ToolCall>>(s)
                    .map_err(|e| StorageError::Decode(format!("tool_calls: {e}")))?,
            ),
            _ => None,
        };
        Ok(Message {
            id: uid(&r.id)?,
            session_id: uid(&r.session_id)?,
            role: MessageRole::from_token(&r.role),
            content: r.content,
            tool_calls,
            tool_call_id: r.tool_call_id,
            tokens_in: r.tokens_in as u64,
            tokens_out: r.tokens_out as u64,
            parent_id: opt_uid(r.parent_id.as_deref())?,
            created_at: dt(&r.created_at)?,
        })
    }
}

impl TryFrom<TaskRow> for Task {
    type Error = StorageError;
    fn try_from(r: TaskRow) -> Result<Self, Self::Error> {
        Ok(Task {
            id: uid(&r.id)?,
            session_id: uid(&r.session_id)?,
            status: TaskStatus::from_token(&r.status),
            progress: r.progress as f32,
            started_at: opt_dt(r.started_at.as_deref())?,
            ended_at: opt_dt(r.ended_at.as_deref())?,
            error: r.error,
        })
    }
}

impl TryFrom<ArtifactRow> for Artifact {
    type Error = StorageError;
    fn try_from(r: ArtifactRow) -> Result<Self, Self::Error> {
        Ok(Artifact {
            id: uid(&r.id)?,
            session_id: uid(&r.session_id)?,
            kind: ArtifactKind::from_token(&r.kind),
            path: r.path,
            title: r.title,
            created_at: dt(&r.created_at)?,
        })
    }
}

impl TryFrom<ProviderRow> for Provider {
    type Error = StorageError;
    fn try_from(r: ProviderRow) -> Result<Self, Self::Error> {
        let config = match r.config.as_deref() {
            Some(s) if !s.is_empty() => Some(
                serde_json::from_str(s)
                    .map_err(|e| StorageError::Decode(format!("config: {e}")))?,
            ),
            _ => None,
        };
        Ok(Provider {
            id: uid(&r.id)?,
            kind: ProviderKind::from_token(&r.kind),
            engine: <ProviderEngine as FromToken>::from_token(&r.engine),
            endpoint: r.endpoint,
            model: r.model,
            is_active: bool_from_i64(r.is_active),
            status: ProviderStatus::from_token(&r.status),
            config,
            created_at: dt(&r.created_at)?,
            updated_at: dt(&r.updated_at)?,
        })
    }
}

#[cfg(feature = "ssh-connector")]
impl TryFrom<SshServerRow> for SshServer {
    type Error = StorageError;
    fn try_from(r: SshServerRow) -> Result<Self, Self::Error> {
        let jump = match r.jump_json.as_deref() {
            Some(s) if !s.is_empty() => Some(
                serde_json::from_str::<SshJump>(s)
                    .map_err(|e| StorageError::Decode(format!("jump_json: {e}")))?,
            ),
            _ => None,
        };
        let capabilities = match r.capabilities.as_deref() {
            Some(s) if !s.is_empty() => Some(
                serde_json::from_str(s)
                    .map_err(|e| StorageError::Decode(format!("capabilities: {e}")))?,
            ),
            _ => None,
        };
        Ok(SshServer {
            id: uid(&r.id)?,
            name: r.name,
            description: r.description,
            host: r.host,
            port: r.port as u16,
            username: r.username,
            auth_method: SshAuthMethod::from_token(&r.auth_method),
            key_path: r.key_path,
            jump,
            host_key_algo: r.host_key_algo,
            host_key_sha256: r.host_key_sha256,
            host_key_verified: bool_from_i64(r.host_key_verified),
            ai_access: SshAiAccess::from_token(&r.ai_access),
            capabilities,
            scope: ExtensionScope::from_token(&r.scope),
            status: SshStatus::from_token(&r.status),
            enabled: bool_from_i64(r.enabled),
            last_connected_at: opt_dt(r.last_connected_at.as_deref())?,
            created_at: dt(&r.created_at)?,
            updated_at: dt(&r.updated_at)?,
        })
    }
}

// ============================================================================
// Small enum-token helpers (kept local to avoid a serde round-trip in the
// hot path; they mirror the serde `rename_all` rules in shared-types).
// ============================================================================

trait FromToken: Sized {
    fn from_token(s: &str) -> Self;
}

/// Le jeton stocké en base pour un niveau de confiance — le même que celui
/// de la sérialisation, pour un seul vocabulaire de bout en bout.
fn trust_token(t: TrustLevel) -> &'static str {
    match t {
        TrustLevel::Trusted => "trusted",
        TrustLevel::Autonomous => "autonomous",
        TrustLevel::Unrestricted => "unrestricted",
        TrustLevel::Untrusted => "untrusted",
        TrustLevel::Sandbox => "sandbox",
    }
}

impl FromToken for TrustLevel {
    fn from_token(s: &str) -> Self {
        match s {
            "trusted" => TrustLevel::Trusted,
            "autonomous" => TrustLevel::Autonomous,
            "unrestricted" => TrustLevel::Unrestricted,
            "sandbox" => TrustLevel::Sandbox,
            _ => TrustLevel::Untrusted,
        }
    }
}

impl FromToken for MessageRole {
    fn from_token(s: &str) -> Self {
        match s {
            "user" => MessageRole::User,
            "tool" => MessageRole::Tool,
            "system" => MessageRole::System,
            _ => MessageRole::Assistant,
        }
    }
}

impl FromToken for TaskStatus {
    fn from_token(s: &str) -> Self {
        match s {
            "running" => TaskStatus::Running,
            "awaiting_approval" => TaskStatus::AwaitingApproval,
            "completed" => TaskStatus::Completed,
            "cancelled" => TaskStatus::Cancelled,
            "failed" => TaskStatus::Failed,
            _ => TaskStatus::Pending,
        }
    }
}

impl FromToken for ArtifactKind {
    fn from_token(s: &str) -> Self {
        match s {
            "html" => ArtifactKind::Html,
            "markdown" => ArtifactKind::Markdown,
            "python_text" => ArtifactKind::PythonText,
            "image_png" => ArtifactKind::ImagePng,
            "plotly_html" => ArtifactKind::PlotlyHtml,
            "audio_wav" => ArtifactKind::AudioWav,
            _ => ArtifactKind::Html,
        }
    }
}

impl FromToken for ProviderKind {
    fn from_token(s: &str) -> Self {
        match s {
            "remote" => ProviderKind::Remote,
            _ => ProviderKind::Local,
        }
    }
}

impl FromToken for ProviderEngine {
    /// Le jeton fait autorité et vit dans `shared-types` — il n'est pas
    /// recopié ici. Une ligne dont le moteur ne se lit pas est signalée :
    /// c'est le symptôme d'une extension retirée, d'une base écrite par une
    /// version plus récente, ou d'un moteur qui n'existe plus — les
    /// installations d'avant le retrait d'Ollama passent par ici.
    ///
    /// Le repli est le runtime intégré, seul moteur que l'application apporte.
    /// Un endpoint resté sur le port d'Ollama est corrigé au démarrage, si bien
    /// qu'une ancienne ligne redevient fonctionnelle au lieu de désigner un
    /// moteur absent.
    fn from_token(s: &str) -> Self {
        ProviderEngine::from_token(s).unwrap_or_else(|| {
            tracing::warn!(
                jeton = %s,
                "moteur inconnu en base — la ligne est lue comme le runtime intégré ; \
                 vérifiez l'extension qui l'avait écrite"
            );
            ProviderEngine::LlamaCpp
        })
    }
}

impl FromToken for ProviderStatus {
    fn from_token(s: &str) -> Self {
        match s {
            "healthy" => ProviderStatus::Healthy,
            "unhealthy" => ProviderStatus::Unhealthy,
            "starting" => ProviderStatus::Starting,
            _ => ProviderStatus::Unknown,
        }
    }
}

impl FromToken for ExtensionScope {
    fn from_token(s: &str) -> Self {
        match s {
            "global" => ExtensionScope::Global,
            "workspace" => ExtensionScope::Workspace,
            "session" => ExtensionScope::Session,
            _ => ExtensionScope::User,
        }
    }
}

impl FromToken for ExtensionKind {
    fn from_token(s: &str) -> Self {
        match s {
            "mcp" => ExtensionKind::Mcp,
            "command" => ExtensionKind::Command,
            "skill" => ExtensionKind::Skill,
            "hook" => ExtensionKind::Hook,
            "agent" => ExtensionKind::Agent,
            "rules" => ExtensionKind::Rules,
            "lsp" => ExtensionKind::Lsp,
            _ => ExtensionKind::Plugin,
        }
    }
}

impl FromToken for ExtensionEcosystem {
    fn from_token(s: &str) -> Self {
        match s {
            "claude_code" => ExtensionEcosystem::ClaudeCode,
            "gemini_cli" => ExtensionEcosystem::GeminiCli,
            "opencode" => ExtensionEcosystem::OpenCode,
            "mcp" => ExtensionEcosystem::Mcp,
            "cursor" => ExtensionEcosystem::Cursor,
            "continue" => ExtensionEcosystem::Continue,
            "cline" => ExtensionEcosystem::Cline,
            _ => ExtensionEcosystem::Locaryn,
        }
    }
}

impl FromToken for Permission {
    fn from_token(s: &str) -> Self {
        match s {
            "files_read" => Permission::FilesRead,
            "files_write" => Permission::FilesWrite,
            "network" => Permission::Network,
            "extensions" => Permission::Extensions,
            "mcp" => Permission::Mcp,
            "preview" => Permission::Preview,
            "lsp" => Permission::Lsp,
            "env" => Permission::Env,
            _ => Permission::Shell,
        }
    }
}

/// `Permission` → on-disk token. Mirrors the `snake_case` serde rule, so the
/// column and the wire format read the same.
fn permission_token(p: &Permission) -> &'static str {
    match p {
        Permission::Shell => "shell",
        Permission::FilesRead => "files_read",
        Permission::FilesWrite => "files_write",
        Permission::Network => "network",
        Permission::Extensions => "extensions",
        Permission::Mcp => "mcp",
        Permission::Preview => "preview",
        Permission::Lsp => "lsp",
        Permission::Env => "env",
    }
}

fn extension_kind_token(k: &ExtensionKind) -> &'static str {
    match k {
        ExtensionKind::Plugin => "plugin",
        ExtensionKind::Mcp => "mcp",
        ExtensionKind::Command => "command",
        ExtensionKind::Skill => "skill",
        ExtensionKind::Hook => "hook",
        ExtensionKind::Agent => "agent",
        ExtensionKind::Rules => "rules",
        ExtensionKind::Lsp => "lsp",
    }
}

#[cfg(feature = "ssh-connector")]
impl FromToken for SshAuthMethod {
    fn from_token(s: &str) -> Self {
        match s {
            "key" => SshAuthMethod::Key,
            "agent" => SshAuthMethod::Agent,
            _ => SshAuthMethod::Password,
        }
    }
}

#[cfg(feature = "ssh-connector")]
impl FromToken for SshAiAccess {
    fn from_token(s: &str) -> Self {
        match s {
            "read_only" => SshAiAccess::ReadOnly,
            "approval" => SshAiAccess::Approval,
            "trusted" => SshAiAccess::Trusted,
            _ => SshAiAccess::None,
        }
    }
}

#[cfg(feature = "ssh-connector")]
impl FromToken for SshStatus {
    fn from_token(s: &str) -> Self {
        match s {
            "ok" => SshStatus::Ok,
            "error" => SshStatus::Error,
            _ => SshStatus::Unknown,
        }
    }
}

// Enum → on-disk token (mirrors the serde rename rules).
fn scope_token(s: ExtensionScope) -> &'static str {
    match s {
        ExtensionScope::Global => "global",
        ExtensionScope::User => "user",
        ExtensionScope::Workspace => "workspace",
        ExtensionScope::Session => "session",
    }
}
#[cfg(feature = "ssh-connector")]
fn auth_method_token(a: SshAuthMethod) -> &'static str {
    match a {
        SshAuthMethod::Password => "password",
        SshAuthMethod::Key => "key",
        SshAuthMethod::Agent => "agent",
    }
}
#[cfg(feature = "ssh-connector")]
fn ai_access_token(a: SshAiAccess) -> &'static str {
    match a {
        SshAiAccess::None => "none",
        SshAiAccess::ReadOnly => "read_only",
        SshAiAccess::Approval => "approval",
        SshAiAccess::Trusted => "trusted",
    }
}
#[cfg(feature = "ssh-connector")]
fn ssh_status_token(s: SshStatus) -> &'static str {
    match s {
        SshStatus::Unknown => "unknown",
        SshStatus::Ok => "ok",
        SshStatus::Error => "error",
    }
}

// ============================================================================
// Repos
// ============================================================================

#[derive(Clone)]
pub struct ProjectRepo {
    pool: SqlitePool,
}

impl ProjectRepo {
    pub fn new(pool: SqlitePool) -> Self {
        Self { pool }
    }

    /// All non-deleted projects, oldest first.
    pub async fn list(&self) -> Result<Vec<Project>, StorageError> {
        let rows = sqlx::query_as::<_, ProjectRow>(
            "SELECT id, path, name, trust_level, created_at, updated_at, deleted_at \
             FROM projects WHERE deleted_at IS NULL ORDER BY created_at ASC",
        )
        .fetch_all(&self.pool)
        .await?;
        rows.into_iter().map(Project::try_from).collect()
    }

    pub async fn create(
        &self,
        path: &str,
        name: &str,
        trust: TrustLevel,
    ) -> Result<Project, StorageError> {
        let id = Uuid::new_v4();
        let now = chrono::Utc::now().to_rfc3339();
        let trust_token = trust_token(trust);

        // Archiving is a soft delete, but the UNIQUE index on `path` still
        // covers the archived row — so adding a folder back reported "already
        // registered" forever, with no way to recover it from the UI. Restore
        // it instead, which also brings its sessions back.
        if let Some(restored) = sqlx::query_as::<_, ProjectRow>(
            "UPDATE projects SET deleted_at = NULL, name = ?, trust_level = ?, updated_at = ? \
             WHERE path = ? AND deleted_at IS NOT NULL \
             RETURNING id, path, name, trust_level, created_at, updated_at, deleted_at",
        )
        .bind(name)
        .bind(trust_token)
        .bind(&now)
        .bind(path)
        .fetch_optional(&self.pool)
        .await?
        {
            tracing::info!(%path, "projet archivé restauré au lieu d'être recréé");
            return Project::try_from(restored);
        }

        let row = sqlx::query_as::<_, ProjectRow>(
            "INSERT INTO projects (id, path, name, trust_level, created_at, updated_at, deleted_at) \
             VALUES (?, ?, ?, ?, ?, ?, NULL) \
             RETURNING id, path, name, trust_level, created_at, updated_at, deleted_at",
        )
        .bind(id.to_string())
        .bind(path)
        .bind(name)
        .bind(trust_token)
        .bind(&now)
        .bind(&now)
        .fetch_one(&self.pool)
        .await
        .map_err(|e| match e {
            sqlx::Error::Database(ref db) if db.is_unique_violation() => {
                StorageError::Conflict(format!("project path already registered: {path}"))
            }
            other => StorageError::Sqlx(other),
        })?;
        row.try_into()
    }

    pub async fn get(&self, id: Uuid) -> Result<Project, StorageError> {
        let row = sqlx::query_as::<_, ProjectRow>(
            "SELECT id, path, name, trust_level, created_at, updated_at, deleted_at \
             FROM projects WHERE id = ? AND deleted_at IS NULL",
        )
        .bind(id.to_string())
        .fetch_optional(&self.pool)
        .await?;
        match row {
            Some(r) => r.try_into(),
            None => Err(StorageError::NotFound(format!("project {id}"))),
        }
    }

    /// Soft-delete (set `deleted_at`). Idempotent if already deleted.
    /// Update a project's editable fields. `None` leaves a field untouched.
    /// Needed by the project-settings and chat-governance dialogs, which could
    /// previously display a trust level but never persist a change to it.
    pub async fn update_project(
        &self,
        id: Uuid,
        name: Option<&str>,
        trust: Option<TrustLevel>,
    ) -> Result<Project, StorageError> {
        if let Some(n) = name {
            sqlx::query("UPDATE projects SET name = ?, updated_at = ? WHERE id = ?")
                .bind(n)
                .bind(chrono::Utc::now().to_rfc3339())
                .bind(id.to_string())
                .execute(&self.pool)
                .await?;
        }
        if let Some(t) = trust {
            let token = trust_token(t);
            sqlx::query("UPDATE projects SET trust_level = ?, updated_at = ? WHERE id = ?")
                .bind(token)
                .bind(chrono::Utc::now().to_rfc3339())
                .bind(id.to_string())
                .execute(&self.pool)
                .await?;
        }
        self.get(id).await
    }

    pub async fn soft_delete(&self, id: Uuid) -> Result<(), StorageError> {
        let now = chrono::Utc::now().to_rfc3339();
        let res = sqlx::query("UPDATE projects SET deleted_at = ?, updated_at = ? WHERE id = ?")
            .bind(&now)
            .bind(&now)
            .bind(id.to_string())
            .execute(&self.pool)
            .await?;
        if res.rows_affected() == 0 {
            return Err(StorageError::NotFound(format!("project {id}")));
        }
        Ok(())
    }
}

#[derive(Clone)]
pub struct SessionRepo {
    pool: SqlitePool,
}

impl SessionRepo {
    pub fn new(pool: SqlitePool) -> Self {
        Self { pool }
    }

    pub async fn list_for_project(&self, project_id: Uuid) -> Result<Vec<Session>, StorageError> {
        let rows = sqlx::query_as::<_, SessionRow>(
            "SELECT id, project_id, title, provider_id, model, created_at, last_message_at, \
             closed_at, archived_at, ephemeral, core_id, trust_override \
             FROM sessions \
             WHERE project_id = ? AND closed_at IS NULL AND archived_at IS NULL \
             AND (ephemeral = 0 OR ephemeral IS NULL) \
             ORDER BY COALESCE(last_message_at, created_at) DESC",
        )
        .bind(project_id.to_string())
        .fetch_all(&self.pool)
        .await?;
        rows.into_iter().map(Session::try_from).collect()
    }

    pub async fn create(
        &self,
        project_id: Uuid,
        title: Option<String>,
    ) -> Result<Session, StorageError> {
        self.create_with(project_id, title, false).await
    }

    /// Créer une conversation, éphémère ou non.
    ///
    /// Une conversation éphémère est marquée dès sa naissance : c'est ce qui
    /// permet ensuite de refuser de la nommer, de la lister, ou d'en garder
    /// quoi que ce soit.
    pub async fn create_with(
        &self,
        project_id: Uuid,
        title: Option<String>,
        ephemeral: bool,
    ) -> Result<Session, StorageError> {
        self.create_with_core(project_id, title, ephemeral, None)
            .await
    }

    /// Créer une conversation confiée à un noyau installé (OpenClaw, Hermes…).
    ///
    /// `core_id` est l'id de l'extension de noyau ; `None` = noyau Locaryn
    /// natif. Le choix se fait à la naissance et ne change pas ensuite : la
    /// mémoire du noyau est liée à cette session.
    pub async fn create_with_core(
        &self,
        project_id: Uuid,
        title: Option<String>,
        ephemeral: bool,
        core_id: Option<&str>,
    ) -> Result<Session, StorageError> {
        let id = Uuid::new_v4();
        let now = chrono::Utc::now().to_rfc3339();
        let row = sqlx::query_as::<_, SessionRow>(
            "INSERT INTO sessions (id, project_id, title, provider_id, model, created_at, last_message_at, closed_at, archived_at, ephemeral, core_id, trust_override) \
             VALUES (?, ?, ?, NULL, NULL, ?, NULL, NULL, NULL, ?, ?, NULL) \
             RETURNING id, project_id, title, provider_id, model, created_at, last_message_at, closed_at, archived_at, ephemeral, core_id, trust_override",
        )
        .bind(id.to_string())
        .bind(project_id.to_string())
        .bind(title.as_deref())
        .bind(&now)
        .bind(i64::from(ephemeral))
        .bind(core_id)
        .fetch_one(&self.pool)
        .await?;
        row.try_into()
    }

    /// Ranger une conversation aux archives, ou l'en sortir.
    ///
    /// Rien n'est effacé : c'est le geste courant, et il doit rester sans
    /// conséquence. La suppression existe toujours, depuis les archives, et
    /// demande une décision de plus.
    pub async fn set_archived(&self, id: Uuid, archived: bool) -> Result<(), StorageError> {
        let valeur = archived.then(|| chrono::Utc::now().to_rfc3339());
        let res = sqlx::query("UPDATE sessions SET archived_at = ? WHERE id = ?")
            .bind(valeur)
            .bind(id.to_string())
            .execute(&self.pool)
            .await?;
        if res.rows_affected() == 0 {
            return Err(StorageError::NotFound(format!("session {id}")));
        }
        Ok(())
    }

    /// Les conversations rangées, la plus récemment rangée d'abord.
    pub async fn list_archived(&self, project_id: Uuid) -> Result<Vec<Session>, StorageError> {
        let rows = sqlx::query_as::<_, SessionRow>(
            "SELECT id, project_id, title, provider_id, model, created_at, last_message_at, \
             closed_at, archived_at, ephemeral, core_id, trust_override \
             FROM sessions WHERE project_id = ? AND archived_at IS NOT NULL \
             ORDER BY archived_at DESC",
        )
        .bind(project_id.to_string())
        .fetch_all(&self.pool)
        .await?;
        rows.into_iter().map(Session::try_from).collect()
    }

    /// Déplacer une conversation dans un autre projet.
    pub async fn move_to_project(&self, id: Uuid, project_id: Uuid) -> Result<(), StorageError> {
        let res = sqlx::query("UPDATE sessions SET project_id = ? WHERE id = ?")
            .bind(project_id.to_string())
            .bind(id.to_string())
            .execute(&self.pool)
            .await?;
        if res.rows_affected() == 0 {
            return Err(StorageError::NotFound(format!("session {id}")));
        }
        Ok(())
    }

    pub async fn get(&self, id: Uuid) -> Result<Session, StorageError> {
        let row = sqlx::query_as::<_, SessionRow>(
            "SELECT id, project_id, title, provider_id, model, created_at, last_message_at, \
             closed_at, archived_at, ephemeral, core_id, trust_override \
             FROM sessions WHERE id = ?",
        )
        .bind(id.to_string())
        .fetch_optional(&self.pool)
        .await?;
        match row {
            Some(r) => r.try_into(),
            None => Err(StorageError::NotFound(format!("session {id}"))),
        }
    }

    /// Le fournisseur et le modèle avec lesquels cette conversation parle.
    /// `None` : elle suit le modèle actif de l'application.
    pub async fn set_model(
        &self,
        id: Uuid,
        provider_id: Option<Uuid>,
        model: Option<&str>,
    ) -> Result<(), StorageError> {
        sqlx::query("UPDATE sessions SET provider_id = ?, model = ? WHERE id = ?")
            .bind(provider_id.map(|p| p.to_string()))
            .bind(model)
            .bind(id.to_string())
            .execute(&self.pool)
            .await?;
        Ok(())
    }

    /// Bump `last_message_at` whenever a message is appended.
    pub async fn touch(&self, id: Uuid) -> Result<(), StorageError> {
        let now = chrono::Utc::now().to_rfc3339();
        sqlx::query("UPDATE sessions SET last_message_at = ? WHERE id = ?")
            .bind(&now)
            .bind(id.to_string())
            .execute(&self.pool)
            .await?;
        Ok(())
    }

    /// Donner un titre à une conversation qui n'en a pas encore.
    ///
    /// Une liste où tout s'appelle « Conversation » ne se lit pas. Le titre
    /// vient de la première phrase écrite, et n'est posé qu'une fois : ce que
    /// la personne a dit en premier reste le meilleur résumé, et le renommer à
    /// chaque message ferait bouger la liste sous ses yeux.
    pub async fn title_if_unset(&self, id: Uuid, titre: &str) -> Result<(), StorageError> {
        let titre = resumer_pour_titre(titre);
        if titre.is_empty() {
            return Ok(());
        }
        // Une conversation éphémère n'a pas de nom : lui en donner un
        // reviendrait à en garder une trace, ce qu'elle promet justement de ne
        // pas faire.
        if self.get(id).await.map(|s| s.ephemeral).unwrap_or(false) {
            return Ok(());
        }
        sqlx::query("UPDATE sessions SET title = ? WHERE id = ? AND (title IS NULL OR title = '')")
            .bind(&titre)
            .bind(id.to_string())
            .execute(&self.pool)
            .await?;
        Ok(())
    }

    /// Remplacer le titre d'une conversation.
    ///
    /// Sert au titre écrit par le modèle, qui arrive après coup et remplace
    /// celui posé à la va-vite depuis la première phrase.
    pub async fn retitle(&self, id: Uuid, titre: &str) -> Result<(), StorageError> {
        let titre = titre.trim();
        if titre.is_empty() {
            return Ok(());
        }
        // `title_locked` protège un nom choisi à la main. Sans ce garde-fou,
        // une conversation renommée par son auteur se retrouverait renommée
        // par un modèle, et la personne chercherait dans sa propre liste un
        // titre qu'elle avait pourtant écrit.
        sqlx::query("UPDATE sessions SET title = ? WHERE id = ? AND title_locked = 0")
            .bind(titre)
            .bind(id.to_string())
            .execute(&self.pool)
            .await?;
        Ok(())
    }

    /// Renommer à la main. Le titre devient définitif : plus aucun modèle n'y
    /// touche.
    pub async fn rename_by_user(&self, id: Uuid, titre: &str) -> Result<(), StorageError> {
        let titre = titre.trim();
        if titre.is_empty() {
            return Err(StorageError::NotFound("titre vide".into()));
        }
        let res = sqlx::query("UPDATE sessions SET title = ?, title_locked = 1 WHERE id = ?")
            .bind(titre)
            .bind(id.to_string())
            .execute(&self.pool)
            .await?;
        if res.rows_affected() == 0 {
            return Err(StorageError::NotFound(format!("session {id}")));
        }
        Ok(())
    }

    /// Changer les permissions d'une conversation, ou les remettre à celles
    /// du projet qui la porte.
    ///
    /// `None` efface l'exception : la conversation redescend à l'héritage.
    /// La valeur effective se lit ensuite sur la session — l'exception si
    /// elle existe, sinon ce que porte le projet.
    pub async fn set_trust_override(
        &self,
        id: Uuid,
        trust: Option<TrustLevel>,
    ) -> Result<(), StorageError> {
        let jeton = trust.map(trust_token);
        let res = sqlx::query("UPDATE sessions SET trust_override = ? WHERE id = ?")
            .bind(jeton)
            .bind(id.to_string())
            .execute(&self.pool)
            .await?;
        if res.rows_affected() == 0 {
            return Err(StorageError::NotFound(format!("session {id}")));
        }
        Ok(())
    }

    /// Hard-delete a session and its messages.
    pub async fn delete(&self, id: Uuid) -> Result<(), StorageError> {
        let res = sqlx::query("DELETE FROM sessions WHERE id = ?")
            .bind(id.to_string())
            .execute(&self.pool)
            .await?;
        if res.rows_affected() == 0 {
            return Err(StorageError::NotFound(format!("session {id}")));
        }
        Ok(())
    }

    /// Mark a session closed (no further messages expected).
    pub async fn close(&self, id: Uuid) -> Result<(), StorageError> {
        let now = chrono::Utc::now().to_rfc3339();
        let res = sqlx::query("UPDATE sessions SET closed_at = ? WHERE id = ?")
            .bind(&now)
            .bind(id.to_string())
            .execute(&self.pool)
            .await?;
        if res.rows_affected() == 0 {
            return Err(StorageError::NotFound(format!("session {id}")));
        }
        Ok(())
    }

    /// Update the session's display title.
    pub async fn update_title(&self, id: Uuid, title: &str) -> Result<(), StorageError> {
        let res = sqlx::query("UPDATE sessions SET title = ? WHERE id = ?")
            .bind(title)
            .bind(id.to_string())
            .execute(&self.pool)
            .await?;
        if res.rows_affected() == 0 {
            return Err(StorageError::NotFound(format!("session {id}")));
        }
        Ok(())
    }
}

#[derive(Clone)]
pub struct MessageRepo {
    pool: SqlitePool,
}

impl MessageRepo {
    pub fn new(pool: SqlitePool) -> Self {
        Self { pool }
    }

    pub async fn list_for_session(&self, session_id: Uuid) -> Result<Vec<Message>, StorageError> {
        let rows = sqlx::query_as::<_, MessageRow>(
            "SELECT id, session_id, role, content, tool_calls, tool_call_id, \
                    tokens_in, tokens_out, parent_id, created_at \
             FROM messages WHERE session_id = ? ORDER BY created_at ASC",
        )
        .bind(session_id.to_string())
        .fetch_all(&self.pool)
        .await?;
        rows.into_iter().map(Message::try_from).collect()
    }

    /// Supprimer les messages anterieurs a une date, sauf les referes par
    /// un autre (`tool_call_id`). Utilise par la compression de conversation :
    /// les vieux tours sont remplaces par un resume, pas effaces en douceur.
    pub async fn delete_before(
        &self,
        session_id: Uuid,
        cutoff: chrono::DateTime<chrono::Utc>,
    ) -> Result<u64, StorageError> {
        let res = sqlx::query(
            "DELETE FROM messages WHERE session_id = ? AND created_at < ?              AND tool_call_id IS NULL",
        )
        .bind(session_id.to_string())
        .bind(cutoff.to_rfc3339())
        .execute(&self.pool)
        .await?;
        Ok(res.rows_affected())
    }

    /// Revenir avant le dernier message de la personne : lui et tout ce qui le
    /// suit disparaissent, et son texte revient pour être corrigé. C'est
    /// « Modifier » — retirer le message de l'écran seulement le laissait en
    /// base, et il repartait au modèle à côté de sa version corrigée.
    pub async fn rewind_last_user(&self, session_id: Uuid) -> Result<Option<String>, StorageError> {
        let dernier: Option<(String, String)> = sqlx::query_as(
            "SELECT content, created_at FROM messages              WHERE session_id = ? AND role = 'user' ORDER BY created_at DESC LIMIT 1",
        )
        .bind(session_id.to_string())
        .fetch_optional(&self.pool)
        .await?;
        let Some((contenu, depuis)) = dernier else {
            return Ok(None);
        };
        sqlx::query("DELETE FROM messages WHERE session_id = ? AND created_at >= ?")
            .bind(session_id.to_string())
            .bind(&depuis)
            .execute(&self.pool)
            .await?;
        Ok(Some(contenu))
    }

    pub async fn append(
        &self,
        session_id: Uuid,
        role: MessageRole,
        content: &str,
    ) -> Result<Message, StorageError> {
        self.append_full(session_id, role, content, None, None, 0, 0, None)
            .await
    }

    #[allow(clippy::too_many_arguments)]
    pub async fn append_full(
        &self,
        session_id: Uuid,
        role: MessageRole,
        content: &str,
        tool_calls: Option<&[ToolCall]>,
        tool_call_id: Option<&str>,
        tokens_in: u64,
        tokens_out: u64,
        parent_id: Option<Uuid>,
    ) -> Result<Message, StorageError> {
        let id = Uuid::new_v4();
        let now = chrono::Utc::now().to_rfc3339();
        let role_token = match role {
            MessageRole::User => "user",
            MessageRole::Assistant => "assistant",
            MessageRole::Tool => "tool",
            MessageRole::System => "system",
        };
        let tool_calls_json = match tool_calls {
            Some(tc) => Some(
                serde_json::to_string(tc)
                    .map_err(|e| StorageError::Decode(format!("tool_calls: {e}")))?,
            ),
            None => None,
        };
        let row = sqlx::query_as::<_, MessageRow>(
            "INSERT INTO messages \
             (id, session_id, role, content, tool_calls, tool_call_id, tokens_in, tokens_out, parent_id, created_at) \
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) \
             RETURNING id, session_id, role, content, tool_calls, tool_call_id, \
                       tokens_in, tokens_out, parent_id, created_at",
        )
        .bind(id.to_string())
        .bind(session_id.to_string())
        .bind(role_token)
        .bind(content)
        .bind(tool_calls_json.as_deref())
        .bind(tool_call_id)
        .bind(tokens_in as i64)
        .bind(tokens_out as i64)
        .bind(parent_id.map(|u| u.to_string()))
        .bind(&now)
        .fetch_one(&self.pool)
        .await?;

        // Keep sessions.last_message_at in sync (best-effort; log on error).
        if let Err(e) = sqlx::query("UPDATE sessions SET last_message_at = ? WHERE id = ?")
            .bind(&now)
            .bind(session_id.to_string())
            .execute(&self.pool)
            .await
        {
            tracing::warn!(error = %e, "failed to bump session last_message_at");
        }

        row.try_into()
    }
}

#[derive(Clone)]
pub struct TaskRepo {
    pool: SqlitePool,
}

impl TaskRepo {
    pub fn new(pool: SqlitePool) -> Self {
        Self { pool }
    }

    pub async fn create(&self, session_id: Uuid) -> Result<Task, StorageError> {
        let id = Uuid::new_v4();
        let row = sqlx::query_as::<_, TaskRow>(
            "INSERT INTO tasks (id, session_id, status, progress, started_at, ended_at, error) \
             VALUES (?, ?, 'pending', 0.0, NULL, NULL, NULL) \
             RETURNING id, session_id, status, progress, started_at, ended_at, error",
        )
        .bind(id.to_string())
        .bind(session_id.to_string())
        .fetch_one(&self.pool)
        .await?;
        row.try_into()
    }

    pub async fn update_status(&self, id: Uuid, status: TaskStatus) -> Result<(), StorageError> {
        let token = match status {
            TaskStatus::Pending => "pending",
            TaskStatus::Running => "running",
            TaskStatus::AwaitingApproval => "awaiting_approval",
            TaskStatus::Completed => "completed",
            TaskStatus::Cancelled => "cancelled",
            TaskStatus::Failed => "failed",
        };
        let now = chrono::Utc::now().to_rfc3339();
        // Set boundary timestamps depending on the transition.
        let (started, ended) = match status {
            TaskStatus::Running => (Some(now.as_str()), None),
            TaskStatus::Completed | TaskStatus::Cancelled | TaskStatus::Failed => {
                (None, Some(now.as_str()))
            }
            _ => (None, None),
        };
        // Preserve the FIRST start/end timestamp: only set when currently
        // NULL, so a Running → AwaitingApproval → Running cycle doesn't
        // overwrite the original started_at.
        let res = sqlx::query(
            "UPDATE tasks SET status = ?, started_at = COALESCE(started_at, ?), \
             ended_at = COALESCE(ended_at, ?) WHERE id = ?",
        )
        .bind(token)
        .bind(started)
        .bind(ended)
        .bind(id.to_string())
        .execute(&self.pool)
        .await?;
        if res.rows_affected() == 0 {
            return Err(StorageError::NotFound(format!("task {id}")));
        }
        Ok(())
    }

    pub async fn set_error(&self, id: Uuid, error: &str) -> Result<(), StorageError> {
        let now = chrono::Utc::now().to_rfc3339();
        let res =
            sqlx::query("UPDATE tasks SET status = 'failed', error = ?, ended_at = ? WHERE id = ?")
                .bind(error)
                .bind(&now)
                .bind(id.to_string())
                .execute(&self.pool)
                .await?;
        if res.rows_affected() == 0 {
            return Err(StorageError::NotFound(format!("task {id}")));
        }
        Ok(())
    }

    pub async fn set_progress(&self, id: Uuid, progress: f32) -> Result<(), StorageError> {
        let res = sqlx::query("UPDATE tasks SET progress = ? WHERE id = ?")
            .bind(progress as f64)
            .bind(id.to_string())
            .execute(&self.pool)
            .await?;
        if res.rows_affected() == 0 {
            return Err(StorageError::NotFound(format!("task {id}")));
        }
        Ok(())
    }

    pub async fn list_for_session(&self, session_id: Uuid) -> Result<Vec<Task>, StorageError> {
        let rows = sqlx::query_as::<_, TaskRow>(
            "SELECT id, session_id, status, progress, started_at, ended_at, error \
             FROM tasks WHERE session_id = ? ORDER BY started_at ASC, id ASC",
        )
        .bind(session_id.to_string())
        .fetch_all(&self.pool)
        .await?;
        rows.into_iter().map(Task::try_from).collect()
    }

    pub async fn get(&self, id: Uuid) -> Result<Task, StorageError> {
        let row = sqlx::query_as::<_, TaskRow>(
            "SELECT id, session_id, status, progress, started_at, ended_at, error \
             FROM tasks WHERE id = ?",
        )
        .bind(id.to_string())
        .fetch_optional(&self.pool)
        .await?;
        match row {
            Some(r) => r.try_into(),
            None => Err(StorageError::NotFound(format!("task {id}"))),
        }
    }
}

#[derive(Clone)]
pub struct ArtifactRepo {
    pool: SqlitePool,
}

impl ArtifactRepo {
    pub fn new(pool: SqlitePool) -> Self {
        Self { pool }
    }

    /// Create an artifact with an auto-generated UUID.
    pub async fn create(
        &self,
        session_id: Uuid,
        kind: ArtifactKind,
        path: &str,
        title: Option<String>,
    ) -> Result<Artifact, StorageError> {
        self.create_with_id(Uuid::new_v4(), session_id, kind, path, title)
            .await
    }

    /// Create an artifact with an explicit ID (used when the agent runtime
    /// generates the artifact and emits `StreamEvent::Artifact` with a
    /// pre-assigned UUID so the path and metadata stay in sync).
    pub async fn create_with_id(
        &self,
        id: Uuid,
        session_id: Uuid,
        kind: ArtifactKind,
        path: &str,
        title: Option<String>,
    ) -> Result<Artifact, StorageError> {
        let now = chrono::Utc::now().to_rfc3339();
        let kind_token = match kind {
            ArtifactKind::Html => "html",
            ArtifactKind::Markdown => "markdown",
            ArtifactKind::PythonText => "python_text",
            ArtifactKind::ImagePng => "image_png",
            ArtifactKind::PlotlyHtml => "plotly_html",
            ArtifactKind::AudioWav => "audio_wav",
        };
        let row = sqlx::query_as::<_, ArtifactRow>(
            "INSERT INTO artifacts (id, session_id, kind, path, title, created_at) \
             VALUES (?, ?, ?, ?, ?, ?) \
             RETURNING id, session_id, kind, path, title, created_at",
        )
        .bind(id.to_string())
        .bind(session_id.to_string())
        .bind(kind_token)
        .bind(path)
        .bind(title.as_deref())
        .bind(&now)
        .fetch_one(&self.pool)
        .await?;
        row.try_into()
    }

    pub async fn list_for_session(&self, session_id: Uuid) -> Result<Vec<Artifact>, StorageError> {
        let rows = sqlx::query_as::<_, ArtifactRow>(
            "SELECT id, session_id, kind, path, title, created_at \
             FROM artifacts WHERE session_id = ? ORDER BY created_at ASC",
        )
        .bind(session_id.to_string())
        .fetch_all(&self.pool)
        .await?;
        rows.into_iter().map(Artifact::try_from).collect()
    }

    pub async fn get(&self, id: Uuid) -> Result<Artifact, StorageError> {
        let row = sqlx::query_as::<_, ArtifactRow>(
            "SELECT id, session_id, kind, path, title, created_at FROM artifacts WHERE id = ?",
        )
        .bind(id.to_string())
        .fetch_optional(&self.pool)
        .await?;
        match row {
            Some(r) => r.try_into(),
            None => Err(StorageError::NotFound(format!("artifact {id}"))),
        }
    }
}

#[derive(Clone)]
pub struct ProviderRepo {
    pool: SqlitePool,
}

impl ProviderRepo {
    pub fn new(pool: SqlitePool) -> Self {
        Self { pool }
    }

    pub async fn list(&self) -> Result<Vec<Provider>, StorageError> {
        let rows = sqlx::query_as::<_, ProviderRow>(
            "SELECT id, kind, engine, endpoint, model, is_active, status, config, created_at, updated_at \
             FROM providers ORDER BY is_active DESC, created_at ASC",
        )
        .fetch_all(&self.pool)
        .await?;
        rows.into_iter().map(Provider::try_from).collect()
    }

    /// Un fournisseur par son identifiant, s'il existe encore.
    pub async fn get(&self, id: Uuid) -> Result<Option<Provider>, StorageError> {
        let row = sqlx::query_as::<_, ProviderRow>(
            "SELECT id, kind, engine, endpoint, model, is_active, status, config, created_at, updated_at              FROM providers WHERE id = ?",
        )
        .bind(id.to_string())
        .fetch_optional(&self.pool)
        .await?;
        row.map(Provider::try_from).transpose()
    }

    /// Return the currently active provider (is_active = 1), if any.
    pub async fn active(&self) -> Result<Option<Provider>, StorageError> {
        let row = sqlx::query_as::<_, ProviderRow>(
            "SELECT id, kind, engine, endpoint, model, is_active, status, config, created_at, updated_at \
             FROM providers WHERE is_active = 1 ORDER BY created_at ASC LIMIT 1",
        )
        .fetch_optional(&self.pool)
        .await?;
        match row {
            Some(r) => Ok(Some(r.try_into()?)),
            None => Ok(None),
        }
    }

    /// Rewrite a provider's endpoint in place (used to repair values written by
    /// an older build). Matching `upsert_local` on the new endpoint would insert
    /// a duplicate instead of fixing the existing row.
    pub async fn set_endpoint(&self, id: Uuid, endpoint: &str) -> Result<(), StorageError> {
        sqlx::query("UPDATE providers SET endpoint = ?, updated_at = ? WHERE id = ?")
            .bind(endpoint)
            .bind(chrono::Utc::now().to_rfc3339())
            .bind(id.to_string())
            .execute(&self.pool)
            .await?;
        Ok(())
    }

    /// Change — ou efface — le modèle de ce fournisseur.
    ///
    /// Effacer sert au démarrage : un nom qui désigne des poids absents du
    /// disque doit disparaître, sinon l'application annonce un modèle installé
    /// que la bibliothèque ne connaît pas, et chaque envoi finit sur « aucun
    /// modèle local n'a répondu ». Les poids ne sont jamais touchés ici : seul
    /// le nom enregistré change.
    pub async fn set_model(&self, id: Uuid, model: Option<&str>) -> Result<(), StorageError> {
        sqlx::query("UPDATE providers SET model = ?, updated_at = ? WHERE id = ?")
            .bind(model)
            .bind(chrono::Utc::now().to_rfc3339())
            .bind(id.to_string())
            .execute(&self.pool)
            .await?;
        Ok(())
    }

    /// Could this name plausibly be loaded by a text-generation server?
    ///
    /// A speech or image checkpoint stored as the chat model makes
    /// llama-server fail to start, and the failure surfaces far away — the
    /// daemon quietly answers with its stub agent instead. That is how a TTS
    /// repo URL ended up as the active chat model with no visible error, so
    /// the check lives at the write, not the read.
    fn is_plausible_chat_model(name: &str) -> bool {
        let n = name.to_ascii_lowercase();
        // A URL is never a local weight path.
        if n.starts_with("http://") || n.starts_with("https://") {
            return false;
        }
        // Formats a text-generation server cannot load. A Piper voice is named
        // after a locale, not its purpose, so only the extension gives it away.
        const NOT_LOADABLE: &[&str] = &[".onnx", ".pt", ".pth", ".bin", ".ckpt"];
        if NOT_LOADABLE.iter().any(|e| n.ends_with(e)) {
            return false;
        }
        const NOT_CHAT: &[&str] = &[
            "-tts",
            "_tts",
            "tts-",
            "xtts",
            "piper",
            "kokoro",
            "parler",
            "bark",
            "musicgen",
            "audioldm",
            "whisper",
            "stable-diffusion",
            "sd_xl",
            "sdxl",
            "z_image",
            "z-image",
            "flux",
            "clipseg",
            "segformer",
            "vae",
            "clip_l",
            "t5xxl",
        ];
        !NOT_CHAT.iter().any(|p| n.contains(p))
    }

    pub async fn upsert_local(
        &self,
        engine: &ProviderEngine,
        endpoint: &str,
        model: Option<String>,
    ) -> Result<Provider, StorageError> {
        if let Some(m) = model.as_deref() {
            if !m.is_empty() && !Self::is_plausible_chat_model(m) {
                return Err(StorageError::Conflict(format!(
                    "« {m} » n'est pas un modèle de conversation : il ne peut pas être \
                     chargé par le moteur de texte. Choisissez un modèle de chat."
                )));
            }
        }
        let engine_token = engine.as_token();
        // Upsert by (kind='local', endpoint): if a local provider with the
        // same endpoint exists, activate it and update the model; otherwise
        // insert a new one as active. We also deactivate other providers so
        // there is at most one active.
        let mut tx = self.pool.begin().await?;
        // Deactivate all existing providers (only one active at a time).
        sqlx::query("UPDATE providers SET is_active = 0")
            .execute(&mut *tx)
            .await?;
        let existing = sqlx::query_as::<_, ProviderRow>(
            "SELECT id, kind, engine, endpoint, model, is_active, status, config, created_at, updated_at \
             FROM providers WHERE kind = 'local' AND endpoint = ? LIMIT 1",
        )
        .bind(endpoint)
        .fetch_optional(&mut *tx)
        .await?;
        let row = if let Some(r) = existing {
            // Update model + activate.
            sqlx::query(
                "UPDATE providers SET engine = ?, model = ?, is_active = 1, updated_at = ? \
                 WHERE id = ?",
            )
            .bind(engine_token)
            .bind(model.as_deref())
            .bind(chrono::Utc::now().to_rfc3339())
            .bind(&r.id)
            .execute(&mut *tx)
            .await?;
            // Re-read the updated row.
            sqlx::query_as::<_, ProviderRow>(
                "SELECT id, kind, engine, endpoint, model, is_active, status, config, created_at, updated_at \
                 FROM providers WHERE id = ?",
            )
            .bind(&r.id)
            .fetch_one(&mut *tx)
            .await?
        } else {
            let id = Uuid::new_v4();
            let now = chrono::Utc::now().to_rfc3339();
            sqlx::query_as::<_, ProviderRow>(
                "INSERT INTO providers (id, kind, engine, endpoint, model, is_active, status, config, created_at, updated_at) \
                 VALUES (?, 'local', ?, ?, ?, 1, 'unknown', NULL, ?, ?) \
                 RETURNING id, kind, engine, endpoint, model, is_active, status, config, created_at, updated_at",
            )
            .bind(id.to_string())
            .bind(engine_token)
            .bind(endpoint)
            .bind(model.as_deref())
            .bind(&now)
            .bind(&now)
            .fetch_one(&mut *tx)
            .await?
        };
        tx.commit().await?;
        row.try_into()
    }

    /// Enregistrer — et activer — un fournisseur distant apporté par une
    /// extension.
    ///
    /// Distinct d'`upsert_local` sur deux points qui comptent. Le `kind` est
    /// `remote` : rien ne tourne sur la machine, et le superviseur n'a donc
    /// aucun processus à surveiller. Et le contrôle « ce nom peut-il être
    /// chargé par un moteur de texte » ne s'applique pas : `anthropic/claude…`
    /// n'est pas un fichier de poids, c'est un identifiant chez le
    /// fournisseur, et le refuser rendrait tout catalogue distant
    /// inutilisable.
    ///
    /// L'identifiant du fournisseur est écrit dans `config` : c'est lui qui,
    /// au moment de parler au modèle, dit quelle clé du trousseau joindre à
    /// la requête.
    pub async fn upsert_cloud(
        &self,
        provider_id: &str,
        endpoint: &str,
        model: &str,
    ) -> Result<Provider, StorageError> {
        let provider_id = provider_id.trim();
        if provider_id.is_empty() {
            return Err(StorageError::Conflict(
                "un fournisseur distant sans identifiant ne peut pas retrouver sa clé".into(),
            ));
        }
        if model.trim().is_empty() {
            return Err(StorageError::Conflict(
                "aucun modèle choisi chez ce fournisseur".into(),
            ));
        }
        let config = serde_json::json!({ "cloud_provider": provider_id }).to_string();
        let now = chrono::Utc::now().to_rfc3339();

        let mut tx = self.pool.begin().await?;
        sqlx::query("UPDATE providers SET is_active = 0")
            .execute(&mut *tx)
            .await?;
        // Un fournisseur par identifiant, pas un par modèle : changer de
        // modèle chez OpenRouter ne doit pas laisser derrière soi une ligne
        // par modèle essayé.
        let existing = sqlx::query_as::<_, ProviderRow>(
            "SELECT id, kind, engine, endpoint, model, is_active, status, config, created_at, updated_at              FROM providers WHERE kind = 'remote' AND config = ? LIMIT 1",
        )
        .bind(&config)
        .fetch_optional(&mut *tx)
        .await?;

        let row = if let Some(r) = existing {
            sqlx::query(
                "UPDATE providers SET engine = ?, endpoint = ?, model = ?, is_active = 1,                  updated_at = ? WHERE id = ?",
            )
            .bind(ProviderEngine::OpenAiCompat.as_token())
            .bind(endpoint)
            .bind(model)
            .bind(&now)
            .bind(&r.id)
            .execute(&mut *tx)
            .await?;
            sqlx::query_as::<_, ProviderRow>(
                "SELECT id, kind, engine, endpoint, model, is_active, status, config, created_at, updated_at                  FROM providers WHERE id = ?",
            )
            .bind(&r.id)
            .fetch_one(&mut *tx)
            .await?
        } else {
            sqlx::query_as::<_, ProviderRow>(
                "INSERT INTO providers (id, kind, engine, endpoint, model, is_active, status, config, created_at, updated_at)                  VALUES (?, 'remote', ?, ?, ?, 1, 'unknown', ?, ?, ?)                  RETURNING id, kind, engine, endpoint, model, is_active, status, config, created_at, updated_at",
            )
            .bind(Uuid::new_v4().to_string())
            .bind(ProviderEngine::OpenAiCompat.as_token())
            .bind(endpoint)
            .bind(model)
            .bind(&config)
            .bind(&now)
            .bind(&now)
            .fetch_one(&mut *tx)
            .await?
        };
        tx.commit().await?;
        row.try_into()
    }

    /// L'identifiant du fournisseur distant porté par ce fournisseur, s'il en
    /// est un. C'est ce que lit la conversation pour savoir quelle clé joindre.
    pub fn cloud_provider_of(provider: &Provider) -> Option<String> {
        provider
            .config
            .as_ref()?
            .get("cloud_provider")?
            .as_str()
            .map(str::to_string)
    }

    /// Mark a provider as active, deactivating all others (single-active rule).
    pub async fn set_active(&self, id: Uuid) -> Result<Provider, StorageError> {
        let mut tx = self.pool.begin().await?;
        sqlx::query("UPDATE providers SET is_active = 0")
            .execute(&mut *tx)
            .await?;
        let res = sqlx::query("UPDATE providers SET is_active = 1 WHERE id = ?")
            .bind(id.to_string())
            .execute(&mut *tx)
            .await?;
        if res.rows_affected() == 0 {
            tx.rollback().await.ok();
            return Err(StorageError::NotFound(format!("provider {id}")));
        }
        let row = sqlx::query_as::<_, ProviderRow>(
            "SELECT id, kind, engine, endpoint, model, is_active, status, config, created_at, updated_at \
             FROM providers WHERE id = ?",
        )
        .bind(id.to_string())
        .fetch_one(&mut *tx)
        .await?;
        tx.commit().await?;
        row.try_into()
    }

    /// Update the health status of a provider by ID (called by healthcheck loops).
    pub async fn set_status(&self, id: Uuid, status: ProviderStatus) -> Result<(), StorageError> {
        let token = match status {
            ProviderStatus::Unknown => "unknown",
            ProviderStatus::Healthy => "healthy",
            ProviderStatus::Unhealthy => "unhealthy",
            ProviderStatus::Starting => "starting",
        };
        let res = sqlx::query("UPDATE providers SET status = ?, updated_at = ? WHERE id = ?")
            .bind(token)
            .bind(chrono::Utc::now().to_rfc3339())
            .bind(id.to_string())
            .execute(&self.pool)
            .await?;
        if res.rows_affected() == 0 {
            return Err(StorageError::NotFound(format!("provider {id}")));
        }
        Ok(())
    }

    /// Update the health status of all local providers with the given engine.
    /// Called by the provider supervisor's healthcheck loop, which tracks
    /// engines (not individual provider UUIDs).
    pub async fn set_status_by_engine(
        &self,
        engine: &ProviderEngine,
        status: ProviderStatus,
    ) -> Result<(), StorageError> {
        let engine_token = engine.as_token();
        let status_token = match status {
            ProviderStatus::Unknown => "unknown",
            ProviderStatus::Healthy => "healthy",
            ProviderStatus::Unhealthy => "unhealthy",
            ProviderStatus::Starting => "starting",
        };
        sqlx::query(
            "UPDATE providers SET status = ?, updated_at = ? WHERE engine = ? AND kind = 'local'",
        )
        .bind(status_token)
        .bind(chrono::Utc::now().to_rfc3339())
        .bind(engine_token)
        .execute(&self.pool)
        .await?;
        Ok(())
    }

    /// Persist arbitrary JSON config for a provider (e.g. model sampling params).
    pub async fn set_config(
        &self,
        id: Uuid,
        config: serde_json::Value,
    ) -> Result<(), StorageError> {
        let config_str =
            serde_json::to_string(&config).map_err(|e| StorageError::Decode(e.to_string()))?;
        let res = sqlx::query("UPDATE providers SET config = ?, updated_at = ? WHERE id = ?")
            .bind(config_str)
            .bind(chrono::Utc::now().to_rfc3339())
            .bind(id.to_string())
            .execute(&self.pool)
            .await?;
        if res.rows_affected() == 0 {
            return Err(StorageError::NotFound(format!("provider {id}")));
        }
        Ok(())
    }
}

// ============================================================================
// SSH servers (feature gate: `ssh-connector`)
// ============================================================================

#[cfg(feature = "ssh-connector")]
const SSH_COLS: &str = "id, name, description, host, port, username, auth_method, secret_ref, \
    key_path, jump_json, host_key_algo, host_key_sha256, host_key_verified, ai_access, \
    capabilities, scope, status, enabled, last_connected_at, created_at, updated_at";

#[cfg(feature = "ssh-connector")]
/// Fields needed to insert a new SSH server (secrets are keychain refs only).
pub struct NewSshServer {
    pub name: String,
    pub description: String,
    pub host: String,
    pub port: u16,
    pub username: String,
    pub auth_method: SshAuthMethod,
    pub secret_ref: Option<String>,
    pub key_path: Option<String>,
    pub jump: Option<SshJump>,
    pub host_key_algo: Option<String>,
    pub host_key_sha256: Option<String>,
    pub host_key_verified: bool,
    pub capabilities: Option<serde_json::Value>,
    pub scope: ExtensionScope,
}

#[cfg(feature = "ssh-connector")]
/// Editable metadata for `update` (each `Some` field is applied).
#[derive(Default)]
pub struct SshServerPatch {
    pub name: Option<String>,
    pub description: Option<String>,
    pub host: Option<String>,
    pub port: Option<u16>,
    pub username: Option<String>,
    pub key_path: Option<String>,
}

#[cfg(feature = "ssh-connector")]
#[derive(Clone)]
pub struct SshServerRepo {
    pool: SqlitePool,
}

#[cfg(feature = "ssh-connector")]
impl SshServerRepo {
    pub fn new(pool: SqlitePool) -> Self {
        Self { pool }
    }

    pub async fn list(&self) -> Result<Vec<SshServer>, StorageError> {
        let rows = sqlx::query_as::<_, SshServerRow>(&format!(
            "SELECT {SSH_COLS} FROM ssh_servers ORDER BY name ASC"
        ))
        .fetch_all(&self.pool)
        .await?;
        rows.into_iter().map(SshServer::try_from).collect()
    }

    pub async fn list_for_scope(
        &self,
        scope: ExtensionScope,
    ) -> Result<Vec<SshServer>, StorageError> {
        let rows = sqlx::query_as::<_, SshServerRow>(&format!(
            "SELECT {SSH_COLS} FROM ssh_servers WHERE scope = ? ORDER BY name ASC"
        ))
        .bind(scope_token(scope))
        .fetch_all(&self.pool)
        .await?;
        rows.into_iter().map(SshServer::try_from).collect()
    }

    pub async fn get(&self, id: Uuid) -> Result<SshServer, StorageError> {
        let row = sqlx::query_as::<_, SshServerRow>(&format!(
            "SELECT {SSH_COLS} FROM ssh_servers WHERE id = ?"
        ))
        .bind(id.to_string())
        .fetch_optional(&self.pool)
        .await?
        .ok_or_else(|| StorageError::NotFound(format!("ssh_server {id}")))?;
        SshServer::try_from(row)
    }

    /// Fetch the keychain reference for a server (used by the connect path to
    /// resolve the secret). Never returned across the serde boundary.
    pub async fn secret_ref(&self, id: Uuid) -> Result<Option<String>, StorageError> {
        let r: Option<(Option<String>,)> =
            sqlx::query_as("SELECT secret_ref FROM ssh_servers WHERE id = ?")
                .bind(id.to_string())
                .fetch_optional(&self.pool)
                .await?;
        Ok(r.and_then(|t| t.0))
    }

    pub async fn create(&self, new: NewSshServer) -> Result<SshServer, StorageError> {
        let id = Uuid::new_v4();
        let now = chrono::Utc::now().to_rfc3339();
        let jump_json = match &new.jump {
            Some(j) => Some(
                serde_json::to_string(j).map_err(|e| StorageError::Decode(format!("jump: {e}")))?,
            ),
            None => None,
        };
        let caps_json = match &new.capabilities {
            Some(c) => Some(
                serde_json::to_string(c)
                    .map_err(|e| StorageError::Decode(format!("capabilities: {e}")))?,
            ),
            None => None,
        };
        let row = sqlx::query_as::<_, SshServerRow>(&format!(
            "INSERT INTO ssh_servers (id, name, description, host, port, username, auth_method, \
             secret_ref, key_path, jump_json, host_key_algo, host_key_sha256, host_key_verified, \
             ai_access, capabilities, scope, status, enabled, last_connected_at, created_at, updated_at) \
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'none', ?, ?, 'ok', 1, NULL, ?, ?) \
             RETURNING {SSH_COLS}"
        ))
        .bind(id.to_string())
        .bind(&new.name)
        .bind(&new.description)
        .bind(&new.host)
        .bind(new.port as i64)
        .bind(&new.username)
        .bind(auth_method_token(new.auth_method))
        .bind(&new.secret_ref)
        .bind(&new.key_path)
        .bind(&jump_json)
        .bind(&new.host_key_algo)
        .bind(&new.host_key_sha256)
        .bind(new.host_key_verified as i64)
        .bind(&caps_json)
        .bind(scope_token(new.scope))
        .bind(&now)
        .bind(&now)
        .fetch_one(&self.pool)
        .await
        .map_err(map_unique)?;
        SshServer::try_from(row)
    }

    pub async fn update(&self, id: Uuid, patch: SshServerPatch) -> Result<SshServer, StorageError> {
        let cur = self.get(id).await?;
        let name = patch.name.unwrap_or(cur.name);
        let description = patch.description.unwrap_or(cur.description);
        let host = patch.host.unwrap_or(cur.host);
        let port = patch.port.unwrap_or(cur.port);
        let username = patch.username.unwrap_or(cur.username);
        let key_path = patch.key_path.or(cur.key_path);
        let row = sqlx::query_as::<_, SshServerRow>(&format!(
            "UPDATE ssh_servers SET name = ?, description = ?, host = ?, port = ?, username = ?, \
             key_path = ?, updated_at = ? WHERE id = ? RETURNING {SSH_COLS}"
        ))
        .bind(&name)
        .bind(&description)
        .bind(&host)
        .bind(port as i64)
        .bind(&username)
        .bind(&key_path)
        .bind(chrono::Utc::now().to_rfc3339())
        .bind(id.to_string())
        .fetch_one(&self.pool)
        .await
        .map_err(map_unique)?;
        SshServer::try_from(row)
    }

    /// The AI-write path: replace a server's free-text description.
    pub async fn update_description(
        &self,
        id: Uuid,
        text: &str,
    ) -> Result<SshServer, StorageError> {
        self.simple_set(id, "description = ?", text).await
    }

    pub async fn set_ai_access(
        &self,
        id: Uuid,
        level: SshAiAccess,
    ) -> Result<SshServer, StorageError> {
        self.simple_set(id, "ai_access = ?", ai_access_token(level))
            .await
    }

    pub async fn set_status(&self, id: Uuid, status: SshStatus) -> Result<(), StorageError> {
        sqlx::query("UPDATE ssh_servers SET status = ?, updated_at = ? WHERE id = ?")
            .bind(ssh_status_token(status))
            .bind(chrono::Utc::now().to_rfc3339())
            .bind(id.to_string())
            .execute(&self.pool)
            .await?;
        Ok(())
    }

    /// Point a server at its keychain secret (or clear it). The value is a
    /// keychain reference, never the secret itself.
    pub async fn set_secret_ref(
        &self,
        id: Uuid,
        secret_ref: Option<String>,
    ) -> Result<(), StorageError> {
        sqlx::query("UPDATE ssh_servers SET secret_ref = ?, updated_at = ? WHERE id = ?")
            .bind(secret_ref)
            .bind(chrono::Utc::now().to_rfc3339())
            .bind(id.to_string())
            .execute(&self.pool)
            .await?;
        Ok(())
    }

    pub async fn set_capabilities(
        &self,
        id: Uuid,
        caps: &serde_json::Value,
    ) -> Result<(), StorageError> {
        let json =
            serde_json::to_string(caps).map_err(|e| StorageError::Decode(format!("caps: {e}")))?;
        sqlx::query("UPDATE ssh_servers SET capabilities = ?, updated_at = ? WHERE id = ?")
            .bind(json)
            .bind(chrono::Utc::now().to_rfc3339())
            .bind(id.to_string())
            .execute(&self.pool)
            .await?;
        Ok(())
    }

    pub async fn set_last_connected(&self, id: Uuid) -> Result<(), StorageError> {
        let now = chrono::Utc::now().to_rfc3339();
        sqlx::query(
            "UPDATE ssh_servers SET last_connected_at = ?, status = 'ok', updated_at = ? WHERE id = ?",
        )
        .bind(&now)
        .bind(&now)
        .bind(id.to_string())
        .execute(&self.pool)
        .await?;
        Ok(())
    }

    pub async fn set_enabled(&self, id: Uuid, enabled: bool) -> Result<(), StorageError> {
        sqlx::query("UPDATE ssh_servers SET enabled = ?, updated_at = ? WHERE id = ?")
            .bind(enabled as i64)
            .bind(chrono::Utc::now().to_rfc3339())
            .bind(id.to_string())
            .execute(&self.pool)
            .await?;
        Ok(())
    }

    /// Delete a server, returning its freed `secret_ref` (if any) so the caller
    /// can remove it from the keychain. Storage never touches the keychain.
    pub async fn delete(&self, id: Uuid) -> Result<Option<String>, StorageError> {
        let secret = self.secret_ref(id).await?;
        sqlx::query("DELETE FROM ssh_servers WHERE id = ?")
            .bind(id.to_string())
            .execute(&self.pool)
            .await?;
        Ok(secret)
    }

    async fn simple_set(
        &self,
        id: Uuid,
        set_clause: &str,
        value: impl Into<String>,
    ) -> Result<SshServer, StorageError> {
        let row = sqlx::query_as::<_, SshServerRow>(&format!(
            "UPDATE ssh_servers SET {set_clause}, updated_at = ? WHERE id = ? RETURNING {SSH_COLS}"
        ))
        .bind(value.into())
        .bind(chrono::Utc::now().to_rfc3339())
        .bind(id.to_string())
        .fetch_optional(&self.pool)
        .await?
        .ok_or_else(|| StorageError::NotFound(format!("ssh_server {id}")))?;
        SshServer::try_from(row)
    }
}

#[cfg(feature = "ssh-connector")]
/// Map a UNIQUE-constraint violation to a friendly Conflict error.
fn map_unique(e: sqlx::Error) -> StorageError {
    if let sqlx::Error::Database(db) = &e {
        if db.message().contains("UNIQUE") {
            return StorageError::Conflict("an SSH server with that name already exists".into());
        }
    }
    StorageError::from(e)
}

// ============================================================================
// Convenience bundle: one struct holding all repos over a shared pool.
// ============================================================================

// ============================================================================
// Extensions
// ============================================================================

/// A persisted extension: identity plus the state only the user can set
/// (scope, enabled, granted permissions). Descriptive metadata — description,
/// author, which components it ships — is deliberately *not* stored: it is
/// re-read from the manifest at `manifest_path`, which is the source of truth
/// and therefore cannot drift out of sync with the row.
#[derive(Debug, Clone)]
pub struct ExtensionRecord {
    pub id: Uuid,
    pub name: String,
    pub version: String,
    pub api_version: String,
    pub kind: ExtensionKind,
    pub scope: ExtensionScope,
    pub ecosystem: ExtensionEcosystem,
    /// `owner/repo`, a git URL, or a local path — whatever the user installed from.
    pub source: Option<String>,
    pub manifest_path: String,
    pub enabled: bool,
    pub requested: Vec<Permission>,
    pub granted: Vec<Permission>,
    /// Demandées par le manifeste, jamais soumises à l'utilisateur. Une
    /// extension active qui en garde une ne fonctionne qu'à moitié, sans que
    /// personne ait rien refusé.
    pub undecided: Vec<Permission>,
    pub created_at: chrono::DateTime<chrono::Utc>,
    pub updated_at: chrono::DateTime<chrono::Utc>,
}

/// What `upsert` needs to record an install.
#[derive(Debug, Clone)]
pub struct NewExtension {
    pub name: String,
    pub version: String,
    pub api_version: String,
    pub kind: ExtensionKind,
    pub scope: ExtensionScope,
    pub ecosystem: ExtensionEcosystem,
    pub source: Option<String>,
    pub manifest_path: String,
    /// Permissions the manifest asks for. Stored as requested-but-not-granted;
    /// the user grants them separately via `set_granted`.
    pub requested: Vec<Permission>,
}

const EXT_COLS: &str = "id, name, version, api_version, kind, scope, ecosystem, source, \
                        manifest_path, enabled, created_at, updated_at";

#[derive(Clone)]
pub struct ExtensionRepo {
    pool: SqlitePool,
}

impl ExtensionRepo {
    pub fn new(pool: SqlitePool) -> Self {
        Self { pool }
    }

    pub async fn list(&self) -> Result<Vec<ExtensionRecord>, StorageError> {
        let rows = sqlx::query_as::<_, ExtensionRow>(sqlx::AssertSqlSafe(format!(
            "SELECT {EXT_COLS} FROM extensions ORDER BY name ASC"
        )))
        .fetch_all(&self.pool)
        .await?;
        let mut out = Vec::with_capacity(rows.len());
        for r in rows {
            out.push(self.hydrate(r).await?);
        }
        Ok(out)
    }

    pub async fn get(&self, id: Uuid) -> Result<Option<ExtensionRecord>, StorageError> {
        let row = sqlx::query_as::<_, ExtensionRow>(sqlx::AssertSqlSafe(format!(
            "SELECT {EXT_COLS} FROM extensions WHERE id = ?"
        )))
        .bind(id.to_string())
        .fetch_optional(&self.pool)
        .await?;
        match row {
            Some(r) => Ok(Some(self.hydrate(r).await?)),
            None => Ok(None),
        }
    }

    pub async fn get_by_name(
        &self,
        name: &str,
        scope: ExtensionScope,
    ) -> Result<Option<ExtensionRecord>, StorageError> {
        let row = sqlx::query_as::<_, ExtensionRow>(sqlx::AssertSqlSafe(format!(
            "SELECT {EXT_COLS} FROM extensions WHERE name = ? AND scope = ?"
        )))
        .bind(name)
        .bind(scope_token(scope))
        .fetch_optional(&self.pool)
        .await?;
        match row {
            Some(r) => Ok(Some(self.hydrate(r).await?)),
            None => Ok(None),
        }
    }

    /// Insert or update by `(name, scope)` — the table's unique key. Upsert
    /// rather than insert so re-installing over an existing copy (an update)
    /// keeps the same id, and with it the permissions the user already granted.
    pub async fn upsert(&self, new: NewExtension) -> Result<ExtensionRecord, StorageError> {
        let now = chrono::Utc::now().to_rfc3339();
        let mut tx = self.pool.begin().await?;

        let existing = sqlx::query_as::<_, ExtensionRow>(sqlx::AssertSqlSafe(format!(
            "SELECT {EXT_COLS} FROM extensions WHERE name = ? AND scope = ?"
        )))
        .bind(&new.name)
        .bind(scope_token(new.scope))
        .fetch_optional(&mut *tx)
        .await?;

        let id = match &existing {
            Some(r) => uid(&r.id)?,
            None => Uuid::new_v4(),
        };

        if existing.is_some() {
            sqlx::query(
                "UPDATE extensions SET version = ?, api_version = ?, kind = ?, ecosystem = ?, \
                 source = ?, manifest_path = ?, updated_at = ? WHERE id = ?",
            )
            .bind(&new.version)
            .bind(&new.api_version)
            .bind(extension_kind_token(&new.kind))
            .bind(new.ecosystem.as_str())
            .bind(new.source.as_deref())
            .bind(&new.manifest_path)
            .bind(&now)
            .bind(id.to_string())
            .execute(&mut *tx)
            .await?;
        } else {
            sqlx::query(
                "INSERT INTO extensions \
                 (id, name, version, api_version, kind, scope, ecosystem, source, manifest_path, \
                  enabled, created_at, updated_at) \
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)",
            )
            .bind(id.to_string())
            .bind(&new.name)
            .bind(&new.version)
            .bind(&new.api_version)
            .bind(extension_kind_token(&new.kind))
            .bind(scope_token(new.scope))
            .bind(new.ecosystem.as_str())
            .bind(new.source.as_deref())
            .bind(&new.manifest_path)
            .bind(&now)
            .bind(&now)
            .execute(&mut *tx)
            .await?;
        }

        // Re-declare the requested set. Rows the manifest no longer asks for
        // are dropped; rows it still asks for keep their `granted` value, so an
        // update does not silently re-prompt for permissions already approved.
        let requested: Vec<&'static str> = new.requested.iter().map(permission_token).collect();
        if requested.is_empty() {
            sqlx::query("DELETE FROM extension_permissions WHERE extension_id = ?")
                .bind(id.to_string())
                .execute(&mut *tx)
                .await?;
        } else {
            let placeholders = vec!["?"; requested.len()].join(", ");
            let prune_sql = format!(
                "DELETE FROM extension_permissions \
                 WHERE extension_id = ? AND permission NOT IN ({placeholders})"
            );
            let mut del = sqlx::query(sqlx::AssertSqlSafe(prune_sql)).bind(id.to_string());
            for p in &requested {
                del = del.bind(*p);
            }
            del.execute(&mut *tx).await?;

            for p in &requested {
                sqlx::query(
                    "INSERT INTO extension_permissions (id, extension_id, permission, requested, granted) \
                     VALUES (?, ?, ?, 1, 0) \
                     ON CONFLICT(extension_id, permission) DO UPDATE SET requested = 1",
                )
                .bind(Uuid::new_v4().to_string())
                .bind(id.to_string())
                .bind(*p)
                .execute(&mut *tx)
                .await?;
            }
        }

        // Install history — one row per install/update attempt.
        sqlx::query(
            "INSERT INTO extension_installs (id, extension_id, installed_by, scope, status, log, created_at, completed_at) \
             VALUES (?, ?, NULL, ?, 'installed', ?, ?, ?)",
        )
        .bind(Uuid::new_v4().to_string())
        .bind(id.to_string())
        .bind(scope_token(new.scope))
        .bind(new.source.as_deref())
        .bind(&now)
        .bind(&now)
        .execute(&mut *tx)
        .await?;

        tx.commit().await?;

        self.get(id)
            .await?
            .ok_or_else(|| StorageError::Decode("extension vanished after upsert".into()))
    }

    pub async fn set_enabled(&self, id: Uuid, enabled: bool) -> Result<(), StorageError> {
        sqlx::query("UPDATE extensions SET enabled = ?, updated_at = ? WHERE id = ?")
            .bind(i64::from(enabled))
            .bind(chrono::Utc::now().to_rfc3339())
            .bind(id.to_string())
            .execute(&self.pool)
            .await?;
        Ok(())
    }

    /// Replace the granted set. Anything not listed is revoked, so the modal
    /// can send the user's full decision in one call.
    pub async fn set_granted(&self, id: Uuid, granted: &[Permission]) -> Result<(), StorageError> {
        let now = chrono::Utc::now().to_rfc3339();
        let mut tx = self.pool.begin().await?;
        sqlx::query(
            "UPDATE extension_permissions SET granted = 0, decided_at = ? WHERE extension_id = ?",
        )
        .bind(&now)
        .bind(id.to_string())
        .execute(&mut *tx)
        .await?;
        for p in granted {
            sqlx::query(
                "INSERT INTO extension_permissions (id, extension_id, permission, requested, granted, decided_at) \
                 VALUES (?, ?, ?, 1, 1, ?) \
                 ON CONFLICT(extension_id, permission) DO UPDATE SET granted = 1, decided_at = excluded.decided_at",
            )
            .bind(Uuid::new_v4().to_string())
            .bind(id.to_string())
            .bind(permission_token(p))
            .bind(&now)
            .execute(&mut *tx)
            .await?;
        }
        tx.commit().await?;
        Ok(())
    }

    /// Delete the row. `ON DELETE CASCADE` takes the permission and install
    /// history rows with it; removing files on disk is the caller's job.
    pub async fn delete(&self, id: Uuid) -> Result<(), StorageError> {
        sqlx::query("DELETE FROM extensions WHERE id = ?")
            .bind(id.to_string())
            .execute(&self.pool)
            .await?;
        Ok(())
    }

    async fn hydrate(&self, r: ExtensionRow) -> Result<ExtensionRecord, StorageError> {
        let id = uid(&r.id)?;
        let perms = sqlx::query_as::<_, ExtensionPermissionRow>(
            "SELECT permission, granted, decided_at FROM extension_permissions \
             WHERE extension_id = ? ORDER BY permission ASC",
        )
        .bind(&r.id)
        .fetch_all(&self.pool)
        .await?;
        Ok(ExtensionRecord {
            id,
            name: r.name,
            version: r.version,
            api_version: r.api_version,
            kind: ExtensionKind::from_token(&r.kind),
            scope: ExtensionScope::from_token(&r.scope),
            ecosystem: ExtensionEcosystem::from_token(&r.ecosystem),
            source: r.source,
            manifest_path: r.manifest_path,
            enabled: bool_from_i64(r.enabled),
            requested: perms
                .iter()
                .map(|p| Permission::from_token(&p.permission))
                .collect(),
            granted: perms
                .iter()
                .filter(|p| bool_from_i64(p.granted))
                .map(|p| Permission::from_token(&p.permission))
                .collect(),
            undecided: perms
                .iter()
                .filter(|p| p.decided_at.is_none())
                .map(|p| Permission::from_token(&p.permission))
                .collect(),
            created_at: dt(&r.created_at)?,
            updated_at: dt(&r.updated_at)?,
        })
    }
}

/// All repositories sharing one `SqlitePool`. Callers (daemon, remote-server,
/// desktop in-process core) typically hold one of these.
#[derive(Clone)]
pub struct Storage {
    pub projects: ProjectRepo,
    pub sessions: SessionRepo,
    pub messages: MessageRepo,
    pub tasks: TaskRepo,
    pub artifacts: ArtifactRepo,
    pub providers: ProviderRepo,
    pub extensions: ExtensionRepo,
    /// Ce que Locaryn retient de la personne, d'une conversation à l'autre.
    pub memory: crate::memory::MemoryRepo,
    /// Vitesses mesurées des modèles sur cette machine.
    pub metrics: crate::metrics::MetricsRepo,
    /// Les figures : un rôle, ses consignes, ses conversations.
    pub figures: crate::figures::FigureRepo,
    /// Les documents d'un projet, découpés et rangés pour être retrouvés.
    pub rag: crate::rag::RagRepo,
    /// Ce qu'il faut savoir pour travailler sur un projet, et qui a le droit
    /// de le savoir : la machine, le compte, ou tous ses collaborateurs.
    pub project_context: crate::project_context::ProjectContextRepo,
    #[cfg(feature = "ssh-connector")]
    pub ssh_servers: SshServerRepo,
}

impl Storage {
    /// La permission en vigueur dans une conversation : son exception d'abord,
    /// sinon celle du projet qui la porte. `None` si l'une est illisible.
    pub async fn session_trust(&self, session: Uuid) -> Option<TrustLevel> {
        let session = self.sessions.get(session).await.ok()?;
        match session.trust_override {
            Some(t) => Some(t),
            None => {
                let projet = self.projects.get(session.project_id).await.ok()?;
                Some(projet.trust_level)
            }
        }
    }

    pub fn new(pool: SqlitePool) -> Self {
        Self {
            projects: ProjectRepo::new(pool.clone()),
            sessions: SessionRepo::new(pool.clone()),
            messages: MessageRepo::new(pool.clone()),
            tasks: TaskRepo::new(pool.clone()),
            artifacts: ArtifactRepo::new(pool.clone()),
            providers: ProviderRepo::new(pool.clone()),
            extensions: ExtensionRepo::new(pool.clone()),
            memory: crate::memory::MemoryRepo::new(pool.clone()),
            metrics: crate::metrics::MetricsRepo::new(pool.clone()),
            figures: crate::figures::FigureRepo::new(pool.clone()),
            project_context: crate::project_context::ProjectContextRepo::new(pool.clone()),
            rag: crate::rag::RagRepo::new(pool.clone()),
            #[cfg(feature = "ssh-connector")]
            ssh_servers: SshServerRepo::new(pool),
        }
    }
}

#[cfg(all(test, feature = "ssh-connector"))]
mod ssh_tests {
    use super::*;
    use locaryn_shared_types::{ExtensionScope, SshAiAccess, SshAuthMethod};

    fn new_server(name: &str) -> NewSshServer {
        NewSshServer {
            name: name.into(),
            description: "seeded".into(),
            host: "10.0.0.4".into(),
            port: 22,
            username: "deploy".into(),
            auth_method: SshAuthMethod::Agent,
            secret_ref: None,
            key_path: None,
            jump: None,
            host_key_algo: Some("ssh-ed25519".into()),
            host_key_sha256: Some("abc123".into()),
            host_key_verified: true,
            capabilities: None,
            scope: ExtensionScope::User,
        }
    }

    #[tokio::test]
    async fn create_list_update_delete() {
        let pool = crate::open_in_memory().await.unwrap();
        let repo = SshServerRepo::new(pool);

        let s = repo.create(new_server("web-prod")).await.unwrap();
        assert_eq!(s.name, "web-prod");
        assert_eq!(s.ai_access, SshAiAccess::None);
        assert!(s.host_key_verified);

        let all = repo.list().await.unwrap();
        assert_eq!(all.len(), 1);

        let updated = repo
            .update_description(s.id, "Ubuntu 22.04, read+write, no sudo")
            .await
            .unwrap();
        assert_eq!(updated.description, "Ubuntu 22.04, read+write, no sudo");

        let widened = repo
            .set_ai_access(s.id, SshAiAccess::ReadOnly)
            .await
            .unwrap();
        assert_eq!(widened.ai_access, SshAiAccess::ReadOnly);

        // UNIQUE(name, scope) enforced.
        assert!(repo.create(new_server("web-prod")).await.is_err());

        let freed = repo.delete(s.id).await.unwrap();
        assert_eq!(freed, None); // agent auth → no secret_ref
        assert_eq!(repo.list().await.unwrap().len(), 0);
    }
}

#[cfg(test)]
mod extension_tests {
    use super::*;

    fn new_ext(name: &str) -> NewExtension {
        NewExtension {
            name: name.into(),
            version: "1.0.0".into(),
            api_version: "0.1".into(),
            kind: ExtensionKind::Plugin,
            scope: ExtensionScope::User,
            ecosystem: ExtensionEcosystem::ClaudeCode,
            source: Some(format!("github:acme/{name}")),
            manifest_path: format!("/plugins/{name}/morph.json"),
            requested: vec![Permission::Mcp, Permission::FilesRead],
        }
    }

    #[tokio::test]
    async fn install_enable_grant_remove() {
        let pool = crate::open_in_memory().await.unwrap();
        let repo = ExtensionRepo::new(pool);

        let e = repo.upsert(new_ext("code-review")).await.unwrap();
        assert_eq!(e.name, "code-review");
        assert_eq!(e.ecosystem, ExtensionEcosystem::ClaudeCode);
        // An install never enables itself: permissions come first.
        assert!(!e.enabled);
        assert_eq!(e.requested.len(), 2);
        assert!(e.granted.is_empty());

        repo.set_granted(e.id, &[Permission::Mcp]).await.unwrap();
        let after = repo.get(e.id).await.unwrap().unwrap();
        assert_eq!(after.granted, vec![Permission::Mcp]);

        repo.set_enabled(e.id, true).await.unwrap();
        assert!(repo.get(e.id).await.unwrap().unwrap().enabled);

        assert_eq!(repo.list().await.unwrap().len(), 1);
        repo.delete(e.id).await.unwrap();
        assert!(repo.list().await.unwrap().is_empty());
    }

    #[tokio::test]
    async fn reinstalling_keeps_the_permissions_already_granted() {
        let pool = crate::open_in_memory().await.unwrap();
        let repo = ExtensionRepo::new(pool);

        let e = repo.upsert(new_ext("tool")).await.unwrap();
        repo.set_granted(e.id, &[Permission::Mcp]).await.unwrap();
        repo.set_enabled(e.id, true).await.unwrap();

        // An update: same name and scope, newer version.
        let mut next = new_ext("tool");
        next.version = "2.0.0".into();
        let updated = repo.upsert(next).await.unwrap();

        // Same row, so the user is not asked to approve the same thing twice.
        assert_eq!(updated.id, e.id);
        assert_eq!(updated.version, "2.0.0");
        assert_eq!(updated.granted, vec![Permission::Mcp]);
        assert!(updated.enabled);
        assert_eq!(repo.list().await.unwrap().len(), 1);
    }

    #[tokio::test]
    async fn a_permission_the_manifest_dropped_is_forgotten() {
        let pool = crate::open_in_memory().await.unwrap();
        let repo = ExtensionRepo::new(pool);

        let e = repo.upsert(new_ext("shrinking")).await.unwrap();
        repo.set_granted(e.id, &[Permission::Mcp, Permission::FilesRead])
            .await
            .unwrap();

        let mut next = new_ext("shrinking");
        next.requested = vec![Permission::FilesRead];
        let updated = repo.upsert(next).await.unwrap();

        assert_eq!(updated.requested, vec![Permission::FilesRead]);
        assert_eq!(updated.granted, vec![Permission::FilesRead]);
    }

    #[tokio::test]
    async fn the_same_name_may_live_in_two_scopes() {
        let pool = crate::open_in_memory().await.unwrap();
        let repo = ExtensionRepo::new(pool);

        repo.upsert(new_ext("shared")).await.unwrap();
        let mut ws = new_ext("shared");
        ws.scope = ExtensionScope::Workspace;
        repo.upsert(ws).await.unwrap();

        assert_eq!(repo.list().await.unwrap().len(), 2);
        let user = repo
            .get_by_name("shared", ExtensionScope::User)
            .await
            .unwrap()
            .unwrap();
        let workspace = repo
            .get_by_name("shared", ExtensionScope::Workspace)
            .await
            .unwrap()
            .unwrap();
        assert_ne!(user.id, workspace.id);
    }
}

#[cfg(test)]
mod chat_model_guard {
    use super::ProviderRepo;

    /// Built from the value that actually broke the daemon: a TTS repo URL
    /// stored as the chat model, which made llama-server fail to start and the
    /// agent silently degrade to its stub.
    #[test]
    fn speech_image_and_url_models_are_refused_as_chat_models() {
        for bad in [
            "https://huggingface.co/Qwen/Qwen3-TTS-12Hz-0.6B-Base",
            "Qwen__Qwen3-TTS-12Hz-0.6B-Base",
            "fr_FR-siwis-medium.onnx",
            "xtts_v2",
            "hexgrad__Kokoro-82M",
            "z_image_turbo-Q8_0.gguf",
            "sd_xl_turbo_1.0.q8_0.gguf",
            "flux1-schnell-Q4_0.gguf",
            "Systran--faster-whisper-small",
        ] {
            assert!(
                !ProviderRepo::is_plausible_chat_model(bad),
                "{bad} devrait être refusé comme modèle de chat"
            );
        }
    }

    #[test]
    fn real_chat_models_are_accepted() {
        for good in [
            "qwen2.5:3b",
            "Qwen3-4B-Instruct-2507-Q4_K_M.gguf",
            "Meta-Llama-3.1-8B-Instruct-Q4_K_M.gguf",
            "mistral-7b-instruct-v0.2.Q5_K_M.gguf",
            "phi-3-mini-4k-instruct.gguf",
        ] {
            assert!(
                ProviderRepo::is_plausible_chat_model(good),
                "{good} devrait être accepté"
            );
        }
    }
}

/// La première phrase d'une conversation, ramenée à un titre de liste.
///
/// On coupe sur un mot entier : une phrase tronquée au milieu d'un mot se lit
/// comme une erreur d'affichage.
pub fn resumer_pour_titre(texte: &str) -> String {
    const MAX: usize = 60;
    let une_ligne = texte.split_whitespace().collect::<Vec<_>>().join(" ");
    if une_ligne.chars().count() <= MAX {
        return une_ligne;
    }
    let mut sortie = String::new();
    for mot in une_ligne.split(' ') {
        if sortie.chars().count() + mot.chars().count() + 1 > MAX {
            break;
        }
        if !sortie.is_empty() {
            sortie.push(' ');
        }
        sortie.push_str(mot);
    }
    if sortie.is_empty() {
        sortie = une_ligne.chars().take(MAX).collect();
    }
    format!("{sortie}…")
}

#[cfg(test)]
mod titre_tests {
    use super::resumer_pour_titre;

    #[test]
    fn une_phrase_courte_passe_telle_quelle() {
        assert_eq!(
            resumer_pour_titre("Bonjour, qui es-tu ?"),
            "Bonjour, qui es-tu ?"
        );
    }

    #[test]
    fn les_retours_a_la_ligne_disparaissent() {
        assert_eq!(
            resumer_pour_titre(
                "  deux
  lignes  "
            ),
            "deux lignes"
        );
    }

    #[test]
    fn une_phrase_longue_est_coupee_sur_un_mot() {
        let t = resumer_pour_titre(
            "Explique-moi comment fonctionne la génération d'images par diffusion latente, en détail",
        );
        assert!(t.ends_with('…'), "{t}");
        assert!(t.chars().count() <= 61, "{t}");
        assert!(!t.contains("diffusio…"), "coupé au milieu d'un mot : {t}");
    }

    #[test]
    fn un_mot_unique_plus_long_que_la_limite_est_coupe_quand_meme() {
        let t = resumer_pour_titre(&"a".repeat(200));
        assert!(t.chars().count() <= 61);
    }
}

#[cfg(test)]
mod fournisseurs_distants_tests {
    use super::ProviderRepo;
    use locaryn_shared_types::{ProviderEngine, ProviderKind};

    async fn depot_fournisseurs() -> ProviderRepo {
        let pool = crate::open(std::path::Path::new(":memory:")).await.unwrap();
        ProviderRepo::new(pool)
    }

    /// Un modèle distant porte un identifiant de fournisseur, pas un nom de
    /// fichier. Le contrôle « ce nom est-il chargeable par un moteur de
    /// texte » n'a donc pas à s'appliquer — sinon aucun catalogue distant ne
    /// serait utilisable.
    #[tokio::test]
    async fn un_modele_distant_sactive_avec_son_identifiant() {
        let d = depot_fournisseurs().await;
        let p = d
            .upsert_cloud(
                "passerelle",
                "http://localhost:8899",
                "anthropic/claude-opus-5",
            )
            .await
            .expect("le fournisseur distant doit s'enregistrer");
        assert!(p.is_active);
        assert_eq!(p.kind, ProviderKind::Remote);
        assert_eq!(p.model.as_deref(), Some("anthropic/claude-opus-5"));
        assert_eq!(
            ProviderRepo::cloud_provider_of(&p).as_deref(),
            Some("passerelle"),
            "sans ce marqueur, la conversation ne sait pas quelle clé joindre"
        );
    }

    /// Changer de modèle chez le même fournisseur met à jour la ligne au lieu
    /// d'en ajouter une : sinon la liste des fournisseurs enflerait d'une
    /// entrée par modèle essayé.
    #[tokio::test]
    async fn changer_de_modele_ne_multiplie_pas_les_fournisseurs() {
        let d = depot_fournisseurs().await;
        let a = d
            .upsert_cloud("passerelle", "http://localhost:8899", "openai/gpt-5")
            .await
            .unwrap();
        let b = d
            .upsert_cloud(
                "passerelle",
                "http://localhost:8899",
                "anthropic/claude-opus-5",
            )
            .await
            .unwrap();
        assert_eq!(a.id, b.id);
        assert_eq!(d.list().await.unwrap().len(), 1);
        assert_eq!(b.model.as_deref(), Some("anthropic/claude-opus-5"));
    }

    /// Un seul fournisseur actif : choisir un modèle distant doit éteindre le
    /// moteur local, et inversement.
    #[tokio::test]
    async fn distant_et_local_ne_sont_jamais_actifs_ensemble() {
        let d = depot_fournisseurs().await;
        d.upsert_local(
            &ProviderEngine::LlamaCpp,
            "http://127.0.0.1:8080",
            Some("qwen3-4b.gguf".into()),
        )
        .await
        .unwrap();
        let distant = d
            .upsert_cloud("passerelle", "http://localhost:8899", "openai/gpt-5")
            .await
            .unwrap();
        let actifs: Vec<_> = d
            .list()
            .await
            .unwrap()
            .into_iter()
            .filter(|p| p.is_active)
            .collect();
        assert_eq!(actifs.len(), 1);
        assert_eq!(actifs[0].id, distant.id);

        // Et le retour au local rend la main au moteur intégré.
        let local = d
            .upsert_local(
                &ProviderEngine::LlamaCpp,
                "http://127.0.0.1:8080",
                Some("qwen3-4b.gguf".into()),
            )
            .await
            .unwrap();
        let actifs: Vec<_> = d
            .list()
            .await
            .unwrap()
            .into_iter()
            .filter(|p| p.is_active)
            .collect();
        assert_eq!(actifs.len(), 1);
        assert_eq!(actifs[0].id, local.id);
    }

    /// Un fournisseur sans identifiant ne retrouverait jamais sa clé : mieux
    /// vaut refuser à l'écriture que produire des appels non authentifiés.
    #[tokio::test]
    async fn un_fournisseur_sans_identifiant_est_refuse() {
        let d = depot_fournisseurs().await;
        assert!(d
            .upsert_cloud("  ", "https://exemple.test/api", "un/modele")
            .await
            .is_err());
        assert!(d
            .upsert_cloud("passerelle", "https://exemple.test/api", "   ")
            .await
            .is_err());
    }
}

#[cfg(test)]
mod rewind_tests {
    use super::*;

    /// L'exception de la conversation l'emporte sur son projet, et s'efface.
    #[tokio::test]
    async fn la_permission_d_une_conversation_suit_ses_reglages() {
        let s = Storage::new(crate::open_in_memory().await.unwrap());
        let p = s
            .projects
            .create("/tmp/p", "p", TrustLevel::Untrusted)
            .await
            .unwrap();
        let id = s.sessions.create(p.id, None).await.unwrap().id;
        assert_eq!(s.session_trust(id).await, Some(TrustLevel::Untrusted));
        for (pose, vue) in [
            (Some(TrustLevel::Autonomous), TrustLevel::Autonomous),
            (None, TrustLevel::Untrusted),
        ] {
            s.sessions.set_trust_override(id, pose).await.unwrap();
            assert_eq!(s.session_trust(id).await, Some(vue));
        }
        assert_eq!(s.session_trust(Uuid::new_v4()).await, None);
    }

    #[tokio::test]
    async fn modifier_retire_le_dernier_message_et_sa_suite() {
        let pool = crate::open_in_memory().await.unwrap();
        let s = Storage::new(pool);
        let p = s
            .projects
            .create("/tmp/p", "p", TrustLevel::Trusted)
            .await
            .unwrap();
        let sess = s.sessions.create(p.id, None).await.unwrap();
        s.messages
            .append(sess.id, MessageRole::User, "un")
            .await
            .unwrap();
        s.messages
            .append(sess.id, MessageRole::Assistant, "réponse un")
            .await
            .unwrap();
        s.messages
            .append(sess.id, MessageRole::User, "deux avec faute")
            .await
            .unwrap();
        s.messages
            .append(sess.id, MessageRole::Assistant, "réponse deux")
            .await
            .unwrap();

        let rendu = s.messages.rewind_last_user(sess.id).await.unwrap();
        assert_eq!(rendu.as_deref(), Some("deux avec faute"));
        let reste: Vec<String> = s
            .messages
            .list_for_session(sess.id)
            .await
            .unwrap()
            .into_iter()
            .map(|m| m.content)
            .collect();
        assert_eq!(reste, vec!["un", "réponse un"]);
    }
}

#[cfg(test)]
mod modele_par_conversation_tests {
    use super::{ProjectRepo, ProviderRepo, SessionRepo};
    use locaryn_shared_types::TrustLevel;

    /// Deux conversations gardent chacune leur modèle, même quand le
    /// fournisseur actif change entre elles.
    #[tokio::test]
    async fn chaque_conversation_garde_son_modele() {
        let pool = crate::open(std::path::Path::new(":memory:")).await.unwrap();
        let projets = ProjectRepo::new(pool.clone());
        let sessions = SessionRepo::new(pool.clone());
        let fournisseurs = ProviderRepo::new(pool);

        let projet = projets
            .create("C:/essai", "essai", TrustLevel::Untrusted)
            .await
            .unwrap();
        let a = sessions.create(projet.id, None).await.unwrap();
        let b = sessions.create(projet.id, None).await.unwrap();
        assert!(a.provider_id.is_none() && a.model.is_none());

        let omni = fournisseurs
            .upsert_cloud("omniroute", "http://127.0.0.1:20128", "nvidia/nemotron")
            .await
            .unwrap();
        sessions
            .set_model(a.id, Some(omni.id), Some("nvidia/nemotron"))
            .await
            .unwrap();
        let claude = fournisseurs
            .upsert_cloud("claude-code", "http://127.0.0.1:20129", "claude-opus-5")
            .await
            .unwrap();
        sessions
            .set_model(b.id, Some(claude.id), Some("claude-opus-5"))
            .await
            .unwrap();

        let a = sessions.get(a.id).await.unwrap();
        let b = sessions.get(b.id).await.unwrap();
        assert_eq!(a.model.as_deref(), Some("nvidia/nemotron"));
        assert_eq!(a.provider_id, Some(omni.id));
        assert_eq!(b.model.as_deref(), Some("claude-opus-5"));
        assert_eq!(b.provider_id, Some(claude.id));
        // Le fournisseur se retrouve par son identifiant.
        let retrouve = fournisseurs.get(omni.id).await.unwrap().expect("présent");
        assert_eq!(retrouve.endpoint, "http://127.0.0.1:20128");
        assert!(fournisseurs
            .get(uuid::Uuid::new_v4())
            .await
            .unwrap()
            .is_none());
    }
}
