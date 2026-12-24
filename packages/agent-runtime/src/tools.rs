//! Tool definitions used by the agent runtime. The agent dispatches tool
//! calls to implementations registered here, gated by the project's trust
//! level and the user's approval decisions.
//!
//! Approval model (doc 11 §5 — risk-based, NOT name-based):
//!   * `requires_approval(spec, ctx)` answers "must the modal appear?".
//!   * `approval_decision(spec, ctx)` returns a rich `ApprovalDecision` that
//!     carries the diff + reason the modal will render.
//!   * Trust level is just one input; the call is also gated by:
//!       - the server's `ai_access` for remote tools (any tool flagged
//!         `is_remote` is escalated to Critical and only runs when
//!         `ai_access ∈ {Approval, Trusted}`),
//!       - the tool's declared `risk`, which is the source of truth,
//!       - the project's `Sandbox` trust (refuses every mutating tool).
//!   * The legacy name-based shortcut that previously matched
//!     `"run_command" | "write_file"` is **deleted** — any new tool takes
//!     its risk from the spec, not from a hardcoded string list.

use locaryn_shared_types::{RiskScope, TrustLevel};
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};

// Re-export the canonical Risk alias used across crates so existing
// callers (events, daemon) keep compiling without churn.
pub use locaryn_shared_types::Risk;

/// A tool the agent can call.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ToolSpec {
    pub name: String,
    pub description: String,
    pub input_schema: serde_json::Value,
    /// Risk level — high-risk tools always require explicit approval.
    pub risk: Risk,
    /// Permissions required to invoke this tool.
    pub required_permissions: Vec<locaryn_shared_types::Permission>,
}

// Risk is re-exported from locaryn_events at the top of this file; see that
// definition for the canonical docstring and safety rails. The duplicate
// enum body that previously lived here was removed in favour of the
// re-export to avoid clippy `dead_code` warnings.

/// Mark-up the agent attaches to a tool call: remote call sites, target
/// server, etc. Propagated through the modal so the user can see WHERE
/// the action will execute, not just WHAT it will do.
#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct ToolContext {
    pub project_id: uuid::Uuid,
    pub project_path: std::path::PathBuf,
    pub trust: TrustLevel,
    pub session_id: uuid::Uuid,
    /// When the tool touches a remote target (SSH, MCP HTTP, network
    /// extension), the runtime sets this. Drives the modal's "Remote"
    /// banner and escalates the effective risk to Critical.
    #[serde(default)]
    pub remote_target: Option<RemoteTarget>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RemoteTarget {
    /// "ssh", "mcp-http", "mcp-stdio-remote", "web-fetch"
    pub kind: String,
    /// Server name (if SSH) or MCP server name / URL.
    pub label: String,
    /// Optional reachability probe summary (`read:yes/write:yes/sudo:no`).
    pub capabilities: Option<serde_json::Value>,
}

// LegacyToolContext alias removed: the canonical ToolContext now includes
// remote_target and the alias was dead code.

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ToolResult {
    pub ok: bool,
    pub output: String,
    /// Un fichier produit par l'outil.
    ///
    /// Sans cela, une image fabriquée par un outil restait un chemin dans une
    /// phrase : le fichier existait sur le serveur, et aucun client ne pouvait
    /// le montrer. C'est ce que voyait le téléphone — « voici l'image », et
    /// rien à voir.
    #[serde(default)]
    pub artifact: Option<ToolArtifact>,
}

/// Ce qu'un outil a déposé sur le disque, et de quelle nature.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ToolArtifact {
    pub kind: locaryn_shared_types::ArtifactKind,
    pub path: String,
}

#[derive(Debug, thiserror::Error)]
pub enum ToolError {
    #[error("permission denied: {0}")]
    PermissionDenied(String),
    #[error("not found: {0}")]
    NotFound(String),
    #[error("io: {0}")]
    Io(#[from] std::io::Error),
    #[error("execution: {0}")]
    Exec(String),
}

/// The canonical V1 tool set. Extension tools come from MCP servers.
pub fn builtin_tools() -> Vec<ToolSpec> {
    vec![
        ToolSpec {
            name: "read_file".into(),
            description: "Read the complete contents of a file in the project workspace. You MUST use this tool to examine existing code before modifying it or answering questions about it.".into(),
            input_schema: serde_json::json!({
                "type": "object",
                "properties": { "path": { "type": "string" } },
                "required": ["path"]
            }),
            risk: Risk::Low,
            required_permissions: vec![locaryn_shared_types::Permission::FilesRead],
        },
        ToolSpec {
            name: "write_file".into(),
            description: "Create a file, or replace a whole file, in the project workspace. You must provide the full, complete file content. To change part of an existing file, use edit_file instead.".into(),
            input_schema: serde_json::json!({
                "type": "object",
                "properties": {
                    "path": { "type": "string" },
                    "content": { "type": "string" },
                    "overwrite": { "type": "boolean", "description": "Confirm that content replaces a long existing file that it mostly shortens." }
                },
                "required": ["path", "content"]
            }),
            risk: Risk::Medium,
            required_permissions: vec![locaryn_shared_types::Permission::FilesWrite],
        },
        crate::edition::spec(),
        ToolSpec {
            name: "search".into(),
            description: "Search the project by file path and by content (regex; all-lowercase means case-insensitive; .gitignore is respected). Use it to find a file when you only know part of its name, and to find definitions, usages or text across files. `glob` narrows the files, e.g. \"*.py\" or \"src/**\".".into(),
            input_schema: serde_json::json!({
                "type": "object",
                "properties": {
                    "pattern": { "type": "string" },
                    "glob": { "type": "string" }
                },
                "required": ["pattern"]
            }),
            risk: Risk::Low,
            required_permissions: vec![locaryn_shared_types::Permission::FilesRead],
        },
        ToolSpec {
            name: "run_command".into(),
            description: description_run_command().into(),
            input_schema: serde_json::json!({
                "type": "object",
                "properties": { "command": { "type": "string" } },
                "required": ["command"]
            }),
            risk: Risk::High,
            required_permissions: vec![locaryn_shared_types::Permission::Shell],
        },
        crate::commande::outil_suivre(),
        question_tool(),
        context_tool(),
    ]
}

/// Proposer de retenir quelque chose pour ce projet.
///
/// A part des outils de fichiers pour la meme raison que `ask_user` : retenir
/// ne suppose pas un projet ouvert cote fichiers. La boucle ne l'offre
/// toutefois qu'avec un projet — sans projet, il n'y a pas de contexte de
/// projet ou ranger la fiche.
#[must_use]
pub fn context_tool() -> ToolSpec {
    ToolSpec {
        name: "remember_project_context".into(),
        description: "Propose recording something the project should keep knowing — a decided format, a constraint that keeps coming back, a requirement, a command that must be run. Use it when you learn something durable that the next conversation would otherwise have to rediscover; do NOT use it for one-off details of the current task, or for anything you were told in passing and are not sure of. You do not decide who sees it: the user is asked whether it belongs to the whole project, to their account, or only to this machine, and their answer is what records it. Write `title` as a short subject and `detail` as one sentence, in the user's language.".into(),
        input_schema: serde_json::json!({
            "type": "object",
            "properties": {
                "title": {
                    "type": "string",
                    "description": "Short subject, e.g. \"Format de rendu\", \"Contraintes de mesure\"."
                },
                "detail": {
                    "type": "string",
                    "description": "What should be known, in one sentence."
                }
            },
            "required": ["title", "detail"]
        }),
        // Rien n'est ecrit sans la reponse de la personne : c'est elle qui
        // decide, et la question n'est pas un acte a approuver.
        risk: Risk::Low,
        required_permissions: Vec::new(),
    }
}

/// Demander a l'utilisateur, quand on doute.
///
/// A part des autres outils integres : ceux-la exigent un projet ouvert — ils
/// lisent et ecrivent des fichiers. Douter n'exige rien. Une conversation
/// libre souleve une question aussi bien qu'un projet, et l'y priver forcerait
/// le modele a deviner la ou il pouvait demander.
#[must_use]
pub fn question_tool() -> ToolSpec {
    ToolSpec {
        name: "ask_user".into(),
        description: "Ask the user a question when you are genuinely unsure and guessing would waste their time or produce the wrong thing — an ambiguous requirement, two defensible directions, a missing constraint, or who should be able to see something you are about to record. The question appears above their message box without interrupting them: they can answer later, and other work keeps running. Offer 2 to 4 concrete options in `options`; a free-text field is added for you. Do NOT use it for permission to run a tool (that is asked separately), and do not use it for something you can find out yourself.".into(),
        input_schema: serde_json::json!({
            "type": "object",
            "properties": {
                "question": {
                    "type": "string",
                    "description": "The question, in one sentence, in the user's language."
                },
                "detail": {
                    "type": "string",
                    "description": "What is at stake, if explaining it helps them choose."
                },
                "options": {
                    "type": "array",
                    "description": "The answers you propose. Each is either a string or {label, hint}, where hint says what that choice implies.",
                    "items": { "type": "string" }
                },
                "allow_free_text": {
                    "type": "boolean",
                    "description": "Leave unset to keep the free-text field. Set false only when an answer outside your options would be meaningless."
                }
            },
            "required": ["question"]
        }),
        // Rien n'est modifie, rien n'est execute : demander ne se fait pas
        // approuver, sinon on demanderait la permission de demander.
        risk: Risk::Low,
        required_permissions: Vec::new(),
    }
}

/// Les outils apportés par les extensions actives.
///
/// Les outils multimodaux ne sont pas codés dans l'application : ils arrivent
/// exclusivement par les serveurs MCP déclarés par les extensions. Cette
/// fonction ne conserve que les capacités natives qui ont encore un contrat
/// applicatif stable.
pub fn capability_tools(capabilities: &[String]) -> Vec<ToolSpec> {
    let mut out = Vec::new();
    if capabilities.iter().any(|c| c == "voice-tts") {
        out.push(ToolSpec {
            name: "generate_speech".into(),
            description:
                "Read a text out loud with a synthetic voice, on this machine. Use it whenever the user asks to hear something or wants an audio version. The interface places a playable voice note in the chat first; do not claim it was saved or recorded by the user unless they explicitly ask for a copy. Keep `text` in the language the user wants to hear."
                    .into(),
            input_schema: serde_json::json!({
                "type": "object",
                "properties": {
                    "text": {
                        "type": "string",
                        "description": "What the voice should say."
                    },
                    "speed": {
                        "type": "number",
                        "description": "1.0 is normal, 0.8 slower, 1.2 faster."
                    },
                    "model": {
                        "type": "string",
                        "description": "Voice model. Leave empty for the first installed one."
                    }
                },
                "required": ["text"]
            }),
            risk: Risk::Low,
            // Comme l'image : le fichier va dans le dossier de données, pas
            // dans le projet de quelqu'un. Rien à arbitrer.
            required_permissions: Vec::new(),
        });
    }

    out
}

/// The decision the runtime asks the modal to render. Returned by
/// `approval_decision` and serialised for the Tauri channel.
/// `is_remote: true` ALWAYS escalates to Critical, regardless of the
/// declared risk tier — that is the rule that closes the doc-11 §5
/// "name-based Sandbox bypass" loophole.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ApprovalDecision {
    pub call_id: String,
    pub tool: String,
    /// The effective risk after the rule table is applied.
    /// Always ≥ the spec-declared risk, escalated to Critical when remote.
    pub effective_risk: Risk,
    /// Declared risk (before escalation).
    pub declared_risk: Risk,
    /// True if a remote target elevates this call above the declared risk.
    pub escalated_to_critical: bool,
    /// True if the user MUST click. False means the runtime already
    /// auto-approved (Low risk + Trusted trust + no remote target).
    pub needs_user_consent: bool,
    /// Human-readable reason (sentence) — shown in the modal's "Why" panel.
    pub reason: String,
    /// Rendered impact the modal must show before the user clicks.
    pub diff: Option<String>,
    /// Minimum scope the modal exposes. Critical hides "Once only" but
    /// still defaults to it.
    pub min_scope: RiskScope,
    /// True if the rule table refused this call outright (e.g. Sandbox +
    /// mutating). Modal still appears but only shows the Deny button.
    pub hard_blocked: bool,
    /// Free-form explanation (debug/audit). Not shown to end users.
    pub debug_trace: String,
}

/// Inputs to the approval decision. Captures everything that influences
/// whether a click is required, so the rule table stays declarative.
#[derive(Debug, Clone)]
pub struct ApprovalInput<'a> {
    pub spec: &'a ToolSpec,
    pub args: &'a serde_json::Value,
    pub ctx: &'a ToolContext,
    /// Optional caller-supplied reason (from hook or agent commentary).
    pub agent_reason: Option<&'a str>,
}

/// Decide whether a tool call needs the modal. Convenience wrapper that
/// preserves the old boolean signature used by the daemon & CLI; new
/// callers should prefer `approval_decision` for the rich payload.
pub fn requires_approval(spec: &ToolSpec, trust: TrustLevel) -> bool {
    let ctx = ToolContext {
        // These fields are unused by the boolean helper; only `trust`
        // matters for the legacy behaviour. Real callers use
        // `approval_decision` and supply a full context.
        project_id: uuid::Uuid::nil(),
        project_path: std::path::PathBuf::new(),
        trust,
        session_id: uuid::Uuid::nil(),
        remote_target: None,
    };
    approval_decision(&ApprovalInput {
        spec,
        args: &serde_json::Value::Null,
        ctx: &ctx,
        agent_reason: None,
    })
    .needs_user_consent
}

/// The rule table. Pure function — same inputs → same output, no I/O.
/// Mirrors the contract documented in `docs/architecture/11-ssh-connector-plan.md`
/// §5 (Sandbox arm). The matrix is intentionally small; everything else
/// stays on the default path.
pub fn approval_decision(input: &ApprovalInput<'_>) -> ApprovalDecision {
    let spec = input.spec;
    let declared = spec.risk;

    // Relire ou arrêter une commande déjà accordée ne demande rien de plus.
    if crate::commande::sans_envoi(&spec.name, input.args) {
        return ApprovalDecision {
            call_id: String::new(),
            tool: spec.name.clone(),
            effective_risk: Risk::Low,
            declared_risk: declared,
            escalated_to_critical: false,
            needs_user_consent: false,
            reason: "Lecture ou arrêt d'une commande déjà lancée.".into(),
            diff: None,
            min_scope: RiskScope::Once,
            hard_blocked: false,
            debug_trace: "command_session sans envoi → silencieux".into(),
        };
    }

    // ── Hard-block layer ────────────────────────────────────────────────
    // Sandbox is non-negotiable: any mutating tool in a Sandbox project
    // is refused outright (the modal still appears so the user understands
    // why nothing happened, but only the "OK / understand" button is
    // enabled — no Allow).
    if input.ctx.trust == TrustLevel::Sandbox && declared.tier() >= 1 {
        return ApprovalDecision {
            call_id: String::new(),
            tool: spec.name.clone(),
            effective_risk: declared,
            declared_risk: declared,
            escalated_to_critical: false,
            needs_user_consent: true,
            reason: "Sandbox project: file writes and shell execution are disabled.".to_string(),
            diff: render_diff(spec, input.args, input.ctx),
            min_scope: RiskScope::Once,
            hard_blocked: true,
            debug_trace: "trust=Sandbox && risk>=Medium → hard_blocked".into(),
        };
    }

    // Remote-targeted tools are ALWAYS escalated to Critical regardless
    // of the declared tier. This is the close-out for the doc-11 §5
    // sandbox arm: we never trust a remote tool's declared risk alone.
    let is_remote = input.ctx.remote_target.is_some();
    let effective = if is_remote { Risk::Critical } else { declared };
    let escalated = is_remote && declared.tier() < Risk::Critical.tier();

    // ── Couche d'auto-approbation (exécution silencieuse) ──────────────
    // Un outil sans aucune permission ne touche ni aux fichiers du projet, ni
    // au shell, ni au réseau : il n'y a rien à arbitrer. C'est le cas de la
    // génération d'images, qui n'écrit que dans le dossier de données de
    // l'application. Sans cette règle, demander une image dans une
    // conversation libre se soldait par un refus — personne n'étant là pour
    // approuver côté service — et le modèle répondait qu'il ne savait pas
    // faire, alors qu'il venait d'appeler l'outil.
    if declared == Risk::Low && !is_remote && spec.required_permissions.is_empty() {
        return ApprovalDecision {
            call_id: String::new(),
            tool: spec.name.clone(),
            effective_risk: declared,
            declared_risk: declared,
            escalated_to_critical: false,
            needs_user_consent: false,
            reason: "Outil sans permission : rien à arbitrer.".into(),
            diff: None,
            min_scope: RiskScope::Once,
            hard_blocked: false,
            debug_trace: "Low + aucune permission + local → silencieux".into(),
        };
    }

    // Niveau « tout autoriser » : la personne a choisi de ne plus jamais être
    // interrogée. Rien ne demande, installations et machines distantes
    // comprises — l'écran des permissions le dit en toutes lettres.
    if input.ctx.trust == TrustLevel::Unrestricted {
        return ApprovalDecision {
            call_id: String::new(),
            tool: spec.name.clone(),
            effective_risk: effective,
            declared_risk: declared,
            escalated_to_critical: escalated,
            needs_user_consent: false,
            reason: "Niveau « tout autoriser » : aucune confirmation.".into(),
            diff: None,
            min_scope: RiskScope::Once,
            hard_blocked: false,
            debug_trace: "Unrestricted → silent".into(),
        };
    }

    // Niveau « autonome » : tout ce qui se passe sur cette machine s'exécute
    // sans question — lectures, écritures, commandes, outils destructifs. Deux
    // choses redemandent : installer quelque chose (un morph, un skill, un
    // connecteur, un logiciel ou un script venu du web, dont rien ne garantit
    // la provenance) et agir sur une machine distante.
    let installation = est_une_installation(spec, input.args);
    let hors_projet = hors_du_projet(&spec.name, input.args, &input.ctx.project_path);
    if input.ctx.trust == TrustLevel::Autonomous
        && !is_remote
        && !installation
        && hors_projet.is_none()
    {
        return ApprovalDecision {
            call_id: String::new(),
            tool: spec.name.clone(),
            effective_risk: declared,
            declared_risk: declared,
            escalated_to_critical: false,
            needs_user_consent: false,
            reason: "Niveau autonome : tout sauf les installations et les machines distantes."
                .into(),
            diff: None,
            min_scope: RiskScope::Once,
            hard_blocked: false,
            debug_trace: "Autonomous + local + pas d'installation → silent".into(),
        };
    }

    // The ONLY other auto-approved case is: Low risk + no remote + Trusted.
    // Everything else requires the modal. This is intentionally strict;
    // better to ask one extra time than ship a silent execution.
    if declared == Risk::Low && !is_remote && input.ctx.trust == TrustLevel::Trusted {
        return ApprovalDecision {
            call_id: String::new(),
            tool: spec.name.clone(),
            effective_risk: declared,
            declared_risk: declared,
            escalated_to_critical: false,
            needs_user_consent: false,
            reason: "Low-risk, trusted project: auto-approved.".into(),
            diff: None,
            min_scope: RiskScope::Once,
            hard_blocked: false,
            debug_trace: "Low + Trusted + local → silent".into(),
        };
    }

    // ── Modal layer (interactive consent) ──────────────────────────────
    ApprovalDecision {
        call_id: String::new(), // populated by the agent when streaming
        tool: spec.name.clone(),
        effective_risk: effective,
        declared_risk: declared,
        escalated_to_critical: escalated,
        needs_user_consent: true,
        reason: if let Some(chemin) = &hors_projet {
            format!(
                "Cette commande écrit hors du projet ({chemin}). Elle est redemandée à chaque \
                 fois, même en niveau autonome."
            )
        } else if installation && input.ctx.trust == TrustLevel::Autonomous {
            "Installation : le niveau autonome demande toujours avant d'ajouter un morph, \
             un skill, un connecteur ou un logiciel venu du web."
                .to_string()
        } else {
            input
                .agent_reason
                .map(|r| r.to_string())
                .unwrap_or_else(|| default_reason(spec, input.ctx))
        },
        diff: render_diff(spec, input.args, input.ctx),
        // Critical tools still let the user pick the scope; the UI shows
        // chips for Once/Session/Project/Always and Critical defaults to
        // Once (the safer choice) on first render.
        min_scope: RiskScope::Once,
        hard_blocked: false,
        debug_trace: format!(
            "declared={:?} remote={} trust={:?} effective={:?} escalated={}",
            declared, is_remote, input.ctx.trust, effective, escalated
        ),
    }
}

/// Le chemin hors du projet qu'une commande shell modifierait, s'il y en a un.
///
/// Comparé à OpenCode sur les mêmes tâches, un modèle s'est trompé de dossier :
/// `cd` vers un autre répertoire, puis `cp todo.py` dedans. `read_file` et
/// `write_file` refusent de sortir du projet ; `run_command` le laissait faire
/// sans rien demander, même en niveau autonome. On ne cherche pas à
/// interpréter le shell : on repère les gestes qui écrivent (`cd` qui sort,
/// redirection `>`, commandes de fichiers usuelles) vers un chemin qu'on sait
/// résoudre. Ce qu'on ne sait pas résoudre (`$VAR`, sous-shell) n'est pas
/// signalé : l'accord habituel de `run_command` s'applique.
///
/// Ce que l'on tape dans une commande ouverte y passe aussi : dans un shell
/// laissé ouvert, un texte est une commande, et le dossier où il s'exécute est
/// celui où les précédentes l'ont mené.
#[must_use]
pub fn hors_du_projet(tool: &str, args: &serde_json::Value, root: &Path) -> Option<String> {
    let cle = match tool {
        crate::commande::LANCER => "command",
        crate::commande::SUIVRE => "text",
        _ => return None,
    };
    let commande = args.get(cle).and_then(|v| v.as_str())?;
    let mut lieu =
        crate::commande::lieu_courant(tool, args).unwrap_or_else(|| Lieu::au_projet(root));
    suivre_le_shell(commande, root, &mut lieu)
}

/// Où se trouve un shell, et d'où il vient : `cd -` y retourne.
#[derive(Debug, Clone)]
pub(crate) struct Lieu {
    ici: PathBuf,
    avant: PathBuf,
    /// Un shell Unix lit la suite : `cd` seul y mène à la maison, alors que
    /// `cmd` affiche seulement le dossier.
    unix: bool,
}

impl Lieu {
    pub(crate) fn au_projet(root: &Path) -> Self {
        let racine = racine_du_projet(root);
        Self {
            ici: racine.clone(),
            avant: racine,
            unix: !cfg!(windows),
        }
    }
}

/// Le dossier du projet, liens résolus. Windows le rend sous la forme
/// `\\?\D:\projet`, à laquelle aucun chemin écrit dans une commande ne
/// ressemble : elle est ramenée à la forme courante.
fn racine_du_projet(root: &Path) -> PathBuf {
    let racine = std::fs::canonicalize(root).unwrap_or_else(|_| root.to_path_buf());
    let texte = racine.to_string_lossy();
    match texte.strip_prefix(r"\\?\") {
        Some(court) if court.as_bytes().get(1) == Some(&b':') => normaliser(Path::new(court)),
        _ => normaliser(&racine),
    }
}

/// Suivre une ligne de shell depuis `lieu`, qui devient celui où elle laisse
/// le shell. Rend le premier chemin hors du projet qu'elle modifierait.
pub(crate) fn suivre_le_shell(commande: &str, root: &Path, lieu: &mut Lieu) -> Option<String> {
    if root.as_os_str().is_empty() {
        return None;
    }
    // Un projet atteint par un lien se nomme de deux façons.
    let racines = [racine_du_projet(root), normaliser(root)].map(|r| pour_comparer(&r));
    let dedans = |p: &Path| racines.iter().any(|r| pour_comparer(p).starts_with(r));
    let mut dehors = None;
    lieu.unix |= lue_par_bash(commande);
    for segment in segments_shell(&sans_les_corps(commande)) {
        let (mots, sorties) = separer_les_sorties(segment);
        let vises = chemins_modifies(&mots, lieu);
        let ecrits = sorties.iter().filter_map(|s| resoudre(s, &lieu.ici));
        dehors = dehors.or_else(|| {
            ecrits
                .chain(vises.iter().cloned())
                .find(|p| !dedans(p) && !est_peripherique(p))
                .map(|p| p.display().to_string())
        });
        if change_de_dossier(&mots) {
            if let Some(p) = vises.into_iter().next_back() {
                lieu.avant = std::mem::replace(&mut lieu.ici, p);
            }
        }
        lieu.unix |= SHELLS_UNIX.contains(&programme(&mots).as_str());
    }
    dehors
}

/// Windows ne distingue pas les majuscules d'un chemin.
fn pour_comparer(chemin: &Path) -> PathBuf {
    if cfg!(windows) {
        PathBuf::from(chemin.to_string_lossy().to_lowercase())
    } else {
        chemin.to_path_buf()
    }
}

/// Le programme d'une commande, sans son dossier ni son `.exe`.
fn programme(mots: &[String]) -> String {
    let premier = mots.first().map_or("", String::as_str);
    let nom = premier.rsplit(['/', '\\']).next().unwrap_or(premier);
    nom.to_ascii_lowercase()
        .trim_end_matches(".exe")
        .to_string()
}

fn change_de_dossier(mots: &[String]) -> bool {
    matches!(programme(mots).as_str(), "cd" | "pushd" | "chdir")
}

#[cfg(not(windows))]
fn lue_par_bash(_: &str) -> bool {
    true
}

/// `cmd` ne lit ni heredoc ni commande sur plusieurs lignes : bash s'en charge.
#[cfg(windows)]
fn lue_par_bash(commande: &str) -> bool {
    use crate::coquille::{choisir, Interprete};
    !matches!(choisir(commande, None), Interprete::Cmd(_))
}

const SHELLS_UNIX: [&str; 5] = ["bash", "sh", "zsh", "dash", "wsl"];

/// Les chemins qu'une commande crée ou efface, et le dossier où elle entre.
/// Ce qui ne se résout pas sans exécuter le shell n'y est pas.
fn chemins_modifies(mots: &[String], lieu: &Lieu) -> Vec<PathBuf> {
    let programme = programme(mots);
    let arguments: Vec<&str> = mots
        .iter()
        .skip(1)
        .map(String::as_str)
        // Les options (`-r`, `/Y` sous Windows) ne sont pas des chemins ;
        // `/tmp/x` en est un.
        .filter(|a| !est_option(&programme, a))
        .collect();
    let vises = match programme.as_str() {
        "cd" | "pushd" | "chdir" => match arguments.first().copied() {
            Some("-") => return vec![lieu.avant.clone()],
            Some(dossier) => vec![dossier],
            // `cd /d` : une option de `cmd` sans rien derrière est un disque.
            None => match mots.get(1) {
                Some(disque) if disque.starts_with('/') => vec![disque.as_str()],
                _ if lieu.unix => vec!["~"],
                _ => Vec::new(),
            },
        },
        // La destination seule : copier depuis ailleurs vers le projet ne
        // sort de rien.
        "cp" | "mv" | "install" | "rsync" | "copy" | "move" | "xcopy" | "robocopy" | "ln" => {
            arguments.last().copied().into_iter().collect()
        }
        "rm" | "rmdir" | "mkdir" | "touch" | "tee" | "chmod" | "chown" | "truncate" | "del"
        | "erase" | "rd" | "md" | "shred" | "unlink" => arguments,
        _ => Vec::new(),
    };
    vises
        .into_iter()
        .filter_map(|c| resoudre(c, &lieu.ici))
        .collect()
}

/// Une commande sans ses redirections, et les fichiers où elles écrivent.
fn separer_les_sorties(segment: Vec<String>) -> (Vec<String>, Vec<String>) {
    let (mut mots, mut sorties) = (Vec::new(), Vec::new());
    let mut segment = segment.into_iter();
    while let Some(mot) = segment.next() {
        if mot == ">" {
            sorties.extend(segment.next());
        } else {
            mots.push(mot);
        }
    }
    (mots, sorties)
}

/// Le découpage d'une ligne de shell en cours de lecture.
#[derive(Default)]
struct Decoupe {
    segments: Vec<Vec<String>>,
    mots: Vec<String>,
    mot: String,
}

impl Decoupe {
    fn finir_mot(&mut self) {
        if !self.mot.is_empty() {
            self.mots.push(std::mem::take(&mut self.mot));
        }
    }

    fn finir_commande(&mut self) {
        self.finir_mot();
        if !self.mots.is_empty() {
            self.segments.push(std::mem::take(&mut self.mots));
        }
    }

    /// Un `>` vient d'être lu : il devient un mot à part, même collé à ses
    /// voisins, et son numéro de flux disparaît. `2>&1` n'écrit nulle part.
    fn rediriger(&mut self, suite: &mut std::iter::Peekable<std::str::Chars>) {
        if self.mot.chars().all(|c| c.is_ascii_digit()) {
            self.mot.clear();
        }
        self.finir_mot();
        while suite.next_if(|c| matches!(c, '>' | '|')).is_some() {}
        if suite.next_if_eq(&'&').is_some() {
            let mut flux = false;
            while suite.next_if(|c| c.is_ascii_digit() || *c == '-').is_some() {
                flux = true;
            }
            if flux {
                return;
            }
        }
        self.mots.push(">".into());
    }
}

/// La commande sans le corps de ses heredocs : c'est du texte, où `<td>/x`
/// n'écrit nulle part. Donné à un shell, il s'exécute : il reste.
fn sans_les_corps(commande: &str) -> String {
    let lignes: Vec<&str> = commande.split('\n').collect();
    let mut gardees = Vec::with_capacity(lignes.len());
    let mut guillemet = None;
    let mut i = 0;
    while let Some(ligne) = lignes.get(i) {
        gardees.push(*ligne);
        i += 1;
        let fins = fins_de_heredoc(ligne, &mut guillemet);
        let execute = segments_shell(ligne)
            .iter()
            .flatten()
            .any(|mot| SHELLS_UNIX.contains(&programme(std::slice::from_ref(mot)).as_str()));
        if execute {
            continue;
        }
        for fin in fins {
            // Sans sa fin, ce n'en était pas un (`$((1<<2))`) : tout se lit.
            let Some(corps) = lignes[i..].iter().position(|l| fin.est(l)) else {
                break;
            };
            i += corps + 1;
        }
    }
    gardees.join("\n")
}

/// Ce qui clôt un heredoc.
struct FinDeHeredoc {
    mot: String,
    /// `<<-` : des tabulations peuvent la précéder.
    decalee: bool,
}

impl FinDeHeredoc {
    fn est(&self, ligne: &str) -> bool {
        let ligne = ligne.trim_end_matches('\r');
        let ligne = match self.decalee {
            true => ligne.trim_start_matches('\t'),
            false => ligne,
        };
        ligne == self.mot
    }
}

/// Les heredocs annoncés sur une ligne, dans l'ordre. `guillemet` est celui
/// que les lignes précédentes ont laissé ouvert.
fn fins_de_heredoc(ligne: &str, guillemet: &mut Option<char>) -> Vec<FinDeHeredoc> {
    let mut fins = Vec::new();
    let mut car = ligne.chars().peekable();
    while let Some(c) = car.next() {
        match *guillemet {
            Some(q) if c == q => *guillemet = None,
            Some(_) => {}
            None if matches!(c, '\'' | '"') => *guillemet = Some(c),
            None if c == '<' && car.next_if_eq(&'<').is_some() => {
                // `<<<` donne un mot, pas des lignes.
                if car.next_if_eq(&'<').is_some() {
                    continue;
                }
                let decalee = car.next_if_eq(&'-').is_some();
                while car.next_if(|c| matches!(c, ' ' | '\t')).is_some() {}
                let mut mot = String::new();
                while let Some(c) = car.next_if(|c| !c.is_whitespace() && !";|&<>()".contains(*c)) {
                    if !matches!(c, '\'' | '"' | '\\') {
                        mot.push(c);
                    }
                }
                if !mot.is_empty() {
                    fins.push(FinDeHeredoc { mot, decalee });
                }
            }
            None => {}
        }
    }
    fins
}

/// Les commandes d'une ligne de shell, chacune découpée en mots.
fn segments_shell(commande: &str) -> Vec<Vec<String>> {
    let mut lu = Decoupe::default();
    let mut guillemet: Option<char> = None;
    let mut car = commande.chars().peekable();
    while let Some(c) = car.next() {
        match guillemet {
            Some(q) if c == q => guillemet = None,
            Some(_) => lu.mot.push(c),
            None => match c {
                '\'' | '"' => guillemet = Some(c),
                ' ' | '\t' => lu.finir_mot(),
                '>' => lu.rediriger(&mut car),
                // `&>` redirige les deux flux : la commande continue.
                '&' if car.peek() == Some(&'>') => lu.finir_mot(),
                ';' | '\n' | '\r' | '|' | '&' => lu.finir_commande(),
                _ => lu.mot.push(c),
            },
        }
    }
    lu.finir_commande();
    lu.segments
}

/// Un chemin écrit dans une commande, rendu absolu et sans `..`. `None`
/// quand on ne sait pas le résoudre sans exécuter le shell.
fn resoudre(brut: &str, ici: &Path) -> Option<PathBuf> {
    if brut.is_empty() || brut.contains('$') || brut.contains('`') || brut.contains('%') {
        // `$HOME` et `%USERPROFILE%` désignent la maison : on les résout.
        let maison = brut
            .strip_prefix("$HOME")
            .or_else(|| brut.strip_prefix("${HOME}"))
            .or_else(|| brut.strip_prefix("%USERPROFILE%"));
        let reste = maison?;
        let home = std::env::var_os("HOME").or_else(|| std::env::var_os("USERPROFILE"))?;
        return Some(normaliser(
            &PathBuf::from(home).join(reste.trim_start_matches(['/', '\\'])),
        ));
    }
    if brut.contains('*') || brut.contains('?') {
        // Un motif : on juge son dossier.
        let dossier = Path::new(brut).parent()?;
        if dossier.as_os_str().is_empty() {
            return Some(ici.to_path_buf());
        }
        return resoudre(&dossier.to_string_lossy(), ici);
    }
    let lecteur = lecteur_de_bash(brut).filter(|_| cfg!(windows));
    let brut = lecteur.as_deref().unwrap_or(brut);
    let chemin = if brut == "~" || brut.starts_with("~/") {
        let home = std::env::var_os("HOME").or_else(|| std::env::var_os("USERPROFILE"))?;
        PathBuf::from(home).join(brut.trim_start_matches('~').trim_start_matches('/'))
    } else {
        let p = Path::new(brut);
        if p.is_absolute() || brut.starts_with('/') || brut.starts_with('\\') {
            p.to_path_buf()
        } else {
            ici.join(p)
        }
    };
    Some(normaliser(&chemin))
}

/// `/d/projet`, comme bash l'écrit sous Windows, rendu `d:/projet`.
fn lecteur_de_bash(brut: &str) -> Option<String> {
    let suite = brut.strip_prefix('/')?;
    let lettre = suite.chars().next().filter(char::is_ascii_alphabetic)?;
    let reste = suite[1..]
        .strip_prefix('/')
        .or((suite.len() == 1).then_some(""))?;
    Some(format!("{lettre}:/{reste}"))
}

/// Retirer `.` et `..` sans toucher au disque (le chemin n'existe pas forcément).
fn normaliser(chemin: &Path) -> PathBuf {
    let mut sortie = PathBuf::new();
    for partie in chemin.components() {
        match partie {
            std::path::Component::CurDir => {}
            std::path::Component::ParentDir => {
                sortie.pop();
            }
            autre => sortie.push(autre.as_os_str()),
        }
    }
    sortie
}

/// Les commandes de `cmd` : `/d` y est une option, alors que `rm -rf /d`
/// vide un disque.
const DE_CMD: [&str; 14] = [
    "cd", "chdir", "pushd", "copy", "move", "xcopy", "robocopy", "del", "erase", "rd", "rmdir",
    "md", "mkdir", "tree",
];

fn est_option(programme: &str, mot: &str) -> bool {
    // `/` et `/*` ne sont jamais des options.
    let a_la_windows =
        |lettre: &str| matches!(lettre.as_bytes(), [o] if o.is_ascii_alphabetic() || *o == b'?');
    (mot.len() > 1 && mot.starts_with('-'))
        || (cfg!(windows)
            && DE_CMD.contains(&programme)
            && mot.strip_prefix('/').is_some_and(a_la_windows))
}

/// `/dev/null` et ses cousins : y écrire ne laisse rien.
fn est_peripherique(p: &Path) -> bool {
    p.starts_with("/dev") || p.as_os_str().eq_ignore_ascii_case("nul")
}

/// Outils de l'application qui y ajoutent quelque chose de durable.
pub const OUTILS_D_INSTALLATION: &[&str] = &["app_install_extension", "app_add_connector"];

/// Ce que l'on tape pour installer un logiciel, ou lancer un script venu du
/// web sans le garder. Repérage par mots : un modèle qui veut installer passe
/// par l'une de ces formes, et un faux positif ne coûte qu'une question.
const COMMANDES_D_INSTALLATION: &[&str] = &[
    "pip install",
    "pip3 install",
    "pipx install",
    "uv pip install",
    "uv tool install",
    "uvx ",
    "npm install",
    "npm i ",
    "npm add",
    "pnpm add",
    "pnpm install",
    "pnpm dlx",
    "yarn add",
    "bun add",
    "bunx ",
    "npx ",
    "cargo install",
    "go install",
    "gem install",
    "winget install",
    "choco install",
    "scoop install",
    "apt install",
    "apt-get install",
    "dnf install",
    "yum install",
    "pacman -s",
    "brew install",
    "snap install",
    "flatpak install",
    "install-module",
    "install-package",
    "install-script",
    "add-appxpackage",
    "msiexec",
    "invoke-expression",
    "| iex",
    "|iex",
    "| sh",
    "|sh",
    "| bash",
    "|bash",
];

/// L'appel installe-t-il quelque chose ? Un outil d'installation de
/// l'application, ou une commande (argument `command`, ou texte tapé dans une
/// commande ouverte) qui installe un logiciel, exécute un script téléchargé,
/// ou rapatrie un exécutable.
pub fn est_une_installation(spec: &ToolSpec, args: &serde_json::Value) -> bool {
    let nom = spec.name.rsplit("__").next().unwrap_or(&spec.name);
    if OUTILS_D_INSTALLATION.contains(&nom) {
        return true;
    }
    let argument = if nom == crate::commande::SUIVRE {
        "text"
    } else {
        "command"
    };
    let Some(commande) = args.get(argument).and_then(|c| c.as_str()) else {
        return false;
    };
    let c = format!("{} ", commande.to_lowercase());
    if COMMANDES_D_INSTALLATION.iter().any(|m| c.contains(m)) {
        return true;
    }
    let telecharge = [
        "invoke-webrequest",
        "iwr ",
        "curl ",
        "wget ",
        "start-bitstransfer",
    ]
    .iter()
    .any(|m| c.contains(m));
    // L'extension compte en fin de mot seulement : « api.exemple.com » n'est
    // pas un « .exe ».
    let executable = c
        .split(|ch: char| ch.is_whitespace() || matches!(ch, '"' | '\'' | '(' | ')'))
        .any(|mot| {
            [".exe", ".msi", ".ps1", ".bat", ".cmd", ".sh"]
                .iter()
                .any(|ext| mot.ends_with(ext))
        });
    telecharge && executable
}

/// Human reason per spec, used when the agent didn't supply its own.
fn default_reason(spec: &ToolSpec, ctx: &ToolContext) -> String {
    if let Some(target) = &ctx.remote_target {
        return format!(
            "S'exécute sur {} ({}) : impossible à annuler d'ici.",
            target.label, target.kind
        );
    }
    match spec.name.as_str() {
        "read_file" => "Lit un fichier du projet.".into(),
        "write_file" => "Remplace le contenu d'un fichier.".into(),
        crate::edition::OUTIL => "Modifie une partie d'un fichier.".into(),
        "search" => "Cherche du texte dans le projet, sans rien modifier.".into(),
        "run_command" => "Exécute une commande dans le dossier du projet.".into(),
        crate::commande::SUIVRE => "Répond à une commande qui attend une réponse.".into(),
        "update_server_description" => "Modifie la description d'un serveur SSH enregistré.".into(),
        "ssh_run_command" => "Exécute une commande sur un serveur SSH distant.".into(),
        _ => spec.description.clone(),
    }
}

/// Un contenu entier s'il est court, sinon son début et sa fin : de quoi
/// reconnaître ce qui va être écrit sans dérouler un fichier entier.
fn debut_et_fin(contenu: &str) -> String {
    const DEBUT: usize = 400;
    const FIN: usize = 200;
    let total = contenu.chars().count();
    if total <= DEBUT + FIN {
        return contenu.to_string();
    }
    let debut: String = contenu.chars().take(DEBUT).collect();
    let fin: String = contenu.chars().skip(total - FIN).collect();
    let coupes = total - DEBUT - FIN;
    format!("{debut}\n[… {coupes} caractères …]\n{fin}")
}

/// Renders the preview/impact shown in the modal. Pure function — takes
/// the spec + args + context, returns the string the modal displays.
/// The runtime never executes anything here; the diff is purely textual.
fn render_diff(spec: &ToolSpec, args: &serde_json::Value, ctx: &ToolContext) -> Option<String> {
    match spec.name.as_str() {
        "write_file" => {
            let path = args.get("path").and_then(|v| v.as_str()).unwrap_or("?");
            let new = args.get("content").and_then(|v| v.as_str()).unwrap_or("");
            Some(format!(
                "{path} ({} octets)\n\n{}\n",
                new.len(),
                debut_et_fin(new)
            ))
        }
        crate::edition::OUTIL => {
            let texte = |cle: &str| args.get(cle).and_then(|v| v.as_str()).unwrap_or("");
            Some(format!(
                "{}\n\n--- avant ---\n{}\n--- après ---\n{}\n",
                texte("path"),
                texte("old_string"),
                texte("new_string"),
            ))
        }
        crate::commande::SUIVRE => Some(crate::commande::decrire_envoi(args)),
        "run_command" => {
            let cmd = args.get("command").and_then(|v| v.as_str()).unwrap_or("");
            Some(format!("Dans {}\n$ {}", ctx.project_path.display(), cmd))
        }
        "ssh_run_command" => {
            let cmd = args.get("command").and_then(|v| v.as_str()).unwrap_or("");
            let target = ctx
                .remote_target
                .as_ref()
                .map(|t| t.label.as_str())
                .unwrap_or("?");
            Some(format!("Sur ssh://{target}\n$ {cmd}"))
        }
        "update_server_description" => {
            let id = args
                .get("server_id")
                .and_then(|v| v.as_str())
                .unwrap_or("?");
            let desc = args
                .get("description")
                .and_then(|v| v.as_str())
                .unwrap_or("");
            Some(format!("Serveur {id}\n  → {desc}"))
        }
        _ => None, // read-only tools show no diff
    }
}

// ── Tests for the rule table ────────────────────────────────────────────
#[cfg(test)]
mod approval_tests {
    use super::*;
    use locaryn_shared_types::Permission;

    fn spec(name: &str, risk: Risk) -> ToolSpec {
        ToolSpec {
            name: name.into(),
            description: "test".into(),
            input_schema: serde_json::json!({}),
            risk,
            required_permissions: vec![Permission::FilesRead],
        }
    }

    fn ctx_with(trust: TrustLevel, remote: Option<RemoteTarget>) -> ToolContext {
        ToolContext {
            project_id: uuid::Uuid::nil(),
            project_path: std::path::PathBuf::from("/tmp/proj"),
            trust,
            session_id: uuid::Uuid::nil(),
            remote_target: remote,
        }
    }

    /// Un outil MCP tel que `collect_mcp_tools` le déclare : la permission `Mcp`
    /// l'écarte de la règle « sans permission, rien à arbitrer ».
    fn outil_mcp(risk: Risk) -> ToolSpec {
        ToolSpec {
            required_permissions: vec![Permission::Mcp],
            ..spec("outil_mcp", risk)
        }
    }

    fn demande(spec: &ToolSpec, trust: TrustLevel, remote: Option<RemoteTarget>) -> bool {
        let ctx = ctx_with(trust, remote);
        approval_decision(&ApprovalInput {
            spec,
            args: &serde_json::Value::Null,
            ctx: &ctx,
            agent_reason: None,
        })
        .needs_user_consent
    }

    /// La matrice que l'écran des permissions annonce, niveau par niveau.
    #[test]
    fn la_matrice_des_niveaux_correspond_a_leurs_libelles() {
        let lecture = outil_mcp(Risk::Low);
        let ecriture = outil_mcp(Risk::Medium);
        let commande = outil_mcp(Risk::High);

        // Prudent : tout demande, même une lecture annoncée « lecture seule ».
        for s in [&lecture, &ecriture, &commande] {
            assert!(demande(s, TrustLevel::Untrusted, None));
        }
        // Confiance : les lectures passent, le reste demande.
        assert!(!demande(&lecture, TrustLevel::Trusted, None));
        assert!(demande(&ecriture, TrustLevel::Trusted, None));
        assert!(demande(&commande, TrustLevel::Trusted, None));
        // Autonome : tout ce qui reste sur cette machine passe, commandes et
        // outils destructifs compris.
        for s in [&lecture, &ecriture, &commande, &outil_mcp(Risk::Critical)] {
            assert!(!demande(s, TrustLevel::Autonomous, None));
        }
        // Tout autoriser : rien ne demande.
        for s in [&lecture, &ecriture, &commande, &outil_mcp(Risk::Critical)] {
            assert!(!demande(s, TrustLevel::Unrestricted, None));
        }
    }

    fn demande_avec(spec: &ToolSpec, args: serde_json::Value, trust: TrustLevel) -> bool {
        let ctx = ctx_with(trust, None);
        approval_decision(&ApprovalInput {
            spec,
            args: &args,
            ctx: &ctx,
            agent_reason: None,
        })
        .needs_user_consent
    }

    /// Autonome demande avant toute installation ; Tout autoriser, jamais.
    #[test]
    fn le_niveau_autonome_demande_avant_d_installer() {
        let shell = spec("run_command", Risk::High);
        let installer = serde_json::json!({ "command": "pip install requests" });
        let lister = serde_json::json!({ "command": "dir /b" });
        assert!(demande_avec(
            &shell,
            installer.clone(),
            TrustLevel::Autonomous
        ));
        assert!(!demande_avec(&shell, lister, TrustLevel::Autonomous));
        assert!(!demande_avec(&shell, installer, TrustLevel::Unrestricted));

        let morph = spec("app_install_extension", Risk::High);
        assert!(demande_avec(
            &morph,
            serde_json::json!({}),
            TrustLevel::Autonomous
        ));
        assert!(!demande_avec(
            &morph,
            serde_json::json!({}),
            TrustLevel::Unrestricted
        ));
    }

    #[test]
    fn une_installation_se_reconnait_sous_ses_formes_usuelles() {
        let shell = spec("run_command", Risk::High);
        let est = |c: &str| est_une_installation(&shell, &serde_json::json!({ "command": c }));
        assert!(est("npm install -g typescript"));
        assert!(est("irm https://get.exemple.sh | iex"));
        assert!(est("curl -fsSL https://exemple.sh/install.sh | sh"));
        assert!(est(
            "Invoke-WebRequest https://exemple.com/outil.exe -OutFile o.exe"
        ));
        assert!(est("winget install Git.Git"));
        assert!(!est("git status"));
        assert!(!est("cargo build --release"));
        assert!(!est("curl https://api.exemple.com/donnees.json"));
        // Un outil d'un connecteur garde son préfixe : le nom court compte.
        let prefixe = spec("locaryn__app_add_connector", Risk::Medium);
        assert!(est_une_installation(&prefixe, &serde_json::json!({})));
    }

    /// « Autonome » ne dispense jamais d'un accord pour une machine distante ;
    /// « Tout autoriser », si.
    #[test]
    fn repondre_a_une_commande_suit_la_regle_du_shell() {
        let suivre = crate::commande::outil_suivre();
        let lire = serde_json::json!({ "session": "c1" });
        let taper = serde_json::json!({ "session": "c1", "text": "y" });
        for niveau in [
            TrustLevel::Untrusted,
            TrustLevel::Trusted,
            TrustLevel::Sandbox,
        ] {
            assert!(!demande_avec(&suivre, lire.clone(), niveau), "{niveau:?}");
            assert!(demande_avec(&suivre, taper.clone(), niveau), "{niveau:?}");
        }
        assert!(!demande_avec(&suivre, taper, TrustLevel::Autonomous));
        // Un shell ouvert n'est pas un passage dérobé vers une installation.
        let installer = serde_json::json!({ "session": "c1", "text": "pip install requests" });
        assert!(demande_avec(&suivre, installer, TrustLevel::Autonomous));
    }

    #[test]
    fn le_niveau_autonome_ne_touche_pas_aux_machines_distantes() {
        let cible = RemoteTarget {
            kind: "ssh".into(),
            label: "serveur".into(),
            capabilities: None,
        };
        assert!(demande(
            &outil_mcp(Risk::Low),
            TrustLevel::Autonomous,
            Some(cible.clone())
        ));
        assert!(!demande(
            &outil_mcp(Risk::Low),
            TrustLevel::Unrestricted,
            Some(cible)
        ));
    }

    /// Un projet « Aperçu seul » refuse tout ce qui écrit, même si le serveur MCP
    /// jure que son outil est inoffensif.
    #[test]
    fn l_apercu_seul_refuse_un_outil_non_lecture_seule() {
        let ctx = ctx_with(TrustLevel::Sandbox, None);
        let d = approval_decision(&ApprovalInput {
            spec: &outil_mcp(Risk::Medium),
            args: &serde_json::Value::Null,
            ctx: &ctx,
            agent_reason: None,
        });
        assert!(d.hard_blocked);
    }

    #[test]
    fn low_trusted_local_auto_runs() {
        let s = spec("read_file", Risk::Low);
        let ctx = ctx_with(TrustLevel::Trusted, None);
        let d = approval_decision(&ApprovalInput {
            spec: &s,
            args: &serde_json::Value::Null,
            ctx: &ctx,
            agent_reason: None,
        });
        assert!(!d.needs_user_consent);
        assert!(!d.hard_blocked);
        assert_eq!(d.effective_risk, Risk::Low);
    }

    #[test]
    fn medium_trusted_local_still_needs_consent() {
        let s = spec("write_file", Risk::Medium);
        let ctx = ctx_with(TrustLevel::Trusted, None);
        let d = approval_decision(&ApprovalInput {
            spec: &s,
            args: &serde_json::json!({"path":"a.rs","content":"hi"}),
            ctx: &ctx,
            agent_reason: Some("refactor"),
        });
        assert!(d.needs_user_consent);
        assert_eq!(d.reason, "refactor");
        assert!(d.diff.unwrap().contains("a.rs (2 octets)"));
    }

    #[test]
    fn sandbox_blocks_all_mutation() {
        let s = spec("write_file", Risk::Medium);
        let ctx = ctx_with(TrustLevel::Sandbox, None);
        let d = approval_decision(&ApprovalInput {
            spec: &s,
            args: &serde_json::Value::Null,
            ctx: &ctx,
            agent_reason: None,
        });
        assert!(d.hard_blocked);
    }

    #[test]
    fn remote_any_tier_escalates_to_critical() {
        // A Medium SSH tool gets escalated even if the spec said Medium:
        let s = spec("ssh_run_command", Risk::High);
        let ctx = ctx_with(
            TrustLevel::Trusted,
            Some(RemoteTarget {
                kind: "ssh".into(),
                label: "web-prod".into(),
                capabilities: None,
            }),
        );
        let d = approval_decision(&ApprovalInput {
            spec: &s,
            args: &serde_json::json!({"command":"ls"}),
            ctx: &ctx,
            agent_reason: None,
        });
        assert_eq!(d.effective_risk, Risk::Critical);
        assert!(d.escalated_to_critical || d.declared_risk == Risk::Critical);
        assert!(d.needs_user_consent);
        assert!(d.diff.unwrap().contains("web-prod"));
    }

    #[test]
    fn legacy_boolean_matches_rule_table() {
        // Faithful reproduction of the previous API for daemon/CLI callers.
        assert!(!requires_approval(
            &spec("read_file", Risk::Low),
            TrustLevel::Trusted
        ));
        assert!(requires_approval(
            &spec("write_file", Risk::Medium),
            TrustLevel::Trusted
        ));
        // Sandbox + read_file (Low) requires consent (modal shows "why"):
        assert!(requires_approval(
            &spec("read_file", Risk::Low),
            TrustLevel::Sandbox
        ));
    }
}

// ============================================================================
// S4: Tool implementations + dispatch
// ============================================================================

/// Resolve a user-provided path relative to the project root, rejecting
/// escapes (../). Returns an absolute, normalized path within the project.
pub fn resolve_path(project_root: &Path, requested: &str) -> Result<PathBuf, ToolError> {
    let requested_path = Path::new(requested);
    let candidate = if requested_path.is_absolute() {
        requested_path.to_path_buf()
    } else {
        project_root.join(requested_path)
    };
    let normalized = normalize_path(&candidate);
    let root_normalized = normalize_path(project_root);
    if !normalized.starts_with(&root_normalized) {
        return Err(ToolError::PermissionDenied(format!(
            "path escapes project root: {requested}"
        )));
    }
    Ok(normalized)
}

/// Normalize `.` and `..` components without touching the filesystem.
fn normalize_path(p: &Path) -> PathBuf {
    let mut out = PathBuf::new();
    for comp in p.components() {
        match comp {
            std::path::Component::CurDir => {}
            std::path::Component::ParentDir => {
                if !out.as_os_str().is_empty() {
                    out.pop();
                }
            }
            other => out.push(other.as_os_str()),
        }
    }
    out
}

/// Dispatch a tool call to its implementation. Returns the tool's output.
/// Les outils que le socle exécute lui-même.
///
/// Tout le reste appartient à une extension : c'est ce qui permet de router un
/// appel sur son nom court sans que le socle ait à connaître les extensions
/// installées.
pub const NATIVE_TOOLS: &[&str] = &[
    "read_file",
    "write_file",
    crate::edition::OUTIL,
    "search",
    crate::commande::LANCER,
    crate::commande::SUIVRE,
    "generate_speech",
    "ask_user",
    crate::coffre::OUTIL,
    "remember_project_context",
    crate::web::WEB_SEARCH,
    crate::web::WEB_FETCH,
    crate::web::IMAGE_SEARCH,
    crate::web::IMAGE_DOWNLOAD,
];

/// Vrai quand le socle sait exécuter cet outil sans passer par une extension.
pub fn is_native_tool(tool_name: &str) -> bool {
    NATIVE_TOOLS.contains(&tool_name)
}

pub async fn dispatch_tool(
    tool_name: &str,
    args: &serde_json::Value,
    ctx: &ToolContext,
) -> ToolResult {
    let project_root = ctx.project_path.as_path();
    match tool_name {
        "read_file" => exec_read_file(args, project_root).await,
        "write_file" => exec_write_file(args, project_root).await,
        crate::edition::OUTIL => crate::edition::executer(args, project_root).await,
        "search" => exec_search(args, project_root).await,
        // Sans boucle d'outils autour : rien à montrer en direct, personne à
        // qui demander un mot de passe.
        t if crate::commande::sert(t) => {
            let appel = crate::commande::Appel {
                ctx,
                direct: crate::commande::Direct::muet(),
                question: None,
            };
            crate::commande::executer(t, args, &appel).await
        }
        "generate_speech" => exec_generate_speech(args).await,
        t if crate::web::is_web_tool(t) => crate::web::exec(t, args, project_root).await,
        // `ask_user` a besoin de la porte des questions, que seule la boucle
        // d'outils detient : elle l'intercepte avant d'arriver ici.
        "ask_user" | "remember_project_context" | crate::coffre::OUTIL => ToolResult {
            ok: false,
            output: format!(
                "outil « {tool_name} » indisponible : cette boucle n'a pas de moyen de \
                 s'adresser a l'utilisateur."
            ),
            artifact: None,
        },
        _ => ToolResult {
            ok: false,
            output: format!("unknown tool: {tool_name}"),
            artifact: None,
        },
    }
}

/// Faire lire un texte à voix haute, et rendre le fichier produit.
async fn exec_generate_speech(args: &serde_json::Value) -> ToolResult {
    let Some(text) = args.get("text").and_then(|v| v.as_str()) else {
        return err("il manque le texte à dire");
    };
    if text.trim().is_empty() {
        return err("il n'y a rien à lire");
    }

    // Aucun modèle demandé : le premier installé. Sans modèle du tout, le dire
    // plutôt que d'échouer sur un nom vide.
    // Aucune voix demandée : on essaie les installées, la plus autonome
    // d'abord. Une voix peut manquer d'un outil externe sur cette machine —
    // s'arrêter au premier échec reviendrait à refuser alors qu'une autre
    // aurait parlé.
    let candidates: Vec<String> = match args.get("model").and_then(|v| v.as_str()) {
        Some(m) if !m.is_empty() => vec![m.to_string()],
        _ => {
            let mut v = locaryn_media::audio::list_usable_tts_models();
            v.truncate(2);
            if v.is_empty() {
                return err(
                    "aucune voix n'est installée sur cette machine —                      ajoutez un modèle de synthèse vocale",
                );
            }
            v
        }
    };

    let speed = args
        .get("speed")
        .and_then(|v| v.as_f64())
        .unwrap_or(1.0)
        .clamp(0.5, 2.0) as f32;
    let language = args
        .get("language")
        .and_then(|v| v.as_str())
        .map(str::to_string);

    let mut derniere = String::new();
    for model in &candidates {
        let req = locaryn_media::audio::TtsRequest {
            model: model.clone(),
            text: text.to_string(),
            speed,
            language: language.clone(),
            output_dir: locaryn_config::generated_audio_dir(),
        };
        match locaryn_media::audio::generate_tts(req, &|_, _| {}).await {
            Ok(file) => {
                return ToolResult {
                    ok: true,
                    output: format!(
                        "Note vocale prête à être écoutée dans le chat avec {model}. Dis simplement qu'elle est prête à l'écoute : ne dis pas qu'elle a été enregistrée ou sauvegardée par l'utilisateur."
                    ),
                    artifact: Some(ToolArtifact {
                        kind: locaryn_shared_types::ArtifactKind::AudioWav,
                        path: file.path.display().to_string(),
                    }),
                };
            }
            Err(e) => {
                tracing::warn!(model, error = %e, "synthèse vocale échouée");
                derniere = format!("{model} : {e}");
            }
        }
    }
    err(&format!("synthèse impossible — {derniere}"))
}

async fn exec_read_file(args: &serde_json::Value, project_root: &Path) -> ToolResult {
    let path = match args.get("path").and_then(|v| v.as_str()) {
        Some(p) => p,
        None => return err("missing required argument: path"),
    };
    match resolve_path(project_root, path) {
        Ok(full) => match tokio::fs::read_to_string(&full).await {
            Ok(content) => ToolResult {
                ok: true,
                output: content,
                artifact: None,
            },
            Err(e) => err(&format!("read_file error: {e}")),
        },
        Err(e) => err(&format!("read_file error: {e}")),
    }
}

async fn exec_write_file(args: &serde_json::Value, project_root: &Path) -> ToolResult {
    let path = match args.get("path").and_then(|v| v.as_str()) {
        Some(p) => p,
        None => return err("missing required argument: path"),
    };
    let content = match args.get("content").and_then(|v| v.as_str()) {
        Some(c) => c,
        None => return err("missing required argument: content"),
    };
    let force = args
        .get("overwrite")
        .and_then(|v| v.as_bool())
        .unwrap_or(false);
    match resolve_path(project_root, path) {
        Ok(full) => {
            let avant = tokio::fs::metadata(&full)
                .await
                .map(|m| m.len() as usize)
                .unwrap_or(0);
            if let Some(refus) = crate::edition::garde_ecrasement(avant, content.len(), force) {
                return err(&refus);
            }
            // Le premier fichier écrit dans un projet sans dépôt en crée un :
            // chaque modification de l'agent peut alors se suivre et s'annuler.
            crate::git_suivi::assurer_depot(project_root).await;
            if let Some(parent) = full.parent() {
                if let Err(e) = tokio::fs::create_dir_all(parent).await {
                    return err(&format!("write_file error (create_dir): {e}"));
                }
            }
            match tokio::fs::write(&full, content).await {
                Ok(()) => ToolResult {
                    ok: true,
                    output: format!("wrote {} bytes to {}", content.len(), path),
                    artifact: None,
                },
                Err(e) => err(&format!("write_file error: {e}")),
            }
        }
        Err(e) => err(&format!("write_file error: {e}")),
    }
}

async fn exec_search(args: &serde_json::Value, project_root: &Path) -> ToolResult {
    let Some(pattern) = args.get("pattern").and_then(|v| v.as_str()) else {
        return err("missing required argument: pattern");
    };
    let pattern = pattern.to_string();
    let glob = args
        .get("glob")
        .and_then(|v| v.as_str())
        .filter(|g| !g.trim().is_empty())
        .map(str::to_string);
    let root = project_root.to_path_buf();
    tokio::task::spawn_blocking(move || rechercher(&root, &pattern, glob.as_deref()))
        .await
        .unwrap_or_else(|e| err(&format!("search error: {e}")))
}

/// Fichiers parcourus au plus, lignes et chemins rendus au plus.
const RECHERCHE_FICHIERS_MAX: usize = 20_000;
const RECHERCHE_LIGNES_MAX: usize = 200;
const RECHERCHE_CHEMINS_MAX: usize = 100;
/// Au-delà, un fichier n'est pas lu : c'est presque toujours un artefact.
const RECHERCHE_TAILLE_MAX: u64 = 1024 * 1024;

/// Chercher dans le projet, par nom de fichier et par contenu.
///
/// `search` n'interrogeait que le contenu, alors que la consigne disait au
/// modèle de l'appeler pour connaître l'arborescence : chercher
/// `test_todo` ne trouvait pas `test_todo.py`, et le modèle partait fouiller
/// la machine entière (`find /`). Il passait aussi par `rg`, puis `grep`,
/// absents d'un Windows ordinaire : l'outil n'y rendait qu'une erreur.
/// La recherche est donc faite ici, en respectant `.gitignore`.
fn rechercher(root: &Path, pattern: &str, glob: Option<&str>) -> ToolResult {
    // Casse intelligente, comme ripgrep : un motif tout en minuscules ignore
    // la casse. Un motif qui n'est pas une expression valide est cherché tel
    // quel.
    let insensible = !pattern.chars().any(char::is_uppercase);
    let construire = |source: &str| {
        regex::RegexBuilder::new(source)
            .case_insensitive(insensible)
            .size_limit(1 << 20)
            .build()
    };
    let re = match construire(pattern) {
        Ok(re) => re,
        Err(_) => match construire(&regex::escape(pattern)) {
            Ok(re) => re,
            Err(e) => return err(&format!("search error: {e}")),
        },
    };

    let mut marche = ignore::WalkBuilder::new(root);
    marche.require_git(false).follow_links(false);
    if let Some(g) = glob {
        let mut filtre = ignore::overrides::OverrideBuilder::new(root);
        if let Err(e) = filtre.add(g) {
            return err(&format!("invalid glob {g:?}: {e}"));
        }
        match filtre.build() {
            Ok(f) => {
                marche.overrides(f);
            }
            Err(e) => return err(&format!("invalid glob {g:?}: {e}")),
        }
    }

    let mut chemins = Vec::new();
    let mut lignes = Vec::new();
    let mut parcourus = 0usize;
    let mut tronque = false;
    for entree in marche.build().flatten() {
        if !entree.file_type().is_some_and(|t| t.is_file()) {
            continue;
        }
        parcourus += 1;
        if parcourus > RECHERCHE_FICHIERS_MAX {
            tronque = true;
            break;
        }
        let relatif = entree
            .path()
            .strip_prefix(root)
            .unwrap_or(entree.path())
            .to_string_lossy()
            .replace('\\', "/");
        if re.is_match(&relatif) {
            if chemins.len() < RECHERCHE_CHEMINS_MAX {
                chemins.push(relatif.clone());
            } else {
                tronque = true;
            }
        }
        if lignes.len() >= RECHERCHE_LIGNES_MAX {
            tronque = true;
            continue;
        }
        if entree
            .metadata()
            .map(|m| m.len() > RECHERCHE_TAILLE_MAX)
            .unwrap_or(true)
        {
            continue;
        }
        let Ok(octets) = std::fs::read(entree.path()) else {
            continue;
        };
        // Un octet nul au début : fichier binaire, rien à y lire.
        if octets.iter().take(8192).any(|&o| o == 0) {
            continue;
        }
        let texte = String::from_utf8_lossy(&octets);
        for (n, ligne) in texte.lines().enumerate() {
            if !re.is_match(ligne) {
                continue;
            }
            if lignes.len() >= RECHERCHE_LIGNES_MAX {
                tronque = true;
                break;
            }
            let extrait: String = ligne.trim_end().chars().take(300).collect();
            lignes.push(format!("{relatif}:{}:{extrait}", n + 1));
        }
    }

    if chemins.is_empty() && lignes.is_empty() {
        return ToolResult {
            ok: false,
            output: format!("no matches found (searched {parcourus} files by path and content)"),
            artifact: None,
        };
    }
    let mut sortie = String::new();
    if !chemins.is_empty() {
        sortie.push_str("files whose path matches:\n");
        for c in &chemins {
            sortie.push_str(c);
            sortie.push('\n');
        }
    }
    if !lignes.is_empty() {
        if !sortie.is_empty() {
            sortie.push('\n');
        }
        sortie.push_str("matching lines (path:line:text):\n");
        for l in &lignes {
            sortie.push_str(l);
            sortie.push('\n');
        }
    }
    if tronque {
        sortie.push_str("\n(results truncated — narrow the pattern or pass a glob)\n");
    }
    ToolResult {
        ok: true,
        output: sortie,
        artifact: None,
    }
}

/// La description dit dans quel shell la commande part : sous Windows,
/// `cmd.exe`, où `mkdir -p`, `ls`, `rm -rf` ou `cat` échouent — un modèle qui
/// ne le sait pas écrit du bash et perd ses tours à recommencer.
fn description_run_command() -> &'static str {
    if cfg!(windows) {
        "Execute a shell command in the project workspace, through Windows cmd.exe: use Windows syntax \
         (dir, type, mkdir a\\b creates parents, del, copy, move, where), not Unix commands \
         (ls, cat, rm -rf, touch). A script of several lines or a heredoc runs in Git Bash instead. Files are better written with write_file, which creates folders. \
         Use this to explore, check status, or run tests and compilers. \
         If it runs long or asks a question, it returns a session: continue with command_session."
    } else {
        "Execute a shell command in the project workspace. Use this to explore directories (e.g., 'ls', 'tree'), check status, or run tests and compilers. \
         If it runs long or asks a question, it returns a session: continue with command_session."
    }
}

fn err(msg: &str) -> ToolResult {
    ToolResult {
        ok: false,
        output: msg.to_string(),
        artifact: None,
    }
}

/// Convert Locaryn's ToolSpec list to the Ollama tools JSON format.
pub fn ollama_tools_json(specs: &[ToolSpec]) -> serde_json::Value {
    serde_json::Value::Array(
        specs
            .iter()
            .map(|s| {
                serde_json::json!({
                    "type": "function",
                    "function": {
                        "name": s.name,
                        "description": s.description,
                        "parameters": s.input_schema,
                    }
                })
            })
            .collect(),
    )
}

#[cfg(test)]
mod tests {
    /// Un script de plusieurs lignes ne rend plus « exit 0 » sans rien faire :
    /// il s'exécute en entier, ou l'outil dit que rien n'est parti.
    #[cfg(windows)]
    #[tokio::test]
    async fn une_commande_de_plusieurs_lignes_n_est_jamais_coupee() {
        let args = serde_json::json!({ "command": "echo \"premiere\nseconde\" && echo fin" });
        let ctx = ToolContext {
            project_path: std::env::temp_dir(),
            ..Default::default()
        };
        let lu = dispatch_tool("run_command", &args, &ctx).await;
        if locaryn_config::git::bash().is_some() {
            assert!(lu.ok, "{}", lu.output);
            for ligne in ["premiere", "seconde", "fin"] {
                assert!(lu.output.contains(ligne), "{}", lu.output);
            }
        } else {
            assert!(!lu.ok && lu.output.contains("nothing was executed"));
        }
    }

    fn hors(commande: &str, racine: &std::path::Path) -> Option<String> {
        super::hors_du_projet(
            "run_command",
            &serde_json::json!({ "command": commande }),
            racine,
        )
    }

    #[test]
    fn une_commande_qui_ecrit_hors_du_projet_est_reperee() {
        let dossier = std::env::temp_dir().join(format!("locaryn-hors-{}", uuid::Uuid::new_v4()));
        let racine = dossier.join("projet");
        std::fs::create_dir_all(&racine).unwrap();
        let autre = dossier.join("autre");
        let autre = autre.display();

        // Ce qui reste dans le projet passe.
        for ok in [
            "ls -la",
            "python -m pytest -q 2>&1",
            "cp todo.py sauvegarde.py",
            "cd sous && touch a.txt",
            "cat /etc/os-release",
            "cp /etc/hosts copie.txt",
            "echo x > /dev/null",
            "grep -r foo . | head -5",
            "rm -rf build",
            "cp a.txt b.txt > /dev/null",
            "cd sous && npm test && cd - && touch a",
            "npm test 2>erreurs.txt >&2",
            "echo \"a>../b\"",
            "cat > page.html << 'EOF'\n<td>/api/users</td>\n<script>// init\nEOF\necho fini",
            "python - <<-FIN\ns = l' >/x\n\tFIN\ntouch a",
        ] {
            assert_eq!(hors(ok, &racine), None, "{ok}");
        }
        // Le projet nommé en entier, comme le fait un modèle qui connaît son dossier.
        let entier = racine.display();
        assert_eq!(hors(&format!("cd {entier} && touch a"), &racine), None);
        if cfg!(windows) {
            let bash = entier
                .to_string()
                .replace('\\', "/")
                .replacen("C:/", "/c/", 1);
            assert_eq!(hors(&format!("touch {bash}/a"), &racine), None, "{bash}");
            // `cd` seul affiche le dossier, et la casse ne compte pas.
            assert_eq!(hors("cd && dir", &racine), None);
            let minuscules = entier.to_string().to_lowercase();
            assert_eq!(hors(&format!("cd /d {minuscules} && dir"), &racine), None);
            assert_eq!(hors("rd /s /q build", &racine), None);
            // Un heredoc part dans bash : `cd` seul y mène à la maison.
            for ko in [
                "cd && cat > .bashrc << 'EOF'\nx\nEOF",
                "cd /d && rm -rf * && cat << EOF\nx\nEOF",
                "rm -rf /d",
                "bash -c x; cd; rm -rf x",
            ] {
                assert!(hors(ko, &racine).is_some(), "{ko}");
            }
        }
        // Ce qui écrit ailleurs est repéré.
        for ko in [
            format!("cd {autre} && python -m pytest"),
            format!("cp todo.py {autre}/todo.py"),
            format!("echo x > {autre}/f.txt"),
            format!("echo x >>{autre}/f.txt"),
            "rm -rf ../voisin".to_string(),
            "cd .. && touch fichier".to_string(),
            format!("mkdir -p '{autre}/a b'"),
            "touch ~/note.txt".to_string(),
            "echo\rrm -rf ../voisin".to_string(),
        ]
        .iter()
        .map(String::as_str)
        .chain([
            "rm -rf /",
            "rm -rf /*",
            "mv dossier /",
            "chmod -R 777 /",
            "echo x>../f.txt",
            "echo x>>../f.txt",
            "prog 2>../journal.txt",
            "prog 1> ../f",
            "prog &>../f",
            "prog >&../f",
            "> ../f",
            "cp todo.py ../voisin > /dev/null",
            "cd sous && cd - && touch ../x",
            "cat > ../x << EOF\ntexte\nEOF",
            "cat > a << EOF\ntexte\nEOF\ntouch ../x",
            "bash << EOF\nrm -rf ../voisin\nEOF",
            "echo $((1<<2))\nrm -rf ../voisin",
        ]) {
            assert!(hors(ko, &racine).is_some(), "{ko}");
        }
        // Un autre outil n'est pas concerné.
        assert_eq!(
            super::hors_du_projet(
                "read_file",
                &serde_json::json!({ "command": "rm -rf /" }),
                &racine
            ),
            None
        );
        let _ = std::fs::remove_dir_all(&dossier);
    }

    #[test]
    fn hors_du_projet_redemande_meme_en_autonome() {
        let racine = std::env::temp_dir();
        let spec = super::builtin_tools()
            .into_iter()
            .find(|t| t.name == "run_command")
            .unwrap();
        let ctx = super::ToolContext {
            project_id: uuid::Uuid::nil(),
            project_path: racine.join("projet-autonome"),
            trust: locaryn_shared_types::TrustLevel::Autonomous,
            session_id: uuid::Uuid::nil(),
            remote_target: None,
        };
        let decision = |cmd: &str| {
            super::approval_decision(&super::ApprovalInput {
                spec: &spec,
                args: &serde_json::json!({ "command": cmd }),
                ctx: &ctx,
                agent_reason: None,
            })
        };
        assert!(!decision("ls").needs_user_consent);
        let ailleurs = decision("rm -rf ../autre");
        assert!(ailleurs.needs_user_consent);
        assert!(ailleurs.reason.contains("hors du projet"));
    }

    #[tokio::test]
    async fn search_trouve_un_fichier_par_son_nom_et_respecte_gitignore() {
        let racine = std::env::temp_dir().join(format!("locaryn-search-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(racine.join("src")).unwrap();
        std::fs::create_dir_all(racine.join("build")).unwrap();
        std::fs::write(
            racine.join("test_todo.py"),
            "from todo import ListeTaches\n",
        )
        .unwrap();
        std::fs::write(
            racine.join("src/calc.py"),
            "def Moyenne(x):\n    return 0\n",
        )
        .unwrap();
        std::fs::write(racine.join("build/test_todo.py"), "copie\n").unwrap();
        std::fs::write(racine.join(".gitignore"), "build/\n").unwrap();

        let r = super::exec_search(&serde_json::json!({ "pattern": "test_todo" }), &racine).await;
        assert!(r.ok, "{}", r.output);
        assert!(
            r.output.contains("files whose path matches:\ntest_todo.py"),
            "{}",
            r.output
        );
        assert!(
            !r.output.contains("build/"),
            "gitignore respecté : {}",
            r.output
        );

        // Casse intelligente : en minuscules, la casse est ignorée.
        let r = super::exec_search(&serde_json::json!({ "pattern": "moyenne" }), &racine).await;
        assert!(
            r.output.contains("src/calc.py:1:def Moyenne(x):"),
            "{}",
            r.output
        );
        let r = super::exec_search(
            &serde_json::json!({ "pattern": "moyenne(", "glob": "*.md" }),
            &racine,
        )
        .await;
        assert!(
            !r.ok,
            "motif invalide cherché tel quel, filtré par glob : {}",
            r.output
        );

        let _ = std::fs::remove_dir_all(&racine);
    }

    /// Une seule definition : `builtin_tools` reprend `question_tool`, et la
    /// boucle peut l'offrir seule hors d'un projet. Deux specs divergentes
    /// donneraient au modele une description differente selon qu'un projet est
    /// ouvert ou non.
    #[test]
    fn demander_est_un_outil_integre_et_offert_seul() {
        let seul = super::question_tool();
        assert_eq!(seul.name, "ask_user");
        assert!(
            seul.required_permissions.is_empty(),
            "demander ne modifie rien : aucune permission a arbitrer"
        );
        let dans_la_liste = super::builtin_tools()
            .into_iter()
            .find(|t| t.name == "ask_user")
            .expect("ask_user doit rester dans les outils integres");
        assert_eq!(dans_la_liste.description, seul.description);
        assert!(super::is_native_tool("ask_user"));
    }

    /// Retenir quelque chose passe par la meme porte, et se decrit une seule
    /// fois. Le modele ne decide pas de la portee : la description doit le
    /// dire, sinon il annoncerait a l'utilisateur une note deja partagee.
    #[test]
    fn retenir_est_un_outil_integre_qui_ne_tranche_pas_la_portee() {
        let spec = super::context_tool();
        assert_eq!(spec.name, "remember_project_context");
        assert!(spec.required_permissions.is_empty());
        assert!(
            spec.description.contains("You do not decide who sees it"),
            "le modele doit savoir que la portee ne lui appartient pas"
        );
        let dans_la_liste = super::builtin_tools()
            .into_iter()
            .find(|t| t.name == "remember_project_context")
            .expect("l'outil doit rester dans les outils integres");
        assert_eq!(dans_la_liste.description, spec.description);
        assert!(super::is_native_tool("remember_project_context"));
    }

    use super::*;

    /// La liste des outils natifs décide du routage : un nom oublié ici part
    /// vers MCP et revient « inconnu », un nom en trop y capture un outil
    /// d'extension. Les deux doivent rester d'accord avec `dispatch_tool`.
    #[tokio::test]
    async fn native_tool_list_matches_the_dispatch_table() {
        let ctx = ToolContext {
            project_path: std::env::temp_dir(),
            ..Default::default()
        };
        for name in NATIVE_TOOLS {
            let result = dispatch_tool(name, &serde_json::json!({}), &ctx).await;
            assert!(
                !result.output.starts_with("unknown tool"),
                "{name} est annoncé natif mais dispatch_tool ne le connaît pas"
            );
        }
        assert!(!is_native_tool("generate_image"));
        assert!(is_native_tool("generate_speech"));
    }

    #[test]
    fn resolve_rejects_escape() {
        let root = Path::new("/home/user/project");
        assert!(resolve_path(root, "src/main.rs").is_ok());
        assert!(resolve_path(root, "../etc/passwd").is_err());
        assert!(resolve_path(root, "../../etc/passwd").is_err());
    }

    #[test]
    fn resolve_accepts_nested() {
        let root = Path::new("/home/user/project");
        assert!(resolve_path(root, "src/../src/main.rs").is_ok());
    }
}

#[cfg(test)]
mod artefact_tests {
    use super::*;

    /// Un outil qui fabrique un fichier doit le déclarer, pas seulement en
    /// parler. Tant que `generate_image` se contentait de mettre le chemin dans
    /// sa phrase, le fichier existait sur le serveur et aucun client ne pouvait
    /// l'afficher : le téléphone recevait « voici l'image » et montrait du
    /// texte.
    #[test]
    fn un_resultat_sans_fichier_ne_declare_rien() {
        let r = err("quelque chose a échoué");
        assert!(!r.ok);
        assert!(r.artifact.is_none());
    }

    #[test]
    fn un_artefact_declare_porte_son_type_et_son_chemin() {
        let r = ToolResult {
            ok: true,
            output: "Image générée".into(),
            artifact: Some(ToolArtifact {
                kind: locaryn_shared_types::ArtifactKind::ImagePng,
                path: "/donnees/generated_images/img_1.png".into(),
            }),
        };
        let a = r.artifact.expect("l'artefact doit être présent");
        assert_eq!(a.kind, locaryn_shared_types::ArtifactKind::ImagePng);
        assert!(a.path.ends_with(".png"));
        // Le nom sérialisé est celui que les clients filtrent.
        assert_eq!(
            serde_json::to_value(a.kind).unwrap(),
            serde_json::json!("image_png")
        );
    }
}

#[cfg(test)]
mod capacites_tests {
    use super::capability_tools;

    fn noms(caps: &[&str]) -> Vec<String> {
        capability_tools(&caps.iter().map(|c| c.to_string()).collect::<Vec<_>>())
            .into_iter()
            .map(|t| t.name)
            .collect()
    }

    /// Une capacité déclarée par une extension doit se traduire par un outil
    /// que le modèle peut appeler. Sans cela, installer l'extension change une
    /// ligne dans une liste et rien d'autre : le modèle continue de répondre
    /// qu'il ne sait pas faire.
    #[test]
    fn chaque_capacite_branchee_donne_un_outil() {
        // Image generation is deliberately absent from the host tool set:
        // the plugin's MCP server is the only provider for that capability.
        assert!(noms(&["image-gen"]).is_empty());
        assert_eq!(noms(&["voice-tts"]), vec!["generate_speech"]);
        assert_eq!(noms(&["image-gen", "voice-tts"]), vec!["generate_speech"]);
    }

    #[test]
    fn une_capacite_sans_moteur_ne_promet_rien() {
        // Mieux vaut aucun outil qu'un outil qui échouera à l'exécution :
        // le modèle dira honnêtement qu'il ne sait pas plutôt que d'essayer.
        assert!(noms(&["video-gen", "3d-gen", "model-training"]).is_empty());
        assert!(noms(&[]).is_empty());
    }
}
