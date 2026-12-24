import { LoSpinner } from "@locaryn/ui-core";
import { useState } from "react";
import { Porte } from "./Porte";

const LONGUEUR = 6;

type Props = {
  titre: string;
  texte: string;
  /** Un code d'appairage n'a que des chiffres ; celui d'un compte, des lettres aussi. */
  chiffres?: boolean;
  action: string;
  occupe: boolean;
  erreur: string | null;
  onValider: (code: string) => void;
  onAnnuler: () => void;
  onReglages?: () => void;
};

/** Un code à six caractères, lu sur l'ordinateur et recopié ici. */
export function SaisieCode(props: Props) {
  const { titre, texte, chiffres, action, occupe, erreur, onValider, onAnnuler } = props;
  const [code, setCode] = useState("");
  const filtre = chiffres ? /[^0-9]/g : /[^A-Z0-9]/g;
  const complet = code.length === LONGUEUR;

  return (
    <Porte
      titre={titre}
      texte={texte}
      onRetour={occupe ? undefined : onAnnuler}
      onReglages={props.onReglages}
    >
      <form
        className="lm-porte-suite"
        onSubmit={(e) => {
          e.preventDefault();
          if (complet && !occupe) onValider(code);
        }}
      >
        <input
          className="locaryn-input lm-code"
          aria-label={titre}
          inputMode={chiffres ? "numeric" : "text"}
          autoCapitalize="characters"
          autoCorrect="off"
          autoComplete="one-time-code"
          enterKeyHint="go"
          placeholder={chiffres ? "000000" : "ABC123"}
          value={code}
          disabled={occupe}
          onChange={(e) =>
            setCode(e.target.value.toUpperCase().replace(filtre, "").slice(0, LONGUEUR))
          }
        />
        {erreur && (
          <p className="lo-erreur" role="alert">
            {erreur}
          </p>
        )}
        <button type="submit" className="locaryn-btn-primary" disabled={occupe || !complet}>
          {occupe && <LoSpinner size="sm" />}
          {action}
        </button>
      </form>
      <button type="button" className="lm-lien" onClick={onAnnuler} disabled={occupe}>
        Annuler
      </button>
    </Porte>
  );
}
