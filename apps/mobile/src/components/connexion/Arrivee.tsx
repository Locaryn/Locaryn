import { useEffect } from "react";
import type { PairingResult } from "../../lib/core";
import { Reussite } from "./Reussite";

const LECTURE_MS = 2600;

/** Le lien de voyage est accepté : dire où l'on est arrivé, puis s'effacer. */
export function Arrivee({ resultat, onFini }: { resultat: PairingResult; onFini: () => void }) {
  useEffect(() => {
    const t = window.setTimeout(onFini, LECTURE_MS);
    return () => window.clearTimeout(t);
  }, [onFini]);
  return <Reussite titre="Vous êtes connecté" precision={resultat.message} onContinuer={onFini} />;
}
