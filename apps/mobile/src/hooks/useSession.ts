import { texteErreur } from "@locaryn/ui-core";
import { useCallback, useEffect, useState } from "react";
import { type MobileStatus, api } from "../lib/core";

/** Où l'on est connecté. Le tout premier appel de l'application : son échec
 *  s'affiche, sinon l'écran resterait vide sans rien dire. */
export function useSession(onChange: (s: MobileStatus) => void) {
  const [status, setStatus] = useState<MobileStatus | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);

  const relire = useCallback(async () => {
    try {
      const s = await api.status();
      setErreur(null);
      setStatus(s);
      onChange(s);
    } catch (e) {
      console.warn("état de départ illisible :", e);
      setErreur(texteErreur(e));
    }
  }, [onChange]);

  useEffect(() => {
    void relire();
  }, [relire]);

  return { status, setStatus, erreur, relire };
}
