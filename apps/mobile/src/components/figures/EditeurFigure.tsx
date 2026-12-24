import { LigneBascule, LoSpinner, texteErreur } from "@locaryn/ui-core";
import { useState } from "react";
import { type FigureDraft, api } from "../../lib/core";
import { useCoucheRetour } from "../../lib/navigation";
import { Champ } from "../Champ";
import { Echec } from "../Lignes";
import { Screen } from "../Screen";

type Props = {
  figure: FigureDraft;
  onEnregistree: () => Promise<void>;
  onFermer: () => void;
};

/** Écrire une figure, neuve ou non : un nom et des consignes suffisent. */
export function EditeurFigure({ figure, onEnregistree, onFermer }: Props) {
  const [c, setC] = useState(figure);
  const [occupe, setOccupe] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const neuve = figure.name === "";
  const poser = <K extends keyof FigureDraft>(cle: K) => {
    return (v: FigureDraft[K]) => setC((avant) => ({ ...avant, [cle]: v }));
  };
  useCoucheRetour(true, onFermer);

  async function enregistrer() {
    setOccupe(true);
    setErreur(null);
    try {
      await api.saveFigure({
        ...c,
        model: c.model?.trim() || null,
        opening: c.opening?.trim() || null,
      });
      await onEnregistree();
      onFermer();
    } catch (e) {
      setErreur(texteErreur(e));
      setOccupe(false);
    }
  }

  return (
    <Screen title={neuve ? "Nouvelle figure" : figure.name} onBack={onFermer}>
      <form
        className="lm-champs"
        onSubmit={(e) => {
          e.preventDefault();
          if (!occupe) void enregistrer();
        }}
      >
        <Champ nom="Nom" placeholder="relecteur" value={c.name} onChange={poser("name")} />
        <Champ
          nom="Description"
          placeholder="Une phrase pour la retrouver"
          value={c.description}
          onChange={poser("description")}
        />
        <Champ
          nom="Consignes"
          aide="Ce que le modèle reçoit avant chaque conversation."
          lignes={6}
          value={c.instructions}
          onChange={poser("instructions")}
        />
        <Champ
          nom="Modèle"
          placeholder="Celui de l'application"
          value={c.model ?? ""}
          onChange={poser("model")}
        />
        <Champ
          nom="Ouverture"
          aide="Une première phrase, envoyée d'office."
          value={c.opening ?? ""}
          onChange={poser("opening")}
        />
        <Champ
          nom="Outils"
          aide="Séparés par des virgules. Vide : tous ceux de l'application."
          placeholder="generate_image, generate_speech"
          autoCapitalize="none"
          value={c.tools}
          onChange={poser("tools")}
        />
        <LigneBascule
          nom="Mémoire"
          aide="La figure lit ce que le serveur retient de vous."
          actif={c.usesMemory}
          onChange={poser("usesMemory")}
        />
        {erreur && <Echec texte={erreur} />}
        <button
          type="submit"
          className="locaryn-btn-primary"
          disabled={occupe || !c.name.trim() || !c.instructions.trim()}
        >
          {occupe && <LoSpinner size="sm" />}
          {neuve ? "Créer la figure" : "Enregistrer"}
        </button>
      </form>
    </Screen>
  );
}
