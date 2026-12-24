import { Icon, reasoningPeek, reasoningSummary, useColleAuBas } from "@locaryn/ui-core";
import { type ReactNode, useState } from "react";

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
      {open && <Texte texte={reasoning} direct={inProgress} montrer={montrer} />}
    </div>
  );
}

/** Le raisonnement déplié : il suit sa fin pendant qu'il s'écrit, et s'ouvre
 *  sur son début une fois terminé. */
function Texte(props: {
  texte: string;
  direct: boolean;
  montrer: NonNullable<Props["montrer"]>;
}) {
  const { ref, onScroll } = useColleAuBas<HTMLDivElement>(
    props.direct ? props.texte : null,
    props.direct,
  );
  return (
    <div className="locaryn-reason-body" ref={ref} onScroll={onScroll}>
      {props.montrer(props.texte, true)}
    </div>
  );
}
