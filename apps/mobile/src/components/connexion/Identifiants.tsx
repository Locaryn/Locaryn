import { LoSpinner, texteErreur } from "@locaryn/ui-core";
import { useState } from "react";
import type { MobileStatus } from "../../lib/core";
import { Champ } from "../Champ";
import { Porte } from "./Porte";

type Props = {
  status: MobileStatus;
  onConnecter: (identifiant: string, motDePasse: string) => Promise<void>;
  onScanner: () => void;
  onChanger: () => void;
  onReglages: () => void;
  /** Présent quand on arrive du choix du serveur. */
  onRetour?: () => void;
};

/** Le serveur est connu : il reste à dire qui l'on est. */
export function Identifiants(props: Props) {
  const { status, onConnecter, onScanner, onChanger, onReglages, onRetour } = props;
  const [identifiant, setIdentifiant] = useState("");
  const [motDePasse, setMotDePasse] = useState("");
  const [occupe, setOccupe] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);

  async function valider() {
    setOccupe(true);
    setErreur(null);
    await onConnecter(identifiant.trim(), motDePasse).catch((e) => setErreur(texteErreur(e)));
    setOccupe(false);
  }

  return (
    <Porte
      titre={status.server_name ?? "Locaryn"}
      texte={status.travelling ? "Connexion depuis l'extérieur." : "Connexion sur le réseau local."}
      onRetour={onRetour}
      onReglages={onReglages}
    >
      <form
        className="lm-porte-suite"
        onSubmit={(e) => {
          e.preventDefault();
          if (identifiant.trim() && motDePasse && !occupe) void valider();
        }}
      >
        <Champ
          nom="Identifiant"
          autoCapitalize="none"
          autoCorrect="off"
          autoComplete="username"
          enterKeyHint="next"
          value={identifiant}
          disabled={occupe}
          onChange={setIdentifiant}
        />
        <Champ
          nom="Mot de passe"
          type="password"
          autoComplete="current-password"
          enterKeyHint="go"
          value={motDePasse}
          disabled={occupe}
          onChange={setMotDePasse}
        />
        {erreur && (
          <p className="lo-erreur" role="alert">
            {erreur}
          </p>
        )}
        <button
          type="submit"
          className="locaryn-btn-primary"
          disabled={occupe || !identifiant.trim() || !motDePasse}
        >
          {occupe && <LoSpinner size="sm" />}
          Se connecter
        </button>
      </form>
      <button type="button" className="lm-lien" onClick={onScanner} disabled={occupe}>
        Scanner un code de connexion
      </button>
      <button type="button" className="lm-lien" onClick={onChanger} disabled={occupe}>
        Changer de serveur
      </button>
    </Porte>
  );
}
