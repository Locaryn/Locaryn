/**
 * Ce qu'une interface d'extension trouve dans la page : `window.locaryn`.
 *
 * Sur le web, une extension s'affiche dans sa propre page : aucun champ de
 * saisie n'est ouvert à côté, et `chat` le dit au lieu d'écrire dans le vide.
 */

import { afficherMessage } from "@locaryn/ui-core";
import { api } from "./api";

const sansConversation = () =>
  afficherMessage("Aucune conversation n'est ouverte à côté de cette page.", "info");

type Ecouteur = (donnees: unknown) => void;
const ecouteurs = new Map<string, Set<Ecouteur>>();

function ecouter(nom: string, ecouteur: Ecouteur): () => void {
  const deja = ecouteurs.get(nom) ?? new Set();
  ecouteurs.set(nom, deja.add(ecouteur));
  return () => deja.delete(ecouteur);
}

/** Des arguments en JSON, ou un texte simple. */
function lireArguments(entree: string | Record<string, unknown>): Record<string, unknown> {
  if (typeof entree !== "string") return entree;
  try {
    return JSON.parse(entree) as Record<string, unknown>;
  } catch {
    // Pas du JSON : l'outil reçoit le texte tel quel.
    return { text: entree };
  }
}

const NIVEAUX = ["info", "success", "warning", "error"] as const;

const pont = {
  version: "1.0.0",
  /** Où ce panneau tourne : `desktop`, `mobile` ou `web`. */
  surface: "web",
  chat: {
    getText: () => "",
    setText: sansConversation,
    insertText: sansConversation,
    submit: sansConversation,
    getSessionId: () => null,
  },
  files: {
    assetUrl: (chemin: string) =>
      /^(?:data:|blob:|https?:|asset:)/i.test(chemin)
        ? chemin
        : `/v1/extension-assets?path=${encodeURIComponent(chemin)}`,
  },
  tools: {
    invoke: (outil: string, entree: string | Record<string, unknown>) =>
      api.invokeExtensionTool(outil, lireArguments(entree)),
  },
  ui: {
    showToast: (message: string, type = "info") =>
      afficherMessage(message, NIVEAUX.find((n) => n === type) ?? "info"),
    dispatchAction: (action: string, detail?: unknown) => {
      window.dispatchEvent(new CustomEvent(`locaryn:action:${action}`, { detail }));
    },
  },
  events: {
    on: ecouter,
    emit: (nom: string, donnees?: unknown) => {
      for (const e of ecouteurs.get(nom) ?? []) e(donnees);
    },
  },
};

const lances = new Map<string, Promise<void>>();

/** Exécute une seule fois l'interface d'une extension, qui enregistre sa balise. */
export function lancerInterface(extension: string, entree: string): Promise<void> {
  const cle = `${extension}:${entree}`;
  const deja = lances.get(cle);
  if (deja) return deja;
  const lancement = api.readExtensionAsset(extension, entree).then((code) => {
    Object.assign(window, { locaryn: pont, LocarynPluginAPI: pont });
    new Function("locaryn", "core", code)(pont, api);
  });
  lances.set(cle, lancement);
  // Un échec se retente : la lecture suivante repart de zéro.
  lancement.catch(() => lances.delete(cle));
  return lancement;
}
