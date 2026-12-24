import { GroupeReglages, Icon, LigneReglage } from "@locaryn/ui-core";
import { useState } from "react";
import { type MediaModel, api } from "../../lib/core";
import { Confirmation } from "../Confirmation";

type Props = {
  conversation: string[];
  audio: MediaModel[];
  onRetire: () => Promise<void>;
};

/** Le fichier seul : le dépôt qui le précède se lit dessous. */
function couper(nom: string): { nom: string; depot?: string } {
  const place = Math.max(nom.lastIndexOf("/"), nom.lastIndexOf("\\"));
  return place < 0 ? { nom } : { nom: nom.slice(place + 1), depot: nom.slice(0, place) };
}

/** Les modèles présents sur le serveur, une ligne chacun. */
export function Installes({ conversation, audio, onRetire }: Props) {
  const [retrait, setRetrait] = useState<string | null>(null);

  const ligne = (complet: string, aide?: string) => {
    const { nom, depot } = couper(complet);
    return (
      <LigneReglage key={complet} nom={nom} aide={aide ?? depot}>
        <button
          type="button"
          className="lo-icone"
          aria-label={`Supprimer ${nom}`}
          onClick={() => setRetrait(complet)}
        >
          <Icon name="trash" size={18} />
        </button>
      </LigneReglage>
    );
  };
  return (
    <>
      <GroupeReglages titre="Conversation">
        {conversation.map((nom) => ligne(nom))}
        {conversation.length === 0 && (
          <p className="lo-vide">Aucun modèle. Le catalogue en propose pour chaque machine.</p>
        )}
      </GroupeReglages>
      {audio.length > 0 && (
        <GroupeReglages titre="Voix et son">
          {audio.map((m) =>
            ligne(m.name, m.ready ? undefined : `Il manque : ${m.missing.join(", ")}`),
          )}
        </GroupeReglages>
      )}
      {retrait && (
        <Confirmation
          titre={`Supprimer ${couper(retrait).nom} ?`}
          texte="Ses fichiers sont effacés du serveur. Il faudra le télécharger de nouveau."
          action="Supprimer"
          onConfirmer={() => api.removeModel(retrait).then(onRetire)}
          onFermer={() => setRetrait(null)}
        />
      )}
    </>
  );
}
