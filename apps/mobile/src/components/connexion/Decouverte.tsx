import { LigneLien, LoProgress, texteErreur } from "@locaryn/ui-core";
import { useCallback, useEffect, useState } from "react";
import { type DiscoveredServer, api } from "../../lib/core";
import { useCoucheRetour } from "../../lib/navigation";
import { Echec } from "../Lignes";
import { Porte } from "./Porte";

type Props = {
  onChoisir: (adresse: string) => Promise<void>;
  onRetour: () => void;
  onReglages: () => void;
};

/** Les serveurs Locaryn qui répondent sur le même réseau. */
export function Decouverte({ onChoisir, onRetour, onReglages }: Props) {
  /** `null` : la recherche tourne. */
  const [serveurs, setServeurs] = useState<DiscoveredServer[] | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [choisi, setChoisi] = useState<string | null>(null);
  useCoucheRetour(true, onRetour);

  const chercher = useCallback(async () => {
    setServeurs(null);
    setErreur(null);
    try {
      setServeurs(await api.discoverServers());
    } catch (e) {
      setErreur(texteErreur(e));
      setServeurs([]);
    }
  }, []);
  useEffect(() => {
    void chercher();
  }, [chercher]);

  async function choisir(url: string) {
    setChoisi(url);
    setErreur(null);
    await onChoisir(url).catch((e) => setErreur(texteErreur(e)));
    setChoisi(null);
  }

  const cherche = serveurs === null;
  return (
    <Porte
      titre="Sur votre réseau"
      texte={cherche ? "Recherche des serveurs Locaryn du réseau Wi-Fi." : undefined}
      onRetour={onRetour}
      onReglages={onReglages}
    >
      {cherche && <LoProgress value={null} label="Recherche en cours" />}
      {serveurs && serveurs.length > 0 && (
        <div>
          {serveurs.map((s) => (
            <LigneLien
              key={s.url}
              nom={s.name}
              aide={`${s.ip}:${s.port}`}
              valeur={choisi === s.url ? "Connexion" : s.version && `v${s.version}`}
              disabled={choisi !== null}
              onClick={() => void choisir(s.url)}
            />
          ))}
        </div>
      )}
      {serveurs?.length === 0 && !erreur && (
        <p className="lm-texte">
          Aucun PC n'a répondu. Vérifiez que son mode serveur est activé et que ce téléphone est sur
          le même Wi-Fi. Sinon, scannez son code ou tapez son adresse.
        </p>
      )}
      {erreur && <Echec texte={erreur} />}
      <button
        type="button"
        className="locaryn-btn-ghost"
        disabled={cherche}
        onClick={() => void chercher()}
      >
        Relancer la recherche
      </button>
    </Porte>
  );
}
