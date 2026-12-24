import { echecJournalise, texteErreur } from "@locaryn/ui-core";
import { useCallback, useEffect, useState } from "react";
import { type Conversation, type PhoneProject, api } from "../lib/core";

export type EspaceDeConversations = PhoneProject & { conversations: Conversation[] };

/** Tous les projets du serveur avec leurs conversations, lus d'un coup. */
export function useParProjet() {
  const [espaces, setEspaces] = useState<EspaceDeConversations[] | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);

  const lire = useCallback(async () => {
    setErreur(null);
    try {
      const projets = await api.listProjects();
      const lus = await Promise.all(
        projets.map(async (p) => {
          // Un projet illisible ne bloque pas ses voisins.
          const liste = await api
            .listProjectConversations(p.id)
            .catch(echecJournalise(`conversations de ${p.name}`));
          return { ...p, conversations: liste ?? [] };
        }),
      );
      setEspaces(lus);
    } catch (e) {
      setErreur(texteErreur(e));
    }
  }, []);
  useEffect(() => {
    void lire();
  }, [lire]);
  return { espaces, erreur, lire };
}
