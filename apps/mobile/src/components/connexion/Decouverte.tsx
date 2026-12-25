import { texteErreur } from "@locaryn/ui-core";
import { useEffect, useState } from "react";
import { useCoucheRetour } from "../../lib/navigation";
import { Echec } from "../Lignes";
import { Porte } from "./Porte";
import { ServeursTrouves, useRecherche } from "./ServeursTrouves";

type Props = {
  onChoisir: (adresse: string) => Promise<void>;
  onRetour: () => void;
  onReglages: () => void;
};

/** Les serveurs Locaryn qui répondent sur le même réseau. */
export function Decouverte({ onChoisir, onRetour, onReglages }: Props) {
  const recherche = useRecherche();
  const { cherche, chercher } = recherche;
  const [erreur, setErreur] = useState<string | null>(null);
  const [choisi, setChoisi] = useState<string | null>(null);
  useCoucheRetour(true, onRetour);

  useEffect(() => {
    void chercher();
  }, [chercher]);

  async function choisir(url: string) {
    setChoisi(url);
    setErreur(null);
    await onChoisir(url).catch((e) => setErreur(texteErreur(e)));
    setChoisi(null);
  }

  return (
    <Porte
      titre="Sur votre réseau"
      texte={cherche ? "Recherche des serveurs Locaryn du réseau Wi-Fi." : undefined}
      onRetour={onRetour}
      onReglages={onReglages}
    >
      <ServeursTrouves
        recherche={recherche}
        choisi={choisi}
        onChoisir={(url) => void choisir(url)}
      />
      {erreur && <Echec texte={erreur} />}
      <button
        type="button"
        className="locaryn-btn-ghost"
        disabled={cherche}
        onClick={() => {
          setErreur(null);
          void chercher();
        }}
      >
        Relancer la recherche
      </button>
    </Porte>
  );
}
