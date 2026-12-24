import { LoSpinner, afficherMessage, texteErreur } from "@locaryn/ui-core";
import { useState } from "react";
import { api } from "../../lib/core";
import { Champ } from "../Champ";
import { Feuille } from "../Feuille";
import { Echec } from "../Lignes";

/** Changer le mot de passe de son compte. */
export function MotDePasse({ onFermer }: { onFermer: () => void }) {
  const [actuel, setActuel] = useState("");
  const [nouveau, setNouveau] = useState("");
  const [encore, setEncore] = useState("");
  const [occupe, setOccupe] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const differents = encore !== "" && encore !== nouveau;

  async function changer() {
    setOccupe(true);
    setErreur(null);
    try {
      await api.changePassword(actuel, nouveau);
      afficherMessage("Mot de passe changé", "success");
      onFermer();
    } catch (e) {
      setErreur(texteErreur(e));
      setOccupe(false);
    }
  }

  return (
    <Feuille
      titre="Changer de mot de passe"
      onFermer={onFermer}
      pied={
        <button
          type="submit"
          form="mot-de-passe"
          className="locaryn-btn-primary"
          disabled={occupe || !actuel || !nouveau || encore !== nouveau}
        >
          {occupe && <LoSpinner size="sm" />}
          Changer
        </button>
      }
    >
      <form
        id="mot-de-passe"
        className="lm-champs"
        onSubmit={(e) => {
          e.preventDefault();
          if (!occupe) void changer();
        }}
      >
        <Champ
          nom="Mot de passe actuel"
          type="password"
          autoComplete="current-password"
          value={actuel}
          onChange={setActuel}
        />
        <Champ
          nom="Nouveau mot de passe"
          type="password"
          autoComplete="new-password"
          value={nouveau}
          onChange={setNouveau}
        />
        <Champ
          nom="Le nouveau, encore une fois"
          type="password"
          autoComplete="new-password"
          value={encore}
          onChange={setEncore}
        />
        {differents && <p className="lo-erreur">Les deux ne correspondent pas.</p>}
        {erreur && <Echec texte={erreur} />}
      </form>
    </Feuille>
  );
}
