//! Extension routes — manage plugins, MCP servers, commands, skills, hooks,
//! agents, rules, and LSP adapters.
//!
//! All routes delegate to `locaryn_extensions::ExtensionRegistry` which owns
//! the in-memory state and permission bookkeeping. Persistence to SQLite is
//! planned for V1.1 (the registry already has the skeleton).
//!
//! Routes (API contract 06-api-contract.md):
//!   GET    /v1/extensions                     — list all installed
//!   POST   /v1/extensions/install             — install {source, scope}
//!   POST   /v1/extensions/{name}/enable       — enable by name
//!   POST   /v1/extensions/{name}/disable      — disable by name
//!   DELETE /v1/extensions/{name}              — uninstall by name
//!   GET    /v1/extensions/{name}/permissions  — list requested vs granted
//!   POST   /v1/extensions/{name}/permissions  — approve/deny one permission
//!   POST   /v1/extensions/reload              — hot-reload one or all
//!   GET    /v1/capabilities                   — liste canonique des capacités

use axum::{
    body::Body,
    extract::{Path, Query, State},
    http::{header, StatusCode},
    response::{IntoResponse, Response},
    Json,
};
use locaryn_extensions::RegistryError;
use locaryn_mcp::McpClient;
use locaryn_shared_types::{ExtensionScope, Permission};
use serde::Deserialize;
use std::collections::HashMap;
use std::sync::Arc;

use crate::DaemonState;

// ============================================================================
// Request bodies
// ============================================================================

#[derive(Deserialize)]
pub struct InstallBody {
    /// Filesystem path or download URL to the plugin directory.
    pub source: String,
    #[serde(default = "default_scope")]
    pub scope: String,
}

fn default_scope() -> String {
    "user".to_string()
}

#[derive(Deserialize)]
pub struct PermissionBody {
    pub permission: String,
    pub granted: bool,
}

#[derive(Deserialize)]
pub struct ExtensionAssetBody {
    pub extension_id: String,
    pub asset_path: String,
}

#[derive(Deserialize)]
pub struct ExtensionMediaQuery {
    pub path: String,
}

// ============================================================================
// Helpers
// ============================================================================

fn parse_scope(s: &str) -> Result<ExtensionScope, &'static str> {
    match s {
        "global" => Ok(ExtensionScope::Global),
        "user" => Ok(ExtensionScope::User),
        "workspace" => Ok(ExtensionScope::Workspace),
        "session" => Ok(ExtensionScope::Session),
        _ => Err("scope must be 'global', 'user', 'workspace', or 'session'"),
    }
}

/// Le nom d'une extension, qu'on la désigne par son nom ou par son
/// identifiant.
///
/// La liste renvoie l'un et l'autre, et le bureau en mode client garde
/// l'identifiant : sans cette résolution, activer, retirer ou régler une
/// extension du serveur depuis un autre poste échouait sans bruit.
fn nom_canonique(s: &DaemonState, brut: String) -> String {
    if s.extensions.get(&brut).is_some() {
        return brut;
    }
    s.extensions
        .list()
        .into_iter()
        .find(|e| e.id.to_string() == brut)
        .map(|e| e.name)
        .unwrap_or(brut)
}

fn parse_permission(s: &str) -> Result<Permission, &'static str> {
    match s {
        "shell" => Ok(Permission::Shell),
        "files.read" | "files_read" => Ok(Permission::FilesRead),
        "files.write" | "files_write" => Ok(Permission::FilesWrite),
        "network" => Ok(Permission::Network),
        "extensions" => Ok(Permission::Extensions),
        "mcp" => Ok(Permission::Mcp),
        "preview" => Ok(Permission::Preview),
        "lsp" => Ok(Permission::Lsp),
        "env" => Ok(Permission::Env),
        _ => Err("unknown permission — see API contract for valid values"),
    }
}

fn registry_error_response(e: RegistryError) -> (StatusCode, Json<serde_json::Value>) {
    let (code, status) = match &e {
        RegistryError::NotFound(_) => ("not_found", StatusCode::NOT_FOUND),
        RegistryError::AlreadyInstalled(_) => ("conflict", StatusCode::CONFLICT),
        RegistryError::PermissionDenied(_) => ("permission_denied", StatusCode::FORBIDDEN),
        RegistryError::Manifest(_) | RegistryError::Io(_) => {
            ("install_error", StatusCode::UNPROCESSABLE_ENTITY)
        }
    };
    (
        status,
        Json(serde_json::json!({
            "error": { "code": code, "message": e.to_string() }
        })),
    )
}

/// Une contribution de slot d'interface.
fn to_slot_contribution(
    s: &locaryn_extensions::manifest::UiSlotContribution,
) -> locaryn_shared_types::ExtensionUiSlotContribution {
    locaryn_shared_types::ExtensionUiSlotContribution {
        id: s.id.clone(),
        slot: s.slot.clone(),
        order: s.order,
        kind: s.kind.clone(),
        label: s.label.clone(),
        icon: s.icon.clone(),
        hint: s.hint.clone(),
        action: s.action.clone(),
        value: s.value.clone(),
        entry: s.entry.clone(),
        tag: s.tag.clone(),
        category: s.category.clone(),
        platforms: s.platforms.clone(),
    }
}

/// Un bouton de composeur, tel que l'interface l'attend.
fn to_composer_action(
    a: &locaryn_extensions::manifest::ComposerAction,
) -> locaryn_shared_types::ExtensionComposerAction {
    locaryn_shared_types::ExtensionComposerAction {
        id: a.id.clone(),
        label: a.label.clone(),
        icon: a.icon.clone(),
        // Un comportement inconnu se lit comme une insertion : au pire un
        // texte est écrit dans le champ, jamais un outil appelé par surprise.
        action: if a.action == "tool" {
            "tool".to_string()
        } else {
            "insert".to_string()
        },
        value: a.value.clone(),
        hint: a.hint.clone(),
    }
}

fn to_ui_entry(
    e: &locaryn_extensions::manifest::UiEntry,
) -> locaryn_shared_types::ExtensionUiEntry {
    locaryn_shared_types::ExtensionUiEntry {
        id: e.id.clone(),
        label: e.label.clone(),
        icon: e.icon.clone(),
    }
}

/// Ramener le type déclaré à l'un des quatre rendus possibles.
///
/// La documentation offre six mots ; l'écran n'a que quatre façons de montrer
/// un réglage. `number` et `prompt` deviennent du texte : mieux vaut un champ
/// honnête qu'un rendu promis et absent.
fn rendu_du_champ(declare: &str) -> String {
    // Le vocabulaire canonique est celui de la documentation : boolean,
    // select, model, string, number, prompt. Les anciens mots (toggle,
    // choice, text) restent acceptés et sont ramenés à leur équivalent.
    match declare {
        "boolean" | "toggle" => "boolean",
        "select" | "choice" => "select",
        "model" => "model",
        "number" => "number",
        "prompt" => "prompt",
        _ => "string",
    }
    .to_string()
}

/// Une section de réglages, telle que l'interface l'attend.
fn to_settings_section(
    s: &locaryn_extensions::manifest::SettingsSection,
) -> locaryn_shared_types::ExtensionSettingsSection {
    locaryn_shared_types::ExtensionSettingsSection {
        id: s.id.clone(),
        title: s.title.clone(),
        description: s.description.clone(),
        fields: s
            .fields
            .iter()
            .map(|f| locaryn_shared_types::ExtensionSettingsField {
                key: f.key.clone(),
                label: f.label.clone(),
                kind: rendu_du_champ(&f.kind),
                hint: f.hint.clone(),
                options: f.options.clone(),
                default: f.default.clone(),
            })
            .collect(),
    }
}

/// Une extension telle que tous les clients la lisent.
///
/// Le service renvoyait auparavant une forme à lui, où `permissions` était un
/// objet `{requested, granted}` — la CLI et le téléphone, qui attendent le type
/// partagé, échouaient au décodage. Un seul contrat, celui du type partagé.
fn entry_to_installed(
    e: &locaryn_extensions::ExtensionEntry,
) -> locaryn_shared_types::InstalledExtension {
    let dir = e.manifest_path.parent().map(|p| p.to_path_buf());
    let manifest = dir
        .as_deref()
        .and_then(|d| locaryn_extensions::manifest::load(d).ok());
    let components = match (&dir, &manifest) {
        (Some(d), Some(m)) => locaryn_extensions::loader::load_with_manifest(d, m.clone()).counts(),
        _ => locaryn_shared_types::ExtensionComponents::default(),
    };
    let now = chrono::Utc::now();
    locaryn_shared_types::InstalledExtension {
        id: e.id,
        name: e.name.clone(),
        // Le nom produit du manifeste, comme la boutique ; le slug à défaut.
        display_name: manifest
            .as_ref()
            .and_then(|m| m.display_name.as_deref())
            .map(str::trim)
            .filter(|n| !n.is_empty())
            .map(str::to_string)
            .unwrap_or_else(|| e.name.clone()),
        version: e.version.clone(),
        api_version: e.api_version.clone(),
        description: manifest.as_ref().and_then(|m| m.description.clone()),
        author: manifest.as_ref().and_then(|m| m.author.clone()),
        homepage: manifest.as_ref().and_then(|m| m.homepage.clone()),
        kind: e.kind.clone(),
        scope: e.scope,
        ecosystem: locaryn_shared_types::ExtensionEcosystem::Locaryn,
        source: dir.as_ref().map(|d| d.display().to_string()),
        install_dir: dir
            .as_ref()
            .map(|d| d.display().to_string())
            .unwrap_or_default(),
        enabled: e.enabled,
        components,
        // Une extension désactivée n'apporte rien : sinon un écran survivrait
        // à l'extinction de ce qui le portait.
        capabilities: if e.enabled {
            e.capabilities.clone()
        } else {
            Vec::new()
        },
        ui: locaryn_shared_types::ExtensionUi {
            slots: if e.enabled {
                e.ui.slots.iter().map(to_slot_contribution).collect()
            } else {
                Vec::new()
            },
            nav_items: e.ui.nav_items.iter().map(to_ui_entry).collect(),
            studio_tabs: e.ui.studio_tabs.iter().map(to_ui_entry).collect(),
            // Une extension éteinte ne pose plus rien : ni bouton près du
            // champ de saisie, ni section de réglages. Sinon on garderait un
            // micro qui ne dicte plus.
            composer_actions: if e.enabled {
                e.ui.composer_actions
                    .iter()
                    .map(to_composer_action)
                    .collect()
            } else {
                Vec::new()
            },
            settings_sections: if e.enabled {
                e.ui.settings_sections
                    .iter()
                    .map(to_settings_section)
                    .collect()
            } else {
                Vec::new()
            },
        },
        permissions: e
            .permissions
            .requested
            .iter()
            .map(|(p, r)| locaryn_shared_types::ExtensionPermissionState {
                permission: p.clone(),
                reason: r.reason.clone(),
                granted: e.permissions.granted.contains(p),
                // Le registre du service ne garde pas la date de décision :
                // il ne peut pas distinguer un refus d'une question jamais
                // posée, et ne prétend donc rien.
                undecided: false,
            })
            .collect(),
        // Une capacité hors de la liste canonique ne crée aucun écran : on
        // le dit plutôt que de laisser croire qu'elle a un effet. Non
        // bloquant — une extension plus récente peut déclarer un mot que ce
        // build ne connaît pas encore, et l'interface l'ignore simplement.
        load_errors: e
            .capabilities
            .iter()
            .filter(|c| !locaryn_shared_types::capabilities::is_known(c))
            .map(|c| format!("capacité inconnue : {c}"))
            .collect(),
        device_companion: manifest.as_ref().is_some_and(|m| m.device_companion),
        device_install_pending: false,
        // Une extension de noyau expose sa section `core` : c'est ce qui
        // fait apparaître la carte « Noyau » dans les réglages.
        core: manifest.as_ref().and_then(|m| m.core.as_ref()).map(|c| {
            locaryn_shared_types::ExtensionCoreInfo {
                driver: c.driver.clone(),
                api_url: c.api_url.clone(),
                port: c.port,
                model: c.model.clone(),
                skills_index: c.skills.index.clone(),
                skills_install: c.skills.install.clone(),
            }
        }),
        created_at: now,
        updated_at: now,
    }
}

/// Recharge le registre depuis la base au démarrage du service.
///
/// Le registre vivait en mémoire seule : installer une extension puis
/// redémarrer le service la faisait disparaître, avec l'écran qu'elle
/// apportait. Une installation doit survivre à un redémarrage — c'est le
/// minimum qu'on attend d'une installation.
pub async fn restore_from_storage(state: &DaemonState) {
    let records = match state.storage.extensions.list().await {
        Ok(r) => r,
        Err(e) => {
            tracing::warn!(error = %e, "extensions : lecture de la base impossible");
            return;
        }
    };
    let mut restored = 0usize;
    for rec in records {
        let dir = std::path::Path::new(&rec.manifest_path)
            .parent()
            .map(|p| p.to_path_buf());
        let Some(dir) = dir else { continue };
        match state.extensions.install_from_dir(&dir, rec.scope) {
            Ok(entry) => {
                state.extensions.adopt_id(&entry.name, rec.id);
                if rec.enabled {
                    let _ = state.extensions.enable(&entry.name);
                }
                // Les figures du dépôt sont versées en base à chaque démarrage :
                // une réinstallation les met à jour par le nom, sans jamais
                // toucher à une figure écrite à la main.
                let importees = locaryn_storage::figures_import::importer(
                    &state.storage.figures,
                    &dir,
                    &entry.name,
                )
                .await;
                if importees > 0 {
                    tracing::info!(name = %entry.name, importees, "figures du dépôt importées");
                }
                restored += 1;
            }
            Err(_) if locaryn_extensions::adapters::is_legacy_bundle(&dir) => tracing::warn!(
                name = %rec.name,
                path = %dir.display(),
                "paquet au manifeste d'avant les Morphs : réinstallez-le pour obtenir morph.json"
            ),
            Err(e) => tracing::warn!(
                name = %rec.name,
                error = %e,
                "extension enregistrée mais illisible sur le disque"
            ),
        }
    }
    if restored > 0 {
        tracing::info!(restored, "extensions rechargées depuis la base");
    }
}

/// Register and auto-start the MCP servers shipped by enabled extensions.
///
/// The desktop has an equivalent refresh path. The daemon needs its own one:
/// mobile and web clients never launch plugin processes themselves, so an
/// extension installed on the server would otherwise appear in `/v1/extensions`
/// while its tools remained invisible to the agent.
/// Republie tout ce que les extensions apportent au runtime : leurs serveurs
/// MCP et leurs moteurs d'inférence.
///
/// Les deux suivent le même cycle — installation, activation, retrait — et les
/// appeler ensemble évite qu'un moteur reste démarrable après le retrait de
/// son extension parce qu'un site d'appel avait été oublié.
pub async fn sync_extension_runtime(state: &DaemonState) {
    sync_mcp_servers(state).await;
    sync_extension_engines(state).await;
    locaryn_core_bridge::manager::refresh_morph_skills(&state.cores, state).await;
}

/// Donne au superviseur la liste des moteurs apportés par les extensions
/// installées et actives.
pub async fn sync_extension_engines(state: &DaemonState) {
    let records = match state.storage.extensions.list().await {
        Ok(records) => records,
        Err(error) => {
            tracing::warn!(error = %error, "moteurs d'extension : lecture du registre impossible");
            return;
        }
    };
    let mut sources: Vec<locaryn_provider_supervisor::extension_engine::EngineSource> = records
        .into_iter()
        .map(
            |record| locaryn_provider_supervisor::extension_engine::EngineSource {
                manifest_path: std::path::PathBuf::from(record.manifest_path),
                enabled: record.enabled,
            },
        )
        .collect();
    // MLX, intégré sur les Mac à puce Apple une fois installé.
    sources.extend(locaryn_provider_supervisor::mlx::source());
    let specs = locaryn_provider_supervisor::extension_engine::collect(&sources);
    if !specs.is_empty() {
        tracing::info!(
            moteurs = ?specs.iter().map(|s| s.id.as_str()).collect::<Vec<_>>(),
            "moteurs apportés par des extensions"
        );
    }
    state.supervisor.set_extension_engines(specs).await;
    state
        .supervisor
        .set_llama_runtime(locaryn_provider_supervisor::llama_runtime::collect(
            &sources,
        ))
        .await;
}

pub async fn sync_mcp_servers(state: &DaemonState) {
    let records = match state.storage.extensions.list().await {
        Ok(records) => records,
        Err(error) => {
            tracing::warn!(error = %error, "MCP extensions : lecture des permissions impossible");
            return;
        }
    };
    let mut desired: HashMap<String, locaryn_mcp::McpServerEntry> = HashMap::new();
    let mut gpu_tools: locaryn_agent_runtime::gpu_standard::GpuToolMap = HashMap::new();
    for record in records.into_iter().filter(|record| record.enabled) {
        if !record.granted.contains(&Permission::Mcp) {
            continue;
        }
        let Some(entry) = state.extensions.get(&record.name) else {
            continue;
        };
        let Some(root) = std::path::Path::new(&record.manifest_path).parent() else {
            continue;
        };
        let Ok(loaded) = locaryn_extensions::loader::load(root) else {
            continue;
        };
        let safe_name = locaryn_extensions::hostpaths::sanitize_name(&record.name);
        // Les chemins génériques vivent dans `hostpaths` : le bureau, le
        // daemon et le superviseur doivent donner le **même** dossier privé à
        // la même extension, sinon son serveur et son moteur travaillent
        // chacun dans son coin.
        let env_generique = locaryn_extensions::hostpaths::generic_env(&record.name, root);
        for (server_name, mut server) in loaded.mcp {
            let scoped = format!("{safe_name}__{server_name}");
            for (key, value) in &env_generique {
                server.env.insert(key.clone(), value.clone());
            }
            server.owner = Some(entry.name.clone());
            if !loaded.manifest.gpu.tools.is_empty() {
                gpu_tools.insert(
                    scoped.clone(),
                    loaded
                        .manifest
                        .gpu
                        .tools
                        .iter()
                        .map(|(nom, spec)| (nom.clone(), spec.produces.clone()))
                        .collect(),
                );
            }
            desired.insert(scoped, server);
        }
    }

    if let Ok(mut carte) = state.gpu_tools.write() {
        *carte = gpu_tools;
    }
    let stale = {
        let mut config = state.mcp_state.config.lock().unwrap();
        let stale: Vec<String> = config
            .mcp_servers
            .iter()
            .filter(|(_, server)| server.owner.is_some())
            .map(|(name, _)| name.clone())
            .filter(|name| !desired.contains_key(name))
            .collect();
        for name in &stale {
            config.mcp_servers.remove(name);
        }
        for (name, server) in &desired {
            config.mcp_servers.insert(name.clone(), server.clone());
        }
        drop(config);
        state.mcp_state.save();
        stale
    };
    for name in stale {
        if let Some(client) = state.mcp_state.running.write().await.remove(&name) {
            let _ = client.shutdown().await;
        }
    }

    for (name, server) in desired {
        if !server.auto_start || state.mcp_state.running.read().await.contains_key(&name) {
            continue;
        }
        let client: Arc<dyn McpClient> = Arc::from(state.mcp_state.build_client(&server));
        match client.discover().await {
            Ok(capabilities) => {
                tracing::info!(server = %name, tools = capabilities.tools.len(), "serveur MCP d'extension démarré");
                state.mcp_state.running.write().await.insert(name, client);
            }
            Err(error) => {
                tracing::warn!(server = %name, error = %error, "serveur MCP d'extension indisponible")
            }
        }
    }
}

/// Écrit dans la base ce que le registre vient de faire.
async fn persist(state: &DaemonState, entry: &locaryn_extensions::ExtensionEntry) {
    let new = locaryn_storage::repos::NewExtension {
        name: entry.name.clone(),
        version: entry.version.clone(),
        api_version: entry.api_version.clone(),
        kind: entry.kind.clone(),
        scope: entry.scope,
        ecosystem: locaryn_shared_types::ExtensionEcosystem::Locaryn,
        source: entry
            .manifest_path
            .parent()
            .map(|p| p.display().to_string()),
        manifest_path: entry.manifest_path.display().to_string(),
        requested: entry
            .permissions
            .requested
            .iter()
            .map(|(p, _)| p.clone())
            .collect(),
    };
    match state.storage.extensions.upsert(new).await {
        Ok(rec) => state.extensions.adopt_id(&entry.name, rec.id),
        Err(e) => {
            tracing::warn!(name = %entry.name, error = %e, "extension non enregistrée en base");
        }
    }
}

/// Met à jour l'état actif en base, par nom.
async fn persist_enabled(state: &DaemonState, name: &str, enabled: bool) {
    let Some(rec) = find_record(state, name).await else {
        tracing::warn!(name, "extension absente de la base");
        return;
    };
    if let Err(e) = state.storage.extensions.set_enabled(rec.id, enabled).await {
        tracing::warn!(name, error = %e, "état de l'extension non enregistré");
    }
}

/// Retrouve l'enregistrement quelle que soit sa portée : le nom est unique
/// dans le registre du service, la portée n'est qu'un détail de rangement.
async fn find_record(
    state: &DaemonState,
    name: &str,
) -> Option<locaryn_storage::repos::ExtensionRecord> {
    for scope in [
        ExtensionScope::User,
        ExtensionScope::Global,
        ExtensionScope::Workspace,
        ExtensionScope::Session,
    ] {
        if let Ok(Some(rec)) = state.storage.extensions.get_by_name(name, scope).await {
            return Some(rec);
        }
    }
    None
}

/// Arrêter tout ce qui s'exécute depuis le dossier d'une extension, avec sa
/// descendance : ses serveurs MCP et ce qu'ils ont lancé.
async fn liberer_extension(state: &DaemonState, name: &str) {
    let Some(root) = state
        .extensions
        .list()
        .into_iter()
        .find(|e| e.name == name)
        .and_then(|e| e.manifest_path.parent().map(std::path::Path::to_path_buf))
    else {
        return;
    };
    let arretes = tokio::task::spawn_blocking(move || locaryn_mcp::arbre::liberer_dossier(&root))
        .await
        .unwrap_or_default();
    if arretes > 0 {
        tracing::info!(name, arretes, "processus de l'extension arrêtés");
    }
}

async fn persist_removed(state: &DaemonState, name: &str) {
    if let Some(rec) = find_record(state, name).await {
        if let Err(e) = state.storage.extensions.delete(rec.id).await {
            tracing::warn!(name, error = %e, "extension non retirée de la base");
        }
    }
}

/// Retire les extensions que la nouvelle déclare remplacer (`replaces` du
/// manifeste) : un morph renommé s'installait à côté de son ancienne copie
/// au lieu de la remplacer (Locaryn/Locaryn#135). La nouvelle reprend les
/// permissions accordées qu'elle demande encore, et l'activation.
async fn remplacer_les_anciens_noms(state: &DaemonState, dir: &std::path::Path, nom: &str) {
    let manifeste = match locaryn_extensions::manifest::load(dir) {
        Ok(m) => m,
        Err(e) => {
            tracing::warn!(nom, erreur = %e, "manifeste relu sans succès : anciens noms ignorés");
            return;
        }
    };
    let mut retiree = false;
    for ancien in manifeste.replaces.iter().filter(|a| a.as_str() != nom) {
        let Some(vieille) = state.extensions.get(ancien) else {
            continue;
        };
        let demandees: Vec<_> = state
            .extensions
            .get(nom)
            .map(|n| {
                n.permissions
                    .requested
                    .into_iter()
                    .map(|(p, _)| p)
                    .collect()
            })
            .unwrap_or_default();
        for permission in demandees {
            if vieille.permissions.granted.contains(&permission) {
                if let Err(e) = state.extensions.grant_permission(nom, permission) {
                    tracing::warn!(nom, erreur = %e, "permission de l'ancienne copie non reprise");
                }
            }
        }
        liberer_extension(state, ancien).await;
        if let Err(e) = state.extensions.remove(ancien) {
            tracing::warn!(ancien, erreur = %e, "ancienne extension non retirée");
            continue;
        }
        persist_removed(state, ancien).await;
        if let (Some(rec), Some(neuve)) = (find_record(state, nom).await, state.extensions.get(nom))
        {
            if let Err(e) = state
                .storage
                .extensions
                .set_granted(rec.id, &neuve.permissions.granted)
                .await
            {
                tracing::warn!(nom, erreur = %e, "permissions reprises mais non enregistrées");
            }
        }
        if vieille.enabled && state.extensions.enable(nom).is_ok() {
            persist_enabled(state, nom, true).await;
        }
        tracing::info!(ancien, nom, "extension renommée : ancienne copie remplacée");
        retiree = true;
    }
    if retiree {
        sync_extension_runtime(state).await;
    }
}

// ============================================================================
// Handlers
// ============================================================================

/// GET /v1/extensions — list all installed extensions.
pub async fn list_extensions(State(s): State<Arc<DaemonState>>) -> Response {
    let entries = s.extensions.list();
    let json: Vec<_> = entries.iter().map(entry_to_installed).collect();
    (StatusCode::OK, Json(json)).into_response()
}

#[derive(Deserialize, Default)]
pub struct CatalogueQuery {
    #[serde(default)]
    q: Option<String>,
    #[serde(default)]
    ecosystem: Option<String>,
    #[serde(default)]
    limit: Option<usize>,
    /// `true` : relire les sources (réseau, lent) au lieu de la dernière copie.
    #[serde(default)]
    refresh: bool,
}

/// Les écosystèmes qu'un client distant sait installer sur ce serveur.
const ECOSYSTEMES_DISTANTS: [&str; 3] = ["locaryn", "gemini_cli", "opencode"];

/// GET /v1/extensions/catalog — le catalogue des extensions installables,
/// tel que le bureau le montre : les morphs de l'organisation et les registres
/// compatibles. Le téléphone et le web ne tiennent plus aucune liste ; sans
/// copie locale, la première lecture interroge les sources.
pub async fn extension_catalog(
    State(s): State<Arc<DaemonState>>,
    Query(q): Query<CatalogueQuery>,
) -> Response {
    let client = locaryn_extensions::CatalogClient::new(s.http.clone());
    let snapshot = match (q.refresh, client.cached()) {
        (false, Some(copie)) => copie,
        _ => {
            let sources: Vec<_> = locaryn_extensions::catalog::builtin_sources()
                .into_iter()
                .filter(|src| ECOSYSTEMES_DISTANTS.contains(&src.ecosystem.as_str()))
                .collect();
            client.refresh(&sources).await
        }
    };
    let ecosysteme = q
        .ecosystem
        .as_deref()
        .and_then(|e| serde_json::from_value(serde_json::json!(e)).ok());
    let installes: std::collections::HashSet<String> =
        s.extensions.list().into_iter().map(|e| e.name).collect();
    let entries: Vec<_> = locaryn_extensions::catalog::filter(
        &snapshot.entries,
        q.q.as_deref().unwrap_or(""),
        ecosysteme,
        q.limit.unwrap_or(80).min(300),
    )
    .into_iter()
    .filter(|e| ECOSYSTEMES_DISTANTS.contains(&e.ecosystem.as_str()))
    .map(|mut e| {
        e.installed = installes.contains(&e.name);
        e
    })
    .collect();
    (
        StatusCode::OK,
        Json(serde_json::json!({
            "entries": entries,
            "fetched_at": snapshot.fetched_at,
            "stale": snapshot.stale,
        })),
    )
        .into_response()
}

/// GET /v1/capabilities — la liste canonique des capacités reconnues.
///
/// C'est la même liste que celle embarquée par les clients à la compilation
/// (`@locaryn/ui-core`) et validée au chargement des extensions. La consulter
/// permet à une interface d'afficher les capacités — labels compris — telles
/// que ce serveur les reconnaît, sans être recompilée quand de nouvelles
/// capacités sont ajoutées.
pub async fn list_capabilities() -> Response {
    let json: Vec<_> = locaryn_shared_types::capabilities::all().to_vec();
    (StatusCode::OK, Json(json)).into_response()
}

/// POST /v1/extensions/install — install an extension from a local path.
///
/// Body: `{ source: "/path/to/plugin/dir", scope: "user" | "workspace" | "global" }`
/// URL-based install is not yet implemented (V1.1).
pub async fn install_extension(
    State(s): State<Arc<DaemonState>>,
    Json(body): Json<InstallBody>,
) -> Response {
    let scope = match parse_scope(&body.scope) {
        Ok(s) => s,
        Err(msg) => {
            return (
                StatusCode::BAD_REQUEST,
                Json(serde_json::json!({
                    "error": { "code": "bad_request", "message": msg }
                })),
            )
                .into_response();
        }
    };

    // Un dossier du serveur, ou un dépôt du catalogue. Le second cas est le
    // seul possible depuis un téléphone, qui ne connaît aucun chemin de la
    // machine d'en face — et c'est aussi ce que la CLI annonçait déjà sans que
    // le service sache le faire.
    let local;
    let dir = if std::path::Path::new(&body.source).is_dir() {
        std::path::PathBuf::from(&body.source)
    } else {
        match fetch_from_catalogue(&body.source).await {
            Ok(p) => {
                local = p;
                local.clone()
            }
            Err(msg) => {
                return (
                    StatusCode::BAD_REQUEST,
                    Json(serde_json::json!({
                        "error": { "code": "bad_request", "message": msg }
                    })),
                )
                    .into_response();
            }
        }
    };
    let dir = dir.as_path();

    match s.extensions.install_from_dir(dir, scope) {
        Ok(entry) => {
            persist(&s, &entry).await;
            remplacer_les_anciens_noms(&s, dir, &entry.name).await;
            // Ce que l'extension transporte comme figures entre en base dès
            // l'installation : l'écran Figures les montre aussitôt, sur
            // l'ordinateur comme sur le téléphone.
            let importees =
                locaryn_storage::figures_import::importer(&s.storage.figures, dir, &entry.name)
                    .await;
            if importees > 0 {
                tracing::info!(name = %entry.name, importees, "figures du dépôt importées");
            }
            (StatusCode::CREATED, Json(entry_to_installed(&entry))).into_response()
        }
        Err(e) => registry_error_response(e).into_response(),
    }
}

/// Un dépôt GitHub et, éventuellement, la version demandée.
#[derive(Debug, PartialEq)]
struct Depot {
    owner: String,
    repo: String,
    /// Tag ou branche : `v2.3.0` dans `Locaryn/morph-distant@v2.3.0`.
    version: Option<String>,
}

/// Ramener une source à ce qu'elle désigne vraiment.
///
/// On accepte ce qu'une personne écrit : `Locaryn/locaryn-image`,
/// l'adresse complète du dépôt, ou la forme `github:owner/repo`, suivis d'une
/// version : `@v2.3.0` (la forme que produit le catalogue) ou `#v2.3.0` (celle
/// des manifestes). Le service refusait toute version : chaque installation
/// lancée depuis le catalogue — téléphone, web, CLI, et l'ordinateur connecté
/// à un serveur — échouait sur « Nom de dépôt inattendu ». Tout le reste est
/// refusé — une source arbitraire téléchargée et exécutée par le service
/// serait une porte d'entrée, pas une commodité.
fn parse_repo(source: &str) -> Result<Depot, String> {
    let s = source
        .trim()
        .trim_end_matches('/')
        .trim_start_matches("github:")
        .trim_start_matches("https://github.com/")
        .trim_start_matches("http://github.com/");
    let (s, version) = match s.rsplit_once('@').or_else(|| s.rsplit_once('#')) {
        Some((depot, v)) => (depot, Some(v)),
        None => (s, None),
    };
    let s = s.trim_end_matches(".git");
    let mut parts = s.split('/');
    let (Some(owner), Some(repo), None) = (parts.next(), parts.next(), parts.next()) else {
        return Err(format!(
            "« {source} » n'est ni un dossier du serveur, ni un dépôt « propriétaire/nom »."
        ));
    };
    let valide = |x: &str| {
        !x.is_empty()
            && x.chars()
                .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_' || c == '.')
    };
    if !valide(owner) || !valide(repo) || version.is_some_and(|v| !valide(v)) {
        return Err(format!("Nom de dépôt inattendu : « {source} »."));
    }
    Ok(Depot {
        owner: owner.to_string(),
        repo: repo.to_string(),
        version: version.map(str::to_string),
    })
}

/// Trouver, dans une archive dépliée, le dossier qui porte le manifeste.
///
/// GitHub emballe tout dans un dossier `repo-main/`, et une extension peut y
/// être rangée dans un sous-dossier. On cherche donc `morph.json` sur deux
/// niveaux plutôt que de supposer une disposition.
fn find_manifest_dir(root: &std::path::Path) -> Option<std::path::PathBuf> {
    if root.join("morph.json").is_file() {
        return Some(root.to_path_buf());
    }
    let entries = std::fs::read_dir(root).ok()?;
    for entry in entries.flatten() {
        let p = entry.path();
        if p.is_dir() {
            if p.join("morph.json").is_file() {
                return Some(p);
            }
            if let Ok(sous) = std::fs::read_dir(&p) {
                for s in sous.flatten() {
                    let sp = s.path();
                    if sp.is_dir() && sp.join("morph.json").is_file() {
                        return Some(sp);
                    }
                }
            }
        }
    }
    None
}

/// Télécharger un dépôt du catalogue et rendre le dossier à installer.
///
/// On passe par le récupérateur de `locaryn-extensions`, celui-là même
/// qu'utilise l'ordinateur. Le service en avait un second, qui téléchargeait
/// toujours l'archive de la branche : un morph livrant un serveur MCP compilé
/// s'installait alors sans son binaire, s'affichait actif, et ne répondait
/// jamais. Le récupérateur partagé regarde d'abord s'il existe un paquet de
/// release pour cette plateforme, et ne retombe sur les sources qu'à défaut.
async fn fetch_from_catalogue(source: &str) -> Result<std::path::PathBuf, String> {
    // `parse_repo` reste le garde-barrière : le service ne télécharge que ce
    // qui ressemble à `owner/repo`, jamais une adresse quelconque.
    let Depot {
        owner,
        repo,
        version,
    } = parse_repo(source)?;

    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(300))
        .user_agent("locaryn-daemon")
        .build()
        .map_err(|e| e.to_string())?;

    let cible = locaryn_config::default_data_dir()
        .join("extensions-telechargees")
        .join(format!("{owner}-{repo}"));
    let _ = std::fs::remove_dir_all(&cible);

    // `@` : dans la grammaire partagée, `#` désigne un sous-dossier.
    let spec = match &version {
        Some(v) => format!("github:{owner}/{repo}@{v}"),
        None => format!("github:{owner}/{repo}"),
    };
    let source = locaryn_extensions::source::parse(&spec).map_err(|e| e.to_string())?;
    let dir = locaryn_extensions::source::fetch(&client, &source, &cible)
        .await
        .map_err(|e| format!("Impossible de récupérer {owner}/{repo} : {e}"))?;

    // Une archive de sources garde le dossier `repo-main/` de GitHub, et une
    // extension peut y être rangée un cran plus bas.
    find_manifest_dir(&dir).ok_or_else(|| {
        format!("{owner}/{repo} ne contient pas de morph.json : ce n'est pas une extension.")
    })
}

/// POST /v1/extensions/{name}/enable — enable an extension by name.
pub async fn enable_extension(
    State(s): State<Arc<DaemonState>>,
    Path(name): Path<String>,
) -> Response {
    let name = nom_canonique(&s, name);
    match s.extensions.enable(&name) {
        Ok(()) => {
            persist_enabled(&s, &name, true).await;
            sync_extension_runtime(&s).await;
            (
                StatusCode::OK,
                Json(serde_json::json!({ "status": "enabled", "name": name })),
            )
                .into_response()
        }
        Err(e) => registry_error_response(e).into_response(),
    }
}

/// POST /v1/extensions/{name}/activate — « Autoriser et activer » : accorder
/// les permissions que l'extension demande, puis l'activer.
///
/// C'est le geste du bureau après une installation. Depuis le téléphone, une
/// extension installée restait éteinte, sans permissions : ni ses outils, ni
/// ses modèles du Marketplace, ni son écran n'apparaissaient nulle part.
pub async fn activate_extension(
    State(s): State<Arc<DaemonState>>,
    Path(name): Path<String>,
) -> Response {
    let name = nom_canonique(&s, name);
    let Some(entry) = s.extensions.get(&name) else {
        return (
            StatusCode::NOT_FOUND,
            Json(serde_json::json!({
                "error": { "code": "not_found", "message": format!("extension inconnue : {name}") }
            })),
        )
            .into_response();
    };
    let demandees: Vec<_> = entry
        .permissions
        .requested
        .iter()
        .map(|(p, _)| p.clone())
        .collect();
    for permission in &demandees {
        if let Err(e) = s.extensions.grant_permission(&name, permission.clone()) {
            return registry_error_response(e).into_response();
        }
    }
    if let Some(rec) = find_record(&s, &name).await {
        if let Some(apres) = s.extensions.get(&name) {
            if let Err(e) = s
                .storage
                .extensions
                .set_granted(rec.id, &apres.permissions.granted)
                .await
            {
                tracing::warn!(name, error = %e, "permissions accordées mais non enregistrées en base");
            }
        }
    }
    match s.extensions.enable(&name) {
        Ok(()) => {
            persist_enabled(&s, &name, true).await;
            sync_extension_runtime(&s).await;
            (
                StatusCode::OK,
                Json(serde_json::json!({
                    "status": "enabled",
                    "name": name,
                    "granted": demandees.len(),
                })),
            )
                .into_response()
        }
        Err(e) => registry_error_response(e).into_response(),
    }
}

/// POST /v1/extensions/{name}/disable — disable an extension by name.
pub async fn disable_extension(
    State(s): State<Arc<DaemonState>>,
    Path(name): Path<String>,
) -> Response {
    let name = nom_canonique(&s, name);
    match s.extensions.disable(&name) {
        Ok(()) => {
            persist_enabled(&s, &name, false).await;
            sync_extension_runtime(&s).await;
            liberer_extension(&s, &name).await;
            (
                StatusCode::OK,
                Json(serde_json::json!({ "status": "disabled", "name": name })),
            )
                .into_response()
        }
        Err(e) => registry_error_response(e).into_response(),
    }
}

/// DELETE /v1/extensions/{name} — uninstall (remove) an extension by name.
pub async fn remove_extension(
    State(s): State<Arc<DaemonState>>,
    Path(name): Path<String>,
) -> Response {
    let name = nom_canonique(&s, name);
    // Arrêter d'abord ce qui tourne depuis son dossier : sous Windows, un
    // serveur encore vivant garde ses fichiers, et la suppression échouait sur
    // « Accès refusé » en laissant l'extension à moitié retirée.
    liberer_extension(&s, &name).await;
    match s.extensions.remove(&name) {
        Ok(()) => {
            persist_removed(&s, &name).await;
            sync_extension_runtime(&s).await;
            (
                StatusCode::OK,
                Json(serde_json::json!({ "status": "removed", "name": name })),
            )
                .into_response()
        }
        Err(e) => registry_error_response(e).into_response(),
    }
}

/// POST /v1/extensions/asset — read a text asset declared by an enabled extension.
///
/// Assets are resolved below the extension root and never through an arbitrary
/// filesystem path. The endpoint exists for the web client; desktop and mobile
/// use the same contract through their thin bridges.
pub async fn read_extension_asset(
    State(s): State<Arc<DaemonState>>,
    Json(body): Json<ExtensionAssetBody>,
) -> Response {
    let Some(root) = s
        .extensions
        .list()
        .into_iter()
        .find(|entry| {
            (entry.name == body.extension_id || entry.id.to_string() == body.extension_id)
                && entry.enabled
        })
        .and_then(|entry| entry.manifest_path.parent().map(|path| path.to_path_buf()))
    else {
        return (
            StatusCode::NOT_FOUND,
            Json(serde_json::json!({ "error": { "code": "not_found", "message": "extension inconnue ou désactivée" } })),
        )
            .into_response();
    };

    let relative = std::path::Path::new(&body.asset_path);
    if relative.is_absolute()
        || relative
            .components()
            .any(|component| matches!(component, std::path::Component::ParentDir))
    {
        return (
            StatusCode::BAD_REQUEST,
            Json(serde_json::json!({ "error": { "code": "bad_request", "message": "asset hors du dossier de l'extension" } })),
        )
            .into_response();
    }
    let root = match std::fs::canonicalize(&root) {
        Ok(path) => path,
        Err(error) => return extension_asset_error(StatusCode::NOT_FOUND, error.to_string()),
    };
    let target = match std::fs::canonicalize(root.join(relative)) {
        Ok(path) if path.starts_with(&root) => path,
        Ok(_) => {
            return extension_asset_error(
                StatusCode::FORBIDDEN,
                "asset hors du dossier de l'extension".into(),
            )
        }
        Err(error) => return extension_asset_error(StatusCode::NOT_FOUND, error.to_string()),
    };
    match tokio::fs::read_to_string(&target).await {
        Ok(content) => (StatusCode::OK, Json(content)).into_response(),
        Err(error) => extension_asset_error(StatusCode::NOT_FOUND, error.to_string()),
    }
}

/// GET /v1/extension-assets?path=... — serve an extension-produced file.
///
/// Generated files are kept below Locaryn's private extension data root. This
/// is a generic media route, not an image-generation API.
pub async fn get_extension_media(
    State(_s): State<Arc<DaemonState>>,
    Query(query): Query<ExtensionMediaQuery>,
) -> Response {
    let requested = std::path::PathBuf::from(&query.path);
    let extension_root = locaryn_config::storage_root().join("extensions");
    let root = match std::fs::canonicalize(&extension_root) {
        Ok(path) => path,
        Err(error) => return extension_asset_error(StatusCode::NOT_FOUND, error.to_string()),
    };
    let target = match std::fs::canonicalize(&requested) {
        Ok(path) if path.starts_with(&root) && path.is_file() => path,
        Ok(_) => {
            return extension_asset_error(
                StatusCode::FORBIDDEN,
                "fichier d'extension invalide".into(),
            )
        }
        Err(error) => return extension_asset_error(StatusCode::NOT_FOUND, error.to_string()),
    };
    let bytes = match tokio::fs::read(&target).await {
        Ok(bytes) => bytes,
        Err(error) => return extension_asset_error(StatusCode::NOT_FOUND, error.to_string()),
    };
    let mime = match target
        .extension()
        .and_then(|extension| extension.to_str())
        .unwrap_or_default()
        .to_ascii_lowercase()
        .as_str()
    {
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "webp" => "image/webp",
        "wav" => "audio/wav",
        "mp3" => "audio/mpeg",
        _ => "application/octet-stream",
    };
    Response::builder()
        .status(StatusCode::OK)
        .header(header::CONTENT_TYPE, mime)
        .body(Body::from(bytes))
        .unwrap_or_else(|_| StatusCode::INTERNAL_SERVER_ERROR.into_response())
}

fn extension_asset_error(status: StatusCode, message: String) -> Response {
    (
        status,
        Json(serde_json::json!({ "error": { "code": "asset_error", "message": message } })),
    )
        .into_response()
}

/// GET /v1/extensions/{name}/permissions — list requested vs granted permissions.
pub async fn get_extension_permissions(
    State(s): State<Arc<DaemonState>>,
    Path(name): Path<String>,
) -> Response {
    let name = nom_canonique(&s, name);
    match s.extensions.get(&name) {
        Some(entry) => {
            let json = serde_json::json!({
                "name": entry.name,
                "permissions": {
                    "requested": entry.permissions.requested.iter().map(|(p, r)| {
                        serde_json::json!({
                            "permission": format!("{p:?}"),
                            "reason": r.reason,
                            "scope": r.scope,
                            "require_approval": r.require_approval,
                        })
                    }).collect::<Vec<_>>(),
                    "granted": entry.permissions.granted.iter().map(|p| format!("{p:?}")).collect::<Vec<_>>(),
                }
            });
            (StatusCode::OK, Json(json)).into_response()
        }
        None => (
            StatusCode::NOT_FOUND,
            Json(serde_json::json!({
                "error": { "code": "not_found", "message": format!("extension not found: {name}") }
            })),
        )
            .into_response(),
    }
}

/// POST /v1/extensions/{name}/permissions — approve or deny a specific permission.
///
/// Body: `{ permission: "files.write", granted: true }`
pub async fn set_extension_permission(
    State(s): State<Arc<DaemonState>>,
    Path(name): Path<String>,
    Json(body): Json<PermissionBody>,
) -> Response {
    let name = nom_canonique(&s, name);
    let perm = match parse_permission(&body.permission) {
        Ok(p) => p,
        Err(msg) => {
            return (
                StatusCode::BAD_REQUEST,
                Json(serde_json::json!({
                    "error": { "code": "bad_request", "message": msg }
                })),
            )
                .into_response();
        }
    };

    let resultat = if body.granted {
        s.extensions.grant_permission(&name, perm)
    } else {
        s.extensions.revoke_permission(&name, perm)
    };
    if let Err(e) = resultat {
        return registry_error_response(e).into_response();
    }
    // Le registre ne vit qu'en mémoire. Sans ce qui suit, la permission
    // tenait le temps du processus : un redémarrage du démon la perdait, et
    // `sync_mcp_servers` — qui lit `record.granted` **en base**, jamais le
    // registre — ne voyait jamais un serveur MCP d'extension comme autorisé
    // à démarrer sur une installation sans bureau (CLI, mobile, web, mode
    // serveur). Un retrait suit le même chemin, sans quoi une permission
    // refusée depuis un autre poste revenait au prochain démarrage.
    if let Some(entry) = s.extensions.get(&name) {
        if let Some(rec) = find_record(&s, &name).await {
            if let Err(e) = s
                .storage
                .extensions
                .set_granted(rec.id, &entry.permissions.granted)
                .await
            {
                tracing::warn!(name, error = %e, "permission modifiée mais non enregistrée en base");
            }
        }
    }
    sync_extension_runtime(&s).await;
    (
        StatusCode::OK,
        Json(serde_json::json!({
            "status": if body.granted { "granted" } else { "denied" },
            "name": name,
            "permission": body.permission,
        })),
    )
        .into_response()
}

/// POST /v1/extensions/reload — hot-reload one extension by name in the body,
/// or all extensions if no name is provided.
///
/// Body (optional): `{ name: "my-plugin" }`
pub async fn reload_extensions(
    State(s): State<Arc<DaemonState>>,
    Json(body): Json<serde_json::Value>,
) -> Response {
    if let Some(name) = body.get("name").and_then(|v| v.as_str()) {
        match s.extensions.reload(name) {
            Ok(entry) => (
                StatusCode::OK,
                Json(serde_json::json!({
                    "status": "reloaded",
                    "name": name,
                    "entry": entry_to_installed(&entry),
                })),
            )
                .into_response(),
            Err(e) => registry_error_response(e).into_response(),
        }
    } else {
        // Reload all: iterate through entries, re-read each manifest.
        let names: Vec<String> = s.extensions.list().into_iter().map(|e| e.name).collect();
        let mut results: Vec<serde_json::Value> = Vec::new();
        for name in &names {
            match s.extensions.reload(name) {
                Ok(_entry) => results.push(serde_json::json!({
                    "name": name, "status": "reloaded"
                })),
                Err(e) => results.push(serde_json::json!({
                    "name": name, "status": "error", "error": e.to_string()
                })),
            }
        }
        (
            StatusCode::OK,
            Json(serde_json::json!({ "status": "completed", "results": results })),
        )
            .into_response()
    }
}

#[cfg(test)]
mod catalogue_tests {
    use super::{parse_repo, Depot};

    #[test]
    fn les_formes_courantes_donnent_le_meme_depot() {
        for source in [
            "Locaryn/locaryn-image",
            "github:Locaryn/locaryn-image",
            "https://github.com/Locaryn/locaryn-image",
            "https://github.com/Locaryn/locaryn-image.git",
            "https://github.com/Locaryn/locaryn-image/",
        ] {
            assert_eq!(
                parse_repo(source).unwrap(),
                Depot {
                    owner: "Locaryn".to_string(),
                    repo: "locaryn-image".to_string(),
                    version: None,
                },
                "source : {source}"
            );
        }
    }

    #[test]
    fn la_version_du_catalogue_est_acceptee() {
        for source in [
            "Locaryn/morph-distant@v2.3.0",
            "github:Locaryn/morph-distant@v2.3.0",
            "Locaryn/morph-distant#v2.3.0",
        ] {
            let d = parse_repo(source).unwrap();
            assert_eq!(
                (d.repo.as_str(), d.version.as_deref()),
                ("morph-distant", Some("v2.3.0"))
            );
        }
        assert_eq!(
            parse_repo("Locaryn/morph-bureau@v0.1.0-beta.5")
                .unwrap()
                .version
                .as_deref(),
            Some("v0.1.0-beta.5")
        );
        // Une version qui n'en est pas une ne passe pas.
        assert!(parse_repo("Locaryn/morph-distant@v1;rm -rf").is_err());
        assert!(parse_repo("Locaryn/morph-distant@").is_err());
    }

    #[test]
    fn tout_le_reste_est_refuse() {
        // Une source arbitraire téléchargée par le service serait une porte
        // d'entrée : rien qui ne ressemble pas à un dépôt ne passe.
        for source in [
            "",
            "juste-un-mot",
            "trop/de/segments",
            "https://exemple.invalide/paquet.zip",
            "../../etc",
            "Locaryn/nom avec espace",
        ] {
            assert!(parse_repo(source).is_err(), "aurait dû refuser : {source}");
        }
    }
}

/// Où vivent les réglages d'une extension : dans son propre dossier.
///
/// Le même fichier que celui qu'écrit l'application de bureau. Deux magasins
/// pour la même chose divergeraient au premier changement, et un réglage dont
/// on ne sait plus lequel fait foi vaut moins que pas de réglage. Le ranger
/// là a un autre mérite : retirer l'extension emporte ses réglages avec elle.
fn fichier_de_reglages(dossier: &std::path::Path) -> std::path::PathBuf {
    locaryn_extensions::reglages::config_file(dossier)
}

/// Tous les réglages, à plat, clés `extension.champ`.
///
/// Un seul objet suffit à peupler tous les écrans : l'application n'a pas à
/// demander extension par extension, et le téléphone fait un aller-retour.
fn tous_les_reglages(s: &DaemonState) -> serde_json::Map<String, serde_json::Value> {
    let mut out = serde_json::Map::new();
    for e in s.extensions.list() {
        let Some(dossier) = e.manifest_path.parent() else {
            continue;
        };
        let Ok(brut) = std::fs::read_to_string(fichier_de_reglages(dossier)) else {
            continue;
        };
        let Ok(serde_json::Value::Object(valeurs)) = serde_json::from_str(&brut) else {
            continue;
        };
        for (k, v) in valeurs {
            // Les valeurs sont rendues en texte : c'est ce que les champs
            // affichent, et cela évite qu'un booléen arrive tantôt `true`,
            // tantôt `"true"`, selon qui l'a écrit.
            let texte = match v {
                serde_json::Value::String(t) => t,
                autre => autre.to_string(),
            };
            out.insert(format!("{}.{k}", e.name), serde_json::Value::String(texte));
        }
    }
    out
}

/// GET /v1/extensions/config — tous les réglages, à plat.
pub async fn get_extension_config(State(s): State<Arc<DaemonState>>) -> Response {
    (
        StatusCode::OK,
        Json(serde_json::Value::Object(tous_les_reglages(&s))),
    )
        .into_response()
}

/// GET /v1/extensions/{name}/config — le formulaire d'une extension et ses
/// valeurs, tels que le bureau les montre pour une extension locale.
pub async fn get_one_extension_config(
    State(s): State<Arc<DaemonState>>,
    Path(name): Path<String>,
) -> Response {
    let name = nom_canonique(&s, name);
    let Some(dossier) = s
        .extensions
        .get(&name)
        .and_then(|e| e.manifest_path.parent().map(|p| p.to_path_buf()))
    else {
        return (
            StatusCode::NOT_FOUND,
            Json(serde_json::json!({
                "error": { "code": "not_found", "message": format!("extension inconnue : {name}") }
            })),
        )
            .into_response();
    };
    let schema = locaryn_extensions::reglages::manifest_schema(&dossier);
    let values = locaryn_extensions::reglages::read_values(&dossier, &schema);
    (
        StatusCode::OK,
        Json(serde_json::json!({ "schema": schema, "values": values })),
    )
        .into_response()
}

#[derive(serde::Deserialize)]
pub struct ReglageBody {
    pub key: String,
    /// Du texte depuis le téléphone ; le bureau envoie la valeur typée de son
    /// formulaire (booléen, nombre), qu'on garde telle quelle.
    #[serde(default)]
    pub value: serde_json::Value,
}

/// POST /v1/extensions/{name}/config — écrire un réglage.
pub async fn set_extension_config(
    State(s): State<Arc<DaemonState>>,
    Path(name): Path<String>,
    Json(body): Json<ReglageBody>,
) -> Response {
    let name = nom_canonique(&s, name);
    if body.key.trim().is_empty() {
        return (
            StatusCode::BAD_REQUEST,
            Json(serde_json::json!({
                "error": { "code": "bad_request", "message": "nom de réglage vide" }
            })),
        )
            .into_response();
    }
    let Some(dossier) = s
        .extensions
        .list()
        .iter()
        .find(|e| e.name == name)
        .and_then(|e| e.manifest_path.parent().map(|p| p.to_path_buf()))
    else {
        return (
            StatusCode::NOT_FOUND,
            Json(serde_json::json!({
                "error": { "code": "not_found", "message": format!("extension inconnue : {name}") }
            })),
        )
            .into_response();
    };

    let chemin = fichier_de_reglages(&dossier);
    let mut valeurs: serde_json::Map<String, serde_json::Value> = std::fs::read_to_string(&chemin)
        .ok()
        .and_then(|b| serde_json::from_str(&b).ok())
        .unwrap_or_default();
    // Une valeur vide efface le réglage : c'est ce que fait « Aucun » dans une
    // liste, et laisser une chaîne vide traîner ferait croire à un choix.
    let vide = match &body.value {
        serde_json::Value::Null => true,
        serde_json::Value::String(t) => t.is_empty(),
        _ => false,
    };
    if vide {
        valeurs.remove(&body.key);
    } else {
        valeurs.insert(body.key.clone(), body.value);
    }

    if let Some(parent) = chemin.parent() {
        if let Err(e) = std::fs::create_dir_all(parent) {
            return erreur_ecriture(&e.to_string());
        }
    }
    let joli = serde_json::to_string_pretty(&valeurs).unwrap_or_default();
    if let Err(e) = std::fs::write(&chemin, joli) {
        return erreur_ecriture(&e.to_string());
    }

    (
        StatusCode::OK,
        Json(serde_json::Value::Object(tous_les_reglages(&s))),
    )
        .into_response()
}

fn erreur_ecriture(message: &str) -> Response {
    (
        StatusCode::INTERNAL_SERVER_ERROR,
        Json(serde_json::json!({
            "error": { "code": "write_failed", "message": message }
        })),
    )
        .into_response()
}
