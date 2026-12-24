import { dureeEnClair } from "../../lib/duree";
import {
  type EntreeFil,
  type Equipe,
  type SousAgent,
  enTravail,
  etapeCourante,
} from "../../lib/equipesAgents";
import { splitReasoning } from "../../lib/reasoning";

/** Un agent arrêté n'est pas un agent en panne : le service le dit ainsi. */
const ARRET = /^arrêté/;

type EtatVisible = SousAgent["etat"] | "arret";

const MOTS: Record<EtatVisible, string> = {
  accord: "Attend votre accord",
  cours: "Au travail",
  fini: "Terminé",
  echec: "En échec",
  arret: "Arrêté",
};

/** L'état tel qu'on le montre : l'arrêt demandé a sa couleur et son mot. */
export function etatVisible(a: SousAgent): EtatVisible {
  if (a.etat !== "echec") return a.etat;
  const dernier = a.fil.at(-1);
  return dernier?.genre === "erreur" && ARRET.test(dernier.texte) ? "arret" : "echec";
}

export function motEtat(a: SousAgent): string {
  return MOTS[etatVisible(a)];
}

export function dureeAgent(a: SousAgent, maintenant: number): string {
  return dureeEnClair((a.fin ?? maintenant) - a.debut);
}

/** Ce qu'il lui reste du temps accordé, tant qu'il travaille. */
export function resteAgent(a: SousAgent, maintenant: number): string | null {
  if (!enTravail(a) || a.limiteS === null) return null;
  const reste = a.limiteS - (maintenant - a.debut) / 1000;
  return reste < 60
    ? `reste ${Math.max(0, Math.round(reste))} s`
    : `reste ${Math.ceil(reste / 60)} min`;
}

function enUneLigne(e: EntreeFil): string {
  if (e.genre === "outil") return e.cible ? `${e.outil} ${e.cible}` : e.outil;
  if (e.genre !== "texte") return "";
  const { answer, reasoning } = splitReasoning(e.texte);
  const lignes = (answer.trim() || reasoning).split("\n").filter((l) => l.trim());
  return (lignes.at(-1) ?? "").replace(/[*_`#>]/g, "").trim();
}

/** Ce qu'il fait en ce moment : son dernier outil, ou ce qu'il écrit. */
export function activite(a: SousAgent): string {
  if (a.etat === "accord") return "Attend votre accord";
  const derniere = a.fil.at(-1);
  return (derniere && enUneLigne(derniere)) || "Réfléchit…";
}

export function titreEquipe(e: Equipe): string {
  return e.agents.length === 1 ? e.agents[0].nom : `${e.agents.length} sous-agents`;
}

/** Où en est l'équipe : son étape nommée, sinon ce que font ses agents. */
export function avancement(e: Equipe): string {
  if (e.agents.length === 1) return activite(e.agents[0]);
  const courante = etapeCourante(e);
  if (courante?.etape.nom) return `Étape ${courante.rang}, ${courante.etape.nom}`;
  return e.actifs.map((a) => a.nom).join(", ");
}

/** Le bilan d'une équipe, un morceau par état : chacun se traduit seul. */
export function bilan(e: Equipe): string[] {
  const reussis = e.termines - e.echecs;
  const arretes = e.agents.filter((a) => etatVisible(a) === "arret").length;
  const rates = e.echecs - arretes;
  const parts = [`${reussis} terminé${reussis > 1 ? "s" : ""}`];
  if (e.actifs.length > 0) parts.push(`${e.actifs.length} en cours`);
  if (arretes > 0) parts.push(`${arretes} arrêté${arretes > 1 ? "s" : ""}`);
  if (rates > 0) parts.push(`${rates} en échec`);
  return parts;
}
