/** Les conversations et les projets de la colonne, partagés par tous les écrans. */

import { echecJournalise } from "@locaryn/ui-core";
import { api } from "./api";
import { creerMagasin } from "./magasin";
import type { Conversation, Projet } from "./types";

interface Colonne {
  /** `null` : pas encore lues. */
  libres: Conversation[] | null;
  projets: Projet[];
  /** Les conversations des projets dépliés, par projet. */
  parProjet: Record<string, Conversation[]>;
  erreur: string | null;
}

export const colonne = creerMagasin<Colonne>({
  libres: null,
  projets: [],
  parProjet: {},
  erreur: null,
});

export async function chargerProjet(projet: string): Promise<void> {
  const liste = await api.listProjectConversations(projet);
  colonne.changer((c) => ({ ...c, parProjet: { ...c.parProjet, [projet]: liste } }));
}

/** Relit la colonne ; les projets dépliés le restent. */
export async function rechargerColonne(): Promise<void> {
  try {
    const [libres, projets] = await Promise.all([api.listConversations(), api.listProjects()]);
    colonne.changer((c) => ({ ...c, libres, projets, erreur: null }));
    await Promise.all(Object.keys(colonne.lire().parProjet).map(chargerProjet));
  } catch (e) {
    echecJournalise("Lecture des conversations")(e);
    const erreur = e instanceof Error ? e.message : String(e);
    colonne.changer((c) => ({ ...c, libres: c.libres ?? [], erreur }));
  }
}

/** Une conversation connue de la colonne, où qu'elle soit rangée. */
export function trouverConversation(id: string | null): Conversation | null {
  const { libres, parProjet } = colonne.lire();
  return [...(libres ?? []), ...Object.values(parProjet).flat()].find((c) => c.id === id) ?? null;
}

/** Déplie les projets un à un jusqu'à trouver la conversation. */
export async function chercherConversation(id: string): Promise<void> {
  for (const { id: projet } of colonne.lire().projets) {
    if (trouverConversation(id)) return;
    if (!colonne.lire().parProjet[projet]) {
      await chargerProjet(projet).catch(echecJournalise("Lecture d'un projet"));
    }
  }
}
