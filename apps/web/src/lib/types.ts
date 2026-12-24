/** Ce que le service renvoie, tel que l'interface le lit. */

import type { TrustLevel } from "@locaryn/ui-core";

/** Une contribution d'interface déclarée par une extension. */
export interface ExtensionUiSlotContribution {
  id: string;
  slot: string;
  order?: number;
  type?: "button" | "widget" | "action" | "custom-element" | "script";
  label?: string;
  icon?: string | null;
  hint?: string | null;
  action?: string;
  value?: string;
  tag?: string;
  entry?: string;
  /** `desktop`, `mobile`, `web`. Absent ou vide : partout. */
  platforms?: string[];
  category?: string | null;
}

export interface ExtensionInstallee {
  name: string;
  display_name: string;
  version: string;
  description: string | null;
  enabled: boolean;
  capabilities: string[];
  ui?: {
    slots?: ExtensionUiSlotContribution[];
    nav_items?: { id: string; label: string; icon: string | null }[];
    studio_tabs?: { id: string; label: string; icon: string | null }[];
  };
}

/** Un modèle de génération, et s'il lui manque des fichiers pour tourner. */
export interface MediaModel {
  name: string;
  ready: boolean;
  missing: string[];
}

/** Un point d'avancement du téléchargement d'un modèle, comme la mise à jour. */
export interface ModelPullProgress {
  downloaded: number;
  /** Absent quand la taille n'est pas connue : barre indéterminée. */
  total: number | null;
  percentage: number | null;
  /** Une phase en cours : « Installation des compagnons… ». */
  message: string | null;
}

/** Une figure du serveur, vue du navigateur. */
export interface Figure {
  id: string;
  name: string;
  description: string;
  instructions: string;
  model: string | null;
  opening: string | null;
  uses_memory: boolean;
  tools: string[] | null;
}

/** Une conversation d'une figure, telle que l'écran la liste. */
export interface FigureSession {
  id: string;
  title: string | null;
  last_message_at: string | null;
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

/** Une extension installable, telle que le catalogue du serveur la décrit. */
export interface CatalogueEntry {
  id: string;
  name: string;
  display_name: string;
  description: string | null;
  ecosystem: string;
  install_source: string;
  installed: boolean;
}

/** Un fichier qu'une extension demande de télécharger avec un modèle. */
export interface MarketplaceDownload {
  url: string;
  file: string;
  label?: string;
}

/** Une variante d'un modèle du Marketplace. */
export interface MarketplaceVariant {
  size: string;
  tag: string;
  storageGb?: number;
  downloads?: MarketplaceDownload[];
}

/** Une famille de modèles du Marketplace (socle ou extension). */
export interface MarketplaceFamily {
  id: string;
  name: string;
  brand?: string;
  description?: string;
  marketplaceCapabilities?: string[];
  /** L'extension qui l'apporte ; absent pour le socle. */
  marketplaceOwner?: string;
  variants: MarketplaceVariant[];
}

/** Une catégorie, apportée par le socle ou par une extension active. */
export interface MarketplaceCategory {
  id: string;
  label: string;
  icon?: string;
  matches: string[];
}

/**
 * Le Marketplace tel que le serveur le sert : les modèles de conversation du
 * socle, plus ce que chaque extension active déclare. Rien n'est tenu dans la page.
 */
export interface CatalogueMarketplace {
  categories: MarketplaceCategory[];
  families: MarketplaceFamily[];
}

/** Ce que le modèle peut faire dans une conversation, et d'où cela vient. */
export interface SessionTrust {
  /** La permission effective : ce que la boucle d'outils recevra. */
  effective: TrustLevel;
  /** L'exception posée sur cette conversation ; `null` : héritée du projet. */
  override_value: TrustLevel | null;
  /** Ce que porte le projet, pour montrer d'où part l'héritage. */
  project: TrustLevel;
}

/** Un jeton du serveur : clé API développeur ou session d'appareil. */
export interface TokenInfo {
  id: string;
  kind: "session" | "api";
  label: string | null;
  /** Quelques caractères du milieu, pour reconnaître la sienne. */
  hint: string;
  created_at: string | null;
  last_used_at: string | null;
  expires_at: string | null;
  revoked_at: string | null;
}

/** Une connexion d'un appareil : heure, adresse et lieu (si la base est là). */
export interface DeviceConnection {
  at: string;
  ip: string | null;
  location: string | null;
  client: string;
  user_agent: string | null;
  method: string;
}

/** Un appareil du compte : une session et son historique de connexions. */
export interface DeviceInfo {
  token_id: string;
  label: string | null;
  client: string;
  created_at: string | null;
  last_used_at: string | null;
  expires_at: string | null;
  revoked_at: string | null;
  /** L'appareil d'où l'on regarde : on ne se déconnecte pas sans le savoir. */
  current: boolean;
  history: DeviceConnection[];
}

export interface DevicesReport {
  devices: DeviceInfo[];
  geolocation: boolean;
  attribution: string | null;
}

/** Un appareil ou un compte, tel que le service me voit. */
export interface MonCompte {
  username: string;
  role: string;
  /** Le compte de la machine elle-même : ni mot de passe, ni appareils. */
  local?: boolean;
}

/** Le service, avant même de s'y connecter. */
export interface InfoService {
  auth_required?: boolean;
  /** Le nom de l'ordinateur d'en face. */
  machine?: string;
  version?: string;
}

/** Une conversation, telle que les listes l'affichent. */
export interface Conversation {
  id: string;
  title: string;
  project_id: string;
  last_message_at: string | null;
}

/** Un projet ouvert sur le service. */
export interface Projet {
  id: string;
  name: string;
}

/** Un message enregistré, avec les outils que le modèle a appelés. */
export interface MessageEnregistre {
  id: string;
  role: "user" | "assistant" | "tool" | "system";
  content: string;
  tool_calls: { call_id: string; tool: string; args: unknown }[] | null;
  tool_call_id: string | null;
  created_at: string;
}

/** Ce qu'une conversation a produit : image, son, page. */
export interface Artefact {
  id: string;
  kind: string;
  title: string | null;
  created_at: string;
}

/** Une image ou un son rendu directement par une route de création. */
export interface MediaResult {
  name: string;
  mime: string;
  /** Les octets, en base64 : la page ne voit pas le disque du service. */
  data_base64: string;
}

/** Les rubriques de la mémoire. */
export type GroupeMemoire = "vous" | "sujets" | "zones" | "personnes";

/** Une chose que le service retient. */
export interface Souvenir {
  id: string;
  group: GroupeMemoire;
  title: string;
  summary: string;
  details: string[];
  source: string;
  created_at: string;
}

export interface PartDeContexte {
  key: string;
  tokens: number;
}

/** Ce que la conversation occupe de la fenêtre du modèle. */
export interface MesureContexte {
  used: number;
  /** `null` : aucun modèle chargé, le maximum n'est pas connu. */
  window: number | null;
  compressible: boolean;
  parts: PartDeContexte[];
  deferred_tokens: number;
  deferred_count: number;
}

/** Un outil qui attend l'accord de la personne, tel que le flux l'annonce. */
export interface DemandeAccord {
  call_id: string;
  tool: string;
  args: unknown;
  risk: "low" | "medium" | "high" | "critical";
  reason: string;
  diff: string | null;
}

/** Où en est un sous-agent de la conversation, tant que son équipe travaille. */
export interface SousAgent {
  /** Son fil, à suivre comme celui d'une conversation. */
  id: string;
  nom: string;
  etape: string | null;
  etat: "en_cours" | "attend_un_accord" | "fini" | "echec";
  actions: number;
  outil: { tool: string; args: unknown } | null;
  accord: DemandeAccord | null;
  secondes: number;
}

/** `once` : cet appel ; `session` : cette conversation ; `always` : toujours. */
export type PorteeAccord = "once" | "session" | "always";
