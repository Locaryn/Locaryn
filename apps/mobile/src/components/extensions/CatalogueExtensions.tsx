import { LigneReglage, LoSpinner, texteErreur } from "@locaryn/ui-core";
import { useCallback, useEffect, useState } from "react";
import { type CatalogueEntry, api } from "../../lib/core";
import { ecosysteme } from "../../lib/ecosystemes";
import { Echec, SqueletteListe } from "../Lignes";

/** Le temps de finir un mot : le serveur filtre, inutile de l'appeler à chaque lettre. */
const FRAPPE_MS = 250;

type Props = {
  cherche: string;
  origine: string;
  /** La source en cours d'installation. */
  occupe: string | null;
  onInstaller: (source: string) => Promise<void>;
};

/** Ce que le serveur sait installer, filtré là-bas. */
export function CatalogueExtensions({ cherche, origine, occupe, onInstaller }: Props) {
  const [entrees, setEntrees] = useState<CatalogueEntry[] | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);

  const lire = useCallback(async () => {
    const c = await api.extensionCatalog({ query: cherche, ecosystem: origine });
    return c.entries;
  }, [cherche, origine]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: `occupe` relit le catalogue une fois l'installation finie.
  useEffect(() => {
    let annule = false;
    const t = window.setTimeout(() => {
      lire()
        .then((l) => {
          if (annule) return;
          setEntrees(l);
          setErreur(null);
        })
        .catch((e) => !annule && setErreur(texteErreur(e)));
    }, FRAPPE_MS);
    return () => {
      annule = true;
      window.clearTimeout(t);
    };
  }, [lire, occupe]);

  if (erreur) return <Echec texte={erreur} />;
  if (!entrees) return <SqueletteListe quoi="Lecture du catalogue" lignes={5} />;
  if (entrees.length === 0) return <p className="lo-vide">Aucune extension ne correspond.</p>;
  return entrees.map((e) => (
    <LigneReglage
      key={e.id}
      nom={e.display_name}
      aide={
        <>
          <span className="lm-deux-lignes">{e.description}</span>
          <span className="lo-discret">
            {[ecosysteme(e.ecosystem), e.install_source].filter(Boolean).join(", ")}
          </span>
        </>
      }
    >
      {e.installed ? (
        <span className="lo-regle-aide">Installée</span>
      ) : (
        <button
          type="button"
          className="locaryn-btn-ghost"
          disabled={occupe !== null}
          onClick={() => void onInstaller(e.install_source)}
        >
          {occupe === e.install_source && <LoSpinner size="sm" />}
          Installer
        </button>
      )}
    </LigneReglage>
  ));
}
