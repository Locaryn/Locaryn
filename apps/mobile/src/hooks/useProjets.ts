import { echecVisible, texteErreur } from "@locaryn/ui-core";
import { useCallback, useEffect, useState } from "react";
import { type Conversation, type PhoneProject, api } from "../lib/core";

/** Les projets du serveur, et les conversations de celui qu'on déplie. */
export function useProjets(ouvert: boolean) {
  const [projets, setProjets] = useState<PhoneProject[] | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [deplie, setDeplie] = useState<string | null>(null);
  const [contenus, setContenus] = useState<Record<string, Conversation[]>>({});

  const relire = useCallback(async () => {
    try {
      setProjets(await api.listProjects());
      setErreur(null);
    } catch (e) {
      setErreur(texteErreur(e));
    }
  }, []);

  const lireContenu = useCallback(async (id: string) => {
    const liste = await api
      .listProjectConversations(id)
      .catch(echecVisible("Conversations du projet"));
    if (liste) setContenus((c) => ({ ...c, [id]: liste }));
  }, []);

  // Un historique fermé n'a rien à demander au serveur. À chaque ouverture, on
  // relit : l'ordinateur range dans les mêmes projets.
  useEffect(() => {
    if (!ouvert) return;
    void relire();
    if (deplie) void lireContenu(deplie);
  }, [ouvert, relire, deplie, lireContenu]);

  const basculer = (id: string) => setDeplie((d) => (d === id ? null : id));
  const toutRelire = async () => {
    await relire();
    if (deplie) await lireContenu(deplie);
  };
  return { projets, erreur, deplie, contenus, basculer, relire: toutRelire };
}
