import type { InstalledExtension } from "../../lib/core";
import { type ResolvedSlotContribution, getSlotContributions } from "../extensions/SlotRegistry";

/** Les rubriques des réglages, natives. */
export type RubriqueNative =
  | "profile"
  | "devices"
  | "appearance"
  | "models"
  | "permissions"
  | "notifications"
  | "memory"
  | "conversations"
  | "phone"
  | "storage"
  | "engine"
  | "performance"
  | "projects"
  | "extensions"
  | "connectors"
  | "secrets"
  | "server"
  | "api-keys"
  | "about";

/** Une rubrique native, ou apportée par une extension. */
export type RubriqueId = RubriqueNative | `ext:${string}`;

export type Rubrique = {
  id: RubriqueId;
  label: string;
  /** Apportée par une extension qui tourne sur ce poste. */
  contribution?: ResolvedSlotContribution;
  /** Apportée par une extension qu'il reste à installer sur ce poste. */
  enAttente?: InstalledExtension;
};

/** Ce qu'une extension doit apporter pour que son modèle par défaut se règle. */
export const CAPACITES_VOIX: readonly string[] = ["voice-tts", "voice-cloning"];
export const CAPACITES_IMAGE: readonly string[] = ["image-gen", "image-editor"];

/** Dans l'ordre où on les cherche : soi, puis l'appareil, puis la technique. */
export const RUBRIQUES: (Rubrique & { id: RubriqueNative; simple?: boolean })[] = [
  { id: "profile", label: "Vous", simple: true },
  { id: "devices", label: "Sécurité", simple: true },
  { id: "appearance", label: "Apparence", simple: true },
  { id: "models", label: "Réponses", simple: true },
  { id: "permissions", label: "Autorisations", simple: true },
  { id: "notifications", label: "Notifications", simple: true },
  { id: "memory", label: "Mémoire", simple: true },
  { id: "conversations", label: "Conversations", simple: true },
  { id: "phone", label: "Téléphone", simple: true },
  { id: "storage", label: "Espace disque", simple: true },
  { id: "engine", label: "Moteur" },
  { id: "performance", label: "Performance" },
  { id: "projects", label: "Projets" },
  { id: "extensions", label: "Morphs" },
  { id: "connectors", label: "Connecteurs" },
  { id: "secrets", label: "Coffre" },
  { id: "server", label: "Serveur" },
  { id: "api-keys", label: "Clés d'API" },
  { id: "about", label: "À propos", simple: true },
];

/**
 * Le point d'extension des réglages : une extension y ajoute sa propre
 * rubrique, qu'elle dessine elle-même. L'application ne connaît ni son nom ni
 * ce qu'elle règle.
 */
export const SLOT_COMPTE = "settings.account";

/** Les rubriques apportées par les extensions, prêtes ou à installer. La clé
 *  suit le nom de l'extension et non son identifiant : installer le compagnon
 *  sur ce poste change l'identifiant, pas l'écran ouvert. */
export function rubriquesDesExtensions(extensions: InstalledExtension[]): Rubrique[] {
  const nomDe = (id: string) => extensions.find((e) => e.id === id)?.name ?? id;
  const pretes: Rubrique[] = getSlotContributions(extensions, SLOT_COMPTE).map((c) => ({
    id: `ext:${nomDe(c.extensionId)}:${c.id}`,
    label: c.label || c.extensionName,
    contribution: c,
  }));
  const enAttente: Rubrique[] = extensions
    .filter((e) => e.enabled && e.device_install_pending)
    .flatMap((e) =>
      (e.ui?.slots ?? [])
        .filter((s) => s.slot === SLOT_COMPTE)
        .map((s) => ({
          id: `ext:${e.name}:${s.id}` as const,
          label: s.label || e.display_name || e.name,
          enAttente: e,
        })),
    );
  return [...pretes, ...enAttente];
}
