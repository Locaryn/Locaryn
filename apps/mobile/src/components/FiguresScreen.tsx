import { Icon, LigneLien, texteErreur } from "@locaryn/ui-core";
import { useCallback, useEffect, useState } from "react";
import { type FigureDraft, type PhoneFigure, api } from "../lib/core";
import { Echec, SqueletteListe } from "./Lignes";
import { Screen } from "./Screen";
import { EditeurFigure } from "./figures/EditeurFigure";
import { FeuilleFigure } from "./figures/FeuilleFigure";

const VIERGE: FigureDraft = {
  name: "",
  description: "",
  instructions: "",
  model: null,
  opening: null,
  usesMemory: false,
  tools: "",
};

function brouillonDe(f: PhoneFigure): FigureDraft {
  return {
    name: f.name,
    description: f.description,
    instructions: f.instructions,
    model: f.model,
    opening: f.opening,
    usesMemory: f.uses_memory,
    tools: (f.tools ?? []).join(", "),
  };
}

type Props = {
  onBack: () => void;
  onOpenChat: (conversation: string) => void;
};

/**
 * Les figures : un rôle, ses consignes, ses conversations. Elles vivent sur le
 * serveur ; ce qu'on règle ici se retrouve sur l'ordinateur.
 */
export function FiguresScreen({ onBack, onOpenChat }: Props) {
  const [figures, setFigures] = useState<PhoneFigure[] | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [ouverte, setOuverte] = useState<PhoneFigure | null>(null);
  const [edition, setEdition] = useState<FigureDraft | null>(null);

  const lire = useCallback(async () => {
    try {
      setFigures(await api.listFigures());
      setErreur(null);
    } catch (e) {
      setErreur(texteErreur(e));
    }
  }, []);
  useEffect(() => {
    void lire();
  }, [lire]);

  if (edition) {
    return (
      <EditeurFigure figure={edition} onEnregistree={lire} onFermer={() => setEdition(null)} />
    );
  }
  return (
    <Screen
      title="Figures"
      onBack={onBack}
      action={
        <button
          type="button"
          className="lo-icone"
          aria-label="Nouvelle figure"
          onClick={() => setEdition(VIERGE)}
        >
          <Icon name="plus" size={22} />
        </button>
      }
    >
      <p className="lm-texte">Un rôle et ses consignes, retrouvés à chaque conversation.</p>
      {erreur && <Echec texte={erreur} onReprendre={() => void lire()} />}
      {!erreur && figures === null && <SqueletteListe quoi="Lecture des figures" />}
      {figures?.length === 0 && (
        <p className="lo-vide">Aucune figure. Un nom et quelques consignes suffisent.</p>
      )}
      {figures?.map((f) => (
        <LigneLien key={f.id} nom={f.name} aide={f.description} onClick={() => setOuverte(f)} />
      ))}
      {ouverte && (
        <FeuilleFigure
          figure={ouverte}
          onOuvrir={onOpenChat}
          onModifier={() => {
            setEdition(brouillonDe(ouverte));
            setOuverte(null);
          }}
          onRetiree={lire}
          onFermer={() => setOuverte(null)}
        />
      )}
    </Screen>
  );
}
