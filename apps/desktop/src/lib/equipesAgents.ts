// Les sous-agents et leurs conversations, côté interface.
//
// Un magasin à part du centre de tâches : celui-ci garde douze entrées et prévient
// à chaque changement, alors qu'une conversation peut faire travailler cent vingt
// agents qui écrivent tous en même temps. Ici, les ajouts s'accumulent et l'écran
// n'est prévenu que quelques fois par seconde.
//
// Tout ce qui s'affiche vient des événements du service (`sous_agents.rs`) : la
// demande, ce que l'agent écrit, les outils qu'il appelle, son compte rendu.

import { useMemo, useSyncExternalStore } from "react";

/** Un moment de la conversation d'un agent, dans l'ordre où il est arrivé. */
export type EntreeFil =
  | { genre: "demande" | "texte" | "note" | "resultat" | "erreur"; texte: string }
  | { genre: "outil"; outil: string; cible?: string };

/** `accord` : en pause, il attend une autorisation. */
export type EtatAgent = "cours" | "accord" | "fini" | "echec";

export interface SousAgent {
  id: string;
  /** La conversation qui l'a lancé. */
  parent: string;
  nom: string;
  modele: string;
  /** L'étape que la conversation lui a donnée, si elle l'a nommée. */
  etape: string | null;
  etat: EtatAgent;
  debut: number;
  fin: number | null;
  /** Le temps accordé, en secondes ; `null` quand il n'est pas connu. */
  limiteS: number | null;
  fil: EntreeFil[];
}

export interface Etape {
  cle: string;
  /** `null` : la conversation n'a pas nommé d'étape. */
  nom: string | null;
  agents: SousAgent[];
}

/** Les agents d'un même travail : lancés ensemble ou à la suite. */
export interface Equipe {
  id: string;
  parent: string;
  agents: SousAgent[];
  etapes: Etape[];
  debut: number;
  /** `null` tant qu'un agent travaille. */
  fin: number | null;
  /** Agents qui ne travaillent plus, échecs compris. */
  termines: number;
  echecs: number;
  actifs: SousAgent[];
}

/** Le plus long qu'un passage garde, en caractères : la fin suffit à suivre. */
const PASSAGE_MAX = 20_000;
/** Agents finis gardés au plus : au-delà, les plus anciens s'oublient. */
const FINIS_MAX = 300;
/** Agents retrouvés au prochain lancement. */
const FINIS_ENREGISTRES = 40;
/** Entre deux affichages, pendant que les agents écrivent. */
const CADENCE_MS = 120;
/** Deux étapes d'un même travail sont séparées par la relecture des comptes
 *  rendus. Passé ce délai sans agent, un lancement commence un autre travail. */
const PAUSE_MAX_MS = 10 * 60_000;
const CLE_STOCKAGE = "locaryn.sous-agents.v1";

const agents = new Map<string, SousAgent>(relire().map((a) => [a.id, a]));
let instantane: SousAgent[] = [...agents.values()];
const ecouteurs = new Set<() => void>();
let affichagePrevu: number | null = null;

export function enTravail(a: SousAgent): boolean {
  return a.etat === "cours" || a.etat === "accord";
}

/** Les agents finis de la dernière fois : une commodité, jamais une condition. */
function relire(): SousAgent[] {
  try {
    const brut = localStorage.getItem(CLE_STOCKAGE);
    const lus: unknown = brut ? JSON.parse(brut) : [];
    return Array.isArray(lus) ? (lus as SousAgent[]).filter((a) => Array.isArray(a?.fil)) : [];
  } catch (e) {
    console.warn("[Sous-agents] conversations non retrouvées :", e);
    return [];
  }
}

function enregistrer(): void {
  const finis = [...agents.values()].filter((a) => !enTravail(a)).slice(-FINIS_ENREGISTRES);
  try {
    localStorage.setItem(CLE_STOCKAGE, JSON.stringify(finis));
  } catch (e) {
    console.warn("[Sous-agents] conversations non enregistrées :", e);
  }
}

function prevenir(): void {
  if (affichagePrevu !== null) return;
  affichagePrevu = window.setTimeout(() => {
    affichagePrevu = null;
    instantane = [...agents.values()];
    for (const e of ecouteurs) e();
  }, CADENCE_MS);
}

function poser(a: SousAgent): void {
  agents.set(a.id, a);
  prevenir();
}

function oublierLesAnciens(): void {
  const finis = [...agents.values()].filter((a) => !enTravail(a));
  for (const a of finis.slice(0, Math.max(0, finis.length - FINIS_MAX))) agents.delete(a.id);
}

/** L'état du moment, sans attendre le prochain affichage. */
export function tousLesAgents(): SousAgent[] {
  return [...agents.values()];
}

export function agentConnu(id: string): SousAgent | undefined {
  return agents.get(id);
}

export function ajouterAgent(a: Omit<SousAgent, "etat" | "debut" | "fin" | "fil">): void {
  oublierLesAnciens();
  poser({ ...a, etat: "cours", debut: Date.now(), fin: null, fil: [] });
}

/** Ajouter au fil ; le texte prolonge le passage en cours, un outil le ferme. */
export function ajouterAuFil(id: string, entree: EntreeFil): void {
  const a = agents.get(id);
  // Un mot parti juste avant l'arrêt arrive après lui : il ne rouvre rien.
  if (!a || a.fin !== null) return;
  const dernier = a.fil.at(-1);
  const suite = entree.genre === "texte" && dernier?.genre === "texte";
  const fil = suite
    ? [
        ...a.fil.slice(0, -1),
        { ...dernier, texte: `${dernier.texte}${entree.texte}`.slice(-PASSAGE_MAX) },
      ]
    : [...a.fil, entree];
  poser({ ...a, fil, etat: "cours" });
}

export function attendreAccord(id: string): void {
  const a = agents.get(id);
  if (a) poser({ ...a, etat: "accord" });
}

/** On a répondu : il reprend, sans attendre sa prochaine étape pour le dire. */
export function accordRecu(id: string): void {
  const a = agents.get(id);
  if (a?.etat === "accord") poser({ ...a, etat: "cours" });
}

export function terminerAgent(id: string, ok: boolean): void {
  const a = agents.get(id);
  if (!a) return;
  poser({ ...a, etat: ok ? "fini" : "echec", fin: Date.now() });
  enregistrer();
}

/** Retirer de la liste une équipe qui a fini. */
export function oublierEquipe(equipe: Equipe): void {
  for (const a of equipe.agents) if (!enTravail(a)) agents.delete(a.id);
  enregistrer();
  prevenir();
}

/**
 * Les étapes d'une équipe, dans l'ordre où elles ont commencé.
 *
 * Sans étape nommée, un lot commence quand on lance des agents alors que tous
 * les précédents ont fini : c'est observé, pas deviné.
 */
function etapesDe(membres: SousAgent[]): Etape[] {
  const etapes = new Map<string, Etape>();
  let lot = 1;
  let vus: SousAgent[] = [];
  for (const a of membres) {
    if (vus.length > 0 && vus.every((v) => v.fin !== null && v.fin <= a.debut)) {
      lot += 1;
      vus = [];
    }
    vus.push(a);
    const cle = a.etape ? `nom:${a.etape}` : `lot:${lot}`;
    const etape = etapes.get(cle) ?? { cle, nom: a.etape, agents: [] };
    etape.agents.push(a);
    etapes.set(cle, etape);
  }
  return [...etapes.values()];
}

function composer(membres: SousAgent[]): Equipe {
  const actifs = membres.filter(enTravail);
  return {
    id: membres[0].id,
    parent: membres[0].parent,
    agents: membres,
    etapes: etapesDe(membres),
    debut: membres[0].debut,
    fin: actifs.length > 0 ? null : Math.max(...membres.map((a) => a.fin ?? a.debut)),
    termines: membres.length - actifs.length,
    echecs: membres.filter((a) => a.etat === "echec").length,
    actifs,
  };
}

/** Les équipes d'une conversation, de la plus ancienne à la plus récente. */
export function equipesDe(tous: SousAgent[], parent: string): Equipe[] {
  const siens = tous.filter((a) => a.parent === parent).sort((a, b) => a.debut - b.debut);
  const groupes: SousAgent[][] = [];
  for (const a of siens) {
    const courant = groupes.at(-1);
    const suite = courant?.some((v) => enTravail(v) || a.debut - (v.fin ?? 0) < PAUSE_MAX_MS);
    if (courant && suite) courant.push(a);
    else groupes.push([a]);
  }
  return groupes.map(composer);
}

/** L'étape en cours : la dernière où quelqu'un travaille. */
export function etapeCourante(e: Equipe): { rang: number; etape: Etape } | null {
  for (let i = e.etapes.length - 1; i >= 0; i--) {
    if (e.etapes[i].agents.some(enTravail)) return { rang: i + 1, etape: e.etapes[i] };
  }
  return null;
}

function abonner(ecouteur: () => void): () => void {
  ecouteurs.add(ecouteur);
  return () => ecouteurs.delete(ecouteur);
}

export function useSousAgents(): SousAgent[] {
  return useSyncExternalStore(
    abonner,
    () => instantane,
    () => instantane,
  );
}

export function useEquipes(parent: string | null): Equipe[] {
  const tous = useSousAgents();
  return useMemo(() => (parent ? equipesDe(tous, parent) : []), [tous, parent]);
}

// ── L'agent dont la conversation est ouverte, pour chaque conversation ──────

const ouverts = new Map<string, string>();
const ecouteursOuverts = new Set<() => void>();

export function ouvrirAgent(parent: string, id: string | null): void {
  if (id) ouverts.set(parent, id);
  else ouverts.delete(parent);
  for (const e of ecouteursOuverts) e();
}

export function useAgentOuvert(parent: string | null): string | null {
  return useSyncExternalStore(
    (e) => {
      ecouteursOuverts.add(e);
      return () => ecouteursOuverts.delete(e);
    },
    () => (parent ? (ouverts.get(parent) ?? null) : null),
  );
}
