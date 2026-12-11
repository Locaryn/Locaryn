import { useEffect, useState } from "react";
import { ecouterDemandes } from "../lib/confirmEmpreinte";

/** La fenêtre qui fait comparer l'empreinte d'un serveur avant d'y envoyer
 *  un mot de passe (voir `lib/confirmEmpreinte`). */
export function ConfirmEmpreinte() {
  const [demande, setDemande] = useState<{
    empreinte: string;
    repondre: (ok: boolean) => void;
  } | null>(null);

  useEffect(() => {
    ecouterDemandes(setDemande);
    return () => ecouterDemandes(null);
  }, []);

  if (!demande) return null;
  return (
    <div className="locaryn-modal-overlay" role="presentation">
      <dialog open className="confirm-empreinte" aria-modal="true">
        <h3>Vérifier ce serveur</h3>
        <p className="locaryn-field-hint">
          Sur l'ordinateur serveur, ouvrez Réglages → Serveur : l'empreinte de l'autorité doit être
          identique.
        </p>
        <div className="locaryn-srv-fingerprint">{demande.empreinte}</div>
        <div className="lo-autre-pc-empreinte-actions">
          <button
            type="button"
            className="locaryn-btn-primary"
            onClick={() => demande.repondre(true)}
          >
            Identique, continuer
          </button>
          <button
            type="button"
            className="locaryn-btn-ghost"
            onClick={() => demande.repondre(false)}
          >
            Différente, annuler
          </button>
        </div>
      </dialog>
    </div>
  );
}
