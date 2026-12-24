import { texteErreur } from "@locaryn/ui-core";
import { useCallback, useEffect, useState } from "react";
import { type Conversation, api } from "../lib/core";
import { useRythme } from "./useRythme";

const RELECTURE_MS = 5000;

/** Les conversations libres du serveur, relues tant que l'écran est visible. */
export function useConversations(actif: boolean) {
  const [liste, setListe] = useState<Conversation[] | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);

  const relire = useCallback(async () => {
    try {
      setListe(await api.listConversations());
      setErreur(null);
    } catch (e) {
      // La liste d'avant reste : une panne ne vide pas l'historique.
      setErreur(texteErreur(e));
    }
  }, []);

  useEffect(() => {
    void relire();
  }, [relire]);
  useRythme(relire, RELECTURE_MS, actif);

  return { liste, erreur, relire };
}
