// Les autorisations qui attendent la personne, toutes conversations confondues.
//
// Plusieurs peuvent attendre en même temps : deux sous-agents, ou une
// conversation qu'on a quittée. Gardées une seule à la fois, la suivante
// effaçait la précédente, et l'appel restait garé sans que rien ne permette
// d'y répondre.

import { useSyncExternalStore } from "react";
import type { StreamEvent, ToolApprovalRequest } from "./core";
import { accordRecu } from "./equipesAgents";

export type DemandeAccord = Extract<StreamEvent, { type: "tool_approval" }>;

export interface AccordEnAttente extends ToolApprovalRequest {
  sessionId: string;
  /** Le sous-agent qui le demande, si ce n'est pas la conversation. */
  agent: { id: string; nom: string } | null;
}

let accords: readonly AccordEnAttente[] = [];
/** Les appels déjà clos, par conversation : une réponse relue depuis son début
 *  les redonne. Un sous-agent n'est jamais relu, les siens ne se retiennent pas. */
const closes = new Map<string, Set<string>>();
/** La réponse que chaque conversation a entendue commencer. */
const reponses = new Map<string, string>();
const abonnes = new Set<() => void>();

function publier(suivant: readonly AccordEnAttente[]): void {
  accords = suivant;
  for (const f of abonnes) f();
}

/** Ce qui distingue une demande : des modèles numérotent leurs appels depuis
 *  zéro, le même identifiant sert donc à plusieurs conversations et agents. */
export function cleAccord(a: AccordEnAttente): string {
  return JSON.stringify([a.sessionId, a.agent?.id ?? null, a.call_id]);
}

function estDeLaConversation(a: AccordEnAttente, sessionId: string): boolean {
  return a.sessionId === sessionId && a.agent === null;
}

/** Ajouter une demande ; `false` si elle est déjà connue ou déjà close. */
export function demanderAccord(
  { type: _, ...demande }: DemandeAccord,
  sessionId: string,
  agent: AccordEnAttente["agent"],
): boolean {
  const neuve: AccordEnAttente = { ...demande, sessionId, agent };
  const autres = accords.filter((a) => cleAccord(a) !== cleAccord(neuve));
  const connue = autres.length < accords.length || closes.get(sessionId)?.has(demande.call_id);
  // D'un sous-agent, c'est un nouvel appel : il remplace celui qui a expiré.
  if (!agent && connue) return false;
  publier([...autres, neuve]);
  return true;
}

/** Clore les demandes désignées : répondues, dépassées ou devenues inutiles. */
export function cloreAccords(quelles: (a: AccordEnAttente) => boolean): void {
  const finies = accords.filter(quelles);
  if (finies.length === 0) return;
  for (const a of finies) {
    if (a.agent) accordRecu(a.agent.id);
    else closes.set(a.sessionId, (closes.get(a.sessionId) ?? new Set()).add(a.call_id));
  }
  publier(accords.filter((a) => !finies.includes(a)));
}

/** Une autre réponse commence : rien de la précédente n'attend plus, et ses
 *  identifiants peuvent resservir. La même, relue, garde ses demandes closes. */
function commencerReponse(sessionId: string, messageId: string): void {
  if (reponses.get(sessionId) === messageId) return;
  reponses.set(sessionId, messageId);
  cloreAccords((a) => estDeLaConversation(a, sessionId));
  closes.delete(sessionId);
}

/** Tenir les demandes d'une conversation à jour de ce que sa réponse produit. */
export function suivreReponse(ev: StreamEvent, sessionId: string): void {
  if (ev.type === "message_start") commencerReponse(sessionId, ev.message_id);
  // Il écrit, ou il a fini : la demande a été close, ici, ailleurs ou par le délai.
  if (ev.type !== "tool_output" && ev.type !== "tool_result") return;
  cloreAccords((a) => estDeLaConversation(a, sessionId) && a.call_id === ev.call_id);
  // Fini, la relecture ne redonne plus sa demande : l'étape suivante peut
  // reprendre l'identifiant.
  if (ev.type === "tool_result") closes.get(sessionId)?.delete(ev.call_id);
}

/** Passer en Autonome suffit-il à la clore ? Une installation, une machine
 *  distante ou une écriture hors du projet redemandent à tous les niveaux. */
export function cloteParAutonome(a: ToolApprovalRequest): boolean {
  return !a.installation && !a.is_remote && !a.hors_projet;
}

/** Toutes les demandes en attente, la plus ancienne d'abord. */
export function useAccords(): readonly AccordEnAttente[] {
  return useSyncExternalStore(
    (f) => {
      abonnes.add(f);
      return () => abonnes.delete(f);
    },
    () => accords,
  );
}
