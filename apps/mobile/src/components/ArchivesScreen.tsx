import { LigneReglage, LoSpinner, echecVisible, texteErreur } from "@locaryn/ui-core";
import { useCallback, useEffect, useState } from "react";
import { type ArchivedConversation, api } from "../lib/core";
import { jourLong } from "../lib/dates";
import { Echec, SqueletteListe } from "./Lignes";
import { Screen } from "./Screen";

type Props = {
  onBack: () => void;
  /** Rouvrir une conversation sortie des archives. */
  onOpenChat: (id: string) => void;
};

/** Les conversations rangées : elles en ressortent telles qu'elles étaient. */
export function ArchivesScreen({ onBack, onOpenChat }: Props) {
  const [rangees, setRangees] = useState<ArchivedConversation[] | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [occupe, setOccupe] = useState<string | null>(null);

  const lire = useCallback(async () => {
    setErreur(null);
    try {
      setRangees(await api.archivedConversations());
    } catch (e) {
      setErreur(texteErreur(e));
    }
  }, []);
  useEffect(() => {
    void lire();
  }, [lire]);

  async function ressortir(id: string) {
    setOccupe(id);
    try {
      await api.archiveConversation(id, false);
      onOpenChat(id);
    } catch (e) {
      echecVisible("Restauration impossible")(e);
    } finally {
      setOccupe(null);
    }
  }

  return (
    <Screen title="Archives" onBack={onBack}>
      {erreur && <Echec texte={erreur} onReprendre={() => void lire()} />}
      {!erreur && rangees === null && <SqueletteListe quoi="Lecture des archives" />}
      {rangees?.length === 0 && (
        <p className="lo-vide">
          Rien aux archives. Une conversation rangée depuis l'historique se retrouve ici.
        </p>
      )}
      {rangees?.map((r) => (
        <LigneReglage
          key={r.id}
          nom={r.title}
          aide={r.archived_at ? `${r.project}, rangée le ${jourLong(r.archived_at)}` : r.project}
        >
          <button
            type="button"
            className="locaryn-btn-ghost"
            disabled={occupe !== null}
            onClick={() => void ressortir(r.id)}
          >
            {occupe === r.id && <LoSpinner size="sm" />}
            Restaurer
          </button>
        </LigneReglage>
      ))}
    </Screen>
  );
}
