import { useEffect, useState } from "react";
import { ecouterDemandes } from "../lib/confirmEmpreinte";
import { ModalShell } from "./ModalShell";

type Demande = { empreinte: string; repondre: (ok: boolean) => void };

/** La fenêtre qui fait comparer l'empreinte d'un serveur avant d'y envoyer
 *  un mot de passe (voir `lib/confirmEmpreinte`). */
export function ConfirmEmpreinte() {
  const [demande, setDemande] = useState<Demande | null>(null);

  useEffect(() => {
    ecouterDemandes(setDemande);
    return () => ecouterDemandes(null);
  }, []);

  if (!demande) return null;
  return (
    <ModalShell
      label="Vérifier ce serveur"
      role="alertdialog"
      onClose={() => demande.repondre(false)}
    >
      <h3>Vérifier ce serveur</h3>
      <p className="lo-regle-aide">
        Sur l'ordinateur serveur, ouvrez Réglages, Serveur, Détails du service : l'empreinte de
        l'autorité doit être identique.
      </p>
      <code className="lo-empreinte" data-no-translate>
        {demande.empreinte}
      </code>
      <div className="locaryn-app-dialog-actions">
        <button type="button" className="locaryn-btn-ghost" onClick={() => demande.repondre(false)}>
          Différente, annuler
        </button>
        <button
          type="button"
          className="locaryn-btn-primary"
          onClick={() => demande.repondre(true)}
        >
          Identique, continuer
        </button>
      </div>
    </ModalShell>
  );
}
