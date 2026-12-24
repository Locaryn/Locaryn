// Typed bridge to the in-process Rust core (Tauri commands + channels).
// Types mirror `locaryn-shared-types` and `locaryn-events` (serde snake_case).
//
// When the app runs outside Tauri (plain `vite dev` in a browser), a demo
// implementation with canned data takes over so the UI can be designed and
// tested without the Rust shell. The active mode is exposed as `coreMode`.

import type { AttentionItem, EtatCommandeOuverte } from "@locaryn/ui-chat";
import { Channel, invoke } from "@tauri-apps/api/core";
import { demanderConfirmation, empreinteDemandee } from "./confirmEmpreinte";
import type { ExecutionRapportee, FichiersAcceleres } from "./etiquettesMateriel";

export type { AttentionItem };

export type TrustLevel = "trusted" | "autonomous" | "unrestricted" | "untrusted" | "sandbox";
export type ConnectionMode = "auto" | "remote" | "local";
export type MessageRole = "user" | "assistant" | "tool" | "system";

export interface Project {
  id: string;
  path: string;
  name: string;
  trust_level: TrustLevel;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface Session {
  id: string;
  project_id: string;
  title: string | null;
  provider_id: string | null;
  model: string | null;
  created_at: string;
  last_message_at: string | null;
  closed_at: string | null;
  /** Rangée aux archives : absente des listes, mais pas perdue. */
  archived_at?: string | null;
  /** Éphémère : rien n'en sera gardé, pas même un titre. */
  ephemeral?: boolean;
  /** Noyau choisi pour cette conversation (id de l'extension de noyau).
   *  Absent ou null = noyau Locaryn natif. */
  core_id?: string | null;
  /** Les permissions propres a cette conversation, quand la personne les a
   *  changees. Absent ou null : elle herite du projet qui la porte. */
  trust_override?: "trusted" | "untrusted" | "sandbox" | null;
}

export interface Message {
  id: string;
  session_id: string;
  role: MessageRole;
  content: string;
  tool_calls: { call_id: string; tool: string; args: unknown }[] | null;
  tool_call_id: string | null;
  tokens_in: number;
  tokens_out: number;
  parent_id: string | null;
  created_at: string;
}

export interface ProviderSummary {
  kind: "remote" | "local";
  engine: string;
  endpoint: string;
  model: string | null;
}

export type ProviderStatus = "unknown" | "healthy" | "unhealthy" | "starting";

export interface Provider {
  id: string;
  kind: "remote" | "local";
  engine: string;
  endpoint: string;
  model: string | null;
  is_active: boolean;
  status: ProviderStatus;
  config: unknown;
  created_at: string;
  updated_at: string;
}

// ── Fournisseurs distants apportés par une extension ───────────────────────
// Un morph peut déclarer un catalogue de modèles servi par une API compatible
// OpenAI — OpenRouter, et tout ce qui parle le même dialecte. Rien ne tourne
// sur la machine : l'extension déclare où appeler, l'hôte garde la clé dans le
// trousseau du système et l'ajoute lui-même aux requêtes. Le panneau de
// l'extension ne relit jamais la clé, il apprend seulement qu'elle existe.

/** Un catalogue distant, tel que l'interface le montre. */
export interface CloudProvider {
  /** Identifiant stable (« openrouter »). */
  id: string;
  label: string;
  /** L'extension qui l'apporte : la retirer retire le dossier. */
  extension_id: string;
  extension_name: string;
  /** Base de l'API, sans « /v1 ». */
  api_url: string;
  models_url: string;
  keys_url: string | null;
  docs_url: string | null;
  key_hint: string | null;
  /** Une clé est enregistrée — jamais la clé elle-même. */
  has_key: boolean;
  /** Modèles dans le catalogue gardé sur disque. */
  model_count: number;
  /** Parmi eux, ceux que le compte sert vraiment, quand la passerelle sait
   *  le dire ; absent sinon. */
  usable_count?: number | null;
  updated_at: string | null;
  /** Le modèle de ce catalogue actuellement actif, s'il l'est. */
  active_model: string | null;
  /** Vrai quand la passerelle tourne sur la machine. */
  is_local: boolean;
  /** Ses modèles se montrent dans la liste, sans dossier à ouvrir. */
  inline_models?: boolean;
  /** Le tableau de bord de la passerelle, quand elle en a un. */
  dashboard_url: string | null;
  /** Comment l'installer, dit en une phrase quand elle ne répond pas. */
  install_hint: string | null;
  /** Une commande de démarrage est déclarée dans le manifeste. */
  can_start: boolean;
  /** L'application sait-elle l'installer elle-même ? */
  can_install: boolean;
  /** Le programme est-il déjà présent sur la machine ? */
  installed: boolean;
  /** Faut-il une clé pour converser ? Faux pour une passerelle qui route
   *  vers des modèles gratuits dès son installation. */
  key_required: boolean;
  /** L'application obtient-elle la clé elle-même au démarrage ? */
  key_provisioned: boolean;
  /** Une commande d'arrêt est déclarée dans le manifeste. */
  can_stop: boolean;
  /** Le dossier où l'application installe la passerelle. */
  gateway_dir: string | null;
  /** Un mot de passe de tableau de bord a été généré — jamais sa valeur. */
  has_dashboard_password: boolean;
  /** Les fichiers de modèle de la machine que ce moteur sait accélérer. */
  accelerated_files?: FichiersAcceleres[];
}

/** L'état d'une passerelle locale. */
export interface CloudProviderStatus {
  running: boolean;
  /** Le programme est-il présent sur la machine ? */
  installed: boolean;
  /** Ce qu'il faut faire quand elle ne répond pas — jamais un code. */
  detail: string;
  dashboard_url: string | null;
  /** Un démarrage est en cours (lancement de l'application, un clic, une
   *  mise à jour), quel que soit l'écran qui l'a demandé. */
  starting?: boolean;
}

/** Le geste qui débloque une étape d'une passerelle. */
export type GestePasserelle =
  | "autoriser"
  | "demarrer"
  | "reparer"
  | "redemarrer"
  | "tableau_de_bord";

/** Une étape de la mise en route d'une passerelle. */
export interface EtapePasserelle {
  id: string;
  titre: string;
  etat: "ok" | "en_cours" | "attente" | "erreur";
  detail: string;
  /** Présent sur la seule étape qui bloque. */
  geste?: GestePasserelle;
}

/** Un compte branché sur la passerelle, tel que son extension le rapporte. */
export interface ComptePasserelle {
  id: string;
  label: string;
  state: "ok" | "pending" | "error";
  detail: string;
  models: number;
}

/** Où en est une passerelle locale, étape par étape. */
export interface DiagnosticPasserelle {
  running: boolean;
  /** L'application installe ou démarre en ce moment. */
  busy: boolean;
  etapes: EtapePasserelle[];
  comptes: ComptePasserelle[];
  modeles: number;
  gratuits: number;
  /** L'obstacle a disparu : l'écran relance seul. */
  reprise: boolean;
  /** Le texte à copier pour demander de l'aide, sans aucune clé. */
  rapport: string;
}

/** Un modèle du catalogue distant. */
/** Un autre PC Locaryn dont ce poste emprunte le modèle (voir `serveurs.rs`). */
export interface ServeurModeles {
  /** Identifiant de catalogue (« pc-bureau ») : préfixe des modèles. */
  id: string;
  /** Nom de la machine. */
  nom: string;
  url: string;
}

/** Un fournisseur autorisé pour une tâche de fond, et avec quel modèle. */
export interface TacheDistante {
  actif: boolean;
  /** `null` : le modèle de la conversation. */
  modele: string | null;
}

/** Les tâches de fond qu'un fournisseur a le droit de faire (coupées par défaut). */
export interface TachesDistantes {
  memoire: TacheDistante;
  titres: TacheDistante;
}

export interface CloudModel {
  id: string;
  name: string;
  description: string;
  context_length: number;
  /** Prix par million de jetons, en dollars. `null` si non publié. */
  prompt_price_per_m: number | null;
  completion_price_per_m: number | null;
  /** « text », « text+image->text »… tel que le catalogue le déclare. */
  modality: string;
  /** Sans appel d'outils, la boucle d'outils de Locaryn tourne à vide. */
  supports_tools: boolean;
  /** `false` : publié par la passerelle, mais son fournisseur n'est pas
   *  connecté. Absent : la passerelle ne le dit pas. */
  available?: boolean;
  /** Moteur de la machine : ses poids sont déjà sur le disque. */
  installed?: boolean;
  /** Ce que le modèle produit : `chat`, `image`, `video`, `speech`… Seuls les
   *  modèles `chat` se choisissent pour la conversation. */
  kind?: string;
  /** Pourquoi le modèle ne répond pas (sonde ou échec en cours d'usage).
   *  Présent seulement quand les modèles masqués sont demandés. */
  unavailable_reason?: string;
  /** Moteur de la machine : l'appareil de cette variante (`npu`, `gpu`, `cpu`). */
  device?: string;
  /** `full` : entièrement sur `device` ; `partial` : une partie des calculs. */
  offload?: string;
  /** Le moteur qui le sert, en clair. */
  engine?: string;
  execution_provider?: string;
  /** Les autres noms sous lesquels ce modèle est connu. */
  aliases?: string[];
  /** Le moteur l'a-t-il en mémoire ? */
  loaded?: boolean;
  /** Où il tourne vraiment, d'après le moteur (modèle chargé seulement). */
  runtime?: ExecutionRapportee;
  /** Taille des poids sur le disque, pour un moteur de la machine. */
  size_bytes?: number;
}

export interface Health {
  status: string;
  version: string;
  mode: ConnectionMode;
  active_provider: ProviderSummary | null;
}

export interface AppInfo {
  version: string;
  mode: ConnectionMode;
  data_dir: string;
  db_path: string;
  /** Real weights directory — never hardcode this in the UI. */
  models_dir: string;
  /** OS of the running build: "windows", "macos" or "linux". */
  platform: string;
  /** CPU architecture of the build, e.g. "x86_64", "aarch64", "x86". */
  arch: string;
  /** CPU architecture of the machine itself — differs from `arch` when the
   *  x64 build runs emulated on an ARM PC (Snapdragon X). */
  host_arch?: string;
  /** True when the app runs under emulation (x64 build on ARM64). */
  emulated?: boolean;
}

/** Persistent identity of the local account shown in the desktop profile. */
export interface LocalProfile {
  display_name: string;
  /** Copied into Locaryn's data directory; null means initials are shown. */
  avatar_path: string | null;
}

// ── Storage location ───────────────────────────────────────────────────
// Weights and engines run to tens of gigabytes, so where they live is a
// user setting rather than a fixed path under the home directory.

export interface StorageEntry {
  key: string;
  label: string;
  path: string;
  size_bytes: number;
  exists: boolean;
  /** Sits outside the configured root — i.e. still filling another drive. */
  outside_root: boolean;
}

export interface DriveInfo {
  mount: string;
  total_bytes: number;
  free_bytes: number;
  is_current: boolean;
}

/** Ce qu'on peut garder ou effacer séparément. */
export type CategorieDonnees = "reglages" | "modeles" | "moteurs" | "creations";

export interface DonneesLocaryn {
  cle: CategorieDonnees;
  octets: number;
  /** Faux : la vraie taille est plus grande que `octets`. */
  complet: boolean;
  dossiers: string[];
}

export interface StorageInfo {
  root: string;
  /** False while the built-in default is in use (user never chose). */
  configured: boolean;
  entries: StorageEntry[];
  total_bytes: number;
  drives: DriveInfo[];
  /** The live database. Stays put when the root moves — relocating an open
   *  SQLite file is how databases get corrupted. */
  db_path: string;
  db_bytes: number;
  /** Non-fatal cleanup issues from the migration that just finished (an old
   *  directory a file was still open in, so it could not be deleted) — the
   *  move itself already succeeded: the root has already switched to a
   *  verified-complete copy by the time this is populated. Empty outside
   *  the response to a `setStorageRoot(..., true)` call. */
  cleanup_warnings: string[];
}

/** Emitted on the `storage-migration` Tauri event while data is relocated. */
export interface MigrationProgress {
  phase: string;
  current_file: string;
  moved_bytes: number;
  total_bytes: number;
  done: boolean;
  error: string | null;
}

/** Human-readable byte count. Shared so every storage view agrees. */
export function formatBytes(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return "0 o";
  const units = ["o", "Ko", "Mo", "Go", "To"];
  const i = Math.min(units.length - 1, Math.floor(Math.log(n) / Math.log(1024)));
  const v = n / 1024 ** i;
  return `${v >= 100 || i === 0 ? Math.round(v) : v.toFixed(1)} ${units[i]}`;
}

// ── Tool approval (risk-based, doc 11 §5) ──────────────────────────────
// Mirrors `locaryn_events::Risk` and `locaryn_shared_types::{RiskScope,
// ApprovalVerdict, ToolApprovalDecision}`. The two enums stay byte-for-byte
// in sync with the Rust cargo workspace; divergence deserialises to a
// malformed `StreamEvent`.
export type RiskLevel = "low" | "medium" | "high" | "critical";
export type RiskScope = "once" | "session" | "project" | "always";
export type ApprovalVerdict = "allow" | "deny";

/** Payload streamed over SSE when the runtime needs consent. */
export interface ToolApprovalRequest {
  call_id: string;
  tool: string;
  args: unknown;
  risk: RiskLevel;
  /** Why the agent is asking — rendered in the modal's "Why" panel. */
  reason: string;
  /** Unified-diff head/tail (write_file), command preview (run_command),
   *  server+cmd (ssh_run_command). Null for read-only tools. */
  diff: string | null;
  /** True if the call crosses the machine boundary. Drives the banner. */
  is_remote: boolean;
  /** Une installation : le niveau Autonome la demande quand même. */
  installation?: boolean;
  /** Chemin hors du projet que la commande modifierait : redemandé à chaque fois. */
  hors_projet?: string | null;
}

/** What the frontend sends back to `approve_tool_call` IPC. */
export interface ToolApprovalDecision {
  call_id: string;
  tool: string;
  risk: RiskLevel;
  decision: ApprovalVerdict;
  scope: RiskScope;
  /** Persisted alongside the decision for the audit log. */
  note: string | null;
}

export interface ConnectorType {
  type_id: string;
  display_name: string;
  summary: string;
  icon: string;
  category: string; // "connector" | "extension" | "plugin"
  source: string; // "built-in" | "community"
  available: boolean;
  supports_test: boolean;
  /** Real command that runs this MCP server (empty for built-ins). */
  install_hint: string;
}

// ============================================================================
// Extensions
// ============================================================================

/** Where a bundle came from. Product names are never translated. */
export type ExtensionEcosystem =
  | "locaryn"
  | "claude_code"
  | "gemini_cli"
  | "opencode"
  | "mcp"
  | "cursor"
  | "continue"
  | "cline";

export const ECOSYSTEM_LABELS: Record<ExtensionEcosystem, string> = {
  locaryn: "Locaryn",
  claude_code: "Claude Code",
  gemini_cli: "Gemini CLI",
  opencode: "OpenCode",
  mcp: "MCP",
  cursor: "Cursor",
  continue: "Continue",
  cline: "Cline",
};

export type ExtensionPermission =
  | "shell"
  | "files_read"
  | "files_write"
  | "network"
  | "extensions"
  | "mcp"
  | "preview"
  | "lsp"
  | "env";

/** What each permission means, in the words shown in the approval modal. */
export const PERMISSION_LABELS: Record<ExtensionPermission, string> = {
  shell: "Exécuter des commandes",
  files_read: "Lire les fichiers du projet",
  files_write: "Modifier les fichiers du projet",
  network: "Accéder au réseau",
  extensions: "Gérer d'autres extensions",
  mcp: "Lancer ses serveurs MCP",
  preview: "Ouvrir des aperçus",
  lsp: "Enregistrer des serveurs LSP",
  env: "Lire des variables d'environnement",
};

export interface ExtensionComponents {
  skills: number;
  commands: number;
  agents: number;
  rules: number;
  hooks: number;
  mcp_servers: number;
  lsp_adapters: number;
  /** Figures apportées par le paquet (`figures/*.md`). */
  figures: number;
}

/** Un poids présent sur le disque, avec la place qu'il occupe. */
export interface StoredWeight {
  /** Chemin relatif au dossier de modèles. */
  name: string;
  size_bytes: number;
}

export interface ExtensionPermissionState {
  permission: ExtensionPermission;
  /** The plugin's own justification. Shown verbatim — it is not ours to edit. */
  reason: string | null;
  granted: boolean;
  /** Vrai tant que l'utilisateur n'a jamais tranché : ni accordée ni refusée.
   *  Une extension active dans cet état ne démarre pas son serveur MCP, et
   *  rien à l'écran ne le dit — d'où la distinction. */
  undecided?: boolean;
}

/** Une entrée d'interface apportée par une extension. */
/** Un bouton posé à côté du champ de saisie par une extension. */
export interface ExtensionComposerAction {
  id: string;
  label: string;
  icon?: string | null;
  /** `insert` écrit `value` dans le champ ; `tool` appelle l'outil nommé. */
  action: "insert" | "tool";
  value: string;
  hint?: string | null;
}

/** Une section de réglages apportée par une extension. */
export interface ExtensionSettingsSection {
  id: string;
  title: string;
  description?: string | null;
  fields: ExtensionSettingsField[];
}

export interface ExtensionSettingsField {
  key: string;
  label: string;
  /** `model`, `text`, `toggle` ou `choice`. */
  kind: string;
  hint?: string | null;
  options?: string[];
  default?: string | null;
}

export interface ExtensionUiEntry {
  id: string;
  label: string;
  icon: string | null;
}

export interface ExtensionUiSlotContribution {
  id: string;
  slot: string;
  order?: number;
  type?: "button" | "action" | "custom-element" | "iframe" | "modal" | string;
  label?: string;
  icon?: string | null;
  hint?: string | null;
  action?: "insert" | "tool" | "event" | "view" | "script" | string;
  value?: string | null;
  entry?: string | null;
  tag?: string | null;
  category?: string | null;
  /** Surfaces où cette contribution existe : "desktop", "mobile", "web".
   *  Absente ou vide : partout. Une extension déclare deux contributions au
   *  même slot, chacune ciblant sa surface, pour donner deux formes du même
   *  écran — un panneau large ici, autre chose sur le téléphone. */
  platforms?: string[];
}

export interface ExtensionUi {
  slots?: ExtensionUiSlotContribution[];
  nav_items: ExtensionUiEntry[];
  studio_tabs: ExtensionUiEntry[];
  /** Boutons près du champ de saisie. Vide quand l'extension est éteinte. */
  composer_actions?: ExtensionComposerAction[];
  /** Sections ajoutées aux réglages. Vide quand l'extension est éteinte. */
  settings_sections?: ExtensionSettingsSection[];
}

/** Les quatre groupes fixes de l'écran de mémoire. */
export type MemoryGroup = "vous" | "sujets" | "zones" | "personnes";

/** Une fiche que Locaryn retient de la personne — un sujet, pas une phrase. */
export interface MemoryEntry {
  id: string;
  user_id: string | null;
  group: MemoryGroup;
  title: string;
  /** Une ligne, montrée sans ouvrir la fiche. */
  summary: string;
  /** S'accumule au fil des conversations. */
  details: string[];
  /** `utilisateur` ou `assistant` : ce que le modèle a retenu se relit d'un autre œil. */
  source: string;
  created_at: string;
  updated_at: string;
}

/** Ce qu'a fait la boîte de commande, après avoir traduit une instruction en
 *  actions sur des fiches existantes. */
/** Où en est le tri de la mémoire. */
export interface MemorySortStatus {
  running: boolean;
  phase: string;
  conversationsTotal: number;
  conversationsDone: number;
  tasksTotal: number;
  tasksDone: number;
  factsLearned: number;
  cardsMerged: number;
  suggestionsWritten: number;
  /** Les dernières conversations lues, la plus récente d'abord. */
  recent: string[];
  finished: boolean;
  error: string | null;
  /** Une fois fini : secondes avant le déchargement du modèle inutilisé. */
  unloadInSecs: number | null;
}

/** Les phrases d'accueil écrites d'avance, une série par niveau. */
export interface WelcomeSuggestions {
  simple: string[];
  expert: string[];
}

export interface MemoryCommandResult {
  summary: string;
  applied: number;
  entries: MemoryEntry[];
}

/**
 * Vitesse mesurée d'un modèle, sur cette machine.
 *
 * Les chiffres d'un catalogue viennent du matériel de celui qui les a publiés.
 * Ceux-ci viennent des générations réellement faites ici : c'est ce qui permet
 * de comparer deux modèles sur ce qu'ils donneront, pas sur ce qu'ils
 * promettent.
 */
export interface ModelMetric {
  model: string;
  /** `chat`, `image` ou `audio`. */
  kind: string;
  /** Nombre de générations derrière la moyenne. */
  samples: number;
  avg_tokens_per_second: number | null;
  avg_duration_ms: number | null;
  last_measured_at: string;
}

/** Ce qu'une extension de noyau déclare (section `core` du manifeste). */
export interface ExtensionCoreInfo {
  /** Dialecte piloté : `responses`, `runs`, `chat_completions`. */
  driver: string;
  /** URL de base de l'API du noyau (loopback). */
  api_url: string;
  port: number;
  /** Modèle annoncé par défaut (ex. `hermes-agent`). */
  model?: string | null;
  /** Chemin de l'index de skills, relatif au dossier de l'extension. */
  skills_index?: string | null;
  /** Commande d'installation d'un skill, avec `{{slug}}` à remplacer. */
  skills_install?: string | null;
}

/** État courant d'un noyau, pour sa carte dans les réglages. */
export type CoreState = "stopped" | "starting" | "running" | "external" | "error";

export interface CoreStatus {
  id: string;
  state: CoreState;
  driver: string;
  api_url: string;
  error?: string | null;
}

/** Un skill de l'index déclaré par le noyau. */
export interface CoreSkillEntry {
  slug: string;
  name: string;
  description?: string | null;
  /** English rendering of `description`. Absent = shown as-is. */
  descriptionEn?: string | null;
  verified: boolean;
}

/** Où ce poste se situe : client d'un serveur, serveur, ou seul. */
export interface ConnectionInfo {
  mode: "client" | "server" | "local";
  server_url: string | null;
  username: string | null;
}

export interface InstalledExtension {
  id: string;
  name: string;
  display_name: string;
  version: string;
  api_version: string;
  description: string | null;
  /** English rendering of `description`, supplied by the author. Absent = shown as-is.
   *  Names are product nouns and are never translated. */
  descriptionEn?: string | null;
  author: string | null;
  homepage: string | null;
  kind: string;
  scope: string;
  ecosystem: ExtensionEcosystem;
  source: string | null;
  install_dir: string;
  enabled: boolean;
  components: ExtensionComponents;
  /**
   * Ce que l'extension sait faire : `image-gen`, `voice-tts`, `model-training`…
   * Vide quand elle est désactivée. La navigation s'en sert pour décider quels
   * écrans existent.
   */
  capabilities: string[];
  /** Ce qu'elle ajoute à l'interface. */
  ui: ExtensionUi;
  permissions: ExtensionPermissionState[];
  /** Components that failed to parse. The plugin still runs without them. */
  load_errors: string[];
  /** Section `core` du manifeste — présent = cette extension est un noyau. */
  core?: ExtensionCoreInfo | null;
  /** Doit aussi tourner sur chaque poste client d'un serveur qui l'a installée. */
  device_companion?: boolean;
  /** Poste client : compagnon d'appareil du serveur, pas encore installé ici. */
  device_install_pending?: boolean;
  created_at: string;
  updated_at: string;
}

/** How much of a catalog entry can actually run here. */
export type CatalogCompat = "native" | "adapted" | "partial" | "unsupported";

export interface MorphVersionRelease {
  version: string;
  tag?: string;
  is_beta: boolean;
  released_at?: string;
  summary?: string;
  install_source?: string;
}

export interface CatalogEntry {
  id: string;
  name: string;
  display_name: string;
  description: string | null;
  /** English rendering of `description`, supplied by the author. Absent = shown as-is.
   *  Names are product nouns and are never translated. */
  descriptionEn?: string | null;
  author: string | null;
  version: string | null;
  homepage: string | null;
  ecosystem: ExtensionEcosystem;
  catalog_id: string;
  catalog_label: string;
  /** What to pass to `installExtension`. Empty when not installable. */
  install_source: string;
  keywords: string[];
  /** What the catalog claims it ships. Advertised, not verified. */
  advertised: string[];
  compat: CatalogCompat;
  installed: boolean;
  is_beta?: boolean;
  versions?: MorphVersionRelease[];
}

export interface CatalogSource {
  id: string;
  label: string;
  ecosystem: ExtensionEcosystem;
  url: string;
  builtin: boolean;
  enabled: boolean;
}

export interface CatalogSourceStatus {
  source: CatalogSource;
  ok: boolean;
  entry_count: number;
  error: string | null;
}

export interface CatalogSnapshot {
  entries: CatalogEntry[];
  sources: CatalogSourceStatus[];
  fetched_at: string | null;
  /** Served from cache because every source failed. */
  stale: boolean;
}

export interface ExtensionCommand {
  name: string;
  plugin: string;
  description: string | null;
  /** English rendering of `description`, supplied by the author. Absent = shown as-is.
   *  Names are product nouns and are never translated. */
  descriptionEn?: string | null;
  arguments: string[];
}

/**
 * Un champ de réglage déclaré par une extension. L'application ne connaît que
 * ces types génériques : elle ne sait rien de ce que tel ou tel plugin demande.
 */
export type ExtensionFieldType =
  | "string"
  | "text"
  | "number"
  | "boolean"
  | "select"
  | "list"
  | "path"
  | "secret"
  | "model"
  | "prompt"
  | "action";

export interface ExtensionField {
  type: ExtensionFieldType;
  /** Pour un champ `action` : l'outil de l'extension que le bouton appelle. */
  tool?: string;
  title?: string;
  description?: string;
  default?: unknown;
  /** Valeurs acceptées pour un champ `select`. */
  options?: string[];
  /** Libellés affichés en face de `options`, même ordre. */
  optionLabels?: string[];
  min?: number;
  max?: number;
  step?: number;
  /** Section du formulaire. Les champs sans groupe passent en « Général ». */
  group?: string;
}

/** Le formulaire d'une extension : ce qu'elle demande, et ce qui est enregistré. */
export interface ExtensionConfig {
  /** `null` quand l'extension ne déclare aucun réglage. */
  schema: Record<string, ExtensionField> | null;
  values: Record<string, unknown>;
  /** Les secrets qu'elle sait utiliser, rangés dans le coffre natif. */
  secrets?: SecretDeclare[] | null;
}

/** Un serveur MCP déclaré par une extension, éditable dans le panneau Réglages.
 *  Seuls `env` et `auto_start` sont modifiables ; la commande/URL et le
 *  transport viennent du fichier du plugin et restent intacts. */
export interface ExtensionMcpServer {
  name: string;
  transport: "stdio" | "http";
  /** Ligne de commande (stdio) ou URL (http), affichée telle quelle. */
  target: string;
  env: Record<string, string>;
  auto_start: boolean;
}

/** Résultat du contrôle de version d'une extension (source GitHub). */
export interface ExtensionUpdateCheck {
  id: string;
  /** Dernière version sur la branche par défaut, quand la source est vérifiable. */
  latest_version: string | null;
  /** Vrai quand une version plus récente existe. */
  update_available: boolean;
  /** Pourquoi le contrôle n'a pas pu se faire (réseau, forme de source…). */
  error: string | null;
}

/** Aperçu d'une source d'installation : ce que le manifeste déclare, sans
 *  télécharger le paquet. Les permissions sont telles que déclarées par la
 *  source (pas forcément dans le vocabulaire Locaryn). */
export interface ExtensionSourcePreview {
  /** morph.json, .claude-plugin/plugin.json, … */
  manifest_file: string;
  /** locaryn, claude_code, gemini_cli, opencode, mcp */
  ecosystem: string;
  name: string;
  version: string | null;
  description: string | null;
  /** English rendering of `description`, supplied by the author. Absent = shown as-is.
   *  Names are product nouns and are never translated. */
  descriptionEn?: string | null;
  author: string | null;
  requested_permissions: string[];
  /** Serveurs MCP déclarés par la source (lien nom → commande ou URL). */
  mcp_servers: McpServerPreview[];
}

/** Serveur MCP déclaré par la source, affiché avant l'installation. */
export interface McpServerPreview {
  name: string;
  /** Commande stdio (npx …) quand le transport est stdio. */
  command: string | null;
  /** URL du serveur quand le transport est distant. */
  url: string | null;
}

export interface Bootstrap {
  project: Project;
  session: Session;
  health: Health;
}

export interface ModelParams {
  temperature: number;
  top_p: number;
  top_k: number;
  ctx_size: number;
  max_tokens: number;
  repeat_penalty: number;
  seed: number;
}

/** Sampling and cloning-style controls for Qwen3-TTS.
 *
 *  Defaults match the engine's own. The values the app used to hardcode
 *  (temperature 0.7, timbre-only cloning) produced a flat, robotic delivery. */
export interface TtsSampling {
  /** Higher = more varied intonation. Engine default 0.9. */
  temperature: number;
  topK: number;
  topP: number;
  repetitionPenalty: number;
  /** In-context cloning: condition on the reference audio *and* its
   *  transcript so the speaker's rhythm carries over. Off = timbre only,
   *  which reads the sentence flatly. */
  expressive: boolean;
  /** Transcript of the reference clip. Transcribed automatically if empty. */
  referenceText: string;
  /** Silence stretch applied after rendering: >1 = more measured delivery.
   *  Post-processing, so it behaves identically on every engine. */
  pauseScale: number;
  /** Pitch shift of the rendered speech. Neutral at 1.0. */
  pitch: number;
  /** Presence and evenness. Neutral at 0.7 so old presets are unchanged. */
  energy: number;
  /** Consonant crispness (2-5 kHz band). Neutral at 0.8. */
  clarity: number;
}

// ── Voice presets ──────────────────────────────────────────────────────
// A saved voice: the reference recording plus how to speak with it, so a
// voice can be reused without re-uploading a sample and re-tuning sliders.

// ── Server mode ────────────────────────────────────────────────────────
// The app supervises the Locaryn service rather than serving HTTP itself, so
// the accounts, tokens and encryption all live in one implementation.

export interface ServerStatus {
  running: boolean;
  bind: string;
  port: number;
  /** Address to hand to other machines. Empty while stopped. */
  url: string;
  accounts: number;
  fingerprint: string | null;
  /** Empreinte de l'autorité, à comparer depuis un autre PC. */
  authority_fingerprint?: string | null;
  /** Why it cannot start right now, if it cannot. */
  blocker: string | null;
}

/** L'API fournisseur : les modèles de cette machine servis aux autres
 *  applications (Cursor, VS Code, Claude Code, OpenCode…). */
export interface ProviderApiStatus {
  enabled: boolean;
  server_running: boolean;
  /** Pour les applications de cette machine (HTTP, 127.0.0.1). */
  local_url: string;
  /** Pour les autres appareils du réseau (HTTPS). */
  network_url: string;
  admin: string | null;
  blocker: string | null;
}

/** Une clé d'API : jamais la clé elle-même, seulement de quoi la reconnaître. */
export interface ApiKeyInfo {
  id: string;
  label: string | null;
  hint: string;
  created_at: string | null;
  last_used_at: string | null;
  expires_at: string | null;
}

/** Une clé tout juste créée : `token` n'est montré qu'une fois. */
export interface ApiKeyCreated {
  id: string;
  token: string;
  expires_at: string | null;
}

/** Proposer une étoile GitHub : seulement sans réponse donnée, GitHub connecté. */
export interface EtatSoutien {
  proposer: boolean;
  login: string | null;
  /** Ce qu'« Oui » étoilerait : Locaryn puis les morphs installés. */
  depots: string[];
}

/** Le QR de connexion d'un compte (code temporaire qui se renouvelle). */
export interface UserLoginQr {
  code: string;
  username: string;
  qr_svg: string;
  ttl_seconds: number;
}

export interface ServerUserSummary {
  id: string;
  username: string;
  role: string;
  disabled: boolean;
}

/** Le compte du serveur choisi comme utilisateur de cette machine. */
export interface MachineAccount {
  id: string;
  username: string;
  role: "admin" | "member";
}

/** Le type de client d'une connexion, pour son icône. */
export type DeviceClient = "mobile" | "web" | "desktop" | "cli" | "app";

/** Une connexion d'un appareil : heure (RFC 3339, UTC, à la seconde), adresse, lieu. */
export interface DeviceConnection {
  at: string;
  ip: string | null;
  location: string | null;
  client: DeviceClient;
  user_agent: string | null;
  method: "password" | "code" | "pairing" | "new_address" | string;
}

/** Un appareil connecté au compte et son historique. */
export interface AccountDevice {
  token_id: string;
  label: string | null;
  client: DeviceClient;
  created_at: string | null;
  last_used_at: string | null;
  expires_at: string | null;
  revoked_at: string | null;
  current: boolean;
  history: DeviceConnection[];
}

export interface AccountDevicesReport {
  devices: AccountDevice[];
  /** La base de géolocalisation locale est installée. */
  geolocation: boolean;
  attribution: string;
}

/** Diffusé quand le compte lié à cette machine change. */
export const MACHINE_ACCOUNT_EVENT = "locaryn:machine-account-changed";

/** Settings an administrator prepared for this machine. */
export interface Provisioning {
  serverUrl: string;
  organisation: string;
  certificateFingerprint: string | null;
  note: string;
}

/**
 * Par où un téléphone joint cette machine.
 *
 * `local` : le réseau de la maison ou du bureau — rien à ouvrir, rien à
 * traverser. `tunnel` : la machine appelle un relais, donc rien n'est ouvert
 * sur la box non plus. `public` : un port a été redirigé, ou la machine a une
 * adresse fixe — c'est le seul cas où quelque chose est exposé.
 */
export type PairingMode = "local" | "tunnel" | "public";

/**
 * Le modèle des micro-tâches.
 *
 * Nommer une conversation, ranger, résumer : des travaux courts qui n'ont pas
 * besoin du gros modèle. Aucun n'est choisi par défaut — tant qu'il n'y en a
 * pas, ces services ne tournent pas.
 */
/** Le caractère donné au modèle, s'il lui en a été donné un. */
export interface SystemPrompt {
  /** `null` : rien n'est posé devant le modèle — le cas par défaut. */
  texte: string | null;
  /** Le message système exact qu'une conversation avec outils enverra. */
  envoye: string;
}

/** Ce que le modele peut faire dans une conversation, et d'ou ca vient. */
export interface SessionTrust {
  /** La permission effective : ce que la boucle d'outils recevra. */
  effective: TrustLevel;
  /** L'exception posee sur cette conversation, si la personne en a ecrit
   *  une. `null` : la permission vient du projet qui la porte. */
  override_value: TrustLevel | null;
  /** Ce que porte le projet, pour montrer d'ou part l'heritage. */
  project: TrustLevel;
}

export interface MicroModel {
  model: string | null;
  available: string[];
}

/** Un code d'appairage et l'adresse qu'il porte. */
export interface PairingCode {
  mode: string;
  url: string;
  qr_svg: string;
  /** Code de confirmation à usage unique. Absent d'un serveur plus ancien. */
  pairing_code?: string;
  /** Durée de validité du code, en secondes (120 en pratique). */
  pairing_ttl_seconds?: number;
  /** Lien `locaryn://connect` pour un PC d'un autre réseau, sans QR. */
  connect_link?: string;
  /** Pourquoi l'adresse risque de ne pas être joignable de dehors, en une ligne. */
  warning?: string | null;
  /** Sa cause : `certificat`, `box`, `operateur` ou `port`. */
  warning_cause?: string | null;
  /** Le détail technique, à replier. */
  warning_detail?: string | null;
}

/**
 * Une figure : un rôle et un agencement à la fois.
 *
 * Ses consignes sont versées au prompt système de chacune de ses
 * conversations, devant la mémoire de l'utilisateur — le rôle qu'on lui a
 * donné prime sur ce que le service sait par ailleurs.
 */
export interface Figure {
  id: string;
  name: string;
  description: string;
  instructions: string;
  model: string | null;
  opening: string | null;
  /** Fausse : la figure travaille sans rien savoir de son utilisateur. */
  uses_memory: boolean;
  /** Les outils qu'elle a le droit d'appeler. Vide : tout ce que l'application propose. */
  tools: string[] | null;
  /** `user` quand elle est écrite à la main ; sinon le dépôt d'où elle vient. */
  source: string;
  created_at: string;
  updated_at: string;
}

/** Ce qu'on envoie pour créer ou corriger une figure. */
export interface FigureDraft {
  name: string;
  description: string;
  instructions: string;
  model: string | null;
  opening: string | null;
  usesMemory: boolean;
  /** Les outils autorisés, séparés par des virgules. Vide : tout. */
  tools: string;
}

/** Travel mode: this machine reachable from elsewhere, through a relay. */
export interface TravelStatus {
  active: boolean;
  provider: string | null;
  /** The signed pairing link. Never a network address. */
  link: string | null;
  /** The same link drawn as an inline SVG. */
  qr_svg: string | null;
  blocker: string | null;
}

/** One relay, and its state on this machine. */
export interface RelayChoice {
  id: string;
  label: string;
  installed: boolean;
  needs_account: boolean;
  needs_target?: boolean;
  install_hint: string;
  /** Compte prêt (jeton enregistré, session ouverte) ; vrai sans compte. */
  account_ready: boolean;
  /** Comment connecter le compte. */
  sign_in: "none" | "paste_token" | "command";
  /** Page officielle de téléchargement de l'outil. */
  download_url: string | null;
  /** Page officielle où lire le jeton à coller. */
  login_url: string | null;
}

/** An MCP server registered in `mcp.json`. */
/** Un skill qu'on peut imposer au modèle avec « @nom » : intégré (documents
 *  Word, PDF, Excel, PowerPoint) ou apporté par une extension activée. */
export interface SkillInfo {
  name: string;
  description: string | null;
  /** « Locaryn » pour un skill intégré, sinon le nom de l'extension. */
  source: string;
}

export interface McpServerInfo {
  name: string;
  transport: "stdio" | "http";
  /** The command line or the URL, as it was typed. */
  target: string;
  running: boolean;
  auto_start: boolean;
  /** Variables d'environnement du processus — revérifiables après coup. */
  env: Record<string, string>;
  /** Tools the server announced, once started. */
  tools: string[];
  /** Outils que la personne a interdits au modèle. */
  disabled_tools?: string[];
  /** Le logiciel que ce connecteur pilote (Roblox Studio…) et s'il est
   *  ouvert : le serveur MCP répond même quand il est fermé. */
  companion?: { name: string; running: boolean } | null;
}

/** La page du navigateur intégré. */
export interface BrowserState {
  /** La conversation à qui appartient la vue (`""` hors conversation). */
  session?: string;
  url: string;
  title: string;
  loading: boolean;
}

/** Où poser la page, en pixels de la fenêtre. */
export interface BrowserFrame {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Une entrée du dossier de la conversation. */
export interface WorkspaceEntry {
  nom: string;
  /** Relatif au dossier de la conversation, avec des `/`. */
  chemin: string;
  dossier: boolean;
  taille: number;
}

export interface WorkspaceFile {
  chemin: string;
  /** Le chemin complet sur le disque (absent dans la démo). */
  absolu?: string;
  /** `null` pour un fichier binaire. */
  contenu: string | null;
  taille: number;
  tronque: boolean;
}

export interface WorkspaceChange {
  chemin: string;
  /** Le code de `git status` : « M », « A », « D », « R », « ?? »… */
  etat: string;
  ajouts: number | null;
  retraits: number | null;
}

export interface CommitFile {
  chemin: string;
  /** `null` pour un fichier binaire. */
  ajouts: number | null;
  retraits: number | null;
}

/** Un commit du dépôt de la conversation et ce qu'il a changé. */
export interface WorkspaceCommit {
  hash: string;
  court: string;
  sujet: string;
  auteur: string;
  /** ISO 8601. */
  date: string;
  ajouts: number;
  retraits: number;
  fichiers: CommitFile[];
}

export interface WorkspaceChanges {
  racine: string;
  depot: boolean;
  branche: string | null;
  fichiers: WorkspaceChange[];
}

/** Les réglages que les créateurs du modèle actif recommandent (catalogue de son morph). */
export interface ModelRecommendation {
  temperature: number | null;
  top_p: number | null;
  top_k: number | null;
  min_p: number | null;
  repeat_penalty: number | null;
  /** Qui le recommande (« PrismML »). */
  source: string;
  source_url: string | null;
}

/** La fenêtre de contexte, vue de trois côtés. */
export interface ContextStatus {
  /** Réglée (profil ou réglage manuel) : celle du prochain chargement. */
  configured: number;
  /** Celle du moteur en marche, lue chez lui ; `null` si rien ne tourne. */
  running: number | null;
  /** Le plafond du modèle chargé, quand il est connu. */
  cap: number | null;
}

/** Un outil d'un connecteur MCP, avec ce que la personne peut en décider. */
export interface McpToolInfo {
  name: string;
  description: string | null;
  /** Faux quand la personne l'a décoché : le modèle ne le voit pas. */
  enabled: boolean;
  /** Le serveur annonce que l'outil ne modifie rien. */
  read_only: boolean;
  /** Le serveur annonce que l'outil peut détruire ou écraser quelque chose. */
  destructive: boolean;
}

/** Ce qu'un JSON collé enregistrerait, montré avant que rien ne soit écrit. */
export interface McpJsonPreview {
  name: string;
  transport: "stdio" | "http";
  /** La commande telle qu'elle sera lancée, ou l'adresse. */
  target: string;
  /** Noms seulement : les valeurs (clés d'API) ne sont jamais renvoyées. */
  env_keys: string[];
  header_keys: string[];
  /** Un serveur du même nom existe déjà : l'import serait refusé. */
  exists: boolean;
}

export interface ImportMcpResult {
  servers: McpServerInfo[];
  /** Les noms des connecteurs que cet import vient d'ajouter. */
  imported: string[];
  /** Pourquoi certains serveurs n'ont pas démarré, quand on l'a demandé. */
  errors: string[];
}

export interface AddMcpServerArgs {
  name: string;
  transport: "stdio" | "http";
  target: string;
  env?: Record<string, string>;
  autoStart?: boolean;
}

/** The client certificate registered with this installation, if any. */
export interface CertificateStatus {
  installed: boolean;
  /** Name the certificate was issued to, read from the file itself. */
  issued_to: string | null;
  path: string | null;
  /** True once the deployment authority is present too, which lets the client
   *  check the server in return. */
  authority_installed: boolean;
}

/** Un serveur déjà rencontré par cette installation (historique de connexion). */
export interface ServerEntry {
  server_url: string;
  username: string;
  /** Dernière connexion réussie (epoch secondes). */
  last_used: number;
  /** Un mot de passe est mémorisé au trousseau pour cette entrée. */
  password_saved: boolean;
}

/** A signed-in session against a remote Locaryn server. */
export interface ServerSession {
  server_url: string;
  username: string;
  token: string;
}

/** Result of an audio / TTS generation. */
export interface GeneratedAudio {
  path: string;
  simulated: boolean;
}

/** Verdict on whether a plain chat message is really an image request. */
export interface ImageIntent {
  is_image: boolean;
  is_edit: boolean;
  english_prompt: string;
  quality: string;
  reason: string;
}

/** A plan produced by the model for a substantial request. */
export interface TaskPlan {
  needs_plan: boolean;
  /** Verify the result and replay the plan on failure (bug fixes). */
  needs_loop: boolean;
  steps: string[];
}

/** Defaults for model-backed features outside the main conversation. */
export interface ModelPreferences {
  /** Null means the Studio chooses the first installed TTS model. */
  tts_model: string | null;
  /** Null means the first installed image diffusion model. */
  image_model?: string | null;
}

/** One complete model choice inside a HuggingFace repository. */
export interface HfModelCandidate {
  id: string;
  label: string;
  files: string[];
  /** Candidate-specific runtime companions such as a multimodal projector. */
  support_files: string[];
  total_bytes: number;
  format: string;
  quantization: string | null;
  variant: string | null;
}

export interface HfRepoInspection {
  repo: string;
  candidates: HfModelCandidate[];
  support_files: string[];
  total_bytes: number;
  warning: string | null;
  /** A known conversion that the managed llama.cpp runtime can actually load. */
  suggested_repo: string | null;
}

export interface HfModelSelection {
  repo: string;
  files: string[];
  support_files?: string[];
  label?: string | null;
}

/** Une entrée du coffre : ce qui s'affiche d'un secret, jamais sa valeur. */
export interface CoffreEntree {
  id: string;
  nature: string;
  debut: string;
  longueur: number;
  ajoute: number;
}

/** Issue d'une vérification d'identité (Windows Hello). */
export type Verification = "verifiee" | "refusee" | "indisponible";

/** MLX sur un Mac à puce Apple. */
export interface MlxEtat {
  disponible: boolean;
  installe: boolean;
  /** Jeton du moteur (`ext:mlx`). */
  moteur: string;
  memoireGpuGo: number;
  conseilles: { repo: string; nom: string; taille_go: number; usage: string }[];
}

/** State of the managed llama.cpp runtime. */
/**
 * Un moteur d'inférence : le runtime intégré, ou celui qu'une extension
 * apporte. `engine` est le jeton (`llama_cpp`, `ext:mon-moteur`) que les
 * commandes de démarrage et d'arrêt attendent.
 */
export interface InferenceEngineInfo {
  engine: string;
  label: string;
  /** Extension qui l'apporte, `null` pour un runtime intégré. */
  extension: string | null;
  extensionVersion: string | null;
  endpoint: string;
  healthy: boolean;
  /** Le processus a été lancé par l'application, donc elle peut l'arrêter. */
  owned: boolean;
  active: boolean;
  model: string | null;
  /** Formats de poids servis, en mots lisibles. */
  formats: string[];
  /** Ce qui manque sur cette machine, dans les mots de l'auteur du moteur. */
  unmetRequirement: string | null;
  logPath: string | null;
}

export interface LlamaRuntimeStatus {
  installed: boolean;
  version: string | null;
  up_to_date: boolean;
  pinned: string;
  path: string;
  /** GPUs the engine itself sees (`llama-server --list-devices`), e.g.
   *  "Vulkan0: AMD Radeon RX 570 Series (8192 MiB, 7900 MiB free)". Empty: CPU
   *  only. Null/absent: the engine did not answer. */
  devices?: string[] | null;
}

/** One honest snapshot of everything the local runtime can do. */
/** OpenAI-style response_format for structured output (llama-server supports both). */
export type ResponseFormat =
  | { type: "json_object" }
  | { type: "json_schema"; json_schema: { name: string; schema: unknown; strict?: boolean } };

/** Chain-of-thought regulation for reasoning-capable models (Qwen3, etc.). */
export type ReasoningLevel = "off" | "auto" | "low" | "medium" | "high" | "extreme";

/** Map a level to the request fields llama-server understands. Safe no-op on
 *  non-thinking models. `off` disables thinking; the rest set a token budget
 *  (-1 = unlimited). `auto` leaves the model's default untouched. */
export function reasoningPayload(level: ReasoningLevel): Record<string, unknown> | null {
  switch (level) {
    case "off":
      return { reasoning_budget: 0, chat_template_kwargs: { enable_thinking: false } };
    case "low":
      return { reasoning_budget: 512, chat_template_kwargs: { enable_thinking: true } };
    case "medium":
      return { reasoning_budget: 2048, chat_template_kwargs: { enable_thinking: true } };
    case "high":
      return { reasoning_budget: 8192, chat_template_kwargs: { enable_thinking: true } };
    case "extreme":
      return { reasoning_budget: -1, chat_template_kwargs: { enable_thinking: true } };
    default:
      return null;
  }
}

export interface RuntimeCapabilities {
  runtime_installed: boolean;
  runtime_version: string | null;
  chat: boolean;
  /** Legacy capability bit retained for extension compatibility. */
  image_gen: boolean;
  vision: boolean;
  embeddings: boolean;
  finetune: boolean;
  distributed: boolean;
  speculative_decoding: boolean;
  kv_quant: boolean;
  weight_formats: string[];
  unavailable: string[];
}

// `StreamEvent` from locaryn-events — #[serde(tag = "type", snake_case)].
export type StreamEvent =
  | { type: "message_start"; message_id: string; task_id: string }
  | { type: "token"; text: string }
  | { type: "tool_call"; call_id: string; tool: string; args: unknown }
  | {
      type: "tool_approval";
      call_id: string;
      tool: string;
      args: unknown;
      risk: RiskLevel;
      reason: string;
      diff: string | null;
      is_remote: boolean;
      installation?: boolean;
      hors_projet?: string | null;
    }
  | { type: "tool_result"; call_id: string; ok: boolean; output: string }
  /** Ce qu'un outil d'extension écrit pendant qu'il tourne, au fil de l'eau. */
  | { type: "tool_output"; call_id: string; text: string }
  | { type: "artifact"; artifact_id: string; kind: string; path: string }
  | { type: "task_update"; task_id: string; status: string; progress: number }
  /** Un outil va produire un média : sa place est réservée dans le fil. */
  | {
      type: "media_pending";
      call_id: string;
      kind: string;
      count: number;
      width: number | null;
      height: number | null;
    }
  /** Un appel d'outil en train de s'écrire (fichier visé, fin du contenu). */
  | {
      type: "tool_draft";
      index: number;
      tool: string;
      path: string | null;
      chars: number;
      tail: string;
    }
  | { type: "preview_update"; artifact_id: string; url: string }
  | {
      type: "provider_changed";
      provider: string;
      engine: string;
      model: string | null;
      reason: string;
    }
  | { type: "log"; level: string; msg: string; source: string }
  | {
      /** La conversation est comprimée pour tenir dans la fenêtre : les
       *  anciens échanges deviennent un résumé. `started` pendant le calcul
       *  (animation dans le fil), `done` / `failed` à la fin. */
      type: "context_compaction";
      phase: "started" | "done" | "failed";
      detail: string;
    }
  | {
      /** Vitesse mesurée par le moteur, envoyée juste avant `message_end`. */
      type: "timings";
      prompt_tokens: number;
      generated_tokens: number;
      prompt_tokens_per_sec: number;
      generation_tokens_per_sec: number;
    }
  | {
      /** Ce qui occupe la fenêtre à ce tour, poste par poste. */
      type: "context_usage";
      window: number;
      parts: ContextPart[];
      deferred_tokens: number;
      deferred_count: number;
    }
  | {
      type: "message_end";
      message_id: string;
      tokens_in: number;
      tokens_out: number;
      duration_ms: number;
    };

/** Un poste de la fenêtre de contexte (`system`, `tools`, `mcp_tools`, `messages`). */
export interface ContextPart {
  key: "system" | "tools" | "mcp_tools" | "messages";
  tokens: number;
}

export type TerminalEvent =
  | { type: "line"; stream: "stdout" | "stderr"; text: string }
  | { type: "exit"; code: number | null };

/** Ce qu'un vrai terminal (shell dans un pseudo-terminal) envoie. */
export type PtyEvent = { type: "data"; text: string } | { type: "exit"; code: number | null };

export interface HardwareSpec {
  total_ram_gb: number;
  total_vram_gb: number;
  recommended_size_label: string;
  cpu_cores?: number;
}

// ── Résidence du modèle de chat ────────────────────────────────────────
// `llama-server` garde les poids en mémoire tant qu'il tourne : parler au
// modèle ne le recharge pas. Mais sans épinglage, le superviseur décharge
// après un temps d'inactivité, et l'utilisateur repaie le chargement sans
// l'avoir demandé. Ces types donnent la main sur ce cycle.

/** Jusqu'où l'application accepte de remplir la mémoire avant de charger. */
export type CautionLevel = "prudent" | "equilibre" | "risque";

/** Le modèle local que la prudence refuse de charger, et pourquoi. */
export type RefusDeChargement = {
  message: string;
  model: string;
  level: CautionLevel;
  overridable: boolean;
};

/** L'erreur d'un envoi retenu par la prudence (même texte côté Rust) : le
 *  message attend la décision prise dans la fenêtre de refus. */
export const ERREUR_MODELE_TROP_LOURD = "locaryn:modele-trop-lourd";

/** Le modèle de décision local partagé par les morphs de contrôle. */
export type EtatDecisions = {
  installe: boolean;
  en_cours: boolean;
  dossier: string;
  appareil: string | null;
  version: string | null;
};

/** Ce qu'un niveau de prudence laisse libre au système, en Go. */
export interface CautionReserve {
  level: CautionLevel;
  vram_gb: number;
  ram_gb: number;
}
export interface CautionReserves {
  total_vram_gb: number;
  total_ram_gb: number;
  /** Libres en ce moment : les réserves se calculent sur elles. */
  free_vram_gb: number;
  free_ram_gb: number;
  unified_memory: boolean;
  levels: CautionReserve[];
}

/** Une fenêtre de quota d'un abonnement (5 heures, semaine…). */
export interface CloudUsageWindow {
  id?: string;
  label: string;
  used_percent: number | null;
  resets_at?: string | null;
  /** État rapporté sans pourcentage (« allowed », « allowed_warning »,
   *  « rejected ») : certains comptes ne chiffrent l'usage qu'à l'approche de la limite. */
  status?: string | null;
}
/** Les limites d'utilisation du fournisseur actif, telles que son morph les
 *  publie (`usage_url`). */
export interface CloudUsage {
  provider?: string;
  model?: string | null;
  plan?: string | null;
  windows?: CloudUsageWindow[];
  credits?: { label?: string; remaining: number | string; unit?: string } | null;
  note?: string | null;
}

export const CAUTION_LABELS: Record<CautionLevel, { label: string; hint: string }> = {
  prudent: {
    label: "Sécurité",
    hint: "Grande réserve : idéal si la carte affiche aussi le bureau, un navigateur ou un logiciel 3D.",
  },
  equilibre: {
    label: "Intermédiaire",
    hint: "Réserve moyenne : le bon compromis pour un PC qui fait surtout tourner Locaryn.",
  },
  risque: {
    label: "Risqué",
    hint: "Réserve minimale : presque toute la VRAM libre va au modèle. À éviter si d'autres applications utilisent la carte.",
  },
};

/** Confortable = tient sur le GPU ; juste = tient mais plus lent ; risqué =
 *  déborde sur le disque ; refusé = bloqué par le niveau de prudence. */
export type FitVerdict = "confortable" | "juste" | "risque" | "refuse";

export interface ModelFit {
  model: string;
  verdict: FitVerdict;
  /** Taille des poids. */
  size_gb: number;
  /** Cache d'attention pour le contexte réglé — il dépasse les poids sur les
   *  longs contextes, et c'est lui qu'on raccourcit en premier. */
  kv_cache_gb: number;
  /** Tampons de calcul et surcoût du moteur. */
  compute_gb: number;
  /** Ce qu'il faut réellement, marge de prudence comprise. */
  required_gb: number;
  free_ram_gb: number;
  free_vram_gb: number;
  /** "gpu" | "partage" | "ram" | "disque" — où les poids finiront. */
  placement: string;
  level: CautionLevel;
  /** Contexte pris en compte, en jetons. */
  context: number;
  /** Couches placées sur le GPU, sur le total. */
  gpu_layers: number;
  total_layers: number;
  /** Débit de génération estimé, en jetons par seconde. */
  tokens_per_second: number;
  /** Débit de lecture du prompt : plus élevé, et moins certain. */
  prompt_tokens_per_second: number;
  /** Le plus grand contexte qui tiendrait entièrement sur le GPU. */
  max_gpu_context: number;
  /** Le plus grand contexte qui tiendrait, GPU et RAM réunis. */
  max_context: number;
  /** Quantification du fichier. */
  quant: string;
  /** Une quantification plus légère qui, elle, tiendrait sur le GPU. */
  suggested_quant: string | null;
  /** Vrai quand les dimensions sont déduites et non lues dans le fichier. */
  estimated: boolean;
  /** Ce que ces chiffres supposent. Affiché tel quel, jamais résumé. */
  assumptions: string[];
  /** Peut-on forcer malgré le refus ? */
  overridable: boolean;
  /** Phrase montrée telle quelle : ce qui va se passer, pas un code. */
  message: string;
  /**Les données de la phrase, structurées : rephrasées dans la langue
   *  d'affichage par le renderer. Typées au strict nécessaire. */
  message_parts?: {
    variant: string;
    used_gb?: number;
    required_gb?: number;
    free_vram_gb?: number;
    free_ram_gb?: number;
    vram_reserve_gb?: number;
    ram_reserve_gb?: number;
    gpu_layers?: number;
    total_layers?: number;
    context?: number;
    smaller_context?: number;
    suggested_quant?: string | null;
    no_gpu?: boolean;
  };
}

/** La machine telle que l'estimateur la mesure. */
export interface LlmfitHardware {
  cpu_cores: number;
  total_ram_gb: number;
  free_ram_gb: number;
  gpu_name: string | null;
  total_vram_gb: number;
  free_vram_gb: number;
  backend: "cuda" | "metal" | "rocm" | "vulkan" | "cpu";
  /** Bande passante mémoire système, en Go/s. */
  ram_bandwidth_gbps: number;
  /** Bande passante de la mémoire graphique, en Go/s. */
  vram_bandwidth_gbps: number;
  /** Vrai quand la bande passante vient d'une mesure sur cette machine. */
  ram_bandwidth_measured: boolean;
  /** Mémoire unifiée : la VRAM est la RAM. */
  unified_memory: boolean;
  /** Accélérateur d'IA (NPU) détecté, par son nom ; `null` sans NPU. */
  npu_name?: string | null;
}

/** Une fiche de catalogue à estimer avant tout téléchargement. */
export interface LlmfitCatalogEntry {
  /** Identifiant stable, renvoyé tel quel pour l'appariement. */
  id: string;
  /** Paramètres du modèle, en milliards. */
  parameters_b: number;
  /** Étiquette de quantification (« Q4_K_M »), si elle est connue. */
  quant?: string;
  /** Taille annoncée du téléchargement, en Go. Prime sur la taille déduite. */
  size_gb?: number;
  /** Forme de l'attention publiée par le catalogue. */
  attention?: import("./modelRegistry").AttentionShape;
}

export interface ResidencyStatus {
  /** Le moteur tourne et répond. */
  loaded: boolean;
  model: string | null;
  /** Épinglé : aucun minuteur ne le déchargera. */
  pinned: boolean;
  idle_seconds: number;
  /** Au-delà, un modèle non épinglé est déchargé. */
  idle_timeout_seconds: number;
  endpoint: string | null;
  /** Une réponse demandée par la personne est en cours. */
  busy?: boolean;
  /** Le moteur charge encore ses poids. */
  loading?: boolean;
  /** Fenêtre de contexte réellement appliquée par le moteur, en jetons. */
  context?: number | null;
}

export type KvCacheType = "f16" | "q8_0" | "q4_0";
export type InferenceProfile =
  | "auto"
  | "eco"
  | "balanced"
  | "performance"
  | "turbo"
  | "longctx"
  | "custom";

export interface InferenceConfig {
  /** Named preset base */
  profile: InferenceProfile;
  /** -1 = all layers on GPU, 0 = CPU only, N = exact count */
  gpu_layers: number;
  /** KV cache compression type */
  kv_cache_type: KvCacheType;
  /** Context window in tokens */
  context_length: number;
  /** Flash Attention (saves ~30% VRAM) */
  flash_attention: boolean;
  /** CPU threads, 0 = auto */
  cpu_threads: number;
  /** Batch size (higher = faster + more VRAM) */
  batch_size: number;
  /** Deprecated no-op (kept for config compatibility; ignored by the runtime). */
  use_turboquant: boolean;
  /** Draft model path for speculative decoding */
  draft_model_path: string;
  /** mmap model loading */
  use_mmap: boolean;
  /** Parallel inference slots */
  parallel_slots: number;
  /** MoE expert offload to CPU: 0 = off, -1 = all experts, N = first N layers. */
  n_cpu_moe: number;
  /** Distributed inference: comma-separated RPC workers (host:port). Empty = off. */
  rpc_servers: string;
  /** LoRA adapter .gguf files preloaded at server start (hot-swappable scales). */
  lora_adapters: string[];
  /** Lot physique (`-ub`). 0 ou absent : choisi par le moteur. */
  ubatch_size?: number;
  /** Un seul cache KV partagé entre les emplacements. */
  kv_unified?: boolean;
  /** Points de reprise du contexte. 0 ou absent : valeur du moteur. */
  ctx_checkpoints?: number;
  /** Cache KV sur la carte graphique (vrai par défaut). */
  kv_offload?: boolean;
  /** Verrouiller le modèle en mémoire vive. */
  keep_in_memory?: boolean;
  /** Décodage spéculatif : `none`, `draft-mtp`, `draft-simple`, `ngram-simple`. */
  spec_type?: string;
  spec_draft_max?: number;
  spec_draft_min?: number;
  spec_draft_p_min?: number;
}

export interface LoraAdapter {
  id: number;
  path: string;
  scale: number;
}

export interface LoraScale {
  id: number;
  scale: number;
}

export interface RagSource {
  source: string;
  chunks: number;
}

export interface RagStatus {
  chunk_count: number;
  dim: number;
  embed_model: string;
  sources: RagSource[];
}

export interface RagHit {
  source: string;
  text: string;
  score: number;
}

/** Une capacité reconnue par le serveur : id, label français, description. */
export interface Capability {
  id: string;
  label: string;
  description: string;
}

/** Un document joint : lu cote interface, mis sous enveloppe cote coeur. */
export interface JointDocument {
  name: string;
  text?: string;
  base64?: string | null;
}

/**
 * Ce qu'on sait d'une capacite du modele.
 *
 * `inconnu` n'est pas `non` : beaucoup de fichiers GGUF ne declarent aucun
 * gabarit de conversation, et annoncer une incapacite non verifiee tromperait
 * dans l'autre sens. L'interface doit donc traiter les trois cas.
 */
export type Certitude = "oui" | "non" | "inconnu";

export interface ModelAbilities {
  model: string | null;
  /** Le modele accepte des images : un projecteur accompagne ses poids. */
  vision: boolean;
  /** Le projecteur trouve, pour pouvoir le nommer. */
  projector: string | null;
  tools: Certitude;
  /** D'ou vient la reponse sur les outils : `props`, `entete` ou `aucune`. */
  tools_source: string;
}

/**
 * Ce pour quoi l'application accepte de deranger.
 *
 * Les preferences vont par **groupe** et non par evenement : une case par
 * notification aurait donne une page de trente interrupteurs que personne ne
 * lit.
 */
/** Les mises à jour automatiques de l'application et des extensions. */
export interface UpdatePrefs {
  /** Cochée par défaut : tout se met à jour seul, au repos. */
  automatic: boolean;
  /** Suivre aussi les pré-versions de l'application. */
  beta: boolean;
}

/** Une version trouvée sur le canal bêta. */
export interface MajBeta {
  version: string;
  body: string | null;
  /** RFC 3339, tel que le manifeste le donne. */
  date: string | null;
}

/** La progression d'une installation bêta : la forme des `DownloadEvent` du plugin. */
export type ProgressionMaj =
  | { event: "Started"; data: { contentLength: number | null } }
  | { event: "Progress"; data: { chunkLength: number } }
  | { event: "Finished" };

/** Diffusé par le service quand un modèle est déchargé faute d'activité. */
export const EVENEMENT_EJECTION = "locaryn://modele-decharge-inactivite";

export interface NotificationPrefs {
  /** A `false`, aucune banniere du systeme ne part. */
  enabled: boolean;
  /**
   * Un outil attend une approbation.
   *
   * Le seul groupe dont l'absence **arrete le travail** : tant que personne ne
   * repond, l'agent est suspendu.
   */
  approvals: boolean;
  downloads: boolean;
  long_tasks: boolean;
  model_lifecycle: boolean;
  security: boolean;
  maintenance: boolean;
  /** Ne prevenir que si la fenetre n'est pas au premier plan. */
  only_when_hidden: boolean;
  /** En dessous, une tache se termine sans banniere. */
  min_duration_seconds: number;
  taskbar_progress: boolean;
  /**
   * Un petit son quand une reponse s'acheve, qu'une question arrive ou qu'un
   * accord est demande. Indépendant des bannières.
   */
  sounds: boolean;
}

/** Ce que la croix de la fenêtre principale fait de l'application. */
export interface WindowPreferences {
  /**
   * `true` : la fermeture ferme vraiment, processus compris — équivalent à
   * « Quitter » dans le menu de l'icône de la zone de notification.
   * `false` (défaut) : la fenêtre se range dans la zone de notification et
   * l'application continue de tourner en arrière-plan.
   */
  quit_on_close: boolean;
}

/** Les groupes, tels que l'interface les nomme. */
export type NotificationGroup =
  | "approvals"
  | "downloads"
  | "long_tasks"
  | "model_lifecycle"
  | "security"
  | "maintenance";

/** L'etat de la barre de progression du systeme. */
/** Le suivi Git du travail de l'agent. */
export interface ReglagesGit {
  init_auto: boolean;
  co_auteur: boolean;
}

let demoGit: ReglagesGit = { init_auto: true, co_auteur: true };

/** Un secret du coffre : son nom et son libellé, jamais sa valeur. */
export interface SecretInfo {
  nom: string;
  libelle: string;
  cree_le: string;
}

/** Un secret qu'une extension sait utiliser (`secrets` de son manifeste). */
export interface SecretDeclare {
  /** Nom, avec `{champ}` remplacé par chaque variante (ex. `wsl-sudo-{name}`). */
  name: string;
  title?: string;
  description?: string;
  /** Les variantes : l'outil de l'extension qui les liste. */
  variants?: { tool: string; list?: string; field?: string };
}

let demoSecrets: SecretInfo[] = [];

export type TaskbarStatus = "none" | "normal" | "indeterminate" | "paused" | "error";

/**
 * Qui verra une fiche de contexte.
 *
 * `machine` ne quitte jamais l'ordinateur. `compte` suit la personne entre ses
 * appareils. `partage` est visible de tous ceux qui travaillent sur le projet.
 * Les deux dernieres exigent un serveur : sans lui, il n'y a ni compte a suivre
 * ni personne avec qui partager.
 */
export type ContextScope = "machine" | "compte" | "partage";

/**
 * Une fiche de contexte de projet.
 *
 * Sans domaine : « le rendu final est en A2 », « les mesures se font a 20 °C »,
 * « le client refuse le violet », « les tests passent par cargo test ». Un
 * projet d'art et du code s'y rangent pareil.
 */
export interface ContextEntry {
  id: string;
  project_id: string;
  scope: ContextScope;
  /** Qui a pose la fiche. Renseigne en mode serveur. */
  author: string | null;
  title: string;
  summary: string;
  details: string[];
  source: string;
  created_at: string;
  updated_at: string;
}

/** Ce que cette installation peut faire du contexte, et ce qui manque sinon. */
export interface ContextAvailability {
  scopes: ContextScope[];
  server: boolean;
  blocker: string | null;
}

/**
 * Ce que l'hôte doit montrer d'un appairage en cours.
 *
 * `pairing_code` n'arrive qu'une fois `announced` vrai : un code affiché avant
 * que personne n'essaie reste exposé pour rien, et n'apprend à l'hôte ni qui
 * arrive ni d'où. Le service ne le donne qu'à cette machine.
 */
export interface PairingState {
  pending: boolean;
  announced: boolean;
  /** Le nom que l'appareil se donne. Non vérifiable : une étiquette. */
  device: string | null;
  /** L'adresse d'où vient la demande. Elle, on l'a constatée. */
  ip: string | null;
  announced_seconds_ago: number | null;
  pairing_code: string | null;
  ttl_seconds: number;
  attempts: number;
}

export interface CoreApi {
  health(): Promise<Health>;
  bootstrap(): Promise<Bootstrap>;
  listProjects(): Promise<Project[]>;
  createProject(path: string, name: string, trustLevel?: TrustLevel): Promise<Project>;
  /** Rename a project and/or change its trust level (agent permissions). */
  updateProject(id: string, name?: string, trustLevel?: TrustLevel): Promise<Project>;
  /** Archive (soft-delete) a project: hidden from the sidebar, history kept. */
  archiveProject(id: string): Promise<void>;
  /** Hidden project owning project-less ("free") chats. */
  freeChatProject(): Promise<Project>;
  /** Workspace directory for a session (project path, or temp folder for free chats). */
  sessionWorkspace(sessionId: string): Promise<string>;
  /** Catalogue des connecteurs : faux par défaut, le modèle reçoit toutes
   *  les commandes des connecteurs. Vrai : il reçoit un connecteur par ligne
   *  et charge ses commandes à la demande. */
  outilsAlleges(): Promise<boolean>;
  definirOutilsAlleges(actif: boolean): Promise<boolean>;
  /** Signe les commits du modèle « Co-Authored-By: Locaryn ».
   *  Coché par défaut. */
  commitContributeur(): Promise<boolean>;
  definirCommitContributeur(actif: boolean): Promise<boolean>;
  /** Le navigateur intégré, une vue par conversation (`session`, `null` hors
   *  conversation) : montrer à sa place, cacher sans fermer, suivre la place. */
  browserShow(session: string | null, frame: BrowserFrame, url?: string): Promise<BrowserState>;
  browserHide(session: string | null): Promise<void>;
  /** Fermer pour de bon la vue d'une conversation supprimée. */
  browserClose(session: string): Promise<void>;
  browserBounds(session: string | null, frame: BrowserFrame): Promise<void>;
  browserNavigate(session: string | null, url: string): Promise<void>;
  browserHistory(session: string | null, action: "back" | "forward" | "reload"): Promise<void>;
  browserState(session: string | null): Promise<BrowserState>;
  /** Le dossier de la conversation, en lecture. */
  workspaceList(sessionId: string, dossier: string): Promise<WorkspaceEntry[]>;
  /** Les fichiers de la conversation modifiés depuis `depuisMs`. */
  workspaceRecent(sessionId: string, depuisMs: number): Promise<WorkspaceEntry[]>;
  workspaceRead(sessionId: string, chemin: string): Promise<WorkspaceFile>;
  /** L'adresse d'aperçu d'une page HTML de la conversation : servie avec son
   *  dossier, et rien d'autre, au navigateur intégré. */
  apercuPage(sessionId: string, chemin: string): Promise<string>;
  /** L'adresse d'aperçu d'un bloc HTML ou SVG d'une réponse. */
  apercuExtrait(contenu: string, svg: boolean): Promise<string>;
  /** Ouvrir un fichier de la conversation dans VS Code, un terminal ou
   *  l'explorateur de fichiers. */
  workspaceOpenWith(
    sessionId: string,
    chemin: string,
    action: "vscode" | "terminal" | "explorer",
  ): Promise<void>;
  workspaceChanges(sessionId: string): Promise<WorkspaceChanges>;
  workspaceDiff(sessionId: string, chemin: string): Promise<string>;
  /** Les derniers commits du dépôt de la conversation, fichier par fichier. */
  workspaceCommits(sessionId: string): Promise<WorkspaceCommit[]>;
  /** A plan the model produced for a substantial request. */
  /**
   * Decoupe une demande en plan.
   *
   * `force` retire au modele le droit de repondre « pas besoin de plan » :
   * c'est ce que `/workflow` impose.
   */
  planTask(request: string, force?: boolean): Promise<TaskPlan>;
  /** Background call: 1-click next-step suggestions after an answer. */
  /** `question` est le message auquel la réponse répond : sans lui, les
   *  suggestions ne savent pas de quoi parle la conversation. */
  suggestFollowups(answer: string, question?: string): Promise<string[]>;
  /** Le texte d'un PDF ou d'un binaire joint (octets en base64). */
  extractDocument(nom: string, donnees: string): Promise<{ texte: string; tronque: boolean }>;
  /** Retire le dernier message de la personne et sa suite ; rend son texte. */
  rewindLastMessage(sessionId: string): Promise<string | null>;
  /** `/objectif` : la consigne du premier tour. */
  /** `/equipe` : la consigne qui répartit la demande entre sous-agents. */
  equipeConsigne(demande: string): Promise<string>;
  goalConsigne(goal: string): Promise<string>;
  /** `/objectif` : le message qui relance un tour. */
  goalRelance(reste: string): Promise<string>;
  /** `/objectif` : la dernière réponse remplit-elle l'objectif ? */
  judgeGoal(goal: string, answer: string): Promise<{ atteint: boolean; reste: string }>;
  /** Persist a message contributed by an extension without exposing its runtime. */
  appendChatMessage(sessionId: string, role: "user" | "assistant", content: string): Promise<void>;
  /** Legacy convenience for assistant artifacts contributed by extensions. */
  appendAssistantMessage(sessionId: string, content: string): Promise<void>;
  /** Defaults for secondary model-backed features in the account profile. */
  getModelPreferences(): Promise<ModelPreferences>;
  setModelPreferences(preferences: ModelPreferences): Promise<void>;
  listSessions(projectId: string): Promise<Session[]>;
  /** Create a chat; `title` auto-names it (e.g. from the first prompt). */
  /** `coreId` = id de l'extension de noyau (OpenClaw, Hermes…) ; absent =
   *  noyau Locaryn natif. */
  createSession(projectId: string, title?: string, coreId?: string | null): Promise<Session>;
  /** Ask the LLM to generate and persist a concise title for a session. */
  generateSessionTitle(sessionId: string, firstPrompt: string, explicit?: boolean): Promise<string>;
  /** Permanently delete a session and its messages. */
  deleteSession(sessionId: string): Promise<void>;
  /** Ranger aux archives, ou en ressortir. Rien n'est perdu. */
  archiveSession(sessionId: string, archived: boolean): Promise<void>;
  /** Ce qui a été rangé, pour un projet. */
  archivedSessions(projectId: string): Promise<Session[]>;
  /** Appeler l'outil qu'un bouton d'extension désigne, avec le texte du champ. */
  runComposerTool(tool: string, text: string): Promise<string>;
  /** Déplacer une conversation dans un projet. */
  moveSession(sessionId: string, projectId: string): Promise<void>;
  /** Où le petit modèle rangerait cette conversation. Presque toujours nulle
   *  part : une proposition à côté agace plus qu'elle n'aide. */
  suggestProject(
    sessionId: string,
  ): Promise<{ project_id?: string | null; project_name?: string | null }>;
  /** Verser une conversation dans une autre. Le petit modèle en écrit un seul
   *  récit ; celle qui a été déposée part aux archives, jamais à la poubelle. */
  mergeSessions(sessionId: string, sourceId: string): Promise<void>;
  /** Renommer à la main : le titre devient définitif. */
  renameSession(sessionId: string, title: string): Promise<void>;
  /** Une conversation dont rien ne sera gardé. */
  createEphemeralSession(projectId: string): Promise<Session>;

  /** Les figures : un rôle, ses consignes, ses conversations. */
  listFigures(): Promise<Figure[]>;
  saveFigure(f: FigureDraft): Promise<Figure>;
  deleteFigure(id: string): Promise<void>;
  attachFigure(sessionId: string, figureId: string | null): Promise<void>;
  figureSessions(figureId: string): Promise<Session[]>;
  listMessages(sessionId: string): Promise<Message[]>;
  sendMessage(
    sessionId: string,
    content: string,
    onEvent: (ev: StreamEvent) => void,
    images?: string[],
    responseFormat?: ResponseFormat | null,
    reasoning?: Record<string, unknown> | null,
    documents?: JointDocument[],
  ): Promise<void>;
  /** Ce que le modele actif accepte en entree, et ce qu'il sait faire. */
  modelAbilities(): Promise<ModelAbilities>;
  /** L'appairage en cours, tel que seule cette machine peut le lire. */
  pairingState(): Promise<PairingState>;
  /** Refuse l'appareil qui frappe : son code ne vaudra plus rien. */
  rejectPairing(): Promise<boolean>;
  /** Ce qui attend une réponse ou un regard, du plus ancien au plus récent. */
  pendingAttention(): Promise<AttentionItem[]>;
  /** Transmet la réponse. Faux quand plus rien n'attendait sous cet id. */
  answerAttention(
    id: string,
    answer: { choice?: string | null; text?: string | null },
  ): Promise<boolean>;
  /** Une commande que le modèle a laissée ouverte ; `null` : elle est finie. */
  commandeOuverte(conversation: string, session: string): Promise<EtatCommandeOuverte | null>;
  /** Taper dans cette commande : un texte validé par Entrée, ou des touches. */
  repondreCommande(
    conversation: string,
    session: string,
    reponse: { text?: string; keys?: string[] },
  ): Promise<void>;
  arreterCommande(conversation: string, session: string): Promise<void>;
  /** Retire sans répondre : l'appelant continue avec ce qu'il sait. */
  dismissAttention(id: string): Promise<boolean>;
  /** Les portees utilisables ici, et ce qui manque pour les autres. */
  contextAvailability(): Promise<ContextAvailability>;
  listContext(projectId: string): Promise<ContextEntry[]>;
  rememberContext(args: {
    projectId: string;
    scope: ContextScope;
    title: string;
    detail: string;
    source?: string;
  }): Promise<ContextEntry>;
  /** Change la portee d'une fiche. Refuse d'ecraser un meme titre. */
  setContextScope(id: string, scope: ContextScope): Promise<ContextEntry>;
  removeContextDetail(id: string, detail: string): Promise<ContextEntry>;
  forgetContext(id: string): Promise<void>;
  getUpdatePrefs(): Promise<UpdatePrefs>;
  setUpdatePrefs(prefs: UpdatePrefs): Promise<void>;
  /** Une version plus récente sur le canal bêta, pré-versions comprises. */
  chercherMajBeta(): Promise<MajBeta | null>;
  /** Télécharge et pose la version trouvée par `chercherMajBeta`. */
  installerMajBeta(onEvent: (ev: ProgressionMaj) => void): Promise<void>;
  /** Personne ne s'en sert et aucun modèle n'est chargé : l'application peut se remplacer. */
  appAuRepos(): Promise<boolean>;
  /** La mise à jour qui va s'installer relancera l'application sans fenêtre. */
  preparerRedemarrageSilencieux(): Promise<void>;
  notificationPrefs(): Promise<NotificationPrefs>;
  setNotificationPrefs(prefs: NotificationPrefs): Promise<void>;
  /** Ce que la croix de la fenêtre fait de l'application. */
  windowPreferences(): Promise<WindowPreferences>;
  setWindowPreferences(prefs: WindowPreferences): Promise<void>;
  /** Pose l'avancement sur l'icone de la barre des taches. */
  setTaskbarProgress(status: TaskbarStatus, progress?: number): Promise<void>;
  /** Arrete la generation en cours de la session (sans decharger le modele). */
  stopGeneration(sessionId: string): Promise<void>;
  /** Arrête un seul sous-agent ; `false` s'il avait déjà fini. */
  stopSubagent(sessionId: string, agentId: string): Promise<boolean>;
  /** « Envoyer maintenant » : remet un message au modèle qui travaille ; il
   *  le lit à sa prochaine étape (événement `chat-mail-read`). */
  chatMailDeposit(sessionId: string, id: string, text: string): Promise<void>;
  /** Reprend un message remis et pas encore lu ; `false` s'il l'a été. */
  chatMailWithdraw(sessionId: string, id: string): Promise<boolean>;
  /** `id` : de quoi l'arrêter ensuite avec `runTerminalStop` (serveur de dev). */
  runTerminal(
    command: string,
    cwd: string | null,
    onOutput: (ev: TerminalEvent) => void,
    id?: string,
  ): Promise<void>;
  /** Arrêter une commande lancée avec un `id` ; faux si elle était finie. */
  runTerminalStop(id: string): Promise<boolean>;
  /** La ligne à taper dans le terminal pour exécuter un bloc de code (le
   *  bloc est écrit dans un fichier, lu par l'interprète de son langage). */
  runSnippetCommand(lang: string, code: string, wsl?: string | null): Promise<string>;
  /** Ouvrir un terminal : un shell persistant. Rend son identifiant. */
  ptyOpen(
    cwd: string | null,
    rows: number,
    cols: number,
    onEvent: (ev: PtyEvent) => void,
  ): Promise<string>;
  ptyWrite(id: string, data: string): Promise<void>;
  ptyResize(id: string, rows: number, cols: number): Promise<void>;
  ptyClose(id: string): Promise<void>;
  /** Exécute un bloc de code d'une réponse avec l'interprète de son langage.
   *  `wsl` : la distribution WSL où l'exécuter (`""` : celle par défaut). */
  runSnippet(
    lang: string,
    code: string,
    cwd: string | null,
    onOutput: (ev: TerminalEvent) => void,
    wsl?: string | null,
  ): Promise<void>;
  /** Les distributions WSL installées (vide hors Windows). */
  wslDistributions(): Promise<{ nom: string; defaut: boolean; etat: string }[]>;
  listProviders(): Promise<Provider[]>;
  setActiveProvider(id: string): Promise<Provider>;
  configureProvider(endpoint: string, model: string | null): Promise<Provider>;
  listModels(endpoint: string): Promise<string[]>;
  /** Transformers repos present on disk but not loadable by llama.cpp. */
  listIncompatibleModels(): Promise<string[]>;
  /** Poids stockés que le moteur de conversation ne charge pas. L'hôte ne sait
   *  pas à quoi ils servent ; une extension les revendique par son catalogue. */
  listNonChatModels(): Promise<StoredWeight[]>;
  /** Octets occupés par chaque modèle de conversation, par nom. */
  modelSizes(): Promise<Record<string, number>>;
  appInfo(): Promise<AppInfo>;
  getLocalProfile(): Promise<LocalProfile>;
  setLocalProfile(displayName: string): Promise<LocalProfile>;
  setLocalAvatar(sourcePath: string): Promise<LocalProfile>;
  clearLocalAvatar(): Promise<LocalProfile>;

  // --- AirLLM (low-VRAM inference engine) --------------------------------
  airllmStatus(): Promise<{
    python: boolean;
    pythonPath?: string | null;
    torch: boolean;
    airllmInstalled: boolean;
    installed: { repo: string; installedAt: string }[];
  }>;
  airllmSetup(onLine?: (text: string) => void): Promise<void>;
  airllmInstall(
    repo: string,
    onLine?: (text: string) => void,
  ): Promise<{ repo: string; installedAt: string }>;
  airllmInstalled(): Promise<{ repo: string; installedAt: string }[]>;
  configureAirllmProvider(repo: string): Promise<Provider>;

  serverStatus(): Promise<ServerStatus>;
  setServerMode(enabled: boolean, port?: number): Promise<ServerStatus>;
  listServerUsers(): Promise<ServerUserSummary[]>;
  /** Le QR de connexion d'un compte : code temporaire, sans mot de passe. */
  /** `mode` : le transport du QR (local par défaut), `url` : son adresse ou son port. */
  userLoginQr(userId: string, mode?: PairingMode, url?: string): Promise<UserLoginQr>;
  /** Suivre la réponse en cours d'une conversation servie par le service local
   *  (lancée depuis le téléphone). `false` si aucune ne tourne. */
  watchLiveSession(sessionId: string, onEvent: (ev: StreamEvent) => void): Promise<boolean>;
  /** Les conversations dont une réponse tourne sur ce poste, même détachée de l'écran. */
  localRepliesRunning(): Promise<string[]>;
  /** Rejoint la réponse en cours : le déjà-dit puis la suite. `false` si aucune ne tourne. */
  followLocalReply(sessionId: string, onEvent: (ev: StreamEvent) => void): Promise<boolean>;
  createServerUser(username: string, password: string, isAdmin?: boolean): Promise<ServerStatus>;
  deleteServerUser(userId: string): Promise<ServerStatus>;
  /** Le compte du serveur lié à cette machine, ou `null` : profil local. */
  machineAccount(): Promise<MachineAccount | null>;
  /** Lier cette machine à un compte du serveur ; `null` : revenir au profil local. */
  setMachineAccount(userId: string | null): Promise<MachineAccount | null>;
  machineAccountPassword(current: string, nouveau: string): Promise<void>;
  machineAccountDevices(): Promise<AccountDevicesReport>;
  machineAccountRevoke(tokenId: string): Promise<void>;
  /** Télécharge la base de géolocalisation DB-IP Lite (aucune adresse envoyée). */
  installGeolocation(): Promise<void>;
  providerApiStatus(): Promise<ProviderApiStatus>;
  soutienEtat(): Promise<EtatSoutien>;
  /** Rend la main tout de suite : les étoiles se posent en arrière-plan et leur
   *  bilan arrive par l'évènement `locaryn://soutien-etoiles`. */
  soutienRepondre(
    choix: "oui" | "tout" | "non",
  ): Promise<{ etoiles: number; echecs: number; en_cours?: boolean }>;
  setProviderApi(enabled: boolean): Promise<ProviderApiStatus>;
  /** Le suivi Git du travail de l'agent (dépôt créé, Locaryn co-auteur). */
  gitReglages(): Promise<ReglagesGit>;
  /** Le coffre : les secrets que le modèle utilise sans les voir. */
  secretsLister(): Promise<SecretInfo[]>;
  secretDefinir(nom: string, libelle: string, valeur: string): Promise<void>;
  secretEffacer(nom: string): Promise<void>;
  setGitReglages(r: ReglagesGit): Promise<void>;
  listApiKeys(): Promise<ApiKeyInfo[]>;
  createApiKey(label: string, expiresInDays: number | null): Promise<ApiKeyCreated>;
  revokeApiKey(id: string): Promise<void>;
  /** Deployment settings dropped next to the installer, if any. */
  provisioning(): Promise<Provisioning | null>;

  /** Exchange credentials for a token, and remember it. */
  signIn(serverUrl: string, username: string, password: string): Promise<ServerSession>;
  /** « Je suis là » : fait apparaître le code sur l'écran de l'hôte. */
  announcePairing(serverUrl: string, deviceLabel?: string): Promise<boolean>;
  confirmPairing(
    serverUrl: string,
    pairingCode: string,
    deviceLabel?: string,
  ): Promise<ServerSession>;
  /** The stored session, if this machine already signed in. */
  currentSession(): Promise<ServerSession | null>;
  signOut(): Promise<void>;

  clientCertificateStatus(): Promise<CertificateStatus>;
  /** Register a certificate an administrator issued. `authority` is the CA
   *  file, needed only when the server does not use a public authority. */
  installClientCertificate(source: string, authority?: string): Promise<CertificateStatus>;
  removeClientCertificate(): Promise<CertificateStatus>;

  /** Historique des serveurs déjà rencontrés, du plus récent au plus ancien. */
  listServers(): Promise<ServerEntry[]>;
  /** Oublier une entrée d'historique — et le mot de passe mémorisé, s'il y en avait un. */
  forgetServer(serverUrl: string, username: string): Promise<void>;
  /** Le mot de passe mémorisé pour cette entrée, s'il y en a un. */
  getSavedPassword(serverUrl: string, username: string): Promise<string | null>;
  /** Retient — ou efface — le mot de passe. Le stockage est le trousseau du système. */
  setSavedPassword(serverUrl: string, username: string, password: string | null): Promise<void>;
  /** Install a certificate fetched over HTTPS (deep link `locaryn://connect`).
   *  `auth` porte les identifiants du lien, pour un bundle servi protégé. */
  installClientCertificateFromUrl(
    certUrl: string,
    caUrl?: string,
    auth?: { user: string; password: string },
  ): Promise<CertificateStatus>;

  storageInfo(): Promise<StorageInfo>;
  /** Le volume du dossier des modèles, sans parcourir le dossier. */
  espaceDisqueModeles(): Promise<DriveInfo | null>;
  /** Point Locaryn at `newRoot`, optionally relocating the existing data.
   *  Progress arrives on the `storage-migration` event. */
  setStorageRoot(newRoot: string, moveData: boolean): Promise<StorageInfo>;
  /** Delete scratch files. Resolves with the number of bytes reclaimed. */
  cleanTemp(): Promise<number>;
  /** Ce que Locaryn a posé sur le disque, par catégorie. */
  donneesLocaryn(): Promise<DonneesLocaryn[]>;
  /** Efface les catégories choisies, puis relance l'application. */
  remettreAZero(categories: CategorieDonnees[]): Promise<void>;

  listConnectorTypes(): Promise<ConnectorType[]>;

  // --- Extensions ---------------------------------------------------------
  listModelMetrics(): Promise<ModelMetric[]>;
  listMemory(): Promise<MemoryEntry[]>;
  /** Retenir un détail à la main. `group` retombe sur « sujets » sinon. */
  remember(group: MemoryGroup, title: string, detail: string): Promise<MemoryEntry>;
  setMemorySummary(id: string, summary: string): Promise<MemoryEntry>;
  renameMemoryEntry(id: string, title: string): Promise<MemoryEntry>;
  setMemoryGroup(id: string, group: MemoryGroup): Promise<MemoryEntry>;
  removeMemoryDetail(id: string, detail: string): Promise<MemoryEntry>;
  forgetMemory(id: string): Promise<void>;
  forgetAllMemory(): Promise<number>;
  /** La boîte de commande : décrire ce qu'il faut changer, plutôt que le faire à la main. */
  runMemoryCommand(instruction: string): Promise<MemoryCommandResult>;
  /** Trie toute la mémoire maintenant, sans attendre l'inactivité du modèle.
   *  `choix` : un modèle distant pour ce tri seulement. */
  forceMemorySort(choix?: { provider: string; model: string }): Promise<void>;
  /** Un modèle trierait-il sans rien demander (moteur local chargé, ou
   *  fournisseur autorisé pour le tri) ? */
  memorySortReady(): Promise<boolean>;
  memorySortStatus(): Promise<MemorySortStatus>;
  /** Les phrases proposées à l'ouverture d'une conversation. */
  welcomeSuggestions(): Promise<WelcomeSuggestions>;
  listExtensions(): Promise<InstalledExtension[]>;
  /** La liste canonique des capacités, telle que le serveur la connaît. */
  listCapabilities(): Promise<Capability[]>;
  // --- Noyaux alternatifs (extensions avec une section `core`) -------------
  coreStatus(id: string): Promise<CoreStatus>;
  coreStart(id: string): Promise<CoreStatus>;
  coreStop(id: string): Promise<CoreStatus>;
  /** Skills de l'écosystème du noyau, depuis l'index déclaré. */
  coreSkills(id: string): Promise<CoreSkillEntry[]>;
  /** Installe un skill via la commande déclarée par l'extension. */
  coreInstallSkill(id: string, slug: string): Promise<string>;
  /**
   * `source` is `owner/repo`, a git URL, a `github:owner/repo@ref#subdir`
   * spec, or a local directory. Installs disabled: permissions come next.
   */
  installExtension(source: string, scope?: string): Promise<InstalledExtension>;
  setExtensionEnabled(id: string, enabled: boolean): Promise<InstalledExtension[]>;
  /** Replaces the granted set — anything omitted is revoked. */
  setExtensionPermissions(
    id: string,
    granted: ExtensionPermission[],
  ): Promise<InstalledExtension[]>;
  /** Réinstalle depuis la source enregistrée, en conservant permissions et
   *  état actif/désactivé. */
  updateExtension(id: string): Promise<InstalledExtension>;
  /** Même chose avec une source explicite (entrée du catalogue « Découvrir »),
   *  pour une extension installée sans source enregistrée. */
  updateExtensionSource(id: string, source: string): Promise<InstalledExtension>;
  /** Compare chaque extension installée à sa source GitHub (badge mise à jour). */
  checkExtensionUpdates(): Promise<ExtensionUpdateCheck[]>;
  /** Un seul reload du runtime — convergence après la mise à jour en lot. */
  reloadExtensions(): Promise<InstalledExtension[]>;
  /** Aperçu du manifeste d'une source sans l'installer (carte de confirmation). */
  previewExtensionSource(source: string): Promise<ExtensionSourcePreview>;
  removeExtension(id: string): Promise<InstalledExtension[]>;
  /** Le formulaire déclaré par l'extension, et ses valeurs actuelles. */
  getExtensionConfig(id: string): Promise<ExtensionConfig>;
  /** Fusionne un patch dans les réglages. Les clés hors schéma sont ignorées. */
  setExtensionConfig(id: string, values: Record<string, unknown>): Promise<ExtensionConfig>;
  /** Les serveurs MCP déclarés par l'extension (env + auto-démarrage). */
  getExtensionMcpServers(id: string): Promise<ExtensionMcpServer[]>;
  /** Réécrit env + auto_start des serveurs déclarés, puis les redémarre. */
  setExtensionMcpServers(id: string, servers: ExtensionMcpServer[]): Promise<ExtensionMcpServer[]>;
  listExtensionCommands(): Promise<ExtensionCommand[]>;
  resolveExtensionCommand(name: string, args: string): Promise<string>;
  /** Lit le contenu textuel d'un asset d'extension (script, html, style). */
  readExtensionAsset(extensionId: string, assetPath: string): Promise<string>;
  /** Comme `readExtensionAsset`, mais suit l'adresse `refreshUrl` que l'asset
   *  déclare : un catalogue livré dans un paquet ne vieillit plus. Repli sur
   *  la dernière copie valide, puis sur le fichier du paquet. */
  refreshExtensionAsset(extensionId: string, assetPath: string): Promise<string>;
  /** Reads the last refresh. Filtering happens in Rust. */
  browseExtensionCatalog(opts?: {
    query?: string;
    ecosystem?: ExtensionEcosystem | null;
    limit?: number;
  }): Promise<CatalogSnapshot>;
  /** Hits the network. Slow — call it on demand, not on mount. */
  refreshExtensionCatalog(): Promise<CatalogSnapshot>;
  listCatalogSources(): Promise<CatalogSource[]>;
  addCatalogSource(spec: string): Promise<CatalogSource[]>;
  setCatalogSourceEnabled(id: string, enabled: boolean): Promise<CatalogSource[]>;
  removeCatalogSource(id: string): Promise<CatalogSource[]>;

  /** Travel mode — the tunnel lives in the daemon, so it outlives the window. */
  travelStatus(): Promise<TravelStatus>;
  travelRelays(): Promise<RelayChoice[]>;
  /** `null` switches it off. */
  setTravelMode(provider: string | null): Promise<TravelStatus>;
  /** Connecter le compte d'un relais : jeton collé, ou commande de connexion
   *  de l'outil qui ouvre elle-même le navigateur. */
  travelRelaySignIn(provider: string, token?: string): Promise<void>;
  /** Le code d'appairage d'un téléphone : `local`, `public` ou `tunnel`. */
  pairingCode(mode: PairingMode, url?: string): Promise<PairingCode>;
  /** Le modèle qui nomme les conversations. `null` : aucun, rien ne tourne. */
  systemPrompt(): Promise<SystemPrompt>;
  /** `null` ou un texte vide : ne rien poser devant le modèle. */
  setSystemPrompt(texte: string | null): Promise<SystemPrompt>;
  /** Les permissions d'une conversation : ce que le modele peut faire ici. */
  sessionTrust(sessionId: string): Promise<SessionTrust>;
  /** Les changer ; `null` remet l'heritage du projet. */
  setSessionTrust(sessionId: string, trust: TrustLevel | null): Promise<TrustLevel>;
  /** Les permissions par defaut des nouvelles conversations libres. */
  defaultTrust(): Promise<TrustLevel>;
  /** Les decider ; les conversations deja ouvertes gardent les leurs. */
  setDefaultTrust(trust: TrustLevel): Promise<TrustLevel>;
  /** Liste des modèles dont le débridage est actif. */
  listDebridedModels(): Promise<string[]>;
  /** Activer ou désactiver le débridage pour un modèle. */
  toggleModelDebridage(tag: string, active: boolean): Promise<string[]>;
  microModel(): Promise<MicroModel>;
  setMicroModel(model: string | null): Promise<MicroModel>;

  /** MCP servers — shared with the daemon through `mcp.json`. */
  /** L'interface a de quoi s'afficher : la fenêtre principale peut paraître. */
  appReady(): Promise<void>;
  listMcpServers(): Promise<McpServerInfo[]>;
  /** Les skills qu'une mention « @nom » impose au modèle. */
  listSkills(): Promise<SkillInfo[]>;
  /** Les outils qu'un connecteur démarré annonce, avec leur état. */
  listMcpTools(name: string): Promise<McpToolInfo[]>;
  /** Remplacer la liste des outils interdits au modèle pour un connecteur. */
  setMcpDisabledTools(name: string, disabled: string[]): Promise<void>;
  addMcpServer(args: AddMcpServerArgs): Promise<McpServerInfo[]>;
  /** Relire un bloc `mcpServers` collé, sans rien écrire ni lancer. */
  previewMcpJson(text: string, name?: string): Promise<McpJsonPreview[]>;
  /** Enregistrer les serveurs d'un bloc collé ; ils ne démarrent que si `start`. */
  importMcpJson(text: string, name: string | undefined, start: boolean): Promise<ImportMcpResult>;
  removeMcpServer(name: string): Promise<McpServerInfo[]>;
  /** Start a server and return the tools it announced. */
  startMcpServer(name: string): Promise<string[]>;
  stopMcpServer(name: string): Promise<void>;
  /** Invoke a tool exposed by any enabled extension through the generic bridge. */
  invokeExtensionTool(tool: string, args: Record<string, unknown>): Promise<string>;
  /** Le même appel, mais sur le serveur auquel ce poste est connecté, avec le
   *  compte de la personne. Sans serveur, c'est l'outil local qui répond. */
  invokeServerTool(tool: string, args: Record<string, unknown>): Promise<string>;
  /** Ce poste est-il client d'un serveur, serveur lui-même, ou seul ? */
  connectionInfo(): Promise<ConnectionInfo>;
  /** Installer une extension sur ce poste même connecté à un serveur : c'est
   *  ainsi qu'arrive un compagnon d'appareil. */
  installExtensionOnDevice(source: string): Promise<InstalledExtension>;

  /** Copy a generated voice note to a user-selected destination. */
  saveAudioAs(sourcePath: string, destinationPath: string): Promise<void>;
  /** Legacy image artifact action; generation itself belongs to a plugin. */
  saveImageAs(sourcePath: string, destinationPath: string): Promise<void>;

  /** Send the user verdict+scope back to the runtime (doc 11 s6.5). */
  approveToolCall: (decision: ToolApprovalDecision) => Promise<void>;
  updateProviderModelParams(params: ModelParams): Promise<void>;
  /** La fenêtre de contexte : réglée, réellement chargée, et plafond du modèle. */
  contextStatus(): Promise<ContextStatus>;
  modelRecommendation(): Promise<ModelRecommendation | null>;
  /** Compresser la conversation : vieux tours -> resume modele. Retourne le
   *  nombre de messages retires. */
  compressChatContext(sessionId: string): Promise<number>;
  /** Inspect a HuggingFace repository before downloading one variant. */
  inspectHuggingFaceRepo(source: string, hfToken?: string): Promise<HfRepoInspection>;
  /** Install a model. `selection` prevents a multi-variant HF repository from
   * downloading every quantisation and checkpoint. `downloads` is a validated
   * companion-file plan supplied by an enabled extension catalogue. */
  pullModel(
    endpoint: string,
    model: string,
    onProgress?: (pct: number, status?: string) => void,
    heretic?: boolean,
    consent?: boolean,
    selection?: HfModelSelection,
    downloads?: import("./modelRegistry").ModelDownloadSource[],
  ): Promise<void>;
  /** Cancel one download (by model URL/name) or all when omitted. */
  cancelPullModel(model?: string): Promise<void>;
  deleteModel(endpoint: string, model: string): Promise<void>;
  /** Unified snapshot of what the local runtime can do (honest, install-based). */
  runtimeCapabilities(): Promise<RuntimeCapabilities>;
  /** LoRA adapters currently loaded on the running server (with live scales). */
  listLoraAdapters(): Promise<LoraAdapter[]>;
  /** Hot-swap LoRA adapter scales on the running server (0 = off). */
  setLoraAdapters(scales: LoraScale[]): Promise<void>;
  /** Index a block of text under a source name for a project's RAG store. */
  ragIndexText(projectId: string, source: string, text: string): Promise<RagStatus>;
  /** Current RAG index status for a project (chunk count, sources, dim). */
  ragStatus(projectId: string): Promise<RagStatus>;
  /** Delete a project's whole RAG index. */
  ragClear(projectId: string): Promise<void>;
  /** Preview retrieval: top-k chunks for a query (also used to test the index). */
  ragSearch(projectId: string, query: string, k?: number): Promise<RagHit[]>;
  /** Les moteurs d'inférence connus — intégrés et apportés par extension. */
  listInferenceEngines(): Promise<InferenceEngineInfo[]>;
  /** Rend un moteur actif et démarre son processus. */
  startInferenceEngine(engine: string, model?: string): Promise<InferenceEngineInfo>;
  /** Arrête le processus d'un moteur lancé par l'application. */
  stopInferenceEngine(engine: string): Promise<void>;
  /** La fin du journal d'un moteur d'extension — pourquoi il n'a pas démarré. */
  inferenceEngineLog(engine: string, lines?: number): Promise<string>;
  /** Demander au système de vérifier l'identité (Windows Hello). */
  verifierIdentite(raison: string): Promise<Verification>;
  /** Ranger un secret au trousseau du système. */
  coffreGarder(valeur: string, nature: string): Promise<CoffreEntree>;
  coffreListe(): Promise<CoffreEntree[]>;
  /** La valeur d'un secret, après vérification ; `null` si refusée. */
  coffreReveler(id: string): Promise<string | null>;
  coffreOublier(id: string): Promise<void>;
  /** MLX sur ce Mac : possible, installé, modèles conseillés. */
  mlxEtat(): Promise<MlxEtat>;
  /** Installer MLX (Python privé + mlx-lm), étape par étape. */
  mlxInstaller(onEtape?: (texte: string) => void): Promise<void>;
  /** Status of the managed llama.cpp runtime (installed / up to date). */
  llamaRuntimeStatus(): Promise<LlamaRuntimeStatus>;
  /** Download + install the pinned llama.cpp runtime, streaming progress. */
  setupLlamaRuntime(
    variant?: "vulkan" | "cpu",
    onProgress?: (pct: number, status?: string) => void,
  ): Promise<LlamaRuntimeStatus>;
  checkHardware(): Promise<HardwareSpec>;

  /** Ce qui est actuellement en mémoire, et si le minuteur peut y toucher. */
  modelResidency(): Promise<ResidencyStatus>;
  /** Inactivité avant éjection du modèle, en secondes ; 0 : jamais. */
  ejectDelay(): Promise<number>;
  setEjectDelay(secs: number): Promise<number>;
  /** La personne se sert de l'application : le modèle reste en mémoire. */
  signalerActivite(): Promise<void>;
  /** Ce que donnerait le chargement de ce modèle, sans rien charger. */
  checkModelFit(model: string): Promise<ModelFit>;
  /** Les catalogues distants qu'apportent les extensions actives. */
  cloudProviders(): Promise<CloudProvider[]>;
  /** Les autres PC Locaryn dont ce poste emprunte le modèle. */
  serveursModeles(): Promise<ServeurModeles[]>;
  /** Ajouter un autre PC avec un compte qui y existe. Le mot de passe sert
   *  une fois, à créer une clé propre à ce poste. */
  serveurModelesAjouter(
    adresse: string,
    identifiant: string,
    motDePasse: string,
    empreinte?: string,
  ): Promise<ServeurModeles>;
  serveurModelesRetirer(id: string): Promise<void>;
  /** Enregistrer une clé dans le trousseau du système. Elle n'en ressort pas. */
  cloudProviderSetKey(provider: string, key: string): Promise<void>;
  /** Oublier la clé d'un fournisseur. */
  cloudProviderClearKey(provider: string): Promise<void>;
  /** La liste des modèles du fournisseur, relue chez lui quand elle a vieilli. */
  /** `includeHidden` : aussi les modèles refusés par le compte ou vus en
   *  échec, pour « Afficher les modèles masqués ». */
  cloudProviderModels(
    provider: string,
    refresh?: boolean,
    includeHidden?: boolean,
  ): Promise<CloudModel[]>;
  /** Retirer du disque un modèle d'un moteur de la machine. */
  cloudProviderDeleteModel(provider: string, model: string): Promise<void>;
  /** La conversation retient le modèle actif en ce moment. */
  rememberSessionModel(sessionId: string): Promise<void>;
  /** Le modèle retenu par la conversation redevient le modèle actif.
   *  `false` : elle n'en a pas retenu. */
  applySessionModel(sessionId: string): Promise<boolean>;
  /** Choisir un modèle distant : il devient le modèle actif de la conversation. */
  cloudProviderSelect(provider: string, model: string): Promise<void>;
  /** Le compte d'un fournisseur local : état, connexion, déconnexion. */
  cloudProviderAccount(
    provider: string,
    action: "status" | "login" | "logout" | "code",
    code?: string,
  ): Promise<Record<string, unknown>>;
  /** La passerelle locale répond-elle ? */
  cloudProviderStatus(provider: string): Promise<CloudProviderStatus>;
  /** Où en est la passerelle, étape par étape. `null` : service distant. */
  cloudProviderDiagnostic(provider: string): Promise<DiagnosticPasserelle | null>;
  /** Reposer son programme sans toucher à ses données, puis la démarrer. */
  cloudProviderRepair(provider: string): Promise<CloudProviderStatus>;
  /** Démarrer la passerelle avec la commande déclarée par son manifeste. */
  cloudProviderStart(provider: string): Promise<CloudProviderStatus>;
  /** L'installer avec la commande déclarée par son manifeste. */
  cloudProviderInstall(provider: string): Promise<string>;
  /** Ouvrir son tableau de bord dans le navigateur du système. */
  cloudProviderOpenDashboard(provider: string): Promise<string>;
  /** L'arrêter avec la commande déclarée par son manifeste. */
  cloudProviderStop(provider: string): Promise<CloudProviderStatus>;
  /** Le mot de passe du tableau de bord généré par l'application. Réservé à
   *  son écran : la façade des panneaux d'extension ne l'expose pas. */
  cloudProviderDashboardPassword(provider: string): Promise<string | null>;

  /** Ce que la machine a, mesuré : mémoire libre et bandes passantes. */
  llmfitHardware(): Promise<LlmfitHardware>;
  /** Estimer d'un coup des fiches pas encore téléchargées. Les réponses
   *  reviennent dans l'ordre reçu. */
  /** `contexteCharge` : estimer comme le chargement (VRAM libre, sans
   *  débordement), en gardant ce contexte en plus. */
  llmfitCatalog(entries: LlmfitCatalogEntry[], contexteCharge?: number): Promise<ModelFit[]>;
  /** Charge un modèle et l'épingle. Rejette avec le message du garde-fou
   *  quand la mémoire manque, sauf si `force` est demandé explicitement. */
  loadChatModel(model: string, force?: boolean): Promise<ResidencyStatus>;
  /** Le refus qui attend le prochain envoi, ou `null` : modèle distant, déjà
   *  en mémoire, ou qui tient dans la prudence choisie. */
  refusAvantEnvoi(): Promise<RefusDeChargement | null>;
  /** Décharge le modèle et rend la mémoire. */
  ejectChatModel(): Promise<ResidencyStatus>;
  cautionLevel(): Promise<CautionLevel>;
  /** Les réserves de mémoire de chaque niveau, sur cette machine. */
  cautionReserves(): Promise<CautionReserves>;
  decisionsEtat(): Promise<EtatDecisions>;
  /** Répondre à une demande d'autorisation d'une page (micro, caméra…). */
  repondrePermissionWeb(id: number, allow: boolean, remember: boolean): Promise<void>;
  /** Les autorisations de pages retenues. */
  permissionsWebRetenues(): Promise<PermissionWebRetenue[]>;
  /** Oublier une autorisation retenue, ou toutes sans argument. */
  permissionsWebOublier(origin?: string, kind?: string): Promise<void>;
  /** L'app Android de cette version : adresse et QR de téléchargement. */
  appTelephone(): Promise<{ url: string; qr_svg: string }>;
  /** Les journaux rassemblés (machine, fin de chaque journal), masqués. */
  journauxRassembler(): Promise<string>;
  journauxDossier(): Promise<string>;
  rapportsEtat(): Promise<{ disponible: boolean; actif: boolean }>;
  rapportsRegler(actif: boolean): Promise<{ disponible: boolean; actif: boolean }>;
  rapportsEnvoyer(message: string | null): Promise<void>;
  ouvrirChemin(chemin: string, action: "explorer" | "terminal" | "vscode"): Promise<void>;
  decisionsInstaller(): Promise<EtatDecisions>;
  /** Les limites d'un fournisseur précis, même s'il ne sert pas la conversation. */
  cloudUsageOf(providerId: string): Promise<CloudUsage | null>;
  /** Les tâches de fond autorisées chez un fournisseur. */
  tachesDistantes(providerId: string): Promise<TachesDistantes>;
  tachesDistantesEcrire(providerId: string, reglages: TachesDistantes): Promise<void>;
  setCautionLevel(level: CautionLevel): Promise<void>;
  getInferenceConfig(): Promise<InferenceConfig>;
  setInferenceConfig(config: InferenceConfig, consent?: boolean): Promise<void>;
  getProfilePreset(profile: InferenceProfile): Promise<InferenceConfig>;
  openModelsFolder(path?: string): Promise<void>;
  /** URL de deep link (`locaryn://…`) qui a ouvert l'app, si elle en a reçu une.
   *  Lue une fois au démarrage ; les liens suivants arrivent par événement. */
  pendingDeepLink(): Promise<string | null>;
}

// ============================================================================
// Real implementation — Tauri IPC to the embedded Rust core
// ============================================================================

const HF_TOKEN_KEY = "locaryn_hf_token_v1";

/** HuggingFace access token, for gated repos (e.g. kyutai/pocket-tts). */
export function getHfToken(): string {
  try {
    return (typeof localStorage !== "undefined" && localStorage.getItem(HF_TOKEN_KEY)) || "";
  } catch {
    return "";
  }
}

/** Persist (or clear, when empty) the HuggingFace access token. */
export function setHfToken(token: string): void {
  const t = token.trim();
  try {
    if (t) localStorage.setItem(HF_TOKEN_KEY, t);
    else localStorage.removeItem(HF_TOKEN_KEY);
  } catch {
    // localStorage unavailable — the token just won't persist.
  }
  partagerJetonHf(t);
}

/** Le serveur de cette machine (installations lancées depuis le téléphone)
 *  lit le jeton à côté de ses données : il ne voit pas celui de l'interface. */
export function partagerJetonHf(token: string = getHfToken()): void {
  invoke<void>("set_hf_token_machine", { token }).catch(() => {
    // Hors de l'application (aperçu web) : rien à partager.
  });
}

/** Une demande d'autorisation d'une page, posée par l'app (événement
 *  `web-permission-request`). */
export type DemandePermissionWeb = {
  id: number;
  kind: string;
  /** Vide quand c'est l'app elle-même (une extension) qui demande. */
  origin: string;
  webview: string;
};

export type PermissionWebRetenue = { origin: string; kind: string; allow: boolean };

const tauriCore: CoreApi = {
  health: () => invoke<Health>("core_health"),
  bootstrap: () => invoke<Bootstrap>("bootstrap"),
  listProjects: () => invoke<Project[]>("list_projects"),
  createProject: (path, name, trustLevel) =>
    invoke<Project>("create_project", { path, name, trustLevel }),
  updateProject: (id, name, trustLevel) =>
    invoke<Project>("update_project", { id, name: name ?? null, trustLevel: trustLevel ?? null }),
  archiveProject: (id) => invoke<void>("archive_project", { id }),
  freeChatProject: () => invoke<Project>("free_chat_project"),
  sessionWorkspace: (sessionId) => invoke<string>("session_workspace", { sessionId }),
  outilsAlleges: () => invoke<boolean>("outils_alleges"),
  commitContributeur: () => invoke<boolean>("commit_contributeur"),
  definirCommitContributeur: (actif: boolean) =>
    invoke<boolean>("definir_commit_contributeur", { actif }),
  definirOutilsAlleges: (actif) => invoke<boolean>("definir_outils_alleges", { actif }),
  browserShow: (session, cadre, url) =>
    invoke<BrowserState>("browser_show", { session, cadre, url: url ?? null }),
  browserHide: (session) => invoke("browser_hide", { session }),
  browserClose: (session) => invoke("browser_close", { session }),
  browserBounds: (session, cadre) => invoke("browser_bounds", { session, cadre }),
  browserNavigate: (session, url) => invoke("browser_navigate", { session, url }),
  browserHistory: (session, action) => invoke("browser_history", { session, action }),
  browserState: (session) => invoke<BrowserState>("browser_state", { session }),
  workspaceRecent: (sessionId, depuisMs) =>
    invoke<WorkspaceEntry[]>("workspace_recent", { sessionId, depuisMs }),
  workspaceList: (sessionId, dossier) =>
    invoke<WorkspaceEntry[]>("workspace_list", { sessionId, dossier }),
  workspaceRead: (sessionId, chemin) =>
    invoke<WorkspaceFile>("workspace_read", { sessionId, chemin }),
  apercuPage: (sessionId, chemin) => invoke<string>("apercu_page", { sessionId, chemin }),
  apercuExtrait: (contenu, svg) => invoke<string>("apercu_extrait", { contenu, svg }),
  workspaceOpenWith: (sessionId, chemin, action) =>
    invoke<void>("workspace_open_with", { sessionId, chemin, action }),
  workspaceChanges: (sessionId) => invoke<WorkspaceChanges>("workspace_changes", { sessionId }),
  workspaceDiff: (sessionId, chemin) => invoke<string>("workspace_diff", { sessionId, chemin }),
  workspaceCommits: (sessionId) => invoke<WorkspaceCommit[]>("workspace_commits", { sessionId }),
  suggestFollowups: (answer, question) =>
    invoke<string[]>("suggest_followups", { answer, question }),
  rewindLastMessage: (sessionId) => invoke<string | null>("rewind_last_message", { sessionId }),
  equipeConsigne: (demande) => invoke<string>("equipe_consigne", { demande }),
  goalConsigne: (goal) => invoke<string>("goal_consigne", { goal }),
  goalRelance: (reste) => invoke<string>("goal_relance", { reste }),
  judgeGoal: (goal, answer) =>
    invoke<{ atteint: boolean; reste: string }>("judge_goal", { goal, answer }),
  extractDocument: (nom, donnees) =>
    invoke<{ texte: string; tronque: boolean }>("extract_document", { nom, donnees }),
  planTask: (request, force) => invoke<TaskPlan>("plan_task", { request, force: force ?? null }),
  appendChatMessage: (sessionId, role, content) =>
    invoke<void>("append_chat_message", { sessionId, role, content }),
  appendAssistantMessage: (sessionId, content) =>
    invoke<void>("append_assistant_message", { sessionId, content }),
  getModelPreferences: () => invoke<ModelPreferences>("get_model_preferences"),
  setModelPreferences: (preferences) => invoke<void>("set_model_preferences", { preferences }),
  listSessions: (projectId) => invoke<Session[]>("list_sessions", { projectId }),
  createSession: (projectId, title, coreId) =>
    invoke<Session>("create_session", { projectId, title: title ?? null, coreId: coreId ?? null }),
  generateSessionTitle: (sessionId, firstPrompt, explicit) =>
    invoke<string>("generate_session_title", {
      sessionId,
      firstPrompt,
      explicit: explicit ?? null,
    }),
  deleteSession: (sessionId) => invoke<void>("delete_session", { id: sessionId }),
  archiveSession: (sessionId, archived) =>
    invoke<void>("archive_session", { id: sessionId, archived }),
  archivedSessions: (projectId) => invoke<Session[]>("archived_sessions", { projectId }),
  runComposerTool: (tool, text) => invoke<string>("run_composer_tool", { tool, text }),
  moveSession: (sessionId, projectId) => invoke<void>("move_session", { id: sessionId, projectId }),
  suggestProject: (sessionId) => invoke("suggest_project", { sessionId }),
  mergeSessions: (sessionId, sourceId) => invoke<void>("merge_sessions", { sessionId, sourceId }),
  renameSession: (sessionId, title) => invoke<void>("rename_session", { id: sessionId, title }),
  createEphemeralSession: (projectId) => invoke<Session>("create_ephemeral_session", { projectId }),
  listFigures: () => invoke<Figure[]>("list_figures"),
  saveFigure: (f) =>
    invoke<Figure>("save_figure", {
      name: f.name,
      description: f.description,
      instructions: f.instructions,
      model: f.model,
      opening: f.opening,
      usesMemory: f.usesMemory,
      tools: f.tools
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean),
    }),
  deleteFigure: (id) => invoke<void>("delete_figure", { id }),
  attachFigure: (sessionId, figureId) => invoke<void>("attach_figure", { sessionId, figureId }),
  figureSessions: (figureId) => invoke<Session[]>("figure_sessions", { figureId }),
  listMessages: (sessionId) => invoke<Message[]>("list_messages", { sessionId }),

  sendMessage(sessionId, content, onEvent, images, responseFormat, reasoning, documents) {
    const chan = new Channel<StreamEvent>();
    chan.onmessage = onEvent;
    return invoke("send_message", {
      sessionId,
      content,
      images: images ?? null,
      documents: documents ?? null,
      responseFormat: responseFormat ?? null,
      reasoning: reasoning ?? null,
      onEvent: chan,
    });
  },

  modelAbilities: () => invoke<ModelAbilities>("model_abilities"),
  pairingState: () => invoke<PairingState>("pairing_state"),
  rejectPairing: () => invoke<boolean>("reject_pairing"),
  commandeOuverte: (conversation, session) =>
    invoke<EtatCommandeOuverte | null>("commande_ouverte", { conversation, session }),
  repondreCommande: (conversation, session, reponse) =>
    invoke<void>("repondre_commande", {
      conversation,
      session,
      text: reponse.text ?? null,
      keys: reponse.keys ?? [],
    }),
  arreterCommande: (conversation, session) =>
    invoke<void>("arreter_commande", { conversation, session }),
  pendingAttention: () => invoke<AttentionItem[]>("pending_attention"),
  answerAttention: (id, answer) => invoke<boolean>("answer_attention", { id, answer }),
  dismissAttention: (id) => invoke<boolean>("dismiss_attention", { id }),
  contextAvailability: () => invoke<ContextAvailability>("context_availability"),
  listContext: (projectId) => invoke<ContextEntry[]>("list_context", { projectId }),
  rememberContext: (args) => invoke<ContextEntry>("remember_context", { args }),
  setContextScope: (id, scope) =>
    invoke<ContextEntry>("set_context_scope", { args: { id, scope } }),
  removeContextDetail: (id, detail) =>
    invoke<ContextEntry>("remove_context_detail", { id, detail }),
  forgetContext: (id) => invoke<void>("forget_context", { id }),
  getUpdatePrefs: () => invoke<UpdatePrefs>("get_update_prefs"),
  setUpdatePrefs: (prefs) => invoke<void>("set_update_prefs", { prefs }),
  chercherMajBeta: () => invoke<MajBeta | null>("chercher_maj_beta"),
  installerMajBeta: (onEvent) => {
    const progression = new Channel<ProgressionMaj>();
    progression.onmessage = onEvent;
    return invoke<void>("installer_maj_beta", { progression });
  },
  appAuRepos: () => invoke<boolean>("app_au_repos"),
  preparerRedemarrageSilencieux: () => invoke<void>("preparer_redemarrage_silencieux"),
  notificationPrefs: () => invoke<NotificationPrefs>("get_notification_prefs"),
  setNotificationPrefs: (prefs) => invoke<void>("set_notification_prefs", { prefs }),
  windowPreferences: () => invoke<WindowPreferences>("get_window_preferences"),
  setWindowPreferences: (preferences) => invoke<void>("set_window_preferences", { preferences }),
  setTaskbarProgress: (status, progress) =>
    invoke<void>("set_taskbar_progress", { state: { status, progress: progress ?? null } }),

  stopGeneration(sessionId) {
    return invoke<void>("stop_generation", { sessionId });
  },
  stopSubagent: (sessionId, agentId) => invoke<boolean>("stop_subagent", { sessionId, agentId }),

  chatMailDeposit: (sessionId, id, text) =>
    invoke<void>("chat_mail_deposit", { sessionId, id, text }),
  chatMailWithdraw: (sessionId, id) => invoke<boolean>("chat_mail_withdraw", { sessionId, id }),

  runTerminal(command, cwd, onOutput, id) {
    const chan = new Channel<TerminalEvent>();
    chan.onmessage = onOutput;
    return invoke("run_terminal", { command, cwd, id: id ?? null, onOutput: chan });
  },
  runTerminalStop: (id) => invoke<boolean>("run_terminal_stop", { id }),
  runSnippetCommand: (lang, code, wsl) =>
    invoke<string>("run_snippet_command", { lang, code, wsl: wsl ?? null }),
  ptyOpen(cwd, rows, cols, onEvent) {
    const chan = new Channel<PtyEvent>();
    chan.onmessage = onEvent;
    return invoke<string>("pty_open", { cwd, rows, cols, onEvent: chan });
  },
  ptyWrite: (id, data) => invoke<void>("pty_write", { id, data }),
  ptyResize: (id, rows, cols) => invoke<void>("pty_resize", { id, rows, cols }),
  ptyClose: (id) => invoke<void>("pty_close", { id }),
  runSnippet(lang, code, cwd, onOutput, wsl) {
    const chan = new Channel<TerminalEvent>();
    chan.onmessage = onOutput;
    return invoke("run_snippet", { lang, code, cwd, wsl: wsl ?? null, onOutput: chan });
  },
  wslDistributions: () =>
    invoke<{ nom: string; defaut: boolean; etat: string }[]>("wsl_distributions"),

  listProviders: () => invoke<Provider[]>("list_providers"),
  setActiveProvider: (id) => invoke<Provider>("set_active_provider", { id }),
  configureProvider: async (endpoint, model) => {
    const provider = await invoke<Provider>("configure_provider", { endpoint, model });
    annoncerModeleActif();
    return provider;
  },

  // ── AirLLM (low-VRAM inference engine) ────────────────────────────────
  airllmStatus: () =>
    invoke<{
      python: boolean;
      pythonPath?: string | null;
      torch: boolean;
      airllmInstalled: boolean;
      installed: { repo: string; installedAt: string }[];
    }>("airllm_status"),
  airllmSetup: (onLine) => {
    const chan = new Channel<
      { type: "line"; text: string } | { type: "done" } | { type: "error"; text: string }
    >();
    if (onLine)
      chan.onmessage = (m) => {
        if (m.type === "line") onLine(m.text);
      };
    return invoke<void>("airllm_setup", { onEvent: chan });
  },
  airllmInstall: (repo, onLine) => {
    const chan = new Channel<
      { type: "line"; text: string } | { type: "done" } | { type: "error"; text: string }
    >();
    if (onLine)
      chan.onmessage = (m) => {
        if (m.type === "line") onLine(m.text);
      };
    return invoke<{ repo: string; installedAt: string }>("airllm_install", {
      repo,
      onEvent: chan,
    });
  },
  airllmInstalled: () => invoke<{ repo: string; installedAt: string }[]>("airllm_installed"),
  configureAirllmProvider: (repo) => invoke<Provider>("configure_airllm_provider", { repo }),
  listModels: (endpoint) => invoke<string[]>("list_models", { endpoint }),
  listIncompatibleModels: () => invoke<string[]>("list_incompatible_models"),
  listNonChatModels: () => invoke<StoredWeight[]>("list_non_chat_models"),
  modelSizes: () => invoke<Record<string, number>>("model_sizes", { endpoint: "" }),
  appInfo: () => invoke<AppInfo>("app_info"),
  getLocalProfile: () => invoke<LocalProfile>("get_local_profile"),
  setLocalProfile: (displayName) => invoke<LocalProfile>("set_local_profile", { displayName }),
  setLocalAvatar: (sourcePath) => invoke<LocalProfile>("set_local_avatar", { sourcePath }),
  clearLocalAvatar: () => invoke<LocalProfile>("clear_local_avatar"),

  serverStatus: () => invoke<ServerStatus>("server_status"),
  setServerMode: (enabled, port) =>
    invoke<ServerStatus>("set_server_mode", { args: { enabled, port: port ?? null } }),
  listServerUsers: () => invoke<ServerUserSummary[]>("list_server_users"),
  userLoginQr: (userId, mode, url) =>
    invoke<UserLoginQr>("user_login_qr", { userId, mode: mode ?? null, url: url ?? null }),
  watchLiveSession: (sessionId, onEvent) => {
    const chan = new Channel<StreamEvent>();
    chan.onmessage = onEvent;
    return invoke<boolean>("watch_live_session", { sessionId, onEvent: chan });
  },
  localRepliesRunning: () => invoke<string[]>("reponses_locales_en_cours"),
  followLocalReply: (sessionId, onEvent) => {
    const chan = new Channel<StreamEvent>();
    chan.onmessage = onEvent;
    return invoke<boolean>("suivre_reponse_locale", { sessionId, onEvent: chan });
  },
  createServerUser: (username, password, isAdmin = true) =>
    invoke<ServerStatus>("create_server_user", {
      args: { username, password, isAdmin },
    }),
  deleteServerUser: (userId) => invoke<ServerStatus>("delete_server_user", { userId }),
  machineAccount: () => invoke<MachineAccount | null>("machine_account"),
  setMachineAccount: (userId) => invoke<MachineAccount | null>("set_machine_account", { userId }),
  machineAccountPassword: (current, nouveau) =>
    invoke<void>("machine_account_password", { current, nouveau }),
  machineAccountDevices: () => invoke<AccountDevicesReport>("machine_account_devices"),
  machineAccountRevoke: (tokenId) => invoke<void>("machine_account_revoke", { tokenId }),
  installGeolocation: () => invoke<void>("install_geolocation"),
  providerApiStatus: () => invoke<ProviderApiStatus>("provider_api_status"),
  soutienEtat: () => invoke<EtatSoutien>("soutien_etat"),
  soutienRepondre: (choix) =>
    invoke<{ etoiles: number; echecs: number; en_cours?: boolean }>("soutien_repondre", { choix }),
  setProviderApi: (enabled) => invoke<ProviderApiStatus>("set_provider_api", { enabled }),
  gitReglages: () => invoke<ReglagesGit>("git_reglages"),
  secretsLister: () => invoke<SecretInfo[]>("secrets_lister"),
  secretDefinir: (nom, libelle, valeur) => invoke<void>("secret_definir", { nom, libelle, valeur }),
  secretEffacer: (nom) => invoke<void>("secret_effacer", { nom }),
  setGitReglages: (r) => invoke<void>("set_git_reglages", { reglages: r }),
  listApiKeys: () => invoke<ApiKeyInfo[]>("list_api_keys"),
  createApiKey: (label, expiresInDays) =>
    invoke<ApiKeyCreated>("create_api_key", { label, expiresInDays }),
  revokeApiKey: (id) => invoke<void>("revoke_api_key", { id }),
  provisioning: () => invoke<Provisioning | null>("provisioning"),

  signIn: async (serverUrl, username, password) => {
    const essai = (empreinte: string | null) =>
      invoke<ServerSession>("sign_in", { serverUrl, username, password, empreinte });
    try {
      return await essai(null);
    } catch (e) {
      // Premier contact avec un serveur saisi à la main : comparer son
      // empreinte avant que le mot de passe parte.
      const empreinte = empreinteDemandee(e);
      if (!empreinte) throw e;
      if (!(await demanderConfirmation(empreinte))) {
        throw new Error("Connexion annulée : l'empreinte n'a pas été confirmée.");
      }
      return essai(empreinte);
    }
  },
  announcePairing: (serverUrl, deviceLabel) =>
    invoke<boolean>("announce_pairing", { serverUrl, deviceLabel }),
  confirmPairing: (serverUrl, pairingCode, deviceLabel) =>
    invoke<ServerSession>("confirm_pairing", { serverUrl, pairingCode, deviceLabel }),
  currentSession: () => invoke<ServerSession | null>("current_session"),
  signOut: () => invoke<void>("sign_out"),

  clientCertificateStatus: () => invoke<CertificateStatus>("client_certificate_status"),
  installClientCertificate: (source, authority) =>
    invoke<CertificateStatus>("install_client_certificate", {
      source,
      authority: authority ?? null,
    }),
  installClientCertificateFromUrl: (certUrl, caUrl, auth) =>
    invoke<CertificateStatus>("install_client_certificate_from_url", {
      certUrl,
      caUrl: caUrl ?? null,
      auth: auth ?? null,
    }),
  removeClientCertificate: () => invoke<CertificateStatus>("remove_client_certificate"),
  listServers: () => invoke<ServerEntry[]>("list_servers"),
  forgetServer: (serverUrl, username) => invoke<void>("forget_server", { serverUrl, username }),
  getSavedPassword: (serverUrl, username) =>
    invoke<string | null>("get_saved_password", { serverUrl, username }),
  setSavedPassword: (serverUrl, username, password) =>
    invoke<void>("set_saved_password", { serverUrl, username, password }),

  storageInfo: () => invoke<StorageInfo>("storage_info"),
  espaceDisqueModeles: () => invoke<DriveInfo | null>("espace_disque_modeles"),
  setStorageRoot: (newRoot, moveData) =>
    invoke<StorageInfo>("set_storage_root", { args: { new_root: newRoot, move_data: moveData } }),
  cleanTemp: () => invoke<number>("clean_temp"),
  donneesLocaryn: () => invoke<DonneesLocaryn[]>("donnees_locaryn"),
  remettreAZero: (categories) => invoke<void>("remettre_a_zero", { categories }),

  listConnectorTypes: () => invoke<ConnectorType[]>("list_connector_types"),

  listModelMetrics: () => invoke<ModelMetric[]>("list_model_metrics"),
  listMemory: () => invoke<MemoryEntry[]>("list_memory"),
  remember: (group, title, detail) => invoke<MemoryEntry>("remember", { group, title, detail }),
  setMemorySummary: (id, summary) => invoke<MemoryEntry>("set_memory_summary", { id, summary }),
  renameMemoryEntry: (id, title) => invoke<MemoryEntry>("rename_memory_entry", { id, title }),
  setMemoryGroup: (id, group) => invoke<MemoryEntry>("set_memory_group", { id, group }),
  removeMemoryDetail: (id, detail) => invoke<MemoryEntry>("remove_memory_detail", { id, detail }),
  forgetMemory: (id) => invoke<void>("forget_memory", { id }),
  forgetAllMemory: () => invoke<number>("forget_all_memory"),
  runMemoryCommand: (instruction) =>
    invoke<MemoryCommandResult>("run_memory_command", { instruction }),
  forceMemorySort: (choix) =>
    invoke<void>("force_memory_sort", {
      provider: choix?.provider ?? null,
      model: choix?.model ?? null,
    }),
  memorySortReady: () => invoke<boolean>("memory_sort_ready"),
  memorySortStatus: () => invoke<MemorySortStatus>("memory_sort_status"),
  welcomeSuggestions: () => invoke<WelcomeSuggestions>("get_welcome_suggestions"),
  listExtensions: () => invoke<InstalledExtension[]>("list_extensions"),
  listCapabilities: () => invoke<Capability[]>("list_capabilities"),
  coreStatus: (id) => invoke<CoreStatus>("core_status", { id }),
  coreStart: (id) => invoke<CoreStatus>("core_start", { id }),
  coreStop: (id) => invoke<CoreStatus>("core_stop", { id }),
  coreSkills: (id) => invoke<CoreSkillEntry[]>("core_skills", { id }),
  coreInstallSkill: (id, slug) => invoke<string>("core_install_skill", { id, slug }),
  installExtension: (source, scope) =>
    invoke<InstalledExtension>("install_extension", { source, scope }),
  setExtensionEnabled: (id, enabled) =>
    invoke<InstalledExtension[]>("set_extension_enabled", { id, enabled }),
  setExtensionPermissions: (id, granted) =>
    invoke<InstalledExtension[]>("set_extension_permissions", { id, granted }),
  updateExtension: (id) => invoke<InstalledExtension>("update_extension", { id }),
  updateExtensionSource: (id, source) =>
    invoke<InstalledExtension>("update_extension_source", { id, source }),
  checkExtensionUpdates: () => invoke<ExtensionUpdateCheck[]>("check_extension_updates"),
  reloadExtensions: () => invoke<InstalledExtension[]>("reload_extensions"),
  previewExtensionSource: (source) =>
    invoke<ExtensionSourcePreview>("preview_extension_source", { source }),
  removeExtension: (id) => invoke<InstalledExtension[]>("remove_extension", { id }),
  getExtensionConfig: (id) => invoke<ExtensionConfig>("get_extension_config", { id }),
  setExtensionConfig: (id, values) =>
    invoke<ExtensionConfig>("set_extension_config", { id, values }),
  getExtensionMcpServers: (id) => invoke<ExtensionMcpServer[]>("get_extension_mcp_servers", { id }),
  setExtensionMcpServers: (id, servers) =>
    invoke<ExtensionMcpServer[]>("set_extension_mcp_servers", { id, servers }),
  listExtensionCommands: () => invoke<ExtensionCommand[]>("list_extension_commands"),
  resolveExtensionCommand: (name, args) =>
    invoke<string>("resolve_extension_command", { name, args }),
  readExtensionAsset: (extensionId, assetPath) =>
    invoke<string>("read_extension_asset", { extensionId, assetPath }),
  refreshExtensionAsset: (extensionId, assetPath) =>
    invoke<string>("refresh_extension_asset", { extensionId, assetPath }),
  browseExtensionCatalog: (opts) =>
    invoke<CatalogSnapshot>("browse_extension_catalog", {
      query: opts?.query ?? null,
      ecosystem: opts?.ecosystem ?? null,
      limit: opts?.limit ?? null,
    }),
  refreshExtensionCatalog: () => invoke<CatalogSnapshot>("refresh_extension_catalog"),
  listCatalogSources: () => invoke<CatalogSource[]>("list_catalog_sources"),
  addCatalogSource: (spec) => invoke<CatalogSource[]>("add_catalog_source", { spec }),
  setCatalogSourceEnabled: (id, enabled) =>
    invoke<CatalogSource[]>("set_catalog_source_enabled", { id, enabled }),
  removeCatalogSource: (id) => invoke<CatalogSource[]>("remove_catalog_source", { id }),

  travelStatus: () => invoke<TravelStatus>("travel_status"),
  travelRelays: () => invoke<RelayChoice[]>("travel_relays"),
  setTravelMode: (provider) => invoke<TravelStatus>("set_travel_mode", { args: { provider } }),
  travelRelaySignIn: (provider, token) =>
    invoke<void>("travel_relay_sign_in", { args: { provider, token: token ?? null } }),
  pairingCode: (mode, url) => invoke<PairingCode>("pairing_code", { mode, url }),
  systemPrompt: () => invoke<SystemPrompt>("consigne_systeme"),
  setSystemPrompt: (texte) => invoke<SystemPrompt>("definir_consigne_systeme", { texte }),
  sessionTrust: (sessionId) => invoke<SessionTrust>("session_trust", { sessionId }),
  setSessionTrust: (sessionId, trust) =>
    invoke<TrustLevel>("set_session_trust", { sessionId, trust }),
  defaultTrust: () => invoke<TrustLevel>("permission_defaut"),
  setDefaultTrust: (trust) => invoke<TrustLevel>("definir_permission_defaut", { trust }),
  listDebridedModels: () => invoke<string[]>("modeles_debrides"),
  toggleModelDebridage: (tag: string, active: boolean) =>
    invoke<string[]>("basculer_debridage_modele", { tag, actif: active }),
  microModel: () => invoke<MicroModel>("micro_model"),
  setMicroModel: (model) => invoke<MicroModel>("set_micro_model", { model }),

  appReady: () => invoke<void>("app_ready"),
  listMcpServers: () => invoke<McpServerInfo[]>("list_mcp_servers"),
  listSkills: () => invoke<SkillInfo[]>("list_skills"),
  listMcpTools: (name) => invoke<McpToolInfo[]>("list_mcp_tools", { name }),
  setMcpDisabledTools: (name, disabled) =>
    invoke<void>("set_mcp_disabled_tools", { name, disabled }),
  addMcpServer: (args) =>
    invoke<McpServerInfo[]>("add_mcp_server", {
      args: {
        name: args.name,
        transport: args.transport,
        target: args.target,
        env: args.env ?? {},
        autoStart: args.autoStart ?? false,
      },
    }),
  previewMcpJson: (text, name) =>
    invoke<McpJsonPreview[]>("preview_mcp_json", { text, name: name?.trim() || null }),
  importMcpJson: (text, name, start) =>
    invoke<ImportMcpResult>("import_mcp_json", { text, name: name?.trim() || null, start }),
  removeMcpServer: (name) => invoke<McpServerInfo[]>("remove_mcp_server", { name }),
  startMcpServer: (name) => invoke<string[]>("start_mcp_server", { name }),
  stopMcpServer: (name) => invoke<void>("stop_mcp_server", { name }),
  invokeExtensionTool: (tool, args) => invoke<string>("invoke_extension_tool", { tool, args }),
  invokeServerTool: (tool, args) => invoke<string>("invoke_server_tool", { tool, args }),
  connectionInfo: () => invoke<ConnectionInfo>("connection_info"),
  installExtensionOnDevice: (source) =>
    invoke<InstalledExtension>("install_extension_on_device", { source }),
  saveAudioAs: (sourcePath, destinationPath) =>
    invoke<void>("save_audio_as", { sourcePath, destinationPath }),
  saveImageAs: (sourcePath, destinationPath) =>
    invoke<void>("save_image_as", { sourcePath, destinationPath }),
  approveToolCall: (decision) => invoke("approve_tool_call", { payload: decision }),

  updateProviderModelParams: (params) => invoke("update_provider_model_params", { params }),
  contextStatus: () => invoke<ContextStatus>("context_status"),
  modelRecommendation: () => invoke<ModelRecommendation | null>("model_recommendation"),
  compressChatContext: (sessionId) => invoke<number>("compress_chat_context", { sessionId }),
  inspectHuggingFaceRepo: (source, hfToken) =>
    invoke<HfRepoInspection>("inspect_huggingface_repo", {
      source,
      hfToken: hfToken || null,
    }),
  pullModel: (endpoint, model, onProgress, heretic, consent, selection, downloads) => {
    const chan = new Channel<{
      status: string;
      completed: number;
      total: number;
      percentage: number;
    }>();
    if (onProgress) {
      chan.onmessage = (ev) => {
        onProgress(Math.round(ev.percentage), ev.status);
      };
    }
    // Gated HuggingFace repos (kyutai/pocket-tts, Qwen3-TTS, …) answer 401
    // without an access token; the Rust side sends it only to huggingface.co.
    const hfToken = getHfToken();
    return invoke("pull_model", {
      endpoint,
      model,
      heretic: heretic ?? null,
      consent: consent ?? null,
      hfToken: hfToken || null,
      selection: selection ?? null,
      companions: downloads ?? null,
      onEvent: chan,
    });
  },
  cancelPullModel: (model) => invoke("cancel_pull_model", { model: model ?? null }),
  deleteModel: async (endpoint, model) => {
    await invoke("delete_model_cmd", { endpoint, model });
    annoncerModeleActif();
  },
  runtimeCapabilities: () => invoke<RuntimeCapabilities>("runtime_capabilities"),
  listLoraAdapters: () => invoke<LoraAdapter[]>("list_lora_adapters"),
  setLoraAdapters: (scales) => invoke<void>("set_lora_adapters", { scales }),
  ragIndexText: (projectId, source, text) =>
    invoke<RagStatus>("rag_index_text", { projectId, source, text }),
  ragStatus: (projectId) => invoke<RagStatus>("rag_status", { projectId }),
  ragClear: (projectId) => invoke<void>("rag_clear", { projectId }),
  ragSearch: (projectId, query, k) =>
    invoke<RagHit[]>("rag_search", { projectId, query, k: k ?? null }),
  listInferenceEngines: () => invoke<InferenceEngineInfo[]>("list_inference_engines"),
  startInferenceEngine: (engine, model) =>
    invoke<InferenceEngineInfo>("start_inference_engine", { engine, model: model ?? null }),
  stopInferenceEngine: (engine) => invoke<void>("stop_inference_engine", { engine }),
  inferenceEngineLog: (engine, lines) =>
    invoke<string>("inference_engine_log", { engine, lines: lines ?? null }),
  verifierIdentite: (raison) => invoke<Verification>("verifier_identite", { raison }),
  coffreGarder: (valeur, nature) => invoke<CoffreEntree>("coffre_garder", { valeur, nature }),
  coffreListe: () => invoke<CoffreEntree[]>("coffre_liste"),
  coffreReveler: (id) => invoke<string | null>("coffre_reveler", { id }),
  coffreOublier: (id) => invoke<void>("coffre_oublier", { id }),
  mlxEtat: () => invoke<MlxEtat>("mlx_etat"),
  mlxInstaller: (onEtape) => {
    const chan = new Channel<string>();
    chan.onmessage = (t) => onEtape?.(t);
    return invoke<void>("mlx_installer", { onEtape: chan });
  },
  llamaRuntimeStatus: () => invoke<LlamaRuntimeStatus>("llama_runtime_status"),
  setupLlamaRuntime: (variant, onProgress) => {
    const chan = new Channel<{
      status: string;
      completed: number;
      total: number;
      percentage: number;
    }>();
    if (onProgress) {
      chan.onmessage = (ev) => onProgress(Math.round(ev.percentage), ev.status);
    }
    return invoke<LlamaRuntimeStatus>("setup_llama_runtime", {
      variant: variant ?? null,
      onEvent: chan,
    });
  },
  checkHardware: () => invoke("check_hardware"),

  modelResidency: () => invoke<ResidencyStatus>("model_residency"),
  ejectDelay: () => invoke<number>("delai_ejection"),
  setEjectDelay: (secs) => invoke<number>("definir_delai_ejection", { secs }),
  signalerActivite: () => invoke<void>("signaler_activite"),
  checkModelFit: (model) => invoke<ModelFit>("check_model_fit", { model }),
  cloudProviders: () => invoke<CloudProvider[]>("cloud_providers"),
  serveursModeles: () => invoke<ServeurModeles[]>("serveurs_modeles"),
  serveurModelesAjouter: (adresse, identifiant, motDePasse, empreinte) =>
    invoke<ServeurModeles>("serveur_modeles_ajouter", {
      adresse,
      identifiant,
      motDePasse,
      empreinte: empreinte ?? null,
    }),
  serveurModelesRetirer: (id) => invoke<void>("serveur_modeles_retirer", { id }),
  cloudProviderSetKey: (provider, key) => invoke<void>("cloud_provider_set_key", { provider, key }),
  cloudProviderClearKey: (provider) => invoke<void>("cloud_provider_clear_key", { provider }),
  rememberSessionModel: (sessionId) => invoke<void>("remember_session_model", { sessionId }),
  applySessionModel: (sessionId) => invoke<boolean>("apply_session_model", { sessionId }),
  cloudProviderDeleteModel: (provider, model) =>
    invoke<void>("cloud_provider_delete_model", { provider, model }),
  cloudProviderModels: (provider, refresh, includeHidden) =>
    invoke<CloudModel[]>("cloud_provider_models", { provider, refresh, includeHidden }),
  cloudProviderSelect: (provider, model) =>
    invoke<void>("cloud_provider_select", { provider, model }),
  cloudProviderDiagnostic: (provider) =>
    invoke<DiagnosticPasserelle | null>("cloud_provider_diagnostic", { provider }),
  cloudProviderRepair: (provider) =>
    invoke<CloudProviderStatus>("cloud_provider_repair", { provider }),
  cloudProviderStatus: (provider) =>
    invoke<CloudProviderStatus>("cloud_provider_status", { provider }),
  cloudProviderAccount: (provider, action, code) =>
    invoke<Record<string, unknown>>("cloud_provider_account", {
      provider,
      action,
      code: code ?? null,
    }),
  cloudProviderStart: (provider) =>
    invoke<CloudProviderStatus>("cloud_provider_start", { provider }),
  cloudProviderInstall: (provider) => invoke<string>("cloud_provider_install", { provider }),
  cloudProviderOpenDashboard: (provider) =>
    invoke<string>("cloud_provider_open_dashboard", { provider }),
  cloudProviderStop: (provider) => invoke<CloudProviderStatus>("cloud_provider_stop", { provider }),
  cloudProviderDashboardPassword: (provider) =>
    invoke<string | null>("cloud_provider_dashboard_password", { provider }),
  llmfitHardware: () => invoke<LlmfitHardware>("llmfit_hardware"),
  llmfitCatalog: (entries, contexteCharge) =>
    invoke<ModelFit[]>("llmfit_catalog", { entries, contexteCharge: contexteCharge ?? null }),
  loadChatModel: (model, force) =>
    invoke<ResidencyStatus>("load_chat_model", { model, force: force ?? null }),
  refusAvantEnvoi: () => invoke<RefusDeChargement | null>("refus_avant_envoi"),
  ejectChatModel: () => invoke<ResidencyStatus>("eject_chat_model"),
  cautionLevel: () => invoke<CautionLevel>("caution_level"),
  cautionReserves: () => invoke<CautionReserves>("caution_reserves"),
  decisionsEtat: () => invoke<EtatDecisions>("laya_etat"),
  repondrePermissionWeb: (id, allow, remember) =>
    invoke<void>("repondre_permission_web", { id, allow, remember }),
  permissionsWebRetenues: () => invoke<PermissionWebRetenue[]>("permissions_web_retenues"),
  appTelephone: () => invoke<{ url: string; qr_svg: string }>("app_telephone"),
  permissionsWebOublier: (origin, kind) =>
    invoke<void>("permissions_web_oublier", { origin: origin ?? null, kind: kind ?? null }),
  journauxRassembler: () => invoke<string>("journaux_rassembler"),
  journauxDossier: () => invoke<string>("journaux_dossier"),
  rapportsEtat: () => invoke<{ disponible: boolean; actif: boolean }>("rapports_etat"),
  rapportsRegler: (actif) =>
    invoke<{ disponible: boolean; actif: boolean }>("rapports_regler", { actif }),
  rapportsEnvoyer: (message) => invoke<void>("rapports_envoyer", { message }),
  ouvrirChemin: (chemin, action) => invoke<void>("open_path_with", { chemin, action }),
  decisionsInstaller: () => invoke<EtatDecisions>("laya_installer"),
  cloudUsageOf: (providerId) => invoke<CloudUsage | null>("cloud_usage_of", { providerId }),
  tachesDistantes: (providerId) => invoke<TachesDistantes>("taches_distantes", { providerId }),
  tachesDistantesEcrire: (providerId, reglages) =>
    invoke<void>("taches_distantes_ecrire", { providerId, reglages }),
  setCautionLevel: (level) => invoke<void>("set_caution_level", { level }),

  getInferenceConfig: () => invoke<InferenceConfig>("get_inference_config"),
  setInferenceConfig: (config, consent) =>
    invoke("set_inference_config", { config, consent: consent ?? null }),
  getProfilePreset: (profile) => invoke<InferenceConfig>("get_profile_preset", { profile }),
  openModelsFolder: (path) => invoke("open_models_folder", { path: path ?? null }),
  // Le plugin deep-link expose `get_current` : la première URL qui a ouvert
  // l'app, ou null. Rendu en tableau de chaînes côté serde.
  pendingDeepLink: async () => {
    try {
      const urls = await invoke<string[] | null>("plugin:deep-link|get_current");
      return urls?.[0] ?? null;
    } catch {
      return null;
    }
  },
};

// ============================================================================
// Demo implementation — canned data for browser-based UI development
// ============================================================================

let demoOutilsAlleges = false;
let demoModelPreferences: ModelPreferences = { tts_model: null, image_model: null };
let demoLocalProfile: LocalProfile = { display_name: "", avatar_path: null };

const now = Date.now();
const iso = (msAgo: number) => new Date(now - msAgo).toISOString();
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const demoProject: Project = {
  id: "demo-project",
  path: "D:/Documents/Syncho",
  name: "syncho",
  trust_level: "trusted",
  created_at: iso(86_400_000 * 6),
  updated_at: iso(3_600_000),
  deleted_at: null,
};

const demoProject2: Project = {
  ...demoProject,
  id: "demo-project-2",
  path: "D:/Dev/orbital",
  name: "orbital",
  trust_level: "untrusted",
  updated_at: iso(86_400_000 * 2),
};

const demoSessions: Session[] = [
  {
    id: "demo-session-1",
    project_id: "demo-project",
    title: "Wire the preview panel",
    provider_id: null,
    model: "qwen2.5:3b",
    created_at: iso(7_200_000),
    last_message_at: iso(300_000),
    closed_at: null,
  },
  {
    id: "demo-session-2",
    project_id: "demo-project",
    title: null,
    provider_id: null,
    model: null,
    created_at: iso(86_400_000 * 2),
    last_message_at: iso(86_400_000 * 2),
    closed_at: null,
  },
];

const demoMessages: Message[] = [
  {
    id: "m1",
    session_id: "demo-session-1",
    role: "user",
    content: "Read the file README.md and tell me what this project is.",
    tool_calls: null,
    tool_call_id: null,
    tokens_in: 0,
    tokens_out: 0,
    parent_id: null,
    created_at: iso(400_000),
  },
  {
    id: "m2",
    session_id: "demo-session-1",
    role: "assistant",
    content:
      "**Locaryn** is an open-core agentic coding platform:\n\n- Native desktop (Tauri v2 + React) and a CLI sharing one Rust core\n- Local daemon with SQLite persistence\n- Provider supervisor for local runtimes (`ollama`, `llama.cpp`, …)\n\n```rust\nlet agent = OllamaAgent::with_defaults(None, None);\nlet stream = agent.run(input).await?;\n```\n\nSee `docs/architecture/10-roadmap.md` for the current milestone.",
    tool_calls: null,
    tool_call_id: null,
    tokens_in: 2007,
    tokens_out: 103,
    parent_id: null,
    created_at: iso(300_000),
  },
];

const demoHealth: Health = {
  status: "ok",
  version: "0.1.0-demo",
  mode: "local",
  active_provider: {
    kind: "local",
    engine: "ollama",
    endpoint: "http://127.0.0.1:8080",
    model: "qwen2.5:3b",
  },
};

/** Démo de `/objectif` : nombre de tours jugés. */
const demoTours = { current: 0 };
const demoStreaming = { current: false };
let demoProviders: Provider[] = [
  {
    id: "demo-ollama",
    kind: "local",
    engine: "ollama",
    endpoint: "http://127.0.0.1:8080",
    model: "qwen2.5:3b",
    is_active: true,
    status: "healthy",
    config: null,
    created_at: iso(86_400_000 * 6),
    updated_at: iso(3_600_000),
  },
];

// `llama3.1:70b` est là exprès : sans un modèle que la machine simulée ne peut
// pas tenir, le refus du garde-fou mémoire serait inatteignable depuis
// l'interface, et donc invérifiable ailleurs qu'en production.
const demoModels = [
  "qwen2.5:3b",
  "qwen2.5-coder:7b",
  "llama3.2:3b",
  "mistral:7b",
  "phi3:mini",
  "llama3.1:70b",
];

const demoConnectorTypes: ConnectorType[] = [
  {
    type_id: "mcp_custom",
    display_name: "Serveur MCP Personnalisé",
    summary:
      "Ajoutez n'importe quel serveur Model Context Protocol (STDIO ou SSE) via sa commande ou son URL HTTP.",
    icon: "extensions",
    category: "extension",
    source: "built-in",
    available: true,
    supports_test: false,
    install_hint: "",
  },
  {
    type_id: "github",
    display_name: "GitHub MCP Server",
    summary:
      "Recherche de dépôts, gestion des issues, Pull Requests et suivi des workflows GitHub Actions.",
    icon: "cloud",
    category: "extension",
    source: "built-in",
    available: true,
    supports_test: false,
    install_hint: "",
  },
  {
    type_id: "gitlab",
    display_name: "GitLab MCP Integration",
    summary:
      "Intégration Merge Requests, pipelines CI/CD et parcours de projets sur votre instance GitLab.",
    icon: "cloud",
    category: "extension",
    source: "built-in",
    available: true,
    supports_test: false,
    install_hint: "",
  },
  {
    type_id: "web_search",
    display_name: "Brave Web Search & Scraper",
    summary: "Recherche web en direct et extraction automatique de documentation technique à jour.",
    icon: "search",
    category: "plugin",
    source: "built-in",
    available: true,
    supports_test: false,
    install_hint: "",
  },
  {
    type_id: "postgres",
    display_name: "PostgreSQL & MySQL MCP",
    summary:
      "Inspection du schéma de base de données, requêtes SQL sécurisées en lecture seule et assistance à la migration.",
    icon: "models",
    category: "connector",
    source: "built-in",
    available: true,
    supports_test: false,
    install_hint: "",
  },
  {
    type_id: "docker",
    display_name: "Docker & Kubernetes Engine",
    summary:
      "Gestion des conteneurs locaux/distants, inspection des logs et commandes kubectl assistées.",
    icon: "cube",
    category: "connector",
    source: "built-in",
    available: true,
    supports_test: false,
    install_hint: "",
  },
  {
    type_id: "lsp",
    display_name: "Language Server Protocol (LSP)",
    summary:
      "Intégration Pyright, rust-analyzer, tsserver et gopls pour l'analyse de type et autocomplétion exacte.",
    icon: "speed",
    category: "plugin",
    source: "built-in",
    available: true,
    supports_test: false,
    install_hint: "",
  },
  {
    type_id: "python_sandbox",
    display_name: "Python Code Interpreter",
    summary:
      "Exécution sécurisée de scripts Python, calculs scientifiques et génération de graphiques en bac à sable.",
    icon: "cpu",
    category: "plugin",
    source: "built-in",
    available: true,
    supports_test: false,
    install_hint: "",
  },
  {
    type_id: "playwright",
    display_name: "Playwright Web Automator",
    summary:
      "Tests E2E, captures d'écran et automation de navigateurs web directement depuis l'agent.",
    icon: "figures",
    category: "plugin",
    source: "built-in",
    available: true,
    supports_test: false,
    install_hint: "",
  },
  {
    type_id: "notion_jira",
    display_name: "Notion & Jira Sync",
    summary:
      "Lecture des spécifications de projet, tickets Jira, tâches et documentation d'équipe.",
    icon: "models",
    category: "extension",
    source: "community",
    available: true,
    supports_test: false,
    install_hint: "",
  },
  {
    type_id: "memory_rag",
    display_name: "Graphe de Mémoire & RAG",
    summary:
      "Mémoire vectorielle persistante entre les sessions de chat pour conserver le contexte du projet.",
    icon: "memory",
    category: "extension",
    source: "built-in",
    available: true,
    supports_test: false,
    install_hint: "",
  },
  {
    type_id: "cloud_deploy",
    display_name: "AWS / Vercel / Cloudflare",
    summary: "Déploiement en un clic de vos applications et suivi des logs de production.",
    icon: "cloud",
    category: "connector",
    source: "community",
    available: true,
    supports_test: false,
    install_hint: "",
  },
  {
    type_id: "slack_discord",
    display_name: "Slack & Discord Connector",
    summary: "Notifications en direct et import d'extraits de discussions d'équipe dans l'agent.",
    icon: "chat",
    category: "connector",
    source: "community",
    available: true,
    supports_test: false,
    install_hint: "",
  },
  // Official MCP reference servers (modelcontextprotocol/servers) — mirrors the
  // Rust catalog so the demo and the real app show the same entries.
  ...(
    [
      [
        "mcp_filesystem",
        "Filesystem",
        "project",
        "Lecture/écriture de fichiers avec contrôle d'accès configurable.",
        "filesystem",
      ],
      ["mcp_git", "Git", "forward", "Lire, chercher et manipuler des dépôts Git.", "git"],
      [
        "mcp_fetch",
        "Fetch",
        "translate",
        "Récupère une page web et la convertit pour le modèle.",
        "fetch",
      ],
      [
        "mcp_memory",
        "Memory",
        "memory",
        "Mémoire persistante sous forme de graphe de connaissances.",
        "memory",
      ],
      [
        "mcp_sequential",
        "Sequential Thinking",
        "chat",
        "Résolution de problèmes par séquences de raisonnement.",
        "sequential-thinking",
      ],
      ["mcp_time", "Time", "clock", "Date, heure et conversions de fuseaux horaires.", "time"],
      [
        "mcp_everything",
        "Everything (démo)",
        "shield",
        "Serveur de référence exposant prompts, ressources et outils.",
        "everything",
      ],
    ] as const
  ).map(([id, name, icon, summary, pkg]) => ({
    type_id: id,
    display_name: name,
    summary,
    icon,
    category: "extension",
    source: "MCP officiel",
    available: true,
    supports_test: false,
    install_hint: `npx -y @modelcontextprotocol/server-${pkg}`,
  })),
  {
    type_id: "mcp_brave",
    display_name: "Brave Search",
    summary: "Recherche web et locale via l'API Brave (remplace le serveur de référence archivé).",
    icon: "cloud",
    category: "extension",
    source: "MCP communauté",
    available: true,
    supports_test: false,
    install_hint: "npx -y @brave/brave-search-mcp-server",
  },
];

let demoSessionCounter = 2;

// Return a fresh copy so React sees a new reference (the real Tauri core
// deserializes a new object on every call; the demo must match that).
const cloneHealth = (): Health => ({
  ...demoHealth,
  active_provider: demoHealth.active_provider ? { ...demoHealth.active_provider } : null,
});

// Extensions, in the browser demo. One entry per ecosystem so the store's
// grouping, the compatibility badges and the permission modal are all
// exercised without a backend.
// ── Fournisseur distant de démonstration ───────────────────────────────────
// Le parcours complet — dossier dans « Mes modèles », page du fournisseur,
// dossier dans le sélecteur du chat — doit être exerçable hors Tauri, sinon
// il ne se vérifie que sur une machine et à la main.

const demoCloudProviders: CloudProvider[] = [
  {
    id: "passerelle-demo",
    label: "Passerelle de démonstration",
    extension_id: "demo-passerelle",
    extension_name: "morph-passerelle-demo",
    api_url: "http://127.0.0.1:8899",
    models_url: "http://127.0.0.1:8899/v1/models",
    keys_url: "http://127.0.0.1:8899/dashboard",
    docs_url: "https://example.org/passerelle",
    key_hint: "Obtenue automatiquement au premier démarrage",
    has_key: false,
    model_count: 0,
    updated_at: null,
    active_model: null,
    is_local: true,
    dashboard_url: "http://127.0.0.1:8899/dashboard",
    install_hint: "Locaryn installe la passerelle lui-même. Il faut Node.js 22 ou 24.",
    can_start: true,
    can_install: true,
    installed: false,
    key_required: false,
    key_provisioned: true,
    can_stop: true,
    gateway_dir: "D:/Locaryn/gateways/passerelle-demo",
    has_dashboard_password: false,
  },
];

// Ce qu'une passerelle expose une fois ses fournisseurs connectés : les modèles de
// tout le monde, derrière une seule adresse et une seule clé.
const demoCloudModels: CloudModel[] = [
  {
    id: "anthropic/claude-opus-5",
    name: "Claude Opus 5",
    description: "Routé vers Anthropic, avec repli automatique.",
    context_length: 1_000_000,
    prompt_price_per_m: 5,
    completion_price_per_m: 25,
    modality: "text+image->text",
    supports_tools: true,
  },
  {
    id: "openai/gpt-5",
    name: "GPT-5",
    description: "Routé vers OpenAI.",
    context_length: 400_000,
    prompt_price_per_m: 1.25,
    completion_price_per_m: 10,
    modality: "text+image->text",
    supports_tools: true,
  },
  {
    id: "google/gemini-3-pro",
    name: "Gemini 3 Pro",
    description: "Très longue fenêtre de contexte.",
    context_length: 2_000_000,
    prompt_price_per_m: 1.25,
    completion_price_per_m: 5,
    modality: "text+image->text",
    supports_tools: true,
  },
  {
    id: "meta-llama/llama-4-maverick:free",
    name: "Llama 4 Maverick (quota gratuit)",
    description: "Repli gratuit tant que le quota tient.",
    context_length: 128_000,
    prompt_price_per_m: 0,
    completion_price_per_m: 0,
    modality: "text->text",
    supports_tools: false,
  },
];

/** L'état de la passerelle en démonstration : allumée ou non, clé, modèle. */
const demoCloudState = {
  key: "",
  model: null as string | null,
  running: false,
  installed: false,
};

// Aucune extension installée : c'est l'état d'une application fraîche.
//
// Le mode démo montrait cinq morphs déjà en place, ce qui donnait un Studio,
// un écran d'entraînement et des capacités que personne n'avait installés.
// On ne teste plus l'interface contre un état que l'utilisateur n'a jamais.
let demoExtensions: InstalledExtension[] = [];

// Un schéma de démonstration, pour que le rendu du formulaire soit exerçable
// hors Tauri. Il vient d'une extension fictive : l'application ne connaît
// aucun de ces champs, elle ne fait que les dessiner.
const demoExtensionConfigs: Record<string, ExtensionConfig> = {
  "demo-2": {
    schema: {
      "persona.style": {
        type: "text",
        title: "Personnalité et ton",
        description: "Décrivez librement comment l'assistant doit se comporter.",
        default: "Ton direct et concret, sans jargon inutile.",
        group: "Personnalité",
      },
      "persona.language": {
        type: "select",
        title: "Langue des réponses",
        options: ["auto", "fr", "en"],
        optionLabels: ["Celle du message reçu", "Français", "Anglais"],
        default: "auto",
        group: "Personnalité",
      },
      "limits.enabled": {
        type: "boolean",
        title: "Activer les garde-fous",
        description: "Décoché, l'assistant répond à tout sans limite ni escalade.",
        default: true,
        group: "Garde-fous",
      },
      "limits.max_reply_chars": {
        type: "number",
        title: "Longueur maximale d'une réponse",
        default: 900,
        min: 200,
        max: 4000,
        group: "Garde-fous",
      },
      "limits.escalation_keywords": {
        type: "list",
        title: "Mots déclenchant une escalade",
        default: ["urgent", "facture"],
        group: "Garde-fous",
      },
      "transport.telegram_api_id": {
        type: "number",
        title: "Identifiant API (my.telegram.org)",
        default: 0,
        group: "Canal",
      },
      "transport.telegram_api_hash": {
        type: "secret",
        title: "Clé API (my.telegram.org)",
        default: "",
        group: "Canal",
      },
      "transport.telegram_session_file": {
        type: "string",
        title: "Fichier de session",
        default: ".telegram/session.txt",
        group: "Canal",
      },
      "voice.reference_sample": {
        type: "path",
        title: "Échantillon de voix à cloner",
        default: "",
        group: "Voix",
      },
    },
    values: {
      "persona.style": "Ton direct et concret, sans jargon inutile.",
      "persona.language": "fr",
      "limits.enabled": true,
      "limits.max_reply_chars": 900,
      "limits.escalation_keywords": ["urgent", "facture"],
      "transport.telegram_api_id": 0,
      "transport.telegram_api_hash": "",
      "transport.telegram_session_file": ".telegram/session.txt",
      "voice.reference_sample": "",
    },
  },
};

const demoCatalog: CatalogEntry[] = [
  // Des morphs fictifs : la démonstration ne nomme aucune extension réelle.
  {
    id: "locaryn:morph-exemple",
    name: "morph-exemple",
    display_name: "Exemple",
    description: "Un morph fictif, pour montrer une fiche du catalogue.",
    author: "Exemple",
    version: "1.0.0",
    homepage: null,
    ecosystem: "locaryn",
    catalog_id: "locaryn:official",
    catalog_label: "Locaryn Official",
    install_source: "Exemple/morph-exemple@v1.0.0",
    keywords: ["morph"],
    advertised: ["morph"],
    compat: "native",
    installed: false,
    is_beta: false,
    versions: [
      {
        version: "1.0.0",
        tag: "v1.0.0",
        is_beta: false,
        released_at: "2026-09-01",
        summary: "Version stable 1.0.0",
        install_source: "Exemple/morph-exemple@v1.0.0",
      },
    ],
  },
  {
    id: "locaryn:morph-exemple-beta",
    name: "morph-exemple-beta",
    display_name: "Exemple bêta",
    description: "Un morph fictif en pre-release, pour montrer le choix de version.",
    author: "Exemple",
    version: "1.1.0-beta.1",
    homepage: null,
    ecosystem: "locaryn",
    catalog_id: "locaryn:official",
    catalog_label: "Locaryn Official",
    install_source: "Exemple/morph-exemple-beta@v1.1.0-beta.1",
    keywords: ["morph", "beta"],
    advertised: ["morph", "bêta"],
    compat: "native",
    installed: false,
    is_beta: true,
    versions: [
      {
        version: "1.1.0-beta.1",
        tag: "v1.1.0-beta.1",
        is_beta: true,
        released_at: "2026-09-01",
        summary: "Version bêta 1.1.0-beta.1",
        install_source: "Exemple/morph-exemple-beta@v1.1.0-beta.1",
      },
      {
        version: "1.0.0",
        tag: "v1.0.0",
        is_beta: false,
        released_at: "2026-08-15",
        summary: "Version stable 1.0.0",
        install_source: "Exemple/morph-exemple-beta@v1.0.0",
      },
    ],
  },

  {
    id: "claude_code:demo:commit-commands",
    name: "commit-commands",
    display_name: "commit-commands",
    description: "Commandes pour le flux de commit git.",
    author: "Anthropic",
    version: "1.0.0",
    homepage: null,
    ecosystem: "claude_code",
    catalog_id: "claude-code:anthropics/claude-code",
    catalog_label: "anthropics/claude-code",
    install_source: "github:anthropics/claude-code#plugins/commit-commands",
    keywords: ["git"],
    advertised: ["productivity"],
    compat: "adapted",
    installed: false,
  },
  {
    id: "gemini_cli:demo:flutter",
    name: "flutter",
    display_name: "flutter",
    description: "Outils Flutter et Dart pour l'agent.",
    author: "gemini-cli-extensions",
    version: "1.1.0",
    homepage: "https://github.com/gemini-cli-extensions/flutter",
    ecosystem: "gemini_cli",
    catalog_id: "gemini-cli:registry",
    catalog_label: "geminicli.com",
    install_source: "https://github.com/gemini-cli-extensions/flutter",
    keywords: [],
    advertised: ["mcp", "commands", "412 étoiles"],
    compat: "partial",
    installed: false,
  },
  {
    id: "mcp:demo:context7",
    name: "context7",
    display_name: "Context7",
    description: "Documentation à jour des bibliothèques, servie en MCP distant.",
    author: "upstash",
    version: "1.0.0",
    homepage: null,
    ecosystem: "mcp",
    catalog_id: "mcp:official",
    catalog_label: "registry.modelcontextprotocol.io",
    install_source: "mcp-remote:https://mcp.context7.com/mcp",
    keywords: [],
    advertised: ["remote"],
    compat: "native",
    installed: false,
  },
  {
    id: "opencode:demo:opencode-gitlab-auth",
    name: "opencode-gitlab-auth",
    display_name: "opencode-gitlab-auth",
    description: "Authentification OAuth GitLab pour OpenCode.",
    author: "npm",
    version: "2.1.0",
    homepage: "https://github.com/example/opencode-gitlab-auth",
    ecosystem: "opencode",
    catalog_id: "opencode:npm",
    catalog_label: "npm — opencode-plugin",
    install_source: "https://github.com/example/opencode-gitlab-auth",
    keywords: ["oauth"],
    advertised: ["113612/mois"],
    compat: "partial",
    installed: false,
  },
];

let demoSources: CatalogSource[] = [
  {
    id: "claude-code:anthropics/claude-code",
    label: "anthropics/claude-code",
    ecosystem: "claude_code",
    url: "https://raw.githubusercontent.com/anthropics/claude-code/HEAD/.claude-plugin/marketplace.json",
    builtin: true,
    enabled: true,
  },
  {
    id: "gemini-cli:registry",
    label: "geminicli.com",
    ecosystem: "gemini_cli",
    url: "https://geminicli.com/extensions.json",
    builtin: true,
    enabled: true,
  },
  {
    id: "mcp:official",
    label: "registry.modelcontextprotocol.io",
    ecosystem: "mcp",
    url: "https://registry.modelcontextprotocol.io/v0/servers",
    builtin: true,
    enabled: true,
  },
  {
    id: "opencode:npm",
    label: "npm — opencode-plugin",
    ecosystem: "opencode",
    url: "https://registry.npmjs.org/-/v1/search?text=keywords:opencode-plugin",
    builtin: true,
    enabled: true,
  },
];

const demoSourceStatuses: CatalogSourceStatus[] = demoSources.map((source) => ({
  source,
  ok: true,
  entry_count: demoCatalog.filter((e) => e.catalog_id === source.id).length,
  error: null,
}));

// Résidence simulée. Volontairement *mutable* : un mode démo qui répondrait
// toujours « chargé » ne permettrait pas de voir l'écran vide, l'animation de
// chargement ni le refus du garde-fou — c'est-à-dire tout ce qu'il y a à
// vérifier. La machine simulée a 32 Go dont 9 libres, ce qui suffit à faire
// refuser un gros modèle pour de vrai.
const demoMemory = { freeRamGb: 9.2, freeVramGb: 3.4 };
/** Le délai d'éjection de la démo, en secondes. */
let demoDelaiEjection = 1800;

let demoResident: { model: string | null; pinned: boolean; since: number } = {
  model: null,
  pinned: false,
  since: Date.now(),
};
let demoCaution: CautionLevel = "equilibre";

/** Paramètres déduits du nom du fichier, faute de disque à mesurer. */
function demoParamsB(model: string): number {
  const m = /(\d+(?:[.,]\d+)?)\s*b\b/i.exec(model);
  return m ? Math.max(0.5, Number.parseFloat(m[1].replace(",", "."))) : 7;
}

/** La machine du mode démonstration : un portable milieu de gamme. */
const demoHardware: LlmfitHardware = {
  cpu_cores: 8,
  total_ram_gb: 16,
  free_ram_gb: demoMemory.freeRamGb,
  gpu_name: "NVIDIA GeForce RTX 4060 Laptop GPU",
  total_vram_gb: 8,
  free_vram_gb: demoMemory.freeVramGb,
  backend: "cuda",
  ram_bandwidth_gbps: 48,
  vram_bandwidth_gbps: 272,
  ram_bandwidth_measured: false,
  unified_memory: false,
  npu_name: null,
};

/**
 * L'estimation, version démonstration.
 *
 * Reprend la structure du calcul natif — poids, cache d'attention, tampons —
 * pour que l'interface montre les mêmes cas de figure sans moteur Rust. Les
 * nombres sont plausibles, pas mesurés.
 */
function demoFit(model: string, level: CautionLevel, paramsB?: number): ModelFit {
  const billions = paramsB ?? demoParamsB(model);
  const weights = billions * 0.6;
  const context = 8192;
  // Le gabarit d'un transformeur moderne : 8 têtes de clé de 128, en f16.
  const layers = Math.max(16, Math.round(24 + billions));
  const kv = (2 * layers * context * 8 * 128 * 2) / 1024 ** 3;
  const compute = 0.4;
  const [reserveVram, reserveRam] =
    level === "prudent" ? [1.5, 3.0] : level === "equilibre" ? [0.6, 1.5] : [0.0, 0.0];
  const required = weights + kv + compute;
  const usableVram = Math.max(0, demoHardware.free_vram_gb - reserveVram);
  const usableRam = Math.max(0, demoHardware.free_ram_gb - reserveRam);

  const perLayer = (weights + kv) / layers;
  const gpuLayers = Math.min(layers, Math.max(0, Math.floor((usableVram - compute) / perLayer)));
  const onGpu = required <= usableVram;
  const inRam = required - gpuLayers * perLayer <= usableRam;
  const speed = onGpu
    ? (demoHardware.vram_bandwidth_gbps * 0.85) / Math.max(weights, 0.3)
    : (demoHardware.ram_bandwidth_gbps * 0.6) / Math.max(weights, 0.3);

  const base = {
    model,
    size_gb: weights,
    kv_cache_gb: kv,
    compute_gb: compute,
    required_gb: required,
    free_ram_gb: demoHardware.free_ram_gb,
    free_vram_gb: demoHardware.free_vram_gb,
    level,
    context,
    total_layers: layers,
    prompt_tokens_per_second: onGpu ? 900 : 40,
    max_gpu_context: onGpu ? context : 0,
    max_context: inRam ? context : 2048,
    quant: "Q4_K_M",
    estimated: paramsB !== undefined,
    assumptions: [
      `Cache d'attention en f16, contexte de ${context} jetons, lot de 512.`,
      "Bande passante mémoire non mesurable en démonstration, 48 Go/s supposés.",
      "Vitesse déduite de la bande passante mémoire, cache à moitié plein.",
    ],
  };

  if (onGpu)
    return {
      ...base,
      verdict: "confortable",
      placement: "gpu",
      gpu_layers: layers,
      tokens_per_second: speed,
      suggested_quant: null,
      overridable: false,
      message: `${(weights + kv).toFixed(1)} Go entièrement sur le GPU (${demoHardware.free_vram_gb.toFixed(1)} Go libres), contexte de ${context} jetons. Environ ${Math.round(speed)} jetons/s.`,
    };
  if (inRam)
    return {
      ...base,
      verdict: "juste",
      placement: gpuLayers > 0 ? "partage" : "ram",
      gpu_layers: gpuLayers,
      tokens_per_second: speed,
      suggested_quant: "Q3_K_M",
      overridable: false,
      message:
        gpuLayers > 0
          ? `${gpuLayers} couches sur ${layers} tiennent dans les ${demoHardware.free_vram_gb.toFixed(1)} Go de VRAM libres, le reste passe par la RAM. Environ ${speed.toFixed(1)} jetons/s.`
          : `${(weights + kv).toFixed(1)} Go en RAM (${demoHardware.free_ram_gb.toFixed(1)} Go libres). Environ ${speed.toFixed(1)} jetons/s.`,
    };
  if (level === "risque")
    return {
      ...base,
      verdict: "risque",
      placement: "disque",
      gpu_layers: gpuLayers,
      tokens_per_second: 0.4,
      suggested_quant: "Q3_K_M",
      overridable: false,
      message: `${required.toFixed(1)} Go nécessaires pour ${demoHardware.free_ram_gb.toFixed(1)} Go libres. Le système compensera sur le disque : ralentissement sévère, et l'application peut être tuée par manque de mémoire.`,
    };
  return {
    ...base,
    verdict: "refuse",
    placement: "disque",
    gpu_layers: gpuLayers,
    tokens_per_second: 0.4,
    suggested_quant: "Q3_K_M",
    overridable: true,
    message: `${required.toFixed(1)} Go nécessaires, ${demoHardware.free_ram_gb.toFixed(1)} Go libres en RAM et ${demoHardware.free_vram_gb.toFixed(1)} Go en VRAM. Refusé au niveau de prudence choisi. La version Q3_K_M tiendrait.`,
  };
}

function demoResidencyStatus(): ResidencyStatus {
  return {
    loaded: demoResident.model !== null,
    model: demoResident.model,
    pinned: demoResident.pinned,
    idle_seconds: demoResident.model
      ? Math.min(1800, Math.floor((Date.now() - demoResident.since) / 1000))
      : 0,
    idle_timeout_seconds: 1800,
    endpoint: demoResident.model ? "http://127.0.0.1:8080" : null,
  };
}

function demoMemoryEntry(
  group: MemoryGroup,
  title: string,
  summary: string,
  details: string[],
): MemoryEntry {
  return {
    id: `demo-mem-${title.toLowerCase().replace(/\s+/g, "-")}`,
    user_id: null,
    group,
    title,
    summary,
    details,
    source: "assistant",
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };
}

let demoUserMemory: MemoryEntry[] = [
  demoMemoryEntry("vous", "Préférences", "Répond en français, sans préambule.", [
    "Répond en français, sans préambule.",
  ]),
  demoMemoryEntry("sujets", "Coding Projects", "Projets de code personnels et scolaires.", [
    "Projets de code personnels et scolaires.",
  ]),
  demoMemoryEntry("zones", "Bot Bastet", "Robot compagnon de campus.", [
    "Robot compagnon de campus, équipe de trois personnes.",
    "Pile : ROS2, YOLOv8, reconnaissance faciale, LM Studio, FastAPI, WebSockets.",
  ]),
  demoMemoryEntry("personnes", "Paul", "Coéquipier sur le projet Bot Bastet.", [
    "Coéquipier sur le projet Bot Bastet.",
  ]),
];

/** L'API fournisseur de démonstration. */
let demoApi: ProviderApiStatus = {
  enabled: false,
  server_running: true,
  local_url: "http://127.0.0.1:7476/v1",
  network_url: "https://192.168.1.20:7474/v1",
  admin: "admin",
  blocker: null,
};
let demoCles: ApiKeyInfo[] = [];

/** L'etat du serveur de demonstration, modifie par l'interrupteur. */
let demoCompteMachine: MachineAccount | null = null;
let demoAppareils: AccountDevice[] = [
  {
    token_id: "demo-tel",
    label: "Pixel 8",
    client: "mobile",
    created_at: "2026-11-02T08:14:03Z",
    last_used_at: "2026-11-12T09:41:27Z",
    expires_at: null,
    revoked_at: null,
    current: false,
    history: [
      {
        at: "2026-11-12T09:41:27Z",
        ip: "203.0.113.24",
        location: null,
        client: "mobile",
        user_agent: "Locaryn-Mobile/0.4.72 (android)",
        method: "new_address",
      },
      {
        at: "2026-11-02T08:14:03Z",
        ip: "192.168.1.31",
        location: "Réseau local",
        client: "mobile",
        user_agent: "Locaryn-Mobile/0.4.72 (android)",
        method: "code",
      },
    ],
  },
];
let demoServeur: ServerStatus = {
  running: false,
  bind: "0.0.0.0",
  port: 7474,
  // Un administrateur existe deja dans `listServerUsers` : annoncer zero
  // compte ici bloquait l'interrupteur du serveur, et rendait toute la section
  // appairage inatteignable.
  accounts: 1,
  url: "",
  fingerprint: null,
  blocker: null,
};

/** L'appairage de demonstration : un telephone qui vient de scanner. */
let demoPairing: PairingState = {
  pending: true,
  announced: true,
  device: "Pixel de Téano",
  ip: "192.168.1.37",
  announced_seconds_ago: 4,
  pairing_code: "418203",
  ttl_seconds: 96,
  attempts: 0,
};

/**
 * La question de demonstration.
 *
 * Mutable : y repondre doit la faire disparaitre, sinon la bande reviendrait
 * a chaque rechargement et donnerait l'impression que le bouton ne marche pas.
 */
let demoAttention: AttentionItem[] = [
  {
    id: "att-demo",
    project_id: "demo-project",
    session_id: "demo-session-1",
    urgency: "question",
    title: "Qui doit voir que le rendu final est en A2 ?",
    detail:
      "Je vais noter ce format dans le contexte du projet. Selon votre choix, il suivra le projet, votre compte, ou restera sur cet ordinateur.",
    choices: [
      {
        id: "partage",
        label: "Tout le projet",
        hint: "C'est une décision du projet, pas une préférence.",
      },
      { id: "compte", label: "Moi seulement", hint: "Sur tous mes appareils." },
    ],
    free_text: "Autre réponse",
    asked_at: String(Math.floor(Date.now() / 1000)),
    blocking: true,
  },
];

/** Le même événement que l'hôte émet pendant une installation, sur un paquet
 *  fictif de 18 Mo reçu en un peu plus de deux secondes. */
const DEMO_INSTALL_EVENT = "locaryn:demo-extension-install";
async function demoInstallProgress(source: string): Promise<void> {
  const total = 18 * 1024 * 1024;
  const send = (phase: string, done: number) =>
    window.dispatchEvent(
      new CustomEvent(DEMO_INSTALL_EVENT, { detail: { source, phase, done, total } }),
    );
  for (let i = 0; i <= 20; i++) {
    send("download", Math.round((total * i) / 20));
    await new Promise((r) => setTimeout(r, 110));
  }
  send("done", total);
}
export const demoInstallEventName = DEMO_INSTALL_EVENT;

/** `/equipe` dans l'aperçu : `demoSousAgents.ts` fait travailler des agents
 *  scriptés, par les mêmes événements que le service. */
export const DEMO_EQUIPE = "locaryn:demo-equipe";
export const DEMO_ARRET_AGENT = "locaryn:demo-arret-agent";

const demoCore: CoreApi = {
  health: async () => cloneHealth(),
  bootstrap: async () => ({
    project: demoProject,
    session: demoSessions[0],
    health: cloneHealth(),
  }),
  listProjects: async () => [demoProject, demoProject2],
  createProject: async (path, name) => ({
    ...demoProject,
    id: `demo-project-${Math.random().toString(36).slice(2, 8)}`,
    path,
    name,
    trust_level: "untrusted",
  }),
  updateProject: async (id, name, trustLevel) => ({
    ...demoProject,
    id,
    name: name ?? demoProject.name,
    trust_level: trustLevel ?? demoProject.trust_level,
  }),
  archiveProject: async () => {},
  freeChatProject: async () => ({
    ...demoProject,
    id: "demo-free",
    path: "__locaryn_free_chats__",
    name: "Conversations libres",
  }),
  sessionWorkspace: async () => "/tmp/locaryn-demo",
  async outilsAlleges() {
    return demoOutilsAlleges;
  },
  async definirOutilsAlleges(actif) {
    demoOutilsAlleges = actif;
    return actif;
  },
  async commitContributeur() {
    return true;
  },
  async definirCommitContributeur(actif) {
    return actif;
  },
  // Le navigateur est une vue native : il n'existe que dans l'application.
  async browserShow() {
    return { url: "", title: "", loading: false };
  },
  async browserHide() {},
  async browserClose() {},
  async browserBounds() {},
  async browserNavigate() {
    throw new Error("Le navigateur intégré s'ouvre dans l'application de bureau.");
  },
  async browserHistory() {},
  async browserState() {
    return { url: "", title: "", loading: false };
  },
  async workspaceRecent() {
    return [];
  },
  async apercuPage() {
    throw new Error("L'aperçu d'une page s'ouvre dans l'application de bureau.");
  },
  async apercuExtrait() {
    throw new Error("L'aperçu d'un bloc s'ouvre dans l'application de bureau.");
  },
  async workspaceList(_sessionId, dossier) {
    if (dossier === "src") {
      return [
        { nom: "main.ts", chemin: "src/main.ts", dossier: false, taille: 1840 },
        { nom: "ui.ts", chemin: "src/ui.ts", dossier: false, taille: 920 },
      ];
    }
    return [
      { nom: "src", chemin: "src", dossier: true, taille: 0 },
      { nom: "README.md", chemin: "README.md", dossier: false, taille: 412 },
      { nom: "package.json", chemin: "package.json", dossier: false, taille: 286 },
    ];
  },
  async workspaceRead(_sessionId, chemin) {
    const contenu = chemin.endsWith(".html")
      ? "<!doctype html><html><body style='font-family:sans-serif'><h1>Démo</h1><p>Page de démonstration.</p></body></html>"
      : `# ${chemin}

Contenu de démonstration, avec **du gras** et une liste :

- un
- deux
`;
    return {
      chemin,
      absolu: `/tmp/locaryn-demo/${chemin}`,
      contenu,
      taille: contenu.length,
      tronque: false,
    };
  },
  async workspaceOpenWith() {},
  async workspaceChanges() {
    return {
      racine: "/tmp/locaryn-demo",
      depot: true,
      branche: "main",
      fichiers: [
        { chemin: "src/main.ts", etat: "M", ajouts: 12, retraits: 3 },
        { chemin: "notes.md", etat: "??", ajouts: null, retraits: null },
      ],
    };
  },
  async workspaceCommits() {
    return [
      {
        hash: "3f2a9c1d",
        court: "3f2a9c1",
        sujet: "feat: titre et salutation",
        auteur: "Locaryn",
        date: new Date(Date.now() - 600_000).toISOString(),
        ajouts: 14,
        retraits: 2,
        fichiers: [
          { chemin: "src/main.ts", ajouts: 9, retraits: 2 },
          { chemin: "src/ui.ts", ajouts: 5, retraits: 0 },
        ],
      },
    ];
  },
  async workspaceDiff(_sessionId, chemin) {
    return `--- a/${chemin}
+++ b/${chemin}
@@ -1,3 +1,4 @@
 import { ui } from "./ui";
-const titre = "Bonjour";
+const titre = "Bonjour, Locaryn";
+ui.montrer(titre);
`;
  },
  appendChatMessage: async () => {},
  appendAssistantMessage: async () => {},
  // `force` compte aussi dans la demo : le vrai back-end impose alors un plan,
  // et un `/workflow` sans effet ici donnerait une fausse impression de bug.
  planTask: async (request, force) => ({
    needs_plan:
      force === true || /cr[ée]e|d[ée]veloppe|impl[ée]mente|corrige|refactor/i.test(request),
    needs_loop: /corrige|fix|marche pas|bug/i.test(request),
    steps: [
      "Analyser le code existant",
      "Appliquer la modification",
      "Vérifier que tout fonctionne",
    ],
  }),
  rewindLastMessage: async () => null,
  equipeConsigne: async (demande) => `[Équipe] ${demande}`,
  goalConsigne: async (goal) => `${goal}

[Objectif] Travaille jusqu'au bout.`,
  goalRelance: async (reste) => `[Objectif] Il reste : ${reste}`,
  // Démo : atteint au deuxième tour, pour voir la carte avancer.
  judgeGoal: async () => {
    demoTours.current += 1;
    await sleep(500);
    return demoTours.current >= 2
      ? { atteint: true, reste: "" }
      : { atteint: false, reste: "vérifier le résultat" };
  },
  extractDocument: async (nom) => ({
    texte: `Texte de démonstration tiré de « ${nom} ».`,
    tronque: false,
  }),
  suggestFollowups: async () => [
    "Lier le bouton à une fonction",
    "Vérifier le CSS associé",
    "Ajouter un test pour ce composant",
  ],
  getModelPreferences: async () => demoModelPreferences,
  setModelPreferences: async (preferences) => {
    demoModelPreferences = { ...preferences };
  },
  getLocalProfile: async () => demoLocalProfile,
  setLocalProfile: async (displayName) => {
    demoLocalProfile = { ...demoLocalProfile, display_name: displayName.trim().slice(0, 80) };
    return demoLocalProfile;
  },
  setLocalAvatar: async (sourcePath) => {
    demoLocalProfile = { ...demoLocalProfile, avatar_path: sourcePath };
    return demoLocalProfile;
  },
  clearLocalAvatar: async () => {
    demoLocalProfile = { ...demoLocalProfile, avatar_path: null };
    return demoLocalProfile;
  },
  listSessions: async (projectId) => demoSessions.filter((s) => s.project_id === projectId),
  createSession: async (projectId, title, coreId) => {
    demoSessionCounter += 1;
    const s: Session = {
      id: `demo-session-${demoSessionCounter}`,
      project_id: projectId,
      title: title ?? null,
      provider_id: null,
      model: null,
      created_at: new Date().toISOString(),
      last_message_at: null,
      closed_at: null,
      core_id: coreId ?? null,
    };
    demoSessions.push(s);
    return s;
  },
  generateSessionTitle: async (sessionId, firstPrompt) => {
    const words = firstPrompt.trim().split(/\s+/).slice(0, 5);
    const titre = words.join(" ").replace(/[.!?\n]+$/, "");
    // Le natif range le titre : la liste relue ensuite doit le retrouver.
    await demoCore.renameSession(sessionId, titre);
    return titre;
  },
  deleteSession: async () => {},
  archiveSession: async () => {},
  archivedSessions: async () => [],
  runComposerTool: async (_tool: string, text: string) => text,
  invokeExtensionTool: async (tool: string, _args: Record<string, unknown>) => {
    // La démo répond comme le ferait le serveur MCP d'une extension : un objet
    // JSON encodé en texte. Sans cela, tout écran qui interroge une extension
    // reste vide hors Tauri, sans dire pourquoi.
    if (tool === "list_image_models") {
      return JSON.stringify({
        models: [
          "z_image_turbo-Q8_0.gguf",
          "flux1-schnell-Q4_0.gguf",
          "sd_xl_turbo_1.0.q8_0.gguf",
          "stable-diffusion-v1-5-pruned-emaonly-Q4_0.gguf",
        ],
      });
    }
    return "{}";
  },
  invokeServerTool: async () => "{}",
  connectionInfo: async () => ({ mode: "local", server_url: null, username: null }),
  installExtensionOnDevice: async () => {
    throw new Error("Installer sur cet appareil demande l'application de bureau.");
  },
  moveSession: async () => {},
  suggestProject: async () => ({ project_id: null }),
  mergeSessions: async () => {},
  renameSession: async (sessionId, title) => {
    const s = demoSessions.find((x) => x.id === sessionId);
    if (s) s.title = title;
  },
  listFigures: async () => [],
  saveFigure: async (f) => ({
    id: "demo",
    name: f.name,
    description: f.description,
    instructions: f.instructions,
    model: f.model,
    opening: f.opening,
    uses_memory: f.usesMemory,
    tools: f.tools
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean),
    source: "user",
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  }),
  deleteFigure: async () => {},
  attachFigure: async () => {},
  figureSessions: async () => [],
  createEphemeralSession: async (projectId) => ({
    id: "ephemere",
    project_id: projectId,
    title: null,
    provider_id: null,
    model: null,
    created_at: new Date().toISOString(),
    last_message_at: null,
    closed_at: null,
    archived_at: null,
    ephemeral: true,
  }),
  listMessages: async (sessionId) => demoMessages.filter((m) => m.session_id === sessionId),

  // Un appareil qui frappe, et le code qui apparait avec lui : sans cela
  // l'ecran d'appairage ne serait pas inspectable hors de l'application.
  async pairingState() {
    return demoPairing;
  },
  async rejectPairing() {
    const avait = demoPairing.pending;
    demoPairing = { ...demoPairing, pending: false, announced: false, pairing_code: null };
    return avait;
  },

  async commandeOuverte() {
    return null;
  },
  async repondreCommande() {},
  async arreterCommande() {},
  // La demo montre une question, pour que la bande soit visible sans modele
  // installe. Y repondre la retire, comme en vrai.
  async pendingAttention() {
    return demoAttention;
  },
  async answerAttention(id) {
    const avant = demoAttention.length;
    demoAttention = demoAttention.filter((a) => a.id !== id);
    return demoAttention.length < avant;
  },
  async dismissAttention(id) {
    const avant = demoAttention.length;
    demoAttention = demoAttention.filter((a) => a.id !== id);
    return demoAttention.length < avant;
  },

  // La demo n'a pas de serveur : seule la portee machine a un sens, et le
  // dire est plus utile que de proposer un partage qui n'irait nulle part.
  async contextAvailability() {
    return {
      scopes: ["machine" as const],
      server: false,
      blocker:
        "Le contexte du compte et le contexte partagé passent par un serveur : activez le mode serveur, ou connectez-vous à un serveur existant.",
    };
  },
  async listContext() {
    return [
      {
        id: "ctx-demo",
        project_id: "demo",
        scope: "machine" as const,
        author: null,
        title: "Outils de cette machine",
        summary: "Python 3.12 et Node 22 sont installés ici.",
        details: ["Python 3.12 et Node 22 sont installés ici.", "Pas de LaTeX sur ce poste."],
        source: "utilisateur",
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
    ];
  },
  async rememberContext(args) {
    return {
      id: `ctx-${Date.now()}`,
      project_id: args.projectId,
      scope: args.scope,
      author: null,
      title: args.title,
      summary: args.detail,
      details: [args.detail],
      source: args.source ?? "utilisateur",
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
  },
  async setContextScope() {
    throw new Error("Changer la portée exige l'application Locaryn, pas le navigateur.");
  },
  async removeContextDetail(id) {
    return {
      id,
      project_id: "demo",
      scope: "machine" as const,
      author: null,
      title: "Outils de cette machine",
      summary: "Python 3.12 et Node 22 sont installés ici.",
      details: ["Python 3.12 et Node 22 sont installés ici."],
      source: "utilisateur",
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
  },
  async forgetContext() {},

  async notificationPrefs() {
    return {
      enabled: true,
      approvals: true,
      downloads: true,
      long_tasks: true,
      model_lifecycle: true,
      security: true,
      maintenance: true,
      only_when_hidden: true,
      min_duration_seconds: 20,
      taskbar_progress: true,
      sounds: true,
    };
  },
  async setNotificationPrefs() {},
  async getUpdatePrefs() {
    return { automatic: true, beta: false };
  },
  async setUpdatePrefs() {},
  async chercherMajBeta() {
    return null;
  },
  async installerMajBeta() {},
  // L'aperçu navigateur n'a pas de binaire à remplacer.
  async appAuRepos() {
    return false;
  },
  async preparerRedemarrageSilencieux() {},
  async windowPreferences() {
    // Dans la démo navigateur, la fenêtre est un onglet : la question ne se
    // pose pas, et le défaut (rester en arrière-plan) est le sens de la lecture.
    return { quit_on_close: false };
  },
  async setWindowPreferences() {},
  // Un navigateur n'a pas d'icone dans la barre des taches : ne rien faire est
  // la reponse juste, pas un echec.
  async setTaskbarProgress() {},

  async modelAbilities() {
    // La demo montre le cas le plus instructif : un modele texte seul, dont on
    // sait qu'il ne gere pas les outils. C'est celui ou l'interface doit
    // expliquer, plutot que de proposer puis laisser echouer.
    return {
      model: "demo-7b-instruct.gguf",
      vision: false,
      projector: null,
      tools: "non" as const,
      tools_source: "entete",
    };
  },

  async sendMessage(sessionId, content, onEvent, images, _responseFormat, _reasoning, documents) {
    demoStreaming.current = true;
    onEvent({ type: "message_start", message_id: "demo", task_id: "demo" });
    // Reasoning models stream a scratchpad before the answer; emit one so the
    // collapsing behaviour can be developed without a local model loaded.
    for (const chunk of [
      "<think>L'utilisateur demande d'inspecter le projet. ",
      "Je dois d'abord lire le fichier principal pour comprendre la structure, ",
      "puis résumer ce que fait le programme sans entrer dans les détails.\n",
      "Attention à ne pas inventer de dépendances qui ne sont pas dans le code.</think>",
    ]) {
      await sleep(180);
      onEvent({ type: "token", text: chunk });
    }
    if (images && images.length > 0) {
      await sleep(200);
      onEvent({
        type: "token",
        text: `(demo) received ${images.length} image${images.length === 1 ? "" : "s"}. A vision model would describe them here.\n\n`,
      });
    }
    if (documents && documents.length > 0) {
      await sleep(200);
      onEvent({
        type: "token",
        text: `(demo) ${documents.length} document${documents.length === 1 ? "" : "s"} joint${
          documents.length === 1 ? "" : "s"
        } : ${documents.map((d) => d.name).join(", ")}. Le contenu arrive sous enveloppe, comme donnée à lire.\n\n`,
      });
    }
    // `/equipe` : des sous-agents scriptés se mettent au travail.
    if (content.startsWith("[Équipe]")) {
      window.dispatchEvent(
        new CustomEvent(DEMO_EQUIPE, { detail: { parent: sessionId, demande: content } }),
      );
      onEvent({ type: "token", text: "Je répartis le travail entre plusieurs sous-agents." });
      onEvent({
        type: "message_end",
        message_id: "demo",
        tokens_in: 120,
        tokens_out: 12,
        duration_ms: 900,
      });
      return;
    }
    // Une demande d'image : la place réservée, les étapes, puis l'arrivée —
    // de quoi régler l'animation sans moteur de diffusion.
    if (/image|icône|icone|logo|illustration/i.test(content)) {
      onEvent({
        type: "tool_call",
        call_id: "img1",
        tool: "generate_image",
        args: { prompt: "a lighthouse at dusk, watercolor", variants: 2 },
      });
      onEvent({
        type: "task_update",
        task_id: "img1",
        status:
          "Libération de la mémoire vidéo : le modèle de conversation se met de côté (2,1 Go demandés, 1,4 Go libres).",
        progress: 0,
      });
      onEvent({
        type: "media_pending",
        call_id: "img1",
        kind: "image",
        count: 2,
        width: 512,
        height: 640,
      });
      await sleep(1500);
      onEvent({
        type: "task_update",
        task_id: "img1",
        status: "Génération en cours — sd15-q4_0.gguf, 512×640, 20 étape(s), 2 images…",
        progress: 0,
      });
      for (const teinte of ["#5fa37e", "#d9b37e"]) {
        await sleep(1800);
        const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="640"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${teinte}"/><stop offset="1" stop-color="#1d2022"/></linearGradient></defs><rect width="512" height="640" fill="url(#g)"/><circle cx="256" cy="260" r="70" fill="#f2f1ed" opacity="0.8"/></svg>`;
        onEvent({
          type: "artifact",
          artifact_id: `demo-${teinte}`,
          kind: "image_png",
          path: `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`,
        });
      }
      onEvent({ type: "tool_result", call_id: "img1", ok: true, output: "2 images" });
    }
    await sleep(350);
    onEvent({
      type: "tool_call",
      call_id: "c1",
      tool: "read_file",
      args: { path: "src/main.rs" },
    });
    await sleep(700);
    onEvent({
      type: "tool_result",
      call_id: "c1",
      ok: true,
      output: 'fn main() {\n    println!("hello locaryn");\n}\n',
    });
    // Un appel qui exige un accord. Sans lui, la fenêtre d'approbation ne
    // serait atteignable qu'avec un vrai modèle branché — c'est-à-dire
    // jamais pendant le développement de l'interface.
    await sleep(400);
    onEvent({
      type: "tool_approval",
      call_id: "c2",
      tool: "write_file",
      args: { path: "src/main.rs", contents: "// modifié par la démo\n" },
      risk: "high",
      reason: "Cet outil écrit dans un fichier du projet",
      diff: [
        "--- a/src/main.rs",
        "+++ b/src/main.rs",
        "@@",
        '-    println!("hello locaryn");',
        '+    println!("bonjour locaryn");',
      ].join("\n"),
      is_remote: false,
    });
    await sleep(400);
    const reply = `Demo mode — no Rust core attached. You said:\n\n> ${content}\n\nHere is a *markdown* sample with \`inline code\` and a block:\n\n\`\`\`ts\nconst answer = 42;\nexport default answer;\n\`\`\`\n\n1. First step\n2. Second step`;
    for (const word of reply.split(/(?<=\s)/)) {
      // Un Stop du composeur coupe le flux de demo comme le vrai noyau.
      if (!demoStreaming.current) {
        onEvent({
          type: "message_end",
          message_id: "demo-stopped",
          tokens_in: 120,
          tokens_out: 0,
          duration_ms: 0,
        });
        return;
      }
      onEvent({ type: "token", text: word });
      await sleep(18);
    }
    onEvent({
      type: "context_usage",
      window: 8192,
      parts: [
        { key: "system", tokens: 640 },
        { key: "tools", tokens: 1850 },
        { key: "mcp_tools", tokens: 2210 },
        { key: "messages", tokens: 180 },
      ],
      deferred_tokens: 9400,
      deferred_count: 41,
    });
    onEvent({
      type: "timings",
      prompt_tokens: 120,
      generated_tokens: 60,
      prompt_tokens_per_sec: 412.6,
      generation_tokens_per_sec: 41.3,
    });
    onEvent({
      type: "message_end",
      message_id: "demo",
      tokens_in: 120,
      tokens_out: 60,
      duration_ms: 1800,
    });
  },

  stopGeneration() {
    demoStreaming.current = false;
    return Promise.resolve();
  },
  async stopSubagent(_sessionId, agentId) {
    window.dispatchEvent(new CustomEvent(DEMO_ARRET_AGENT, { detail: agentId }));
    return true;
  },

  chatMailDeposit() {
    return Promise.resolve();
  },

  chatMailWithdraw() {
    return Promise.resolve(true);
  },

  async wslDistributions() {
    return [];
  },
  async runSnippet(lang, _code, _cwd, onOutput) {
    await sleep(150);
    onOutput({
      type: "line",
      stream: "stdout",
      text: `demo : extrait ${lang || "console"} exécuté`,
    });
    onOutput({ type: "exit", code: 0 });
  },
  async runTerminal(command, _cwd, onOutput) {
    await sleep(150);
    onOutput({ type: "line", stream: "stdout", text: `demo shell: ${command}` });
    await sleep(120);
    onOutput({ type: "line", stream: "stderr", text: "(no real shell in browser demo)" });
    onOutput({ type: "exit", code: 0 });
  },
  async runTerminalStop() {
    return false;
  },
  async runSnippetCommand() {
    throw new Error("Pas de terminal dans l'aperçu navigateur.");
  },
  async ptyOpen() {
    throw new Error("Pas de terminal dans l'aperçu navigateur.");
  },
  async ptyWrite() {},
  async ptyResize() {},
  async ptyClose() {},

  listProviders: async () => demoProviders,
  setActiveProvider: async (id) => {
    demoProviders = demoProviders.map((p) => ({ ...p, is_active: p.id === id }));
    return demoProviders.find((p) => p.id === id) ?? demoProviders[0];
  },
  configureProvider: async (endpoint, model) => {
    await sleep(200);
    const p: Provider = {
      ...demoProviders[0],
      endpoint,
      model,
      is_active: true,
      status: "healthy",
      updated_at: new Date().toISOString(),
    };
    demoProviders = [p];
    // Reflect into health so the TopBar updates in demo mode.
    demoHealth.active_provider = { kind: "local", engine: "ollama", endpoint, model };
    return p;
  },
  listModels: async (endpoint) => {
    await sleep(300);
    const local = /(127\.0\.0\.1|localhost|11434)/.test(endpoint);
    if (!local) {
      throw new Error(`cannot reach ${endpoint}: demo only serves the default endpoint`);
    }
    return demoModels;
  },
  listIncompatibleModels: async () => [],
  listNonChatModels: async () => [],
  modelSizes: async () => ({}),
  airllmStatus: async () => ({
    python: true,
    pythonPath: "demo-python",
    torch: true,
    airllmInstalled: true,
    installed: [],
  }),
  airllmSetup: async (onLine) => {
    await sleep(400);
    onLine?.("[demo] environnement AirLLM prêt");
  },
  airllmInstall: async (repo, onLine) => {
    await sleep(600);
    onLine?.("[demo] poids AirLLM téléchargés");
    return { repo, installedAt: new Date().toISOString() };
  },
  airllmInstalled: async () => [],
  configureAirllmProvider: async (repo) => {
    await sleep(200);
    const p: Provider = {
      ...demoProviders[0],
      id: `airllm-${repo.replace(/[^a-z0-9]/gi, "-")}`,
      engine: "airllm",
      endpoint: "http://127.0.0.1:8337/v1",
      model: repo,
      is_active: true,
      status: "healthy",
      config: { repo },
      updated_at: new Date().toISOString(),
    };
    demoProviders = [p];
    demoHealth.active_provider = {
      kind: "local",
      engine: "airllm",
      endpoint: p.endpoint,
      model: repo,
    };
    return p;
  },
  inspectHuggingFaceRepo: async (source) => ({
    repo: source.replace(/^https?:\/\/huggingface\.co\//, "").replace(/^hf\.co\//, ""),
    candidates: [
      {
        id: "demo-q4",
        label: "Model Instruct — Q4_K_M",
        files: ["model-Q4_K_M.gguf"],
        support_files: ["mmproj-model-Q8_0.gguf"],
        total_bytes: 4_200_000_000,
        format: "gguf",
        quantization: "Q4_K_M",
        variant: "Model Instruct",
      },
      {
        id: "demo-q8",
        label: "Model Instruct — Q8_0",
        files: ["model-Q8_0.gguf"],
        support_files: ["mmproj-model-Q8_0.gguf"],
        total_bytes: 7_900_000_000,
        format: "gguf",
        quantization: "Q8_0",
        variant: "Model Instruct",
      },
    ],
    support_files: ["config.json", "tokenizer.json"],
    total_bytes: 12_100_000_000,
    warning: null,
    suggested_repo: null,
  }),
  pullModel: async (_endpoint, model, onProgress, _heretic, consent) => {
    if (
      /nsfw|uncensored|pony|urpm|realisticvision|abyssorangemix|counterfeit|flux.*uncensored|hunyuanvideo.*nsfw|wan2.*nsfw/i.test(
        model,
      ) &&
      !consent
    ) {
      throw new Error(
        "Ce modèle est classé NSFW / sans garde-fous. Acceptez la responsabilité avant de télécharger. [demo]",
      );
    }
    for (let i = 20; i <= 100; i += 20) {
      await sleep(200);
      onProgress?.(i, `Téléchargement de ${model}... ${i}%`);
    }
    if (!demoModels.includes(model)) {
      demoModels.push(model);
    }
  },
  cancelPullModel: async () => {
    await sleep(100);
  },
  deleteModel: async (_endpoint, model) => {
    await sleep(200);
    const idx = demoModels.indexOf(model);
    if (idx !== -1) {
      demoModels.splice(idx, 1);
    }
  },
  appInfo: async () => ({
    version: "0.1.0-demo",
    mode: "local",
    data_dir: "C:/Users/you/.locaryn/data",
    db_path: "C:/Users/you/.locaryn/data/locaryn.db",
    models_dir: "C:/Users/you/.locaryn/data/models",
    // Le navigateur ne connaît pas la machine : on rend ce qu'il sait, plutôt
    // qu'une valeur inventée qui masquerait un écran mal adapté.
    platform: navigator.platform || "navigateur",
    arch: "inconnue",
  }),

  // Avec etat, comme le vrai back-end : sans cela l'interrupteur retombait au
  // sondage suivant, et toute la section serveur — appairage compris — restait
  // invisible hors de l'application.
  serverStatus: async () => demoServeur,
  setServerMode: async (enabled) => {
    demoServeur = {
      running: enabled,
      bind: "0.0.0.0",
      port: 7474,
      url: enabled ? "https://192.168.1.188:7474" : "",
      accounts: 1,
      fingerprint: enabled ? "BD:E9:FA:13:1A:62:B6:93" : null,
      blocker: null,
    };
    return demoServeur;
  },
  watchLiveSession: async () => false,
  localRepliesRunning: async () => [],
  followLocalReply: async () => false,
  userLoginQr: async () => ({
    code: Math.random().toString(36).slice(2, 8).toUpperCase(),
    username: "admin",
    qr_svg:
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 21 21"><rect width="21" height="21" fill="#fff"/><rect x="1" y="1" width="7" height="7" fill="#000"/><rect x="13" y="1" width="7" height="7" fill="#000"/><rect x="1" y="13" width="7" height="7" fill="#000"/></svg>',
    ttl_seconds: 90,
  }),
  listServerUsers: async () => [
    { id: "usr-admin-1", username: "admin", role: "admin", disabled: false },
  ],
  machineAccount: async () => demoCompteMachine,
  setMachineAccount: async (userId) => {
    demoCompteMachine = userId ? { id: userId, username: "admin", role: "admin" } : null;
    return demoCompteMachine;
  },
  machineAccountPassword: async () => {},
  machineAccountDevices: async () => ({
    devices: demoAppareils,
    geolocation: false,
    attribution: "IP Geolocation by DB-IP (https://db-ip.com)",
  }),
  machineAccountRevoke: async (tokenId) => {
    demoAppareils = demoAppareils.map((d) =>
      d.token_id === tokenId ? { ...d, revoked_at: new Date().toISOString() } : d,
    );
  },
  installGeolocation: async () => {},
  createServerUser: async () => {
    demoServeur = { ...demoServeur, accounts: demoServeur.accounts + 1, blocker: null };
    return demoServeur;
  },
  deleteServerUser: async () => ({
    running: false,
    bind: "0.0.0.0",
    port: 7474,
    url: "",
    accounts: 0,
    fingerprint: null,
    blocker: "Aucun compte n'existe.",
  }),
  providerApiStatus: async () => ({ ...demoApi }),
  soutienEtat: async () => ({
    proposer: true,
    login: "demo",
    depots: ["Locaryn/Locaryn", "Locaryn/morph-exemple"],
  }),
  soutienRepondre: async (choix) => ({
    etoiles: choix === "tout" ? 14 : choix === "oui" ? 3 : 0,
    echecs: 0,
  }),
  gitReglages: async () => ({ ...demoGit }),
  secretsLister: async () => [...demoSecrets],
  secretDefinir: async (nom, libelle) => {
    demoSecrets = [
      ...demoSecrets.filter((s) => s.nom !== nom),
      { nom, libelle, cree_le: new Date().toISOString() },
    ];
  },
  secretEffacer: async (nom) => {
    demoSecrets = demoSecrets.filter((s) => s.nom !== nom);
  },
  setGitReglages: async (r) => {
    demoGit = { ...r };
  },
  setProviderApi: async (enabled) => {
    demoApi = { ...demoApi, enabled };
    return { ...demoApi };
  },
  listApiKeys: async () => [...demoCles],
  createApiKey: async (label) => {
    const id = `cle-${demoCles.length + 1}`;
    demoCles = [
      ...demoCles,
      {
        id,
        label: label || null,
        hint: "_a1b2c",
        created_at: new Date().toISOString(),
        last_used_at: null,
        expires_at: null,
      },
    ];
    return { id, token: "locaryn_demo_0123456789abcdef", expires_at: null };
  },
  revokeApiKey: async (id) => {
    demoCles = demoCles.filter((c) => c.id !== id);
  },
  provisioning: async () => null,

  signIn: async (serverUrl, username) => ({
    server_url: serverUrl,
    username,
    token: "demo",
  }),
  announcePairing: async () => true,
  confirmPairing: async (serverUrl, _pairingCode) => ({
    server_url: serverUrl,
    username: "desktop",
    token: "demo",
  }),
  currentSession: async () => null,
  signOut: async () => {},
  // Signature étendue : le démo ignore les identifiants comme le vrai.
  installClientCertificateFromUrl: async (_certUrl, _caUrl, _auth?) => ({
    installed: true,
    issued_to: "demo",
    path: null,
    authority_installed: false,
  }),

  clientCertificateStatus: async () => ({
    installed: false,
    issued_to: null,
    path: null,
    authority_installed: false,
  }),
  installClientCertificate: async () => ({
    installed: true,
    issued_to: "demo",
    path: "C:/…/client-tls/client.pem",
    authority_installed: false,
  }),
  removeClientCertificate: async () => ({
    installed: false,
    issued_to: null,
    path: null,
    authority_installed: false,
  }),
  listServers: async () => [],
  forgetServer: async () => {},
  getSavedPassword: async () => null,
  setSavedPassword: async () => {},

  espaceDisqueModeles: async () => ({
    mount: "D:\\",
    total_bytes: 1_000_000_000_000,
    free_bytes: 56_489_000_000,
    is_current: true,
  }),
  storageInfo: async () => ({
    root: "C:/Users/you/.locaryn/data",
    configured: false,
    total_bytes: 41_231_686_042,
    entries: [
      {
        key: "models",
        label: "Modèles (poids)",
        path: "C:/Users/you/.locaryn/data/models",
        size_bytes: 41_284_378_624,
        exists: true,
        outside_root: false,
      },
      {
        key: "bin",
        label: "Moteurs (llama.cpp, sd.cpp)",
        path: "C:/Users/you/.locaryn/data/bin",
        size_bytes: 322_961_408,
        exists: true,
        outside_root: false,
      },
      {
        key: "tmp",
        label: "Fichiers temporaires",
        path: "C:/Users/you/.locaryn/data/tmp",
        size_bytes: 0,
        exists: false,
        outside_root: false,
      },
      {
        key: "free_chats",
        label: "Pièces jointes des chats",
        path: "C:/Users/you/.locaryn/data/free_chats",
        size_bytes: 12_582_912,
        exists: true,
        outside_root: false,
      },
    ],
    db_path: "C:/Users/you/.locaryn/data/locaryn.db",
    db_bytes: 4_194_304,
    cleanup_warnings: [],
    drives: [
      { mount: "C:\\", total_bytes: 511_000_000_000, free_bytes: 1_288_490_188, is_current: true },
      {
        mount: "D:\\",
        total_bytes: 1_000_000_000_000,
        free_bytes: 56_489_000_000,
        is_current: false,
      },
    ],
  }),
  setStorageRoot: async (newRoot) => ({
    root: newRoot,
    configured: true,
    total_bytes: 0,
    entries: [],
    drives: [],
    db_path: "C:/Users/you/.locaryn/data/locaryn.db",
    db_bytes: 4_194_304,
    cleanup_warnings: [],
  }),
  cleanTemp: async () => 8_589_934_592,
  donneesLocaryn: async () => [
    { cle: "reglages", octets: 709_000_000, complet: true, dossiers: ["C:/Users/you/.locaryn"] },
    { cle: "modeles", octets: 41_284_378_624, complet: true, dossiers: ["D:/Locaryn/models"] },
    { cle: "moteurs", octets: 7_322_961_408, complet: false, dossiers: ["D:/Locaryn/bin"] },
    { cle: "creations", octets: 12_582_912, complet: true, dossiers: ["D:/Locaryn/free_chats"] },
  ],
  remettreAZero: async () => {
    throw new Error("Mode aperçu navigateur : rien à effacer.");
  },

  listConnectorTypes: async () => demoConnectorTypes,

  // Mémoire de démonstration : de vraies entrées, pour que l'écran se
  // travaille dans un navigateur sans base derrière.
  listModelMetrics: async () => [
    {
      model: "Qwen3-4B-Instruct-2507-Q4_K_M.gguf",
      kind: "chat",
      samples: 12,
      avg_tokens_per_second: 35.1,
      avg_duration_ms: null,
      last_measured_at: new Date().toISOString(),
    },
  ],
  listMemory: async () => demoUserMemory,
  remember: async (group, title, detail) => {
    const existante = demoUserMemory.find(
      (m) => m.group === group && m.title.toLowerCase() === title.toLowerCase(),
    );
    if (existante) {
      if (detail && !existante.details.some((d) => d.toLowerCase() === detail.toLowerCase())) {
        existante.details = [...existante.details, detail];
      }
      existante.updated_at = new Date().toISOString();
      return existante;
    }
    const entry = demoMemoryEntry(group, title, detail || title, detail ? [detail] : []);
    demoUserMemory = [entry, ...demoUserMemory];
    return entry;
  },
  setMemorySummary: async (id, summary) => {
    demoUserMemory = demoUserMemory.map((m) =>
      m.id === id ? { ...m, summary, updated_at: new Date().toISOString() } : m,
    );
    return demoUserMemory.find((m) => m.id === id) as MemoryEntry;
  },
  renameMemoryEntry: async (id, title) => {
    demoUserMemory = demoUserMemory.map((m) =>
      m.id === id ? { ...m, title, updated_at: new Date().toISOString() } : m,
    );
    return demoUserMemory.find((m) => m.id === id) as MemoryEntry;
  },
  setMemoryGroup: async (id, group) => {
    demoUserMemory = demoUserMemory.map((m) =>
      m.id === id ? { ...m, group, updated_at: new Date().toISOString() } : m,
    );
    return demoUserMemory.find((m) => m.id === id) as MemoryEntry;
  },
  removeMemoryDetail: async (id, detail) => {
    demoUserMemory = demoUserMemory.map((m) =>
      m.id === id
        ? {
            ...m,
            details: m.details.filter((d) => d !== detail),
            updated_at: new Date().toISOString(),
          }
        : m,
    );
    return demoUserMemory.find((m) => m.id === id) as MemoryEntry;
  },
  forgetMemory: async (id) => {
    demoUserMemory = demoUserMemory.filter((m) => m.id !== id);
  },
  forgetAllMemory: async () => {
    const n = demoUserMemory.length;
    demoUserMemory = [];
    return n;
  },
  forceMemorySort: async () => {
    throw new Error("Mode aperçu navigateur : le tri a besoin d'un modèle chargé.");
  },
  memorySortReady: async () => false,
  memorySortStatus: async () => ({
    running: false,
    phase: "",
    conversationsTotal: 0,
    conversationsDone: 0,
    tasksTotal: 0,
    tasksDone: 0,
    factsLearned: 0,
    cardsMerged: 0,
    suggestionsWritten: 0,
    recent: [],
    finished: false,
    error: null,
    unloadInSecs: null,
  }),
  welcomeSuggestions: async () => ({ simple: [], expert: [] }),
  runMemoryCommand: async () => ({
    summary: "Mode aperçu navigateur : la boîte de commande a besoin d'un moteur actif.",
    applied: 0,
    entries: demoUserMemory,
  }),
  listExtensions: async () => demoExtensions,
  listCapabilities: async () => [],
  coreStatus: async (id) => ({
    id,
    state: "running",
    driver: "responses",
    api_url: "http://127.0.0.1:18789/v1/responses",
  }),
  coreStart: async (id) => ({
    id,
    state: "running",
    driver: "responses",
    api_url: "http://127.0.0.1:18789/v1/responses",
  }),
  coreStop: async (id) => ({
    id,
    state: "stopped",
    driver: "responses",
    api_url: "http://127.0.0.1:18789/v1/responses",
  }),
  coreSkills: async () => [
    {
      slug: "home-assistant",
      name: "Home Assistant",
      description: "Contrôle de Home Assistant : états, scènes, automatisations.",
      verified: true,
    },
    {
      slug: "calendar",
      name: "Calendrier",
      description: "Lecture et gestion d'agendas.",
      verified: false,
    },
    {
      slug: "web-search",
      name: "Recherche web",
      description: "Recherche sur le web et extraction de contenu.",
      verified: false,
    },
  ],
  coreInstallSkill: async (_id, slug) => `skill « ${slug} » installé (démo)`,
  getExtensionMcpServers: async () => [],
  setExtensionMcpServers: async () => [],
  installExtension: async (source) => {
    await demoInstallProgress(source);
    const entry = demoCatalog.find((c) => c.install_source === source);
    const created: InstalledExtension = {
      id: `demo-${demoExtensions.length + 1}`,
      name: entry?.name ?? "extension-demo",
      display_name: entry?.display_name ?? "Extension démo",
      version: entry?.version ?? "1.0.0",
      api_version: "0.1",
      description: entry?.description ?? null,
      author: entry?.author ?? null,
      homepage: entry?.homepage ?? null,
      kind: "plugin",
      scope: "user",
      ecosystem: entry?.ecosystem ?? "locaryn",
      source,
      install_dir: `~/.locaryn/plugins/${entry?.name ?? "extension-demo"}`,
      enabled: false,
      components: {
        skills: 1,
        commands: 2,
        agents: 0,
        rules: 1,
        hooks: 0,
        mcp_servers: 1,
        lsp_adapters: 0,
        figures: 0,
      },
      permissions: [
        { permission: "mcp", reason: "Lancer son serveur MCP", granted: false },
        { permission: "files_read", reason: "Lire le projet", granted: false },
      ],
      load_errors: [],
      capabilities: [],
      ui: { nav_items: [], studio_tabs: [] },
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    demoExtensions = [...demoExtensions, created];
    if (entry) entry.installed = true;
    return created;
  },
  setExtensionEnabled: async (id, enabled) => {
    demoExtensions = demoExtensions.map((e) => (e.id === id ? { ...e, enabled } : e));
    return demoExtensions;
  },
  setExtensionPermissions: async (id, granted) => {
    demoExtensions = demoExtensions.map((e) =>
      e.id === id
        ? {
            ...e,
            permissions: e.permissions.map((p) => ({
              ...p,
              granted: granted.includes(p.permission),
            })),
          }
        : e,
    );
    return demoExtensions;
  },
  updateExtension: async (id) => {
    const existing = demoExtensions.find((e) => e.id === id);
    if (!existing) throw new Error("extension introuvable");
    const [major, ...rest] = existing.version.split(".");
    const version = `${(Number(major) || 0) + 1}.${rest.join(".") || "0"}`;
    const updated = { ...existing, version, updated_at: new Date().toISOString() };
    demoExtensions = demoExtensions.map((e) => (e.id === id ? updated : e));
    return updated;
  },
  updateExtensionSource: async (id, source) => {
    const existing = demoExtensions.find((e) => e.id === id);
    if (!existing) throw new Error("extension introuvable");
    const [major, ...rest] = existing.version.split(".");
    const version = `${(Number(major) || 0) + 1}.${rest.join(".") || "0"}`;
    const updated = { ...existing, source, version, updated_at: new Date().toISOString() };
    demoExtensions = demoExtensions.map((e) => (e.id === id ? updated : e));
    return updated;
  },
  checkExtensionUpdates: async () => [],
  reloadExtensions: async () => demoExtensions,
  previewExtensionSource: async (source) => ({
    manifest_file: "morph.json",
    ecosystem: "claude_code",
    name: source.split("/").pop() ?? "demo-plugin",
    version: "1.2.0",
    description: "Plugin de démonstration — aperçu avant installation.",
    author: "démo",
    requested_permissions: ["shell", "files_read"],
    mcp_servers: [
      {
        name: "demo-fs",
        command: "npx -y @modelcontextprotocol/server-filesystem",
        url: null,
      },
      { name: "demo-web", command: null, url: "https://demo.example.com/mcp" },
    ],
  }),
  removeExtension: async (id) => {
    demoExtensions = demoExtensions.filter((e) => e.id !== id);
    return demoExtensions;
  },
  getExtensionConfig: async (id) => demoExtensionConfigs[id] ?? { schema: null, values: {} },
  setExtensionConfig: async (id, values) => {
    const current = demoExtensionConfigs[id] ?? { schema: null, values: {} };
    const next = { ...current, values: { ...current.values, ...values } };
    demoExtensionConfigs[id] = next;
    return next;
  },
  listExtensionCommands: async () =>
    demoExtensions
      .filter((e) => e.enabled)
      .flatMap((e) => [
        { name: `${e.name}:review`, plugin: e.name, description: "Relire le diff", arguments: [] },
      ]),
  resolveExtensionCommand: async (name, args) => `[${name}] ${args}`.trim(),
  readExtensionAsset: async (_extensionId, _assetPath) => "",
  refreshExtensionAsset: async (_extensionId, _assetPath) => "",
  browseExtensionCatalog: async (opts) => {
    const q = (opts?.query ?? "").toLowerCase();
    const entries = demoCatalog
      .filter((e) => !opts?.ecosystem || e.ecosystem === opts.ecosystem)
      .filter(
        (e) =>
          !q ||
          e.display_name.toLowerCase().includes(q) ||
          (e.description ?? "").toLowerCase().includes(q),
      )
      .slice(0, opts?.limit ?? 60);
    return {
      entries,
      sources: demoSourceStatuses,
      fetched_at: new Date().toISOString(),
      stale: false,
    };
  },
  refreshExtensionCatalog: async () => {
    await sleep(600);
    return {
      entries: demoCatalog,
      sources: demoSourceStatuses,
      fetched_at: new Date().toISOString(),
      stale: false,
    };
  },
  listCatalogSources: async () => demoSources,
  addCatalogSource: async (spec) => {
    const [owner, repo] = spec.replace(/^https?:\/\/github\.com\//, "").split("/");
    demoSources = [
      ...demoSources,
      {
        id: `claude-code:${owner}/${repo}`,
        label: `${owner}/${repo}`,
        ecosystem: "claude_code",
        url: `https://raw.githubusercontent.com/${owner}/${repo}/HEAD/.claude-plugin/marketplace.json`,
        builtin: false,
        enabled: true,
      },
    ];
    return demoSources;
  },
  setCatalogSourceEnabled: async (id, enabled) => {
    demoSources = demoSources.map((s) => (s.id === id ? { ...s, enabled } : s));
    return demoSources;
  },
  removeCatalogSource: async (id) => {
    demoSources = demoSources.filter((s) => s.id !== id || s.builtin);
    return demoSources;
  },

  travelStatus: async () => ({
    active: false,
    provider: null,
    link: null,
    qr_svg: null,
    blocker: "Le partage réseau n'est pas actif. [démo]",
  }),
  travelRelays: async () => [
    {
      id: "cloudflare",
      label: "Cloudflare",
      installed: false,
      needs_account: false,
      install_hint:
        "Installez cloudflared (winget install Cloudflare.cloudflared). Aucun compte requis.",
      account_ready: true,
      sign_in: "none",
      download_url:
        "https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/",
      login_url: null,
    },
    {
      id: "ngrok",
      label: "ngrok",
      installed: false,
      needs_account: true,
      install_hint:
        "Installez ngrok depuis ngrok.com, puis « ngrok config add-authtoken <jeton> ».",
      account_ready: false,
      sign_in: "paste_token",
      download_url: "https://ngrok.com/download",
      login_url: "https://dashboard.ngrok.com/get-started/your-authtoken",
    },
    {
      id: "devtunnel",
      label: "Tunnels Microsoft",
      installed: false,
      needs_account: true,
      install_hint: "Installez devtunnel, puis « devtunnel user login ».",
      account_ready: false,
      sign_in: "command",
      download_url: "https://learn.microsoft.com/azure/developer/dev-tunnels/get-started",
      login_url: null,
    },
  ],
  travelRelaySignIn: async () => {},
  setTravelMode: async () => ({
    active: false,
    provider: null,
    link: null,
    qr_svg: null,
    blocker: null,
  }),
  pairingCode: async (mode) => ({
    mode,
    url: mode === "local" ? "http://192.168.1.20:7474" : "https://exemple.invalide:7474",
    // Un damier plutot qu'un vrai code : il ne mene nulle part, et il suffit
    // a ce que l'ecran se regarde. Un `qr_svg` vide masquait tout le panneau.
    qr_svg:
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8" width="180" height="180" shape-rendering="crispEdges"><rect width="8" height="8" fill="#fff"/><path fill="#000" d="M0 0h3v3H0zM5 0h3v3H5zM0 5h3v3H0zM4 4h1v1H4zM6 4h1v1H6zM4 6h1v1H4zM6 6h1v1H6zM1 1h1v1H1zM6 1h1v1H6zM1 6h1v1H1z"/></svg>',
    pairing_code: "",
    pairing_ttl_seconds: 120,
  }),
  systemPrompt: async () => ({ texte: null, envoye: "" }),
  setSystemPrompt: async (texte) => ({ texte, envoye: texte ?? "" }),
  sessionTrust: async () => ({
    effective: "untrusted",
    override_value: null,
    project: "untrusted",
  }),
  setSessionTrust: async (_sessionId, trust) => trust ?? "untrusted",
  defaultTrust: async () => "untrusted",
  setDefaultTrust: async (trust) => trust,
  listDebridedModels: async () => [],
  toggleModelDebridage: async () => [],
  microModel: async () => ({ model: null, available: ["Qwen3-1.7B-Q4_K_M.gguf"] }),
  setMicroModel: async (model) => ({ model, available: ["Qwen3-1.7B-Q4_K_M.gguf"] }),

  listSkills: async () => [
    {
      name: "docx",
      description: "Créer, lire ou modifier un document Word (.docx).",
      source: "Locaryn",
    },
    {
      name: "pdf",
      description: "Lire, extraire, créer, fusionner ou remplir des PDF.",
      source: "Locaryn",
    },
    {
      name: "pptx",
      description: "Créer, lire ou modifier une présentation PowerPoint.",
      source: "Locaryn",
    },
    { name: "xlsx", description: "Créer, lire ou modifier un classeur Excel.", source: "Locaryn" },
  ],

  // Un connecteur d'exemple : de quoi voir les écrans et la mention « @ ».
  listMcpServers: async () => [
    {
      name: "Roblox_Studio",
      transport: "stdio",
      target: "rbx-studio-mcp --stdio",
      running: true,
      auto_start: true,
      env: {},
      tools: ["list_roblox_studios", "run_code", "insert_model", "get_studio_state"],
      disabled_tools: [],
    },
  ],
  appReady: async () => {},
  listMcpTools: async () => [
    {
      name: "get_script",
      description: "Lit le code d'un script.",
      enabled: true,
      read_only: true,
      destructive: false,
    },
    {
      name: "run_code",
      description: "Exécute du code Luau dans Studio.",
      enabled: true,
      read_only: false,
      destructive: false,
    },
    {
      name: "delete_instance",
      description: "Supprime un objet et ses enfants.",
      enabled: false,
      read_only: false,
      destructive: true,
    },
  ],
  setMcpDisabledTools: async () => {},
  addMcpServer: async () => [],
  // Mode démo (navigateur, sans Tauri) : même forme de réponse que le vrai
  // service, pour que l'écran de relecture se voie sans application.
  previewMcpJson: async (text) => {
    const root = JSON.parse(text) as { mcpServers?: Record<string, Record<string, unknown>> };
    return Object.entries(root.mcpServers ?? {}).map(([name, e]) => ({
      name,
      transport: typeof e.url === "string" ? ("http" as const) : ("stdio" as const),
      target:
        typeof e.url === "string"
          ? e.url
          : [e.command, ...((e.args as string[] | undefined) ?? [])].join(" "),
      env_keys: Object.keys((e.env as object | undefined) ?? {}),
      header_keys: Object.keys((e.headers as object | undefined) ?? {}),
      exists: false,
    }));
  },
  importMcpJson: async () => ({ servers: [], imported: [], errors: [] }),
  removeMcpServer: async () => [],
  startMcpServer: async () => [
    "get_conversations",
    "get_messages",
    "send_message",
    "send_snap",
    "send_voice_note",
    "list_friends",
    "voice_call",
    "end_call",
    "call_status",
    "active_call",
  ],
  stopMcpServer: async () => {},
  saveAudioAs: async (sourcePath, destinationPath) => {
    // Browser preview fallback: trigger a normal download when no native
    // filesystem command is available.
    const link = document.createElement("a");
    link.href = sourcePath;
    link.download = destinationPath.split(/[\\/]/).pop() || "note-vocale.wav";
    document.body.appendChild(link);
    link.click();
    link.remove();
  },
  saveImageAs: async (sourcePath, destinationPath) => {
    const link = document.createElement("a");
    link.href = sourcePath;
    link.download = destinationPath.split(/[\\/]/).pop() || "image.png";
    document.body.appendChild(link);
    link.click();
    link.remove();
  },
  approveToolCall: async (decision) => {
    // Demo mode: simulate the roundtrip so the UI's pending state clears.
    await sleep(150);
    if (typeof window !== "undefined") {
      // eslint-disable-next-line no-console
      console.info(`[demo approve] ${decision.decision} ${decision.tool} -> ${decision.scope}`);
    }
  },

  async updateProviderModelParams(_params) {
    // Demo: no-op, params not persisted in browser mode.
  },
  async modelRecommendation() {
    return null;
  },
  async contextStatus() {
    return { configured: 8192, running: 8192, cap: 32768 };
  },
  async compressChatContext() {
    // Demo: rien a compresser, la conversation n'est pas persistee.
    return 0;
  },
  async runtimeCapabilities() {
    return {
      runtime_installed: true,
      runtime_version: "b11003",
      chat: true,
      vision: false,
      embeddings: true,
      image_gen: true,
      finetune: true,
      distributed: true,
      speculative_decoding: true,
      kv_quant: true,
      weight_formats: ["GGUF"],
      unavailable: [
        "AWQ / EXL2 / GPTQ (nécessite ExLlamaV2 / vLLM)",
        "PagedAttention / vLLM (serveur GPU séparé)",
        "FlexGen : streaming SSD orchestré (mmap seul = lent)",
        "TurboQuant KV 3-bit (papier Google réel, mais non mergé dans llama.cpp)",
        "Entraînement LoRA/QLoRA, distillation, pruning (pile Python : Unsloth/PEFT)",
      ],
    };
  },
  async listLoraAdapters() {
    return [];
  },
  async setLoraAdapters(_scales) {},
  async ragIndexText(_projectId, source, text) {
    const n = Math.max(1, Math.ceil(text.length / 1000));
    return {
      chunk_count: n,
      dim: 2560,
      embed_model: "demo-model",
      sources: [{ source, chunks: n }],
    };
  },
  async ragStatus() {
    return { chunk_count: 0, dim: 0, embed_model: "", sources: [] };
  },
  async ragClear() {},
  async ragSearch(_projectId, query) {
    return [{ source: "demo.md", text: `(demo) extrait pertinent pour « ${query} »`, score: 0.82 }];
  },
  async listInferenceEngines() {
    return [] as InferenceEngineInfo[];
  },
  async startInferenceEngine(engine: string) {
    throw new Error(`Aucun socle local : impossible de démarrer « ${engine} » ici.`);
  },
  async stopInferenceEngine() {},
  async inferenceEngineLog() {
    return "";
  },
  async verifierIdentite() {
    return "indisponible" as const;
  },
  async coffreGarder(valeur: string, nature: string) {
    return { id: "demo", nature, debut: valeur.slice(0, 4), longueur: valeur.length, ajoute: 0 };
  },
  async coffreListe() {
    return [];
  },
  async coffreReveler() {
    return null;
  },
  async coffreOublier() {},
  async mlxEtat() {
    return {
      disponible: false,
      installe: false,
      moteur: "ext:mlx",
      memoireGpuGo: 0,
      conseilles: [],
    };
  },
  async mlxInstaller() {},
  async llamaRuntimeStatus() {
    return {
      installed: true,
      version: "b11003",
      up_to_date: true,
      pinned: "b11003",
      path: "C:/Users/you/.locaryn/data/bin/llama",
    };
  },
  async setupLlamaRuntime(_variant, onProgress) {
    for (const pct of [5, 25, 60, 90, 100]) {
      await sleep(250);
      onProgress?.(pct, pct < 100 ? "Téléchargement du runtime…" : "Runtime installé");
    }
    return {
      installed: true,
      version: "b11003",
      up_to_date: true,
      pinned: "b11003",
      path: "C:/Users/you/.locaryn/data/bin/llama",
    };
  },
  async signalerActivite() {},
  async ejectDelay() {
    return demoDelaiEjection;
  },
  async setEjectDelay(secs: number) {
    demoDelaiEjection = secs;
    return secs;
  },
  async modelResidency() {
    return demoResidencyStatus();
  },
  async checkModelFit(model) {
    return demoFit(model, demoCaution);
  },
  async serveursModeles() {
    return [];
  },
  async serveurModelesAjouter(): Promise<ServeurModeles> {
    throw new Error("Disponible dans l'application de bureau.");
  },
  async serveurModelesRetirer() {},
  async cloudProviders() {
    return demoCloudProviders.map((p) => ({
      ...p,
      has_key: demoCloudState.key.length > 0,
      has_dashboard_password: demoCloudState.running,
      model_count: demoCloudModels.length,
      updated_at: new Date().toISOString(),
      active_model: demoCloudState.model,
    }));
  },
  async cloudProviderSetKey(_provider, key) {
    if (!key.trim()) throw new Error("La clé est vide.");
    demoCloudState.key = key.trim();
  },
  async cloudProviderClearKey() {
    demoCloudState.key = "";
    demoCloudState.model = null;
  },
  async cloudProviderDeleteModel() {},
  async rememberSessionModel() {},
  async applySessionModel() {
    return false;
  },
  async cloudProviderModels() {
    // Un catalogue distant met un instant à répondre : sans ce délai, l'état
    // de chargement de l'écran ne se voit jamais.
    await new Promise((r) => setTimeout(r, 250));
    return demoCloudModels;
  },
  async cloudProviderAccount() {
    return { logged_in: false, detail: "Disponible dans l'application de bureau." };
  },
  async cloudProviderStatus(provider) {
    const p = demoCloudProviders.find((x) => x.id === provider);
    const label = p?.label ?? provider;
    return {
      running: demoCloudState.running,
      installed: demoCloudState.installed,
      detail: demoCloudState.running
        ? `${label} répond sur ${p?.api_url ?? ""}.`
        : demoCloudState.installed
          ? `${label} est installée mais ne répond pas. Démarrez-la depuis ce dossier.`
          : `${label} n'est pas installée. Locaryn peut l'installer dans ${p?.gateway_dir ?? "son dossier"} — plusieurs centaines de mégaoctets, et quelques minutes.`,
      dashboard_url: p?.dashboard_url ?? null,
    };
  },
  async cloudProviderDiagnostic(provider) {
    const label = demoCloudProviders.find((x) => x.id === provider)?.label ?? provider;
    const { running, installed } = demoCloudState;
    const etape = (
      id: string,
      titre: string,
      fait: boolean,
      detail: string,
      geste?: GestePasserelle,
    ): EtapePasserelle => ({ id, titre, etat: fait ? "ok" : "attente", detail, geste });
    return {
      running,
      busy: false,
      etapes: [
        etape("autorisation", "Autorisation", true, "Accordée."),
        etape(
          "installation",
          "Installation",
          installed,
          installed ? `${label} est installée.` : "À faire une fois : quelques minutes.",
          installed ? undefined : "demarrer",
        ),
        etape(
          "demarrage",
          "Démarrage",
          running,
          running ? "Elle répond." : installed ? "Elle est éteinte." : "Après l'étape précédente.",
          installed && !running ? "demarrer" : undefined,
        ),
      ],
      comptes: [],
      modeles: running ? demoCloudModels.length : 0,
      gratuits: 0,
      reprise: false,
      rapport: `${label} (démonstration)`,
    };
  },
  async cloudProviderRepair(provider) {
    demoCloudState.installed = false;
    return demoCore.cloudProviderStart(provider);
  },
  async cloudProviderInstall(provider) {
    // Une installation par gestionnaire de paquets prend du temps : sans ce
    // délai, l'état « installation… » de l'écran ne se voit jamais.
    await new Promise((r) => setTimeout(r, 1200));
    demoCloudState.installed = true;
    const p = demoCloudProviders.find((x) => x.id === provider);
    return `${p?.label ?? provider} est installée.`;
  },
  async cloudProviderStart(provider) {
    // Démarrer installe d'abord quand le programme manque : c'est un
    // enchaînement qui n'a qu'une issue possible.
    if (!demoCloudState.installed) await demoCore.cloudProviderInstall(provider);
    await new Promise((r) => setTimeout(r, 900));
    demoCloudState.running = true;
    // Comme l'application : la clé est demandée à la passerelle dès qu'elle
    // répond, sans que l'utilisateur ait à la recopier.
    if (!demoCloudState.key) demoCloudState.key = "demo-cle-obtenue";
    return demoCore.cloudProviderStatus(provider);
  },
  async cloudProviderOpenDashboard(provider) {
    const p = demoCloudProviders.find((x) => x.id === provider);
    return p?.dashboard_url ?? "";
  },
  async cloudProviderStop(provider) {
    await new Promise((r) => setTimeout(r, 600));
    demoCloudState.running = false;
    return demoCore.cloudProviderStatus(provider);
  },
  async cloudProviderDashboardPassword() {
    // Un mot de passe n'existe qu'une fois la passerelle démarrée une
    // première fois : c'est à ce moment que l'application le génère.
    return demoCloudState.running ? "demo-7c41e09b2fa8" : null;
  },
  async cloudProviderSelect(provider, model) {
    // Le refus sans clé est réel, pas décoratif : c'est le seul garde-fou qui
    // évite un appel payant sans authentification. Il ne vaut que pour un
    // fournisseur qui en exige une, comme dans l'application.
    const exigee = demoCloudProviders.find((x) => x.id === provider)?.key_required ?? true;
    if (exigee && !demoCloudState.key)
      throw new Error(
        `Aucune clé enregistrée pour ${provider}. Ouvrez son dossier dans « Mes modèles » et collez votre clé avant de choisir un modèle.`,
      );
    demoCloudState.model = model;
    // Le fournisseur actif bascule sur le distant, comme en vrai : sans cela,
    // le nom affiché sous le champ de saisie resterait celui du modèle local.
    const p = demoCloudProviders.find((x) => x.id === provider);
    demoProviders = [
      {
        id: `demo-cloud-${provider}`,
        kind: "remote",
        engine: "open_ai_compat",
        endpoint: p?.api_url ?? "",
        model,
        is_active: true,
        status: "healthy",
        config: { cloud_provider: provider },
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
    ];
    demoHealth.active_provider = {
      kind: "remote",
      engine: "open_ai_compat",
      endpoint: p?.api_url ?? "",
      model,
    };
  },
  async llmfitHardware() {
    return demoHardware;
  },
  async llmfitCatalog(entries) {
    return entries.map((entry) => demoFit(entry.id, demoCaution, entry.parameters_b));
  },
  async loadChatModel(model, force) {
    const fit = demoFit(model, demoCaution);
    // Le refus est réel, pas décoratif : sans lui, l'écran de garde-fou
    // serait impossible à voir autrement qu'en production.
    if (fit.verdict === "refuse" && !force) throw new Error(fit.message);
    // Un chargement instantané cacherait l'animation qu'on cherche à vérifier.
    await new Promise((r) => setTimeout(r, 1400));
    demoResident = { model, pinned: true, since: Date.now() };
    return demoResidencyStatus();
  },
  async refusAvantEnvoi() {
    const model = demoProviders.find((p) => p.is_active)?.model ?? null;
    if (!model || demoResident.model === model) return null;
    const fit = demoFit(model, demoCaution);
    if (fit.verdict !== "refuse") return null;
    return { message: fit.message, model, level: demoCaution, overridable: fit.overridable };
  },
  async ejectChatModel() {
    await new Promise((r) => setTimeout(r, 300));
    demoResident = { model: null, pinned: false, since: Date.now() };
    return demoResidencyStatus();
  },
  async cloudUsageOf() {
    return null;
  },
  async tachesDistantes() {
    return {
      memoire: { actif: false, modele: null },
      titres: { actif: false, modele: null },
    };
  },
  async tachesDistantesEcrire() {},
  async ouvrirChemin() {},
  async journauxRassembler() {
    return "Locaryn (démo) — aucun journal dans l'aperçu web.";
  },
  async journauxDossier() {
    return "";
  },
  async rapportsEtat() {
    return { disponible: false, actif: false };
  },
  async rapportsRegler(actif) {
    return { disponible: false, actif };
  },
  async rapportsEnvoyer() {},
  async repondrePermissionWeb() {},
  async permissionsWebRetenues() {
    return [];
  },
  async permissionsWebOublier() {},
  async appTelephone() {
    return {
      url: "https://github.com/Locaryn/Locaryn/releases",
      qr_svg:
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10" fill="#fff"/><path d="M1 1h3v3h-3zM6 1h3v3h-3zM1 6h3v3h-3zM6 6h1v1h-1z" fill="#000"/></svg>',
    };
  },
  async decisionsEtat() {
    return { installe: false, en_cours: false, dossier: "", appareil: null, version: null };
  },
  async decisionsInstaller() {
    return { installe: true, en_cours: false, dossier: "", appareil: "cpu", version: "demo" };
  },
  async cautionReserves() {
    return {
      total_vram_gb: 8,
      total_ram_gb: 16,
      free_vram_gb: 7,
      free_ram_gb: 9,
      unified_memory: false,
      levels: [
        { level: "prudent" as CautionLevel, vram_gb: 1.48, ram_gb: 1.68 },
        { level: "equilibre" as CautionLevel, vram_gb: 0.85, ram_gb: 0.96 },
        { level: "risque" as CautionLevel, vram_gb: 0.53, ram_gb: 0.6 },
      ],
    };
  },
  async cautionLevel() {
    return demoCaution;
  },
  async setCautionLevel(level) {
    demoCaution = level;
  },
  async checkHardware() {
    return {
      total_ram_gb: 32,
      total_vram_gb: 12,
      recommended_size_label: "mid (14-35B)",
    };
  },
  async getInferenceConfig(): Promise<InferenceConfig> {
    return {
      profile: "balanced",
      gpu_layers: -1,
      kv_cache_type: "q8_0",
      context_length: 8192,
      flash_attention: true,
      cpu_threads: 0,
      batch_size: 512,
      use_turboquant: false,
      draft_model_path: "",
      use_mmap: true,
      parallel_slots: 1,
      n_cpu_moe: 0,
      rpc_servers: "",
      lora_adapters: [],
    };
  },
  async setInferenceConfig(_config, consent) {
    if (
      consent === false &&
      _config.lora_adapters.some((p) =>
        /nsfw|uncensored|pony|urpm|realisticvision|abyssorangemix|counterfeit/i.test(p),
      )
    ) {
      throw new Error(
        "Un ou plusieurs adaptateurs LoRA sont classés NSFW / sans garde-fous. Acceptez la responsabilité avant de sauvegarder. [demo]",
      );
    }
  },
  async getProfilePreset(profile): Promise<InferenceConfig> {
    const presets: Record<string, InferenceConfig> = {
      auto: {
        profile: "auto",
        gpu_layers: -1,
        kv_cache_type: "q8_0",
        context_length: 0,
        flash_attention: true,
        cpu_threads: 0,
        batch_size: 512,
        use_turboquant: false,
        draft_model_path: "",
        use_mmap: true,
        parallel_slots: 1,
        n_cpu_moe: 0,
        rpc_servers: "",
        lora_adapters: [],
      },
      eco: {
        profile: "eco",
        gpu_layers: 0,
        kv_cache_type: "f16",
        context_length: 4096,
        flash_attention: false,
        cpu_threads: 0,
        batch_size: 256,
        use_turboquant: false,
        draft_model_path: "",
        use_mmap: true,
        parallel_slots: 1,
        n_cpu_moe: 0,
        rpc_servers: "",
        lora_adapters: [],
      },
      balanced: {
        profile: "balanced",
        gpu_layers: -1,
        kv_cache_type: "q8_0",
        context_length: 8192,
        flash_attention: true,
        cpu_threads: 0,
        batch_size: 512,
        use_turboquant: false,
        draft_model_path: "",
        use_mmap: true,
        parallel_slots: 1,
        n_cpu_moe: 0,
        rpc_servers: "",
        lora_adapters: [],
      },
      performance: {
        profile: "performance",
        gpu_layers: -1,
        kv_cache_type: "q8_0",
        context_length: 16384,
        flash_attention: true,
        cpu_threads: 0,
        batch_size: 512,
        use_turboquant: false,
        draft_model_path: "",
        use_mmap: true,
        parallel_slots: 1,
        n_cpu_moe: 0,
        rpc_servers: "",
        lora_adapters: [],
      },
      turbo: {
        profile: "turbo",
        gpu_layers: -1,
        kv_cache_type: "q4_0",
        context_length: 32768,
        flash_attention: true,
        cpu_threads: 0,
        batch_size: 1024,
        use_turboquant: false,
        draft_model_path: "",
        use_mmap: true,
        parallel_slots: 1,
        n_cpu_moe: 0,
        rpc_servers: "",
        lora_adapters: [],
      },
      longctx: {
        profile: "longctx",
        gpu_layers: -1,
        kv_cache_type: "q4_0",
        context_length: 65536,
        flash_attention: true,
        cpu_threads: 0,
        batch_size: 1024,
        use_turboquant: false,
        draft_model_path: "",
        use_mmap: true,
        parallel_slots: 1,
        n_cpu_moe: 0,
        rpc_servers: "",
        lora_adapters: [],
      },
    };
    return presets[profile] ?? presets.balanced;
  },
  async openModelsFolder() {},
  // En démo (navigateur), un lien s'imite par ancre : #locaryn://install?src=…
  async pendingDeepLink() {
    const h = window.location.hash.replace(/^#/, "");
    return h.startsWith("locaryn://") ? h : null;
  },
};

// ============================================================================
// Export — pick the implementation based on the runtime
// ============================================================================

export const isTauri = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

/** Émis quand le modèle actif a pu changer (choix, suppression) : le sélecteur
 *  sous le champ de saisie relit. Il ne lisait qu'à l'ouverture du chat, et
 *  restait sur un modèle qu'on venait de supprimer. */
export const ACTIVE_MODEL_CHANGED = "locaryn:active-model-changed";

function annoncerModeleActif() {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(ACTIVE_MODEL_CHANGED));
}

/** "tauri" = real core, "demo" = browser demo data. */
export const coreMode: "tauri" | "demo" = isTauri ? "tauri" : "demo";

export const core: CoreApi = isTauri ? tauriCore : demoCore;
