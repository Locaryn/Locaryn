import { useEffect, useState } from "react";
import { core } from "../lib/core";
import { echecJournalise } from "../lib/messages";

/** La branche git du dossier de la conversation ; `null` hors d'un dépôt. */
export function useBranche(sessionId: string | null, actif: boolean): string | null {
  const [branche, setBranche] = useState<string | null>(null);
  useEffect(() => {
    setBranche(null);
    if (!sessionId || !actif) return;
    let courant = true;
    const lire = () => {
      core
        .workspaceChanges(sessionId)
        .then((c) => courant && setBranche(c.depot ? c.branche : null))
        .catch(echecJournalise("Branche non lue"));
    };
    lire();
    // Le modèle peut changer de branche en travaillant.
    window.addEventListener("locaryn:generation", lire);
    return () => {
      courant = false;
      window.removeEventListener("locaryn:generation", lire);
    };
  }, [sessionId, actif]);
  return branche;
}
