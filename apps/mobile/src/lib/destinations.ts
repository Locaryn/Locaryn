import { type IconName, isIconName } from "@locaryn/ui-core";
import { getSlotContributions } from "../components/extensions/SlotRegistry";
import type { PhoneExtension } from "./core";

/** Un écran hors du chat : natif, ou apporté par une extension active. */
export type Destination = { id: string; nom: string; icone: IconName };

const icone = (nom: string | null | undefined): IconName => (isIconName(nom) ? nom : "extensions");

/**
 * Où l'on peut aller. Le Studio et les figures n'existent que si une extension
 * apporte de quoi les remplir ; une extension n'écrase jamais un écran natif.
 */
export function listerDestinations(
  capacites: string[],
  extensions: PhoneExtension[],
): Destination[] {
  const creer = capacites.some((c) => c.endsWith("-gen") || c === "voice-tts");
  const natives: Destination[] = [
    ...(creer ? [{ id: "studio", nom: "Studio", icone: "studio" } as const] : []),
    ...(capacites.includes("figures")
      ? [{ id: "figures", nom: "Figures", icone: "figures" } as const]
      : []),
    { id: "models", nom: "Modèles", icone: "models" },
    { id: "extensions", nom: "Extensions", icone: "extensions" },
    { id: "settings", nom: "Réglages", icone: "settings" },
  ];
  const pris = new Set(natives.map((d) => d.id));
  const apportees = getSlotContributions(extensions, "nav.drawer").flatMap((c) => {
    if (pris.has(c.id)) return [];
    pris.add(c.id);
    return [{ id: c.id, nom: c.label || c.id, icone: icone(c.icon) }];
  });
  return [...natives, ...apportees];
}
