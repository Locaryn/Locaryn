import { useState } from "react";
import type { Project, Session } from "../lib/core";
import { dateBreve } from "../lib/dates";
import { titreSession } from "./SessionRow";
import { GroupeReglages, LigneLien } from "./reglages/Reglage";

/** Au-delà, la liste attend qu'on la demande : les archives restent proches. */
const MONTREES = 8;

type Ligne = { session: Session; projet: string | null };

type Props = {
  projects: Project[];
  sessionsByProject: Record<string, Session[]>;
  standaloneSessions: Session[];
  recherche: string;
  onOpenSession?: (session: Session) => void;
};

function lignesDe({ projects, sessionsByProject, standaloneSessions, recherche }: Props): Ligne[] {
  const terme = recherche.trim().toLowerCase();
  const quand = (s: Session) => s.last_message_at ?? s.created_at ?? "";
  return [
    ...standaloneSessions.map((session) => ({ session, projet: null })),
    ...projects.flatMap((p) =>
      (sessionsByProject[p.id] ?? []).map((session) => ({ session, projet: p.name })),
    ),
  ]
    .filter(({ session, projet }) => {
      if (session.ephemeral) return false;
      return `${session.title ?? ""} ${projet ?? ""}`.toLowerCase().includes(terme);
    })
    .sort((a, b) => quand(b.session).localeCompare(quand(a.session)));
}

/** Les conversations récentes, tous projets confondus, de la plus fraîche à la
 *  plus ancienne. Une ligne ouvre la conversation dans le chat. */
export function ConversationHistorySettings(props: Props) {
  const [toutes, setToutes] = useState(false);
  const lignes = lignesDe(props);
  const montrees = toutes || props.recherche ? lignes : lignes.slice(0, MONTREES);
  return (
    <GroupeReglages titre="Récentes">
      {lignes.length === 0 && (
        <p className="lo-vide">
          {props.recherche
            ? "Aucune conversation à ce nom."
            : "Aucune conversation pour l'instant."}
        </p>
      )}
      {montrees.map(({ session, projet }) => {
        const date = session.last_message_at ?? session.created_at;
        return (
          <LigneLien
            key={session.id}
            nom={titreSession(session)}
            aide={projet}
            valeur={date ? dateBreve(date) : null}
            disabled={!props.onOpenSession}
            onClick={() => props.onOpenSession?.(session)}
          />
        );
      })}
      {montrees.length < lignes.length && (
        <button type="button" className="lo-suite" onClick={() => setToutes(true)}>
          {`Afficher les ${lignes.length} conversations`}
        </button>
      )}
    </GroupeReglages>
  );
}
