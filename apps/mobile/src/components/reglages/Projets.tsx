import { LigneReglage } from "@locaryn/ui-core";
import { useParProjet } from "../../hooks/useParProjet";
import { Echec, SqueletteListe } from "../Lignes";

function combien(n: number): string {
  if (n === 0) return "Aucune conversation";
  return n === 1 ? "1 conversation" : `${n} conversations`;
}

/** Les projets du serveur. Leurs règles se posent sur l'ordinateur. */
export function Projets() {
  const { espaces, erreur, lire } = useParProjet();
  return (
    <>
      <p className="lm-texte">
        Les autorisations, la base de connaissances et l'archivage d'un projet se règlent sur
        l'ordinateur, dans Projets.
      </p>
      {erreur && <Echec texte={erreur} onReprendre={() => void lire()} />}
      {!erreur && espaces === null && <SqueletteListe quoi="Lecture des projets" />}
      {espaces?.length === 0 && (
        <p className="lo-vide">Aucun projet. L'historique permet d'en créer un.</p>
      )}
      {espaces?.map((p) => (
        <LigneReglage key={p.id} nom={p.name} aide={combien(p.conversations.length)} />
      ))}
    </>
  );
}
