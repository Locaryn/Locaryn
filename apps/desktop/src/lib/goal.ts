// `/objectif` : le modèle travaille jusqu'à ce que les conditions écrites soient
// remplies, sans rendre la main entre deux tours. Après chaque réponse, un juge
// discret (agent-runtime::objectif) dit « atteint » ou ce qui reste ; ce reste
// relance le tour suivant. Le modèle peut toujours poser une question
// (ask_user) : elle s'affiche comme d'habitude, et le tour reprend après.
//
// L'orchestration vit dans l'interface, comme `runWorkflow` : chaque tour est
// une réponse ordinaire du fil, que la personne voit se faire.

import { type StreamEvent, core } from "./core";
import { taskCenter } from "./taskCenter";

/** Tours au plus avant de rendre la main : un objectif mal posé ne tourne pas sans fin. */
export const TOURS_MAX = 12;

/** Tours d'affilée sans un seul appel d'outil avant d'abandonner : le modèle
 *  annonce ce qu'il va faire et ne le fait pas, relancer n'y change rien. */
export const TOURS_SANS_ACTION_MAX = 3;

/** Deux réponses qui disent la même chose, au mot près ou presque. */
function seRepete(a: string, b: string): boolean {
  const norm = (t: string) =>
    t
      .toLowerCase()
      .normalize("NFD")
      .replace(/\p{M}/gu, "")
      .replace(/[^\p{L}\p{N}]+/gu, " ")
      .trim();
  const x = norm(a);
  const y = norm(b);
  if (!x || !y) return false;
  if (x === y) return true;
  const mx = new Set(x.split(" "));
  const my = new Set(y.split(" "));
  let communs = 0;
  for (const m of mx) if (my.has(m)) communs++;
  return communs / Math.max(mx.size, my.size) >= 0.8;
}

/** La réponse annonce une action au lieu de la faire : « Je vais… », « D'abord,
 *  je vérifie… : », « Let me check ». Un objectif purement rédactionnel (un
 *  texte à écrire) n'appelle pas d'outil, et ne doit pas y être forcé. */
export function annonce(texte: string): boolean {
  const t = texte.trim();
  if (/:\s*$/.test(t)) return true;
  const fin = t.slice(-400).toLowerCase();
  return /\b(je vais|je commence|commençons|d'abord|tout d'abord|maintenant,? je|let me|i will|i'll|first,? i)\b/.test(
    fin,
  );
}

/** Source de l'avis d'un tour fini sans réponse (`SOURCE_TOUR_INACHEVE`). */
const TOUR_INACHEVE = "tour_inacheve";

/** Ce que le modèle a écrit, sans sa réflexion : le juge lisait la fin d'un
 *  bloc `<think>` et la prenait pour un bilan. */
export function sansReflexion(texte: string): string {
  return texte
    .replace(/<think>[\s\S]*?<\/think>/g, "")
    .replace(/<think>[\s\S]*$/, "")
    .trim();
}

export interface GoalHooks {
  onEvent: (ev: StreamEvent) => void;
  /** Un tour commence (1, 2, 3…). */
  onTour: (tour: number) => void;
  /** Le juge a parlé sur ce tour. */
  onVerdict: (tour: number, atteint: boolean, reste: string) => void;
  /** Vrai quand la personne a demandé l'arrêt. */
  arret: () => boolean;
}

/** `true` si l'objectif est atteint, `false` sinon (arrêt, plafond, erreur). */
export async function runGoal(
  sessionId: string,
  goal: string,
  hooks: GoalHooks,
  toursMax = TOURS_MAX,
): Promise<boolean> {
  const tache = taskCenter.addWorkflow(
    `Objectif : ${goal.slice(0, 40)}${goal.length > 40 ? "…" : ""}`,
  );
  let message = await core.goalConsigne(goal);
  // Le tour précédent n'a appelé aucun outil : celui-ci doit en appeler un.
  let exigerOutil = false;
  let sansAction = 0;
  let precedente = "";
  for (let tour = 1; tour <= toursMax; tour++) {
    if (hooks.arret()) break;
    hooks.onTour(tour);
    let reponse = "";
    let coupe = false;
    let outils = 0;
    await core.sendMessage(
      sessionId,
      message,
      (ev) => {
        if (ev.type === "token") reponse += ev.text;
        if (ev.type === "log" && ev.source === TOUR_INACHEVE) coupe = true;
        if (ev.type === "tool_call") outils++;
        hooks.onEvent(ev);
      },
      undefined,
      null,
      null,
      undefined,
      exigerOutil,
    );
    if (hooks.arret()) break;
    // Un tour coupé par la limite d'actions, ou sans un mot de réponse, n'a
    // rien à juger : le travail était en cours. Le juge recevait une réponse
    // vide, et l'objectif pouvait s'arrêter là, en plein travail.
    const ecrit = sansReflexion(reponse);
    // Un tour sans aucune action, qui redit le précédent : le modèle tourne en
    // rond (« Je vais d'abord vérifier… » à chaque tour). On le force à agir,
    // et s'il ne le fait toujours pas, on rend la main en le disant.
    const promesse = outils === 0 && !!ecrit && annonce(ecrit);
    const boucle = outils === 0 && seRepete(ecrit, precedente);
    sansAction = promesse || boucle ? sansAction + 1 : 0;
    precedente = ecrit;
    if (sansAction >= TOURS_SANS_ACTION_MAX || (boucle && exigerOutil)) {
      const raison =
        "le modèle annonce ce qu'il va faire sans appeler d'outil, tour après tour. " +
        "Vérifiez que les outils nécessaires sont actifs (connecteur démarré, morph activé), " +
        "ou essayez un modèle plus grand.";
      hooks.onVerdict(tour, false, raison);
      taskCenter.fail(tache, "bloqué : aucune action");
      return false;
    }
    if (coupe || !ecrit) {
      const reste = "la tâche a été interrompue en cours de route : reprends là où tu t'es arrêté";
      hooks.onVerdict(tour, false, reste);
      exigerOutil = false;
      message = await core.goalRelance(reste);
      continue;
    }
    let verdict: { atteint: boolean; reste: string };
    try {
      verdict = await core.judgeGoal(goal, ecrit);
    } catch (e) {
      // Sans juge, on ne relance pas à l'aveugle : on s'arrête et on le dit.
      hooks.onVerdict(tour, false, `le juge est indisponible (${String(e)})`);
      taskCenter.fail(tache, "juge indisponible");
      return false;
    }
    hooks.onVerdict(tour, verdict.atteint, verdict.reste);
    if (verdict.atteint) {
      taskCenter.done(tache, { detail: `atteint en ${tour} tour(s)` });
      return true;
    }
    // Rien n'a été fait ce tour-ci : la relance exige une action, pas un plan.
    exigerOutil = promesse || boucle;
    message = await core.goalRelance(
      verdict.reste || "terminer et vérifier ce qui est demandé",
      exigerOutil,
    );
  }
  taskCenter.fail(tache, hooks.arret() ? "arrêté" : `pas atteint en ${toursMax} tours`);
  return false;
}
