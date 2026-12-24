/**
 * Les sous-agents qui travaillent pour la conversation à l'écran.
 *
 * Le service ne les annonce pas dans le flux de la réponse : on relit l'équipe
 * tant que l'outil qui l'a lancée travaille. C'est aussi là qu'arrive l'accord
 * que l'un d'eux attend.
 */

import { echecJournalise } from "@locaryn/ui-core";
import { useSyncExternalStore } from "react";
import { type SousAgent, type ToolApprovalRequest, api } from "./core";
import { notifyToolApprovalRequired } from "./notifications";

/** L'outil par lequel le modèle confie du travail à des sous-agents. */
export const OUTIL_EQUIPE = "lancer_sous_agents";
const PAS_MS = 700;

let equipe: SousAgent[] = [];
const ecouteurs = new Set<() => void>();
/** Avance à chaque départ et à chaque fin : une lecture d'avant ne compte plus. */
let veille = 0;
let appelSuivi: string | null = null;

/** Le dernier accord vu de chaque sous-agent. Par sous-agent : des modèles
 *  numérotent leurs appels depuis zéro. `rang` garde l'ordre d'arrivée. */
type AccordVu = { appel: string; rang: number; tranche: boolean };
const accordsVus = new Map<string, AccordVu>();
let arrivees = 0;

function poser(suivante: SousAgent[]): void {
  if (equipe.length === 0 && suivante.length === 0) return;
  equipe = suivante;
  for (const f of ecouteurs) f();
}

const sansAccord = (a: SousAgent): SousAgent => ({ ...a, accord: null, etat: "en_cours" });

/** Annonce un accord neuf une seule fois, et tait celui déjà tranché que le
 *  service montre encore. */
function relever(a: SousAgent): SousAgent {
  if (!a.accord) {
    accordsVus.delete(a.id);
    return a;
  }
  const { call_id: appel, tool, risk } = a.accord;
  const vu = accordsVus.get(a.id);
  if (vu?.appel === appel) return vu.tranche ? sansAccord(a) : a;
  accordsVus.set(a.id, { appel, rang: ++arrivees, tranche: false });
  notifyToolApprovalRequired(tool, risk);
  return a;
}

/** Relit l'équipe. À la reprise, aucun appel n'en dira la fin : c'est une
 *  équipe vide qui la dit. */
async function guetter(conversation: string, reprise: boolean): Promise<void> {
  const n = ++veille;
  while (veille === n) {
    const lue = await api.subAgents(conversation).catch(echecJournalise("Lecture des sous-agents"));
    if (veille !== n) return;
    if (lue) poser(lue.map(relever));
    if (reprise && equipe.length === 0) return;
    await new Promise((fin) => setTimeout(fin, PAS_MS));
  }
}

/** Le modèle vient de lancer une équipe. */
export function suivreEquipe(conversation: string, appel: string): void {
  appelSuivi = appel;
  void guetter(conversation, false);
}

/** La conversation rouverte a peut-être une équipe au travail. */
export function reprendreEquipe(conversation: string): void {
  oublierEquipe();
  void guetter(conversation, true);
}

/** L'outil a rendu : l'équipe a fini. */
export function finirEquipe(appel: string): void {
  if (appel === appelSuivi) oublierEquipe();
}

export function oublierEquipe(): void {
  veille++;
  appelSuivi = null;
  poser([]);
}

/** L'accord de ce sous-agent est tranché : il quitte l'écran tout de suite. */
export function accordTranche(agent: string, appel: string): void {
  const vu = accordsVus.get(agent);
  if (vu?.appel === appel) vu.tranche = true;
  poser(equipe.map((a) => (a.id === agent && a.accord?.call_id === appel ? sansAccord(a) : a)));
}

/** Ce que les sous-agents attendent, dans l'ordre d'arrivée : une demande
 *  nouvelle ne prend pas la place de celle qu'on est en train de lire. */
export function accordsDe(agents: SousAgent[]): ToolApprovalRequest[] {
  const rang = (d: ToolApprovalRequest) => accordsVus.get(d.agent?.id ?? "")?.rang ?? 0;
  return agents
    .flatMap(({ id, nom, accord }) => (accord ? [{ ...accord, agent: { id, nom } }] : []))
    .sort((a, b) => rang(a) - rang(b));
}

function abonner(f: () => void): () => void {
  ecouteurs.add(f);
  return () => {
    ecouteurs.delete(f);
  };
}

export function useEquipe(): SousAgent[] {
  return useSyncExternalStore(abonner, () => equipe);
}
