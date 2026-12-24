import type { CatalogEntry } from "../../../lib/core";
import { ECOSYSTEM_LABELS } from "../../../lib/core";
import { useI18n } from "../../../lib/i18n";
import { LigneReglage } from "../Reglage";
import { COMPATIBILITE, descriptionPaquet, estBeta } from "./paquet";

type Props = {
  entree: CatalogEntry;
  occupe: boolean;
  verrouille: boolean;
  onInstaller: () => void;
  onDetail: () => void;
};

/** Un paquet à découvrir : le nom ouvre sa fiche, le bouton l'installe. */
export function LigneCatalogue({ entree: c, occupe, verrouille, onInstaller, onDetail }: Props) {
  const { lang, t } = useI18n();
  const compat = COMPATIBILITE[c.compat] ?? COMPATIBILITE.unsupported;
  const installable = c.compat !== "unsupported" && Boolean(c.install_source);
  return (
    <LigneReglage
      nom={
        <button type="button" className="lo-nom-lien" data-no-translate onClick={onDetail}>
          {c.display_name}
        </button>
      }
      aide={
        <>
          <span className="lo-une-ligne">
            {descriptionPaquet(c, lang, t("Pas de description fournie."))}
          </span>
          <span className="lo-une-ligne lo-discret">
            {[
              estBeta(c) ? t("Bêta") : "",
              ECOSYSTEM_LABELS[c.ecosystem],
              c.compat === "native" ? "" : t(compat.label),
            ]
              .filter(Boolean)
              .join(" · ")}
          </span>
        </>
      }
    >
      {c.installed ? (
        <span className="lo-regle-aide">Installé</span>
      ) : (
        <button
          type="button"
          className="locaryn-btn-ghost"
          disabled={!installable || occupe || verrouille}
          title={installable ? undefined : compat.aide}
          onClick={onInstaller}
        >
          {occupe ? "Installation…" : "Installer"}
        </button>
      )}
    </LigneReglage>
  );
}
