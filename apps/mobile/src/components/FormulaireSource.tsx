import { useState } from "react";
import { Champ } from "./Champ";
import { Feuille } from "./Feuille";

type Props = {
  titre: string;
  texte: string;
  nom: string;
  exemple: string;
  action: string;
  onValider: (source: string) => void;
  onFermer: () => void;
};

/** Donner soi-même une adresse : un modèle ou une extension hors du catalogue. */
export function FormulaireSource(props: Props) {
  const { titre, texte, nom, exemple, action, onValider, onFermer } = props;
  const [source, setSource] = useState("");
  return (
    <Feuille
      titre={titre}
      onFermer={onFermer}
      pied={
        <button
          type="submit"
          form="source"
          className="locaryn-btn-primary"
          disabled={!source.trim()}
        >
          {action}
        </button>
      }
    >
      <form
        id="source"
        className="lm-champs"
        onSubmit={(e) => {
          e.preventDefault();
          if (!source.trim()) return;
          onFermer();
          onValider(source.trim());
        }}
      >
        <p className="lm-texte">{texte}</p>
        <Champ
          nom={nom}
          placeholder={exemple}
          inputMode="url"
          autoCapitalize="none"
          autoCorrect="off"
          enterKeyHint="go"
          value={source}
          onChange={setSource}
        />
      </form>
    </Feuille>
  );
}
