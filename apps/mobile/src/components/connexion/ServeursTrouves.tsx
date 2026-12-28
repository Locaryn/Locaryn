import { LigneLien, LoProgress, texteErreur } from "@locaryn/ui-core";
import { useCallback, useState } from "react";
import { type DiscoveredServer, api } from "../../lib/core";
import { Echec } from "../Lignes";

/** Une recherche sur le réseau : `serveurs` vaut `null` tant que rien n'a fini. */
export function useRecherche() {
  const [serveurs, setServeurs] = useState<DiscoveredServer[] | null>(null);
  const [cherche, setCherche] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);

  const chercher = useCallback(async () => {
    setCherche(true);
    setServeurs(null);
    setErreur(null);
    try {
      setServeurs(await api.discoverServers());
    } catch (e) {
      setErreur(texteErreur(e));
    }
    setCherche(false);
  }, []);
  return { serveurs, cherche, erreur, chercher };
}

type Props = {
  recherche: ReturnType<typeof useRecherche>;
  /** L'adresse du serveur en cours de connexion. */
  choisi: string | null;
  onChoisir: (adresse: string) => void;
};

/** Ce que la recherche a donné, ou ce qu'elle fait. */
export function ServeursTrouves({ recherche, choisi, onChoisir }: Props) {
  const { serveurs, cherche, erreur } = recherche;
  if (cherche) return <LoProgress value={null} label="Recherche en cours" />;
  if (erreur) return <Echec texte={erreur} />;
  if (serveurs === null) return null;
  if (serveurs.length === 0) {
    return (
      <p className="lm-texte">
        Aucun PC n'a répondu. Vérifiez que son mode serveur est activé et que ce téléphone est sur
        le même Wi-Fi. Sinon, scannez son code ou tapez son adresse.
      </p>
    );
  }
  return (
    <div>
      {serveurs.map((s) => (
        <LigneLien
          key={s.url}
          nom={s.name ?? "Serveur Locaryn"}
          aide={`${s.ip}:${s.port}`}
          valeur={choisi === s.url ? "Connexion" : s.version && `v${s.version}`}
          disabled={choisi !== null}
          onClick={() => onChoisir(s.url)}
        />
      ))}
    </div>
  );
}
