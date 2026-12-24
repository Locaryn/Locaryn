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
  /** Ouverte depuis une autre feuille : renoncer la rend. */
  onRetour?: () => void;
};

/** Ce qui ne se défait pas se confirme, en disant ce qui disparaît. */
export function Confirmation(props: Props) {
  const { titre, texte, action, onConfirmer, onFermer, onRetour } = props;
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

  const renoncer = onRetour ?? onFermer;
  const agir = () => void confirmer();
  const pied = (
    <>
      <button type="button" className="locaryn-btn-ghost" onClick={renoncer} disabled={occupe}>
        Annuler
      </button>
      <button type="button" className="locaryn-btn-danger" onClick={agir} disabled={occupe}>
        {occupe && <LoSpinner size="sm" />}
        {action}
      </button>
    </>
  );
  return (
    <Feuille titre={titre} onFermer={onFermer} onRetour={onRetour} pied={pied}>
      <p className="lm-texte">{texte}</p>
    </Feuille>
  );
}
