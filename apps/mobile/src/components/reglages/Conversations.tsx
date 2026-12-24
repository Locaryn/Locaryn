import { GroupeReglages, LigneLien } from "@locaryn/ui-core";
import { useState } from "react";
import { useConversations } from "../../hooks/useConversations";
import { useParProjet } from "../../hooks/useParProjet";
import type { Conversation } from "../../lib/core";
import { jourCourt } from "../../lib/dates";
import { Echec, Recherche, SqueletteListe } from "../Lignes";

type Props = { onOuvrir: (id: string) => void; onArchives: () => void };

/** Toutes les conversations, projets compris, et de quoi en retrouver une. */
export function Conversations({ onOuvrir, onArchives }: Props) {
  const [cherche, setCherche] = useState("");
  const libres = useConversations(true);
  const projets = useParProjet();

  const mot = cherche.trim().toLowerCase();
  const groupes = [
    { id: "", name: "Hors projet", conversations: libres.liste ?? [] },
    ...(projets.espaces ?? []),
  ]
    .map((g) => ({
      ...g,
      conversations: g.conversations.filter((c) => c.title.toLowerCase().includes(mot)),
    }))
    .filter((g) => g.conversations.length > 0);
  const erreur = (libres.liste === null && libres.erreur) || projets.erreur;
  const lit = libres.liste === null || projets.espaces === null;

  const ligne = (c: Conversation) => (
    <LigneLien
      key={c.id}
      nom={c.title}
      valeur={c.last_message_at && jourCourt(c.last_message_at)}
      onClick={() => onOuvrir(c.id)}
    />
  );
  return (
    <>
      <Recherche valeur={cherche} onChange={setCherche} invite="Chercher une conversation" />
      <LigneLien nom="Archives" aide="Les conversations rangées" onClick={onArchives} />
      {erreur && (
        <Echec
          texte={erreur}
          onReprendre={() => {
            void libres.relire();
            void projets.lire();
          }}
        />
      )}
      {!erreur && lit && <SqueletteListe quoi="Lecture des conversations" />}
      {!erreur && !lit && groupes.length === 0 && (
        <p className="lo-vide">{mot ? "Aucun titre ne correspond." : "Aucune conversation."}</p>
      )}
      {groupes.map((g) => (
        <GroupeReglages key={g.id} titre={g.name}>
          {g.conversations.map(ligne)}
        </GroupeReglages>
      ))}
    </>
  );
}
