import { GroupeReglages, LigneLien, LoSpinner, echecVisible } from "@locaryn/ui-core";
import { useEffect, useState } from "react";
import { type PhoneFigure, type PhoneFigureSession, api } from "../../lib/core";
import { jourCourt } from "../../lib/dates";
import { Confirmation } from "../Confirmation";
import { Feuille } from "../Feuille";
import { LigneMenu, SqueletteListe } from "../Lignes";

type Props = {
  figure: PhoneFigure;
  onOuvrir: (conversation: string) => void;
  onModifier: () => void;
  onRetiree: () => Promise<void>;
  onFermer: () => void;
};

/** Une figure : lui parler, reprendre une conversation, la corriger. */
export function FeuilleFigure(props: Props) {
  const { figure, onOuvrir, onModifier, onRetiree, onFermer } = props;
  const [seances, setSeances] = useState<PhoneFigureSession[] | null>(null);
  const [occupe, setOccupe] = useState(false);
  const [retirer, setRetirer] = useState(false);

  useEffect(() => {
    let annule = false;
    void api
      .figureSessions(figure.id)
      .catch(echecVisible("Conversations de la figure"))
      .then((l) => !annule && setSeances(l ?? []));
    return () => {
      annule = true;
    };
  }, [figure.id]);

  async function commencer() {
    setOccupe(true);
    try {
      onOuvrir(await api.startFigureChat(figure.id));
    } catch (e) {
      echecVisible("Ouverture impossible")(e);
      setOccupe(false);
    }
  }

  if (retirer) {
    return (
      <Confirmation
        titre={`Retirer « ${figure.name} » ?`}
        texte="Ses consignes disparaissent du serveur. Ses conversations restent dans l'historique."
        action="Retirer"
        onConfirmer={() => api.deleteFigure(figure.id).then(onRetiree)}
        onFermer={onFermer}
        onRetour={() => setRetirer(false)}
      />
    );
  }
  return (
    <Feuille
      titre={figure.name}
      precision={figure.description}
      onFermer={onFermer}
      pied={
        <button
          type="button"
          className="locaryn-btn-primary"
          disabled={occupe}
          onClick={() => void commencer()}
        >
          {occupe && <LoSpinner size="sm" />}
          Nouvelle conversation
        </button>
      }
    >
      <LigneMenu icone="edit" nom="Modifier" onClick={onModifier} />
      <LigneMenu icone="trash" nom="Retirer" ton="danger" onClick={() => setRetirer(true)} />
      {seances === null && <SqueletteListe quoi="Lecture des conversations" lignes={2} />}
      {seances && seances.length > 0 && (
        <GroupeReglages titre="Reprendre">
          {seances.map((s) => (
            <LigneLien
              key={s.id}
              nom={s.title || "Sans titre"}
              valeur={s.last_message_at && jourCourt(s.last_message_at)}
              onClick={() => onOuvrir(s.id)}
            />
          ))}
        </GroupeReglages>
      )}
    </Feuille>
  );
}
