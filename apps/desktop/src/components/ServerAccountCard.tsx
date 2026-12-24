import { useState } from "react";
import { MACHINE_ACCOUNT_EVENT, type MachineAccount, core } from "../lib/core";
import { confirmer } from "../lib/dialog";
import { LigneReglage } from "./reglages/Reglage";

/**
 * Le compte du serveur que cette machine utilise : son nom, son rôle, et le
 * retour au profil local.
 */
export function ServerAccountCard({ account }: { account: MachineAccount }) {
  const [busy, setBusy] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);

  async function revenirAuLocal() {
    if (!(await confirmer("Revenir au profil local ? Le compte reste sur le serveur."))) return;
    setBusy(true);
    setErreur(null);
    try {
      await core.setMachineAccount(null);
      window.dispatchEvent(new Event(MACHINE_ACCOUNT_EVENT));
    } catch (e) {
      setErreur(String(e).replace(/^Error:\s*/, ""));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <LigneReglage
        nom={<span data-no-translate>{account.username}</span>}
        repere="Nom affiché"
        aide={
          account.role === "admin"
            ? "Administrateur du serveur Locaryn de cette machine."
            : "Membre du serveur Locaryn de cette machine."
        }
      >
        <button
          type="button"
          className="locaryn-btn-ghost"
          disabled={busy}
          onClick={() => void revenirAuLocal()}
        >
          Revenir au profil local
        </button>
      </LigneReglage>
      {erreur && <div className="locaryn-vp-error">{erreur}</div>}
    </>
  );
}
