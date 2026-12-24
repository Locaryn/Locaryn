import { LoSpinner, echecVisible } from "@locaryn/ui-core";
import { useState } from "react";
import { Feuille } from "./Feuille";

type Props = {
  titre: string;
  /** Ce qui disparaît, et si on peut le retrouver. */
  texte: string;
  action: string;
  onConfirmer: () => Promise<unknown>;
  onFermer: () => void;
};

/** Ce qui ne se défait pas se confirme, en disant ce qui disparaît. */
export function Confirmation({ titre, texte, action, onConfirmer, onFermer }: Props) {
  const [occupe, setOccupe] = useState(false);

  async function confirmer() {
    setOccupe(true);
    try {
      await onConfirmer();
      onFermer();
    } catch (e) {
      echecVisible(action)(e);
      setOccupe(false);
    }
  }

  return (
    <Feuille
      titre={titre}
      onFermer={onFermer}
      pied={
        <>
          <button type="button" className="locaryn-btn-ghost" onClick={onFermer} disabled={occupe}>
            Annuler
          </button>
          <button
            type="button"
            className="locaryn-btn-danger"
            onClick={() => void confirmer()}
            disabled={occupe}
          >
            {occupe && <LoSpinner size="sm" />}
            {action}
          </button>
        </>
      }
    >
      <p className="lm-texte">{texte}</p>
    </Feuille>
  );
}
