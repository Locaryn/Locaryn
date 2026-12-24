import {
  ChampRecherche,
  GroupeReglages,
  LigneBascule,
  LigneReglage,
  echecVisible,
  texteErreur,
} from "@locaryn/ui-core";
import { useEffect, useState } from "react";
import { api } from "../lib/api";
import { rechargerExtensions } from "../lib/extensions";
import { faireAttendre, useLecture } from "../lib/lecture";
import type { CatalogueEntry, ExtensionInstallee } from "../lib/types";
import { Confirmation } from "./Fenetre";
import { MenuActions, Page } from "./Page";

/** On n'interroge pas le service à chaque lettre. */
const FRAPPE_MS = 250;

function useCatalogue(recherche: string) {
  const [entrees, setEntrees] = useState<CatalogueEntry[] | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  useEffect(() => {
    let perime = false;
    const minuterie = setTimeout(() => {
      faireAttendre(api.extensionCatalog(recherche)).then(
        (lues) => {
          if (perime) return;
          setEntrees(lues);
          setErreur(null);
        },
        (e: unknown) => {
          if (!perime) setErreur(texteErreur(e));
        },
      );
    }, FRAPPE_MS);
    return () => {
      perime = true;
      clearTimeout(minuterie);
    };
  }, [recherche]);
  return { entrees, erreur };
}

/** Les extensions du service : elles s'installent sur l'ordinateur d'en face. */
export function Extensions() {
  const installees = useLecture(api.listExtensions);
  const [recherche, setRecherche] = useState("");
  const catalogue = useCatalogue(recherche);
  const [occupe, setOccupe] = useState<string | null>(null);
  const [aRetirer, setARetirer] = useState<ExtensionInstallee | null>(null);

  async function agir(cle: string, quoi: string, action: () => Promise<unknown>) {
    setOccupe(cle);
    await action().catch(echecVisible(quoi));
    await Promise.all([installees.relire(), rechargerExtensions()]);
    setOccupe(null);
  }
  const presentes = new Set(installees.donnees?.map((e) => e.name));
  const offres = catalogue.entrees?.filter((c) => !c.installed && !presentes.has(c.name));

  return (
    <Page
      titre="Extensions"
      aide="Elles s'installent sur l'ordinateur et servent à tous les appareils qui s'y connectent."
    >
      <GroupeReglages titre="Installées">
        {installees.erreur && <p className="lo-erreur">{installees.erreur}</p>}
        {installees.donnees?.length === 0 && <p className="lo-vide">Aucune pour l'instant.</p>}
        {installees.donnees?.map((e) => (
          <LigneBascule
            key={e.name}
            nom={e.display_name || e.name}
            aide={e.description}
            actif={e.enabled}
            disabled={occupe !== null}
            onChange={(actif) =>
              void agir(e.name, "Changement de l'extension", () =>
                api.setExtensionEnabled(e.name, actif),
              )
            }
          >
            <MenuActions
              label={`Actions sur ${e.display_name || e.name}`}
              actions={[
                { icon: "trash", label: "Retirer", danger: true, onClick: () => setARetirer(e) },
              ]}
            />
          </LigneBascule>
        ))}
      </GroupeReglages>

      <GroupeReglages titre="Catalogue">
        <div className="lo-barre">
          <ChampRecherche
            valeur={recherche}
            libelle="Chercher une extension"
            onChange={setRecherche}
          />
        </div>
        {catalogue.erreur && <p className="lo-erreur">{catalogue.erreur}</p>}
        {offres?.length === 0 && <p className="lo-vide">Aucune extension ne correspond.</p>}
        {offres?.map((c) => (
          <LigneReglage key={c.id} nom={c.display_name} aide={c.description}>
            <button
              type="button"
              className="locaryn-btn-ghost"
              disabled={occupe !== null}
              onClick={() =>
                void agir(c.id, "Installation", () => api.installExtension(c.install_source))
              }
            >
              {occupe === c.id ? "Installation" : "Installer"}
            </button>
          </LigneReglage>
        ))}
      </GroupeReglages>
      {aRetirer && (
        <Confirmation
          titre="Retirer l'extension ?"
          message={`${aRetirer.display_name || aRetirer.name} disparaît de l'ordinateur, et de tous les appareils qui s'y connectent.`}
          action="Retirer"
          onConfirmer={() =>
            agir(aRetirer.name, "Retrait de l'extension", () => api.removeExtension(aRetirer.name))
          }
          onFermer={() => setARetirer(null)}
        />
      )}
    </Page>
  );
}
