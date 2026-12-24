import { type KeyboardEvent, memo, useRef } from "react";
import type { SousAgent } from "../../lib/equipesAgents";
import { etatVisible, motEtat } from "./mots";

const Point = memo(function Point({
  agent,
  atteint,
  onOuvrir,
  onSurvol,
}: {
  agent: SousAgent;
  /** C'est lui que la touche Tab atteint ; les flèches vont aux autres. */
  atteint: boolean;
  onOuvrir: (id: string) => void;
  onSurvol: (a: SousAgent | null) => void;
}) {
  return (
    <button
      type="button"
      className="la-case"
      data-agent={agent.id}
      tabIndex={atteint ? 0 : -1}
      aria-label={`${agent.nom}, ${motEtat(agent)}`}
      onClick={() => onOuvrir(agent.id)}
      onMouseEnter={() => onSurvol(agent)}
      onFocus={() => onSurvol(agent)}
      onBlur={() => onSurvol(null)}
    >
      <i className="la-pt" data-etat={etatVisible(agent)} />
    </button>
  );
});

/** Combien de cases tiennent sur une rangée, lu sur l'écran. */
function parRangee(cases: HTMLElement[]): number {
  const haut = cases[0]?.offsetTop;
  const suivante = cases.findIndex((c) => c.offsetTop !== haut);
  return suivante < 0 ? cases.length : suivante;
}

/**
 * Un point par agent : cent vingt tiennent dans la largeur du panneau. Un seul
 * arrêt de tabulation, puis les flèches, comme une grille.
 */
export function Matrice({
  agents,
  nom,
  onOuvrir,
  onSurvol,
}: {
  agents: SousAgent[];
  nom: string;
  onOuvrir: (id: string) => void;
  onSurvol: (a: SousAgent | null) => void;
}) {
  const boite = useRef<HTMLDivElement>(null);

  function deplacer(e: KeyboardEvent) {
    const cases = [...(boite.current?.querySelectorAll<HTMLElement>("button") ?? [])];
    const ici = cases.indexOf(document.activeElement as HTMLElement);
    const pas: Record<string, number> = {
      ArrowRight: 1,
      ArrowLeft: -1,
      ArrowDown: parRangee(cases),
      ArrowUp: -parRangee(cases),
      Home: -ici,
      End: cases.length - 1 - ici,
    };
    if (ici < 0 || !(e.key in pas)) return;
    e.preventDefault();
    cases[Math.max(0, Math.min(cases.length - 1, ici + pas[e.key]))].focus();
  }

  return (
    <div
      ref={boite}
      className="la-matrice"
      role="group"
      aria-label={`Sous-agents de l'étape ${nom}`}
      onKeyDown={deplacer}
      onMouseLeave={() => onSurvol(null)}
    >
      {agents.map((a, i) => (
        <Point key={a.id} agent={a} atteint={i === 0} onOuvrir={onOuvrir} onSurvol={onSurvol} />
      ))}
    </div>
  );
}
