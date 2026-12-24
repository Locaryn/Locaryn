import { LigneBascule, LoSpinner, texteErreur } from "@locaryn/ui-core";
import { useState } from "react";
import { type FigureDraft, api } from "../../lib/core";
import { useCoucheRetour } from "../../lib/navigation";
import { Champ } from "../Champ";
import { Confirmation } from "../Confirmation";
import { Echec } from "../Lignes";
import { Screen } from "../Screen";

type Props = {
  figure: FigureDraft;
  onEnregistree: () => Promise<void>;
  onFermer: () => void;
};

/** De quoi comparer deux brouillons ; un champ vidé vaut un champ jamais rempli. */
const empreinte = (f: FigureDraft): string =>
  JSON.stringify(f, (_cle, valeur: string | boolean | object | null) => valeur ?? "");

type Poser = <K extends keyof FigureDraft>(cle: K) => (v: FigureDraft[K]) => void;

function ChampsFigure({ c, poser }: { c: FigureDraft; poser: Poser }) {
  return (
    <>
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
    </>
  );
}

/** Écrire une figure, neuve ou non : un nom et des consignes suffisent. */
export function EditeurFigure({ figure, onEnregistree, onFermer }: Props) {
  const [c, setC] = useState(figure);
  const [occupe, setOccupe] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [abandon, setAbandon] = useState(false);
  const neuve = figure.name === "";
  const poser: Poser = (cle) => (v) => setC((avant) => ({ ...avant, [cle]: v }));
  const quitter = () => (empreinte(c) === empreinte(figure) ? onFermer() : setAbandon(true));
  // Le retour consomme sa couche : la demande la relâche, y renoncer la repose.
  useCoucheRetour(!abandon, quitter);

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
    <Screen title={neuve ? "Nouvelle figure" : figure.name} onBack={quitter}>
      <form
        className="lm-champs"
        onSubmit={(e) => {
          e.preventDefault();
          if (!occupe) void enregistrer();
        }}
      >
        <ChampsFigure c={c} poser={poser} />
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
      {abandon && (
        <Confirmation
          titre="Abandonner les changements ?"
          texte="Ce que vous avez écrit ne sera pas gardé."
          action="Abandonner"
          onConfirmer={async () => onFermer()}
          onFermer={() => setAbandon(false)}
        />
      )}
    </Screen>
  );
}
