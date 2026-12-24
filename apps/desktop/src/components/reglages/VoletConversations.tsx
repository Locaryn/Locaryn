import { useState } from "react";
import type { Project, Session } from "../../lib/core";
import { ArchivesView } from "../../views/ArchivesView";
import { ConversationHistorySettings } from "../ConversationHistorySettings";
import { ChampRecherche } from "./ChampRecherche";

type Props = {
  projects: Project[];
  sessionsByProject: Record<string, Session[]>;
  standaloneSessions: Session[];
  onOpenSession?: (session: Session) => void;
};

/** Récentes et archives sous une même recherche : on cherche une conversation,
 *  pas l'endroit où elle est rangée. */
export function VoletConversations(props: Props) {
  const [recherche, setRecherche] = useState("");
  return (
    <>
      <ChampRecherche
        valeur={recherche}
        libelle="Chercher une conversation"
        onChange={setRecherche}
      />
      <ConversationHistorySettings {...props} recherche={recherche} />
      <ArchivesView recherche={recherche} onOpenSession={(s) => props.onOpenSession?.(s)} />
    </>
  );
}
