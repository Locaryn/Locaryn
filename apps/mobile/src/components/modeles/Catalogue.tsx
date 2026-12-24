import { LigneLien, texteErreur } from "@locaryn/ui-core";
import { useCallback, useEffect, useId, useMemo, useState } from "react";
import type { Telechargement } from "../../hooks/useTelechargement";
import { type CatalogueMarketplace, type MarketplaceFamily, api } from "../../lib/core";
import { Echec, Recherche, SqueletteListe } from "../Lignes";
import { FeuilleFamille } from "./FeuilleFamille";

const TOUTES = "";

function useCatalogue() {
  const [catalogue, setCatalogue] = useState<CatalogueMarketplace | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const lire = useCallback(async () => {
    setErreur(null);
    await api
      .marketplace()
      .then(setCatalogue)
      .catch((e) => setErreur(texteErreur(e)));
  }, []);
  // Relu à chaque ouverture : une extension activée entre-temps y ajoute les siens.
  useEffect(() => {
    void lire();
  }, [lire]);
  return { catalogue, erreur, lire };
}

/** Les familles d'une catégorie dont le nom ou la description porte le mot. */
function filtrer(
  c: CatalogueMarketplace | null,
  categorie: string,
  cherche: string,
): MarketplaceFamily[] {
  const voulues = c?.categories.find((x) => x.id === categorie)?.matches;
  const mot = cherche.trim().toLowerCase();
  return (c?.families ?? []).filter((f) => {
    if (voulues && !f.marketplaceCapabilities?.some((x) => voulues.includes(x))) return false;
    return `${f.name} ${f.brand ?? ""} ${f.description ?? ""}`.toLowerCase().includes(mot);
  });
}

type Props = { installes: Set<string>; telechargement: Telechargement };

/** Le catalogue du serveur : une ligne par famille, ses tailles à l'ouverture. */
export function Catalogue({ installes, telechargement }: Props) {
  const { catalogue, erreur, lire } = useCatalogue();
  const [cherche, setCherche] = useState("");
  const [categorie, setCategorie] = useState(TOUTES);
  const [ouverte, setOuverte] = useState<MarketplaceFamily | null>(null);
  const idCategorie = useId();
  const familles = useMemo(
    () => filtrer(catalogue, categorie, cherche),
    [catalogue, categorie, cherche],
  );

  if (erreur) return <Echec texte={erreur} onReprendre={() => void lire()} />;
  if (!catalogue) return <SqueletteListe quoi="Lecture du catalogue" lignes={5} />;
  return (
    <>
      <div className="lm-filtres">
        <Recherche valeur={cherche} onChange={setCherche} invite="Chercher un modèle" />
        <label htmlFor={idCategorie} className="locaryn-sr-only">
          Catégorie
        </label>
        <select
          id={idCategorie}
          className="locaryn-select"
          value={categorie}
          onChange={(e) => setCategorie(e.target.value)}
        >
          <option value={TOUTES}>Toutes les catégories</option>
          {catalogue.categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.label}
            </option>
          ))}
        </select>
      </div>
      {familles.length === 0 && <p className="lo-vide">Aucun modèle ne correspond.</p>}
      {familles.map((f) => (
        <LigneLien
          key={f.id}
          nom={f.name}
          aide={f.description || f.brand}
          valeur={
            f.variants.some((v) => installes.has(v.tag)) || installes.has(f.id)
              ? "Installé"
              : undefined
          }
          onClick={() => setOuverte(f)}
        />
      ))}
      {ouverte && (
        <FeuilleFamille
          famille={ouverte}
          installes={installes}
          telechargement={telechargement}
          onFermer={() => setOuverte(null)}
        />
      )}
    </>
  );
}
