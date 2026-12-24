import { useEffect, useState } from "react";

export { dureeEnClair } from "@locaryn/ui-core";

/** L'heure, relue chaque seconde tant que quelque chose est en cours. */
export function useHorloge(enCours: boolean): number {
  const [maintenant, setMaintenant] = useState(() => Date.now());
  useEffect(() => {
    if (!enCours) return;
    setMaintenant(Date.now());
    const minuterie = window.setInterval(() => setMaintenant(Date.now()), 1000);
    return () => window.clearInterval(minuterie);
  }, [enCours]);
  return maintenant;
}
