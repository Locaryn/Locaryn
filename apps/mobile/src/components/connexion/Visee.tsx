import { Icon } from "@locaryn/ui-core";
import { useCoucheRetour } from "../../lib/navigation";

/**
 * Le cadre de visée, par-dessus la caméra que le système dessine derrière la
 * page. Le cadre n'est pas décoratif : sans lui, on tient le téléphone trop
 * près ou de travers, et la lecture semble en panne.
 */
export function Visee({ onAnnuler }: { onAnnuler: () => void }) {
  useCoucheRetour(true, onAnnuler);
  return (
    <div className="lm-visee" role="dialog" aria-label="Lecture du code">
      <div className="lm-visee-cadre" aria-hidden="true">
        <i />
      </div>
      <p>Placez le code affiché par l'ordinateur dans le cadre.</p>
      <button type="button" className="locaryn-btn-ghost" onClick={onAnnuler}>
        <Icon name="close" size={18} />
        Annuler
      </button>
    </div>
  );
}
