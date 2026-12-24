import { Icon, LoSpinner, texteErreur } from "@locaryn/ui-core";
import { useState } from "react";
import { Champ } from "../Champ";
import { Porte } from "./Porte";
import { ServeursConnus } from "./ServeursConnus";

type Props = {
  onAdresse: (adresse: string) => Promise<void>;
  onScanner: () => void;
  onChercher: () => void;
  /** Reprendre un serveur déjà enregistré. */
  onReprendre: (cle: string) => Promise<void>;
  onReglages: () => void;
  /** Présent quand un serveur est déjà connu : on peut y revenir. */
  onRetour?: () => void;
};

/** Où joindre le serveur. Le code dit tout d'un coup ; ceux qu'on a déjà
 *  rejoints se reprennent sans lui. */
export function ChoixServeur(props: Props) {
  const { onAdresse, onScanner, onChercher, onReprendre, onReglages, onRetour } = props;
  const [adresse, setAdresse] = useState("");
  const [occupe, setOccupe] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);

  async function valider() {
    setOccupe(true);
    setErreur(null);
    await onAdresse(adresse.trim()).catch((e) => setErreur(texteErreur(e)));
    setOccupe(false);
  }

  return (
    <Porte
      titre={onRetour ? "Changer de serveur" : "Rejoindre votre ordinateur"}
      texte="Sur l'ordinateur, ouvrez Réglages, puis Téléphone ou Serveur : le code affiché transmet l'adresse et le certificat en une fois."
      onRetour={onRetour}
      onReglages={onReglages}
    >
      <ServeursConnus disabled={occupe} onChoisir={onReprendre} />
      <button type="button" className="locaryn-btn-primary" onClick={onScanner} disabled={occupe}>
        <Icon name="qr-code" size={18} />
        Scanner le code
      </button>
      <form
        className="lm-porte-suite"
        onSubmit={(e) => {
          e.preventDefault();
          if (adresse.trim() && !occupe) void valider();
        }}
      >
        <Champ
          nom="Ou son adresse"
          placeholder="192.168.1.20"
          inputMode="url"
          autoCapitalize="none"
          autoCorrect="off"
          enterKeyHint="go"
          value={adresse}
          disabled={occupe}
          onChange={setAdresse}
        />
        {erreur && (
          <p className="lo-erreur" role="alert">
            {erreur}
          </p>
        )}
        <button type="submit" className="locaryn-btn-ghost" disabled={occupe || !adresse.trim()}>
          {occupe && <LoSpinner size="sm" />}
          Continuer
        </button>
      </form>
      <button type="button" className="lm-lien" onClick={onChercher}>
        Chercher sur le réseau Wi-Fi
      </button>
    </Porte>
  );
}
