import { type IconName, isIconName } from "@locaryn/ui-core";
import type { InstalledExtension } from "../lib/core";
import { getSlotContributions } from "./extensions/SlotRegistry";

export type NavItem = {
  id: string;
  label: string;
  icon: IconName;
  desc: string;
  /** If set, item is only rendered when at least one required capability is present. */
  requiredCapabilities?: string[];
  /**
   * If set, item is only rendered when at least one active extension
   * contributes to this UI slot — used instead of `requiredCapabilities`
   * when the view itself is a slot aggregator (Studio: any morph can add a
   * tab there under any capability string it invents, so gating on a fixed
   * capability whitelist drifts out of sync the moment a new capability
   * appears — e.g. `ssh-remote-exec`, absent from the old whitelist, left
   * the nav entry visible but the view itself capability-gated shut,
   * bouncing back to chat on every click. Checking the slot directly makes
   * the two consistent by construction).
   */
  requiredSlot?: string;
};

/**
 * Les destinations natives.
 *
 * Le studio d'entraînement n'en fait volontairement pas partie : c'est une
 * extension qui déclare son écran (`nav.drawer`), et il se rejoint aussi
 * depuis le catalogue de modèles, sur lequel il agit. L'application n'a pas à
 * connaître son nom.
 */
const BASE_NAV_ITEMS: NavItem[] = [
  {
    id: "chat",
    label: "Chat et agent",
    icon: "chat",
    desc: "Environnement de chat principal, exécution de code et prompts",
  },
  {
    id: "studio",
    label: "Studio de génération",
    icon: "studio",
    desc: "Image, vidéo, audio, musique, 3D et édition multimodale",
    // Le Studio est un pur agrégateur de slot (voir StudioView) : ce que
    // chaque morph y ajoute ne dépend d'aucune capacité fixe côté hôte.
    // Gater sur une liste de capacités devine ce que les morphs déclareront
    // et se désynchronise dès qu'un morph invente la sienne — gater sur la
    // présence réelle d'une contribution au slot ne peut pas driver.
    requiredSlot: "studio.tabs",
  },
  {
    id: "figures",
    label: "Figures",
    icon: "figures",
    desc: "Un rôle, ses consignes, ses conversations",
    requiredCapabilities: ["figures"],
  },
  {
    id: "batch",
    label: "Batch API (-50%)",
    icon: "speed",
    desc: "Traitement par lots asynchrone à moitié prix",
    requiredCapabilities: ["text-analysis", "batch-api"],
  },
  {
    id: "models",
    label: "Catalogue de modèles",
    icon: "marketplace",
    desc: "Découverte et installation de modèles locaux & HuggingFace",
  },
  {
    id: "installed",
    label: "Mes modèles installés",
    icon: "models",
    desc: "Gérer vos modèles locaux, ouvrir le dossier et sélection rapide",
  },
  {
    // Le marketplace des morphs et des skills. Il avait sa place dans le rail
    // (`03df1bf`) et l'a perdue quand le rail est passé sur cette liste
    // (`96b289d`) : l'entrée n'y figurait plus depuis `8cb191e`.
    id: "extensions",
    label: "Extensions & Skills",
    icon: "extensions",
    desc: "Marketplace des morphs, skills et extensions",
  },
  {
    id: "settings",
    label: "Paramètres & Profil",
    icon: "settings",
    desc: "Morphs, Skills, MCP, configuration moteurs, thèmes et sécurité",
  },
];

/** Les titres qui diffèrent du libellé de la destination. */
const TITRES: Record<string, string> = {
  models: "Catalogue de modèles",
  installed: "Modèles",
  extensions: "Morphs",
  settings: "Réglages",
  account: "Compte",
  connectors: "Connecteurs",
  training: "Studio d'entraînement",
  batch: "Traitement par lots",
  studio: "Studio",
};

/** Le titre d'un écran, natif ou déclaré par une extension. */
export function titreDeVue(view: string, extensions: InstalledExtension[]): string {
  const declaree = getSlotContributions(extensions, "nav.drawer").find((c) => c.id === view);
  const native = BASE_NAV_ITEMS.find((i) => i.id === view);
  return TITRES[view] ?? native?.label ?? declaree?.label ?? "Page";
}

export const NAVIGABLE_VIEWS: string[] = BASE_NAV_ITEMS.map((item) => item.id);

/**
 * Une vue native gardée (par capacité ou par slot) est-elle actuellement
 * accessible ? Source unique pour le rail (quelles entrées afficher) et pour
 * l'hôte (App.tsx : faut-il refermer une vue devenue inaccessible) — les deux
 * doivent s'accorder, sinon une entrée visible qui rebondit au clic comme
 * `studio` avant ce correctif.
 */
export function isNativeViewAccessible(
  viewId: string,
  activeCapabilities: string[],
  extensions: InstalledExtension[],
): boolean {
  const item = BASE_NAV_ITEMS.find((i) => i.id === viewId);
  if (!item) return true; // vue non native (contribuée par un slot nav.drawer) : jamais gardée ici
  if (item.requiredSlot) return getSlotContributions(extensions, item.requiredSlot).length > 0;
  if (item.requiredCapabilities?.length) {
    return item.requiredCapabilities.some((cap) => activeCapabilities.includes(cap));
  }
  return true;
}

/**
 * Les destinations réellement offertes : les natives dont la capacité (ou le
 * slot) est présente, puis celles qu'une extension déclare.
 *
 * Vit ici plutôt que dans le rail parce que c'est ici que la liste native est
 * décrite ; le rail l'appelle, il ne la redéclare pas.
 */
export function visibleNavItems(activeCapabilities: string[], extensions: InstalledExtension[]) {
  const natives = BASE_NAV_ITEMS.filter((item) =>
    isNativeViewAccessible(item.id, activeCapabilities, extensions),
  );
  const pris = new Set(natives.map((i) => i.id));
  const depuisSlots: NavItem[] = getSlotContributions(extensions, "nav.drawer").flatMap((ni) => {
    if (pris.has(ni.id)) return [];
    pris.add(ni.id);
    return [
      {
        id: ni.id,
        label: ni.label || ni.id,
        icon: (isIconName(ni.icon) ? ni.icon : "extensions") as IconName,
        desc: ni.hint || `Apporté par ${ni.extensionName}`,
      },
    ];
  });
  return [...natives, ...depuisSlots];
}
