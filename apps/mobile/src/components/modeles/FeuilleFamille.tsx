import { LigneReglage } from "@locaryn/ui-core";
import type { Telechargement } from "../../hooks/useTelechargement";
import type { MarketplaceFamily } from "../../lib/core";
import { Feuille } from "../Feuille";

type Props = {
  famille: MarketplaceFamily;
  installes: Set<string>;
  telechargement: Telechargement;
  onFermer: () => void;
};

/** Les tailles d'une famille, la plus légère d'abord : c'est elle qui a le
 *  plus de chances de tenir sur la machine. */
export function FeuilleFamille({ famille, installes, telechargement, onFermer }: Props) {
  const { encours, telecharger } = telechargement;
  const tailles = [...famille.variants].sort((a, b) => (a.storageGb ?? 0) - (b.storageGb ?? 0));
  const origine = [famille.brand, famille.marketplaceOwner && `par ${famille.marketplaceOwner}`]
    .filter(Boolean)
    .join(", ");

  return (
    <Feuille titre={famille.name} precision={origine} onFermer={onFermer}>
      {famille.description && <p className="lm-texte">{famille.description}</p>}
      {tailles.map((v) => {
        const la = installes.has(v.tag) || installes.has(famille.id);
        return (
          <LigneReglage
            key={v.tag}
            nom={v.size}
            aide={v.storageGb ? `${v.storageGb.toLocaleString("fr-FR")} Go` : undefined}
          >
            {la ? (
              <span className="lo-regle-aide">Installé</span>
            ) : (
              <button
                type="button"
                className="locaryn-btn-ghost"
                disabled={encours !== null}
                onClick={() => {
                  onFermer();
                  void telecharger(v.tag, `${famille.name} ${v.size}`, v.downloads);
                }}
              >
                {encours?.source === v.tag ? "En cours" : "Télécharger"}
              </button>
            )}
          </LigneReglage>
        );
      })}
      {encours && (
        <p className="lm-texte">Un téléchargement est en cours : le suivant attend sa fin.</p>
      )}
    </Feuille>
  );
}
