// Le suivi des sous-agents côté interface.
//
// Le service émet `sous-agent` à chaque étape (début, jetons, outils, demande
// d'accord, fin). Ce module en remplit le fil de chaque agent
// (`equipesAgents.ts`), résume l'équipe au centre de tâches, et relaie deux
// moments à la conversation qui a délégué : une demande d'accord à afficher, et
// le compte rendu final à lui rendre.

import { listen } from "@tauri-apps/api/event";
import { type DemandeAccord, cloreAccords } from "./accords";
import { isTauri } from "./core";
import {
  type Equipe,
  agentConnu,
  ajouterAgent,
  ajouterAuFil,
  attendreAccord,
  equipesDe,
  terminerAgent,
  tousLesAgents,
} from "./equipesAgents";
import { echecJournalise } from "./messages";
import { taskCenter } from "./taskCenter";

/** Ce que le service émet (voir `sous_agents.rs`). */
export interface EvenementSousAgent {
  id: string;
  parent: string;
  nom: string;
  modele: string;
  phase: "debut" | "jeton" | "outil" | "accord" | "fin" | "echec";
  texte: string;
  accord?: DemandeAccord;
  /** Phase `outil` : ce que vise l'appel (chemin, commande…). */
  detail?: string;
  /** L'étape du travail, quand la conversation l'a nommée. */
  etape?: string;
  /** Le temps accordé, en secondes (0 : inconnu). */
  limite_s?: number;
}

/** Le compte rendu d'un sous-agent, pour la conversation qui l'a lancé. */
export const SOUS_AGENT_FINI = "locaryn:sous-agent-fini";
/** Une demande d'accord d'un sous-agent, à montrer dans sa conversation. */
export const SOUS_AGENT_ACCORD = "locaryn:sous-agent-accord";

export interface SousAgentAccord {
  parent: string;
  agent: { id: string; nom: string };
  accord: DemandeAccord;
}

export interface SousAgentFini {
  parent: string;
  id: string;
  nom: string;
  ok: boolean;
  texte: string;
}

/** La tâche qui résume l'équipe en cours, par conversation. */
const taches = new Map<string, string>();
/** Le début du compte rendu d'un agent que le temps accordé a coupé. */
const TEMPS_ECOULE = "Temps écoulé";
let installe = false;

/** Brancher l'écoute une fois, au démarrage de l'application. */
export function suivreSousAgents(): void {
  if (installe) return;
  installe = true;
  if (!isTauri) {
    void import("./demoSousAgents").then((m) => m.installerDemoSousAgents(recevoir));
    return;
  }
  listen<EvenementSousAgent>("sous-agent", (e) => recevoir(e.payload)).catch(
    echecJournalise("Sous-agents : écoute impossible"),
  );
}

/** Le libellé de la tâche : le nom de l'agent, ou combien ils sont. */
function libelle(equipe: Equipe): string {
  return equipe.agents.length === 1 ? equipe.agents[0].nom : `${equipe.agents.length} sous-agents`;
}

/**
 * Tenir le centre de tâches à jour : une seule entrée pour toute l'équipe. Une
 * par agent envoyait autant de bannières qu'il y avait d'agents, et les
 * premiers sortaient de la pile avant d'avoir fini.
 */
function resumer(parent: string): void {
  const equipe = equipesDe(tousLesAgents(), parent).at(-1);
  if (!equipe) return;
  const total = equipe.agents.length;
  const patch = {
    label: libelle(equipe),
    detail: total > 1 ? `${equipe.termines} sur ${total}` : equipe.agents[0].modele,
    progress: total > 1 ? Math.round((equipe.termines / total) * 100) : undefined,
    parent,
  };
  let tache = taches.get(parent);
  if (!tache) {
    tache = taskCenter.add({ type: "subagent", label: patch.label, detail: patch.detail });
    taches.set(parent, tache);
  }
  taskCenter.update(tache, patch);
  if (equipe.actifs.length > 0) return;
  taches.delete(parent);
  if (equipe.echecs < total) taskCenter.done(tache);
  else taskCenter.fail(tache, raisonDeLEchec(equipe));
}

function raisonDeLEchec(equipe: Equipe): string {
  const derniere = equipe.agents.at(-1)?.fil.at(-1);
  return derniere && derniere.genre !== "outil" ? derniere.texte : "Aucun sous-agent n'a abouti";
}

/** Ranger la fin d'un agent dans son fil, puis la rendre à sa conversation. */
function conclure(ev: EvenementSousAgent, ok: boolean): void {
  const dernier = agentConnu(ev.id)?.fil.at(-1);
  if (!ok) ajouterAuFil(ev.id, { genre: "erreur", texte: ev.texte });
  // Le compte rendu reprend ce que l'agent vient d'écrire : seul un fil fini
  // sur un outil en a besoin.
  else if (dernier?.genre !== "texte") ajouterAuFil(ev.id, { genre: "resultat", texte: ev.texte });
  else if (ev.texte.startsWith(TEMPS_ECOULE))
    ajouterAuFil(ev.id, { genre: "note", texte: ev.texte.split("\n")[0] });
  cloreAccords((a) => a.agent?.id === ev.id);
  terminerAgent(ev.id, ok);
  resumer(ev.parent);
  const detail: SousAgentFini = {
    parent: ev.parent,
    id: ev.id,
    nom: ev.nom,
    ok,
    texte: ev.texte,
  };
  window.dispatchEvent(new CustomEvent(SOUS_AGENT_FINI, { detail }));
}

function recevoir(ev: EvenementSousAgent): void {
  if (!agentConnu(ev.id)) {
    ajouterAgent({
      id: ev.id,
      parent: ev.parent,
      nom: ev.nom,
      modele: ev.modele,
      etape: ev.etape ?? null,
      limiteS: ev.limite_s || null,
    });
    resumer(ev.parent);
  }
  switch (ev.phase) {
    case "debut":
      ajouterAuFil(ev.id, { genre: "demande", texte: ev.texte });
      break;
    case "jeton":
      ajouterAuFil(ev.id, { genre: "texte", texte: ev.texte });
      break;
    case "outil":
      ajouterAuFil(ev.id, { genre: "outil", outil: ev.texte, cible: ev.detail });
      break;
    case "accord":
      attendreAccord(ev.id);
      if (ev.accord) {
        const detail: SousAgentAccord = {
          parent: ev.parent,
          agent: { id: ev.id, nom: ev.nom },
          accord: ev.accord,
        };
        window.dispatchEvent(new CustomEvent(SOUS_AGENT_ACCORD, { detail }));
      }
      break;
    case "fin":
    case "echec":
      conclure(ev, ev.phase === "fin");
      break;
  }
}
