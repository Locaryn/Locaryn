import { Icon, LoSpinner, texteErreur } from "@locaryn/ui-core";
import { useState } from "react";
import { type MobileStatus, api } from "../../lib/core";
import { Champ } from "../Champ";
import { Feuille } from "../Feuille";
import { ServeursTrouves, useRecherche } from "./ServeursTrouves";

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
  const [choisi, setChoisi] = useState<string | null>(null);
  const recherche = useRecherche();

  async function reprendre(ou: string) {
    setOccupe(true);
    setErreur(null);
    try {
      onRepris(await api.reconnectActiveServer(ou));
    } catch (e) {
      setErreur(texteErreur(e));
      setOccupe(false);
      setChoisi(null);
    }
  }

  function choisir(url: string) {
    setChoisi(url);
    void reprendre(url);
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
          onClick={() => void reprendre(adresse.trim())}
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
      <ServeursTrouves recherche={recherche} choisi={choisi} onChoisir={choisir} />
      <button
        type="button"
        className="lm-lien"
        onClick={() => void recherche.chercher()}
        disabled={occupe || recherche.cherche}
      >
        <Icon name="search" size={18} />
        Chercher sur le réseau Wi-Fi
      </button>
      <button type="button" className="lm-lien" onClick={onScanner} disabled={occupe}>
        <Icon name="qr-code" size={18} />
        Scanner un nouveau code
      </button>
    </Feuille>
  );
}
