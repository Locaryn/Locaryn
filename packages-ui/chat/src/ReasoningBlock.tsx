import { Icon, reasoningPeek, reasoningSummary } from "@locaryn/ui-core";
import { type ReactNode, useEffect, useRef, useState } from "react";

type Props = {
  reasoning: string;
  /** The model is still deliberating: show a live peek instead of a summary. */
  inProgress: boolean;
  /** Comment montrer le texte (l'hôte y masque les secrets) ; tel quel sinon.
   *  `cliquable` est faux pour l'aperçu, déjà posé dans un bouton. */
  montrer?: (texte: string, cliquable: boolean) => ReactNode;
};

const telQuel = (texte: string): ReactNode => texte;

/**
 * The model's scratchpad, collapsed.
 *
 * Reasoning models emit far more deliberation than answer. Printing all of it
 * pushes the reply off the screen and makes short questions look like essays,
 * so it stays folded: a single line while the model thinks, a summary once it
 * is done, and the full text only on request.
 */
export function ReasoningBlock({ reasoning, inProgress, montrer = telQuel }: Props) {
  const [open, setOpen] = useState(false);
  const bodyRef = useRef<HTMLDivElement | null>(null);

  // Follow the tail while it streams, but stop fighting the user once they
  // scroll up to read something earlier.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `reasoning` n'est pas lu ici, il déclenche — c'est son changement qui signale qu'il y a du nouveau à suivre. Le retirer figerait le défilement au premier jeton.
  useEffect(() => {
    if (!open || !inProgress) return;
    const el = bodyRef.current;
    if (!el) return;
    const atBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
    if (atBottom) el.scrollTop = el.scrollHeight;
  }, [reasoning, open, inProgress]);

  if (!reasoning.trim()) return null;

  const peek = reasoningPeek(reasoning);
  return (
    <div className="locaryn-reason">
      <button
        type="button"
        className="locaryn-reason-head"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
      >
        <span className="locaryn-reason-caret" aria-hidden="true">
          <Icon name="caret-right" size={13} />
        </span>
        <span className={`locaryn-reason-label${inProgress ? " lo-lum" : ""}`}>
          {inProgress ? "Réfléchit" : "Raisonnement"}
        </span>
        {!open && (
          <span className="locaryn-reason-peek">
            {montrer(inProgress ? peek : reasoningSummary(reasoning), false)}
          </span>
        )}
      </button>
      {open && (
        <div className="locaryn-reason-body" ref={bodyRef}>
          {montrer(reasoning, true)}
        </div>
      )}
    </div>
  );
}
