import { ReasoningBlock } from "@locaryn/ui-chat";
import {
  Icon,
  copierTexte,
  echecVisible,
  patcherBlocs,
  renderMarkdownBlocs,
  splitReasoning,
  useTexteFluide,
} from "@locaryn/ui-core";
import { memo, useLayoutEffect, useRef, useState } from "react";
import type { Vitesse } from "../lib/fil";
import { heureCourte, heureLongue } from "../lib/temps";

/** Le temps pendant lequel un bouton dit que la copie est faite. */
const FAIT_MS = 1500;

/** Un bouton qui copie, et le dit. */
export function useCopie(texte: () => string): { faite: boolean; copier: () => void } {
  const [faite, setFaite] = useState(false);
  const copier = () => {
    copierTexte(texte()).then(() => {
      setFaite(true);
      window.setTimeout(() => setFaite(false), FAIT_MS);
    }, echecVisible("Copie"));
  };
  return { faite, copier };
}

/** La barre d'un bloc de code : le langage, et de quoi le copier. */
function habiller(bloc: HTMLPreElement): void {
  if (bloc.dataset.enhanced === "1") return;
  bloc.dataset.enhanced = "1";
  const barre = document.createElement("div");
  barre.className = "md-code-bar";
  if (bloc.dataset.lang) {
    const langage = document.createElement("span");
    langage.className = "md-code-lang";
    langage.textContent = bloc.dataset.lang;
    barre.appendChild(langage);
  }
  const bouton = document.createElement("button");
  bouton.type = "button";
  bouton.className = "md-code-btn";
  bouton.textContent = "Copier";
  bouton.onclick = () => {
    // Lu au clic : pendant l'écriture, le bloc s'allonge encore.
    copierTexte(bloc.querySelector("code")?.textContent ?? "").then(() => {
      bouton.textContent = "Copié";
      window.setTimeout(() => {
        bouton.textContent = "Copier";
      }, FAIT_MS);
    }, echecVisible("Copie du code"));
  };
  barre.appendChild(bouton);
  bloc.prepend(barre);
}

function Pied({ texte, at, vitesse }: { texte: string; at?: string; vitesse?: Vitesse }) {
  const { faite, copier } = useCopie(() => texte);
  const titre = faite ? "Copié" : "Copier la réponse";
  return (
    <div className="locaryn-msg-pied">
      <button
        type="button"
        className="locaryn-msg-action"
        data-done={faite}
        onClick={copier}
        title={titre}
        aria-label={titre}
      >
        <Icon name={faite ? "check" : "copy"} size={16} />
      </button>
      {at && (
        <time className="locaryn-msg-heure" dateTime={at} title={heureLongue(at)}>
          {heureCourte(at)}
        </time>
      )}
      {vitesse && vitesse.jetons > 0 && (
        <span className="locaryn-msg-speed" title="Mesuré par le moteur">
          {Math.round(vitesse.parSeconde)} jetons/s · {vitesse.jetons} jetons
        </span>
      )}
    </div>
  );
}

interface Props {
  texte: string;
  /** Elle s'écrit encore. */
  enCours: boolean;
  at?: string;
  vitesse?: Vitesse;
}

/** Une réponse du modèle : sa réflexion repliée, puis son texte. */
export const Reponse = memo(function Reponse({ texte, enCours, at, vitesse }: Props) {
  const corps = useRef<HTMLDivElement>(null);
  const { reasoning, answer, reasoningInProgress } = splitReasoning(useTexteFluide(texte));

  // Avant l'affichage : un bloc de code apparu a déjà sa barre dans la même image.
  useLayoutEffect(() => {
    if (!corps.current) return;
    patcherBlocs(corps.current, renderMarkdownBlocs(answer));
    for (const bloc of corps.current.querySelectorAll<HTMLPreElement>("pre.md-code"))
      habiller(bloc);
  }, [answer]);

  return (
    <div className="locaryn-msg-reponse">
      <ReasoningBlock reasoning={reasoning} inProgress={reasoningInProgress && enCours} />
      <div ref={corps} className="locaryn-msg-row locaryn-msg-md" />
      {!enCours && <Pied texte={answer} at={at} vitesse={vitesse} />}
    </div>
  );
});
