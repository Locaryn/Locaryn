/** Les extensions actives du service et ce qu'elles apportent à l'interface. */

import { type IconName, echecJournalise } from "@locaryn/ui-core";
import { api } from "./api";
import { creerMagasin } from "./magasin";
import type { ExtensionInstallee, ExtensionUiSlotContribution } from "./types";

export const extensions = creerMagasin<ExtensionInstallee[]>([]);

/** Un service muet ne vide pas l'interface : on garde ce qu'on a. */
export async function rechargerExtensions(): Promise<void> {
  const liste = await api.listExtensions().catch(echecJournalise("Lecture des extensions"));
  if (liste) extensions.changer(() => liste.filter((e) => e.enabled));
}

export type ContributionWeb = ExtensionUiSlotContribution & { extensionId: string };

/** Sans `platforms`, une contribution vaut partout. */
function viseLeWeb({ platforms }: ExtensionUiSlotContribution): boolean {
  return !platforms?.length || platforms.some((p) => p.trim().toLowerCase() === "web");
}

/** Ce que les extensions actives posent à un emplacement, dans leur ordre. */
export function contributions(actives: ExtensionInstallee[], slot: string): ContributionWeb[] {
  return actives
    .flatMap((e) =>
      (e.ui?.slots ?? [])
        .filter((c) => c.slot === slot && viseLeWeb(c))
        .map((c) => ({ ...c, extensionId: e.name })),
    )
    .sort((a, b) => (a.order ?? 100) - (b.order ?? 100));
}

export interface Destination {
  ecran: "studio" | "figures" | "extensions" | "modeles" | "memoire" | "reglages";
  nom: string;
  icone: IconName;
}

/** Les écrans qui ont quelque chose à montrer : sans extension, pas de studio. */
export function destinations(actives: ExtensionInstallee[]): Destination[] {
  const figures = actives.some((e) => e.capabilities.includes("figures"));
  const studio =
    contributions(actives, "studio.tabs").length > 0 ||
    actives.some((e) => e.capabilities.some((c) => c.endsWith("-gen") || c === "voice-tts"));
  const toutes: (Destination & { visible?: boolean })[] = [
    { ecran: "studio", nom: "Studio", icone: "studio", visible: studio },
    { ecran: "figures", nom: "Figures", icone: "figures", visible: figures },
    { ecran: "modeles", nom: "Modèles", icone: "models" },
    { ecran: "extensions", nom: "Extensions", icone: "extensions" },
    { ecran: "memoire", nom: "Mémoire", icone: "memory" },
    { ecran: "reglages", nom: "Réglages", icone: "settings" },
  ];
  return toutes.filter((d) => d.visible !== false);
}
