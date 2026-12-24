import {
  ChampRecherche,
  GroupeReglages,
  LigneReglage,
  LoProgress,
  decrireModele,
  echecVisible,
} from "@locaryn/ui-core";
import { useState } from "react";
import { api } from "../lib/api";
import { useLecture } from "../lib/lecture";
import type {
  CatalogueMarketplace,
  MarketplaceFamily,
  MarketplaceVariant,
  ModelPullProgress,
} from "../lib/types";
import { Confirmation } from "./Fenetre";
import { MenuActions, Page } from "./Page";

/** La plus légère d'abord : c'est elle qui a le plus de chances de tenir. */
const parTaille = (f: MarketplaceFamily) =>
  [...f.variants].sort((a, b) => (a.storageGb ?? 0) - (b.storageGb ?? 0));

const poids = (v: MarketplaceVariant) =>
  v.storageGb ? `${v.storageGb.toLocaleString("fr-FR")} Go` : "Taille inconnue";

interface Telechargement {
  tag: string;
  avancement: ModelPullProgress | null;
}

function Avancement({ avancement }: { avancement: ModelPullProgress | null }) {
  const pourcent = avancement?.percentage ?? null;
  const texte = avancement?.message ?? (pourcent === null ? "Préparation" : `${pourcent} %`);
  return (
    <div className="lo-avancement">
      <LoProgress value={pourcent === null ? null : pourcent / 100} label="Téléchargement" />
      <span className="lo-regle-aide">{texte}</span>
    </div>
  );
}

function Installes({ onRetirer }: { onRetirer: (nom: string) => void }) {
  const chat = useLecture(api.listModels);
  const voix = useLecture(() => api.listMediaModels("audio"));
  const actif = useLecture(api.activeModel);
  const noms = [...(chat.donnees ?? []), ...(voix.donnees ?? []).map((m) => m.name)];
  const lus = chat.donnees !== null || voix.donnees !== null;
  return (
    <GroupeReglages titre="Sur l'ordinateur">
      {/* Un refus n'est pas une liste vide : il se dit. */}
      {chat.erreur && <p className="lo-erreur">Modèles de conversation : {chat.erreur}</p>}
      {voix.erreur && <p className="lo-erreur">Modèles de voix : {voix.erreur}</p>}
      {lus && noms.length === 0 && !chat.erreur && (
        <p className="lo-vide">Aucun modèle sur cet ordinateur.</p>
      )}
      {noms.map((nom) => {
        const { titre, quantification, variantes } = decrireModele(nom);
        const faits = [quantification, ...variantes].filter(Boolean);
        if (nom === actif.donnees) faits.unshift("En service");
        return (
          <LigneReglage
            key={nom}
            nom={<span title={nom}>{titre}</span>}
            repere={nom}
            aide={
              <div className="lo-faits">
                {faits.map((f) => (
                  <span key={f}>{f}</span>
                ))}
              </div>
            }
          >
            <MenuActions
              label={`Actions sur ${titre}`}
              actions={[
                {
                  icon: "trash",
                  label: "Retirer de l'ordinateur",
                  danger: true,
                  onClick: () => onRetirer(nom),
                },
              ]}
            />
          </LigneReglage>
        );
      })}
    </GroupeReglages>
  );
}

function filtrer(
  { categories, families }: CatalogueMarketplace,
  categorie: string,
  recherche: string,
): MarketplaceFamily[] {
  const mots = categories.find((c) => c.id === categorie)?.matches;
  const q = recherche.trim().toLowerCase();
  return families.filter(
    (f) =>
      (!mots || mots.some((m) => f.marketplaceCapabilities?.includes(m))) &&
      `${f.name} ${f.brand ?? ""} ${f.description ?? ""}`.toLowerCase().includes(q),
  );
}

interface PropsFamille {
  famille: MarketplaceFamily;
  encours: Telechargement | null;
  onObtenir: (v: MarketplaceVariant) => void;
}

/** Une famille : la version la plus légère d'abord, les autres au choix. */
function Famille({ famille, encours, onObtenir }: PropsFamille) {
  const variantes = parTaille(famille);
  const [tag, setTag] = useState(variantes[0]?.tag);
  const choisie = variantes.find((v) => v.tag === tag);
  const ici = variantes.some((v) => v.tag === encours?.tag);
  const origine = [
    famille.brand,
    famille.marketplaceOwner && `apporté par ${famille.marketplaceOwner}`,
  ].filter(Boolean);
  return (
    <LigneReglage
      nom={famille.name}
      aide={
        <>
          {famille.description}
          <div className="lo-faits">
            {origine.map((o) => (
              <span key={o}>{o}</span>
            ))}
          </div>
        </>
      }
    >
      {ici && encours ? (
        <Avancement avancement={encours.avancement} />
      ) : (
        <>
          {variantes.length > 1 ? (
            <select
              className="locaryn-select"
              aria-label={`Version de ${famille.name}`}
              value={tag}
              onChange={(e) => setTag(e.target.value)}
            >
              {variantes.map((v) => (
                <option key={v.tag} value={v.tag}>
                  {v.size} · {poids(v)}
                </option>
              ))}
            </select>
          ) : (
            choisie && <span className="lo-regle-aide">{poids(choisie)}</span>
          )}
          <button
            type="button"
            className="locaryn-btn-ghost"
            disabled={encours !== null || !choisie}
            onClick={() => choisie && onObtenir(choisie)}
          >
            Installer
          </button>
        </>
      )}
    </LigneReglage>
  );
}

function Catalogue({ onInstalle }: { onInstalle: () => void }) {
  const { donnees, erreur } = useLecture(api.marketplace);
  const [categorie, setCategorie] = useState("");
  const [recherche, setRecherche] = useState("");
  const [encours, setEncours] = useState<Telechargement | null>(null);

  async function obtenir(v: MarketplaceVariant) {
    setEncours({ tag: v.tag, avancement: null });
    const suivre = (avancement: ModelPullProgress) => setEncours({ tag: v.tag, avancement });
    await api
      .pullModel(v.tag, suivre, v.downloads)
      .then(onInstalle, echecVisible("Téléchargement du modèle"));
    setEncours(null);
  }
  const familles = donnees && filtrer(donnees, categorie, recherche);
  return (
    <GroupeReglages titre="Catalogue">
      <div className="lo-barre">
        <ChampRecherche valeur={recherche} libelle="Chercher un modèle" onChange={setRecherche} />
        {donnees && donnees.categories.length > 0 && (
          <select
            className="locaryn-select"
            aria-label="Catégorie"
            value={categorie}
            onChange={(e) => setCategorie(e.target.value)}
          >
            <option value="">Toutes les catégories</option>
            {donnees.categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>
        )}
      </div>
      {erreur && <p className="lo-erreur">{erreur}</p>}
      {familles?.length === 0 && <p className="lo-vide">Aucun modèle ne correspond.</p>}
      {familles?.map((f) => (
        <Famille key={f.id} famille={f} encours={encours} onObtenir={(v) => void obtenir(v)} />
      ))}
    </GroupeReglages>
  );
}

/** Les modèles de l'ordinateur, et ceux qu'il peut télécharger. */
export function Modeles() {
  /** Change à chaque installation ou retrait : la liste se relit. */
  const [version, setVersion] = useState(0);
  const [aRetirer, setARetirer] = useState<string | null>(null);
  const relire = () => setVersion((v) => v + 1);
  return (
    <Page titre="Modèles" aide="Ils tournent sur l'ordinateur, pas dans ce navigateur.">
      <Installes key={version} onRetirer={setARetirer} />
      <Catalogue onInstalle={relire} />
      {aRetirer && (
        <Confirmation
          titre="Retirer le modèle ?"
          message={`Le fichier de ${decrireModele(aRetirer).titre} est supprimé de l'ordinateur. Il faudra le télécharger de nouveau pour s'en servir.`}
          action="Retirer"
          onConfirmer={() =>
            api.removeModel(aRetirer).then(relire, echecVisible("Retrait du modèle")).then()
          }
          onFermer={() => setARetirer(null)}
        />
      )}
    </Page>
  );
}
