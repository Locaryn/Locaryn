import { Icon, LoSpinner, texteErreur } from "@locaryn/ui-core";
import { useState } from "react";
import { type MobileStatus, api } from "../../lib/core";
import { Champ } from "../Champ";
import { Feuille } from "../Feuille";

type Props = {
  onRepris: (s: MobileStatus) => void;
  onScanner: () => void;
  onFermer: () => void;
};

/**
 * Le serveur ne répond plus : le retrouver, sans repartir de zéro. Une box qui
 * redémarre change d'adresse, un relais expire ; le compte et les
 * conversations restent, seule l'adresse est à refaire.
 */
export function Reprendre({ onRepris, onScanner, onFermer }: Props) {
  const [adresse, setAdresse] = useState("");
  const [occupe, setOccupe] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);

  async function reprendre() {
    setOccupe(true);
    setErreur(null);
    try {
      onRepris(await api.reconnectActiveServer(adresse.trim()));
    } catch (e) {
      setErreur(texteErreur(e));
      setOccupe(false);
    }
  }

  return (
    <Feuille
      titre="Le serveur ne répond plus"
      precision="Votre compte et vos conversations restent en place."
      onFermer={onFermer}
      pied={
        <button
          type="button"
          className="locaryn-btn-primary"
          disabled={occupe}
          onClick={() => void reprendre()}
        >
          {occupe && <LoSpinner size="sm" />}
          Réessayer
        </button>
      }
    >
      <Champ
        nom="Nouvelle adresse"
        aide="Laissez vide pour reprendre à l'adresse connue."
        placeholder="192.168.1.20"
        inputMode="url"
        autoCapitalize="none"
        autoCorrect="off"
        value={adresse}
        disabled={occupe}
        onChange={setAdresse}
      />
      {erreur && (
        <p className="lo-erreur" role="alert">
          {erreur}
        </p>
      )}
      <button type="button" className="lm-lien" onClick={onScanner} disabled={occupe}>
        <Icon name="qr-code" size={18} />
        Scanner un nouveau code
      </button>
    </Feuille>
  );
}
