import { Icon } from "@locaryn/ui-core";
import {
  type CatalogEntry,
  ECOSYSTEM_LABELS,
  type InstalledExtension,
  type MorphVersionRelease,
} from "../../../lib/core";
import { useI18n } from "../../../lib/i18n";
import { Tiroir } from "../../Tiroir";
import { LigneReglage } from "../Reglage";
import { COMPATIBILITE, descriptionPaquet, estBeta, versionsDe } from "./paquet";

type Props = {
  entree: CatalogEntry;
  /** Le paquet déjà en place, s'il y en a un. */
  installe: InstalledExtension | undefined;
  occupe: boolean;
  onInstaller: (version: MorphVersionRelease) => void;
  onFermer: () => void;
};

/** La fiche d'un paquet, dans le même tiroir que celle d'un modèle. */
export function FichePaquet({ entree: c, installe, occupe, onInstaller, onFermer }: Props) {
  const { lang, t } = useI18n();
  const compat = COMPATIBILITE[c.compat] ?? COMPATIBILITE.unsupported;

  return (
    <Tiroir
      nom={c.display_name}
      sousTitre={[c.author, c.catalog_label].filter(Boolean).join(" · ")}
      onFermer={onFermer}
    >
      <p className="locaryn-drawer-desc">
        {descriptionPaquet(c, lang, t("Aucune description fournie pour ce paquet."))}
      </p>
      <div>
        <LigneReglage compacte nom="Écosystème">
          <span className="lo-regle-aide">{ECOSYSTEM_LABELS[c.ecosystem]}</span>
        </LigneReglage>
        <LigneReglage compacte nom="Compatibilité" aide={compat.aide}>
          <span className="lo-regle-aide">{compat.label}</span>
        </LigneReglage>
        <LigneReglage compacte nom="Maturité">
          <span className="lo-regle-aide">{estBeta(c) ? "Bêta, non testée" : "Stable"}</span>
        </LigneReglage>
        {c.advertised.length > 0 && (
          <LigneReglage compacte nom="Contenu">
            <span className="lo-regle-aide">{c.advertised.join(" · ")}</span>
          </LigneReglage>
        )}
      </div>
      {c.homepage && (
        <a href={c.homepage} target="_blank" rel="noreferrer" className="locaryn-btn-ghost">
          <Icon name="code" size={15} /> Voir le code source
        </a>
      )}
      <section>
        <h3 className="lo-groupe-titre">Versions</h3>
        {versionsDe(c).map((v) => (
          <LigneVersion
            key={v.version}
            version={v}
            installee={installe?.version ?? null}
            occupe={occupe}
            onInstaller={() => onInstaller(v)}
          />
        ))}
      </section>
    </Tiroir>
  );
}

type VersionProps = {
  version: MorphVersionRelease;
  installee: string | null;
  occupe: boolean;
  onInstaller: () => void;
};

function LigneVersion({ version: v, installee, occupe, onInstaller }: VersionProps) {
  const courante = installee !== null && (installee === v.version || installee === v.tag);
  const { t } = useI18n();
  return (
    <LigneReglage
      nom={<span data-no-translate>{`v${v.version}`}</span>}
      aide={[v.is_beta ? t("Bêta") : t("Stable"), v.released_at, v.summary]
        .filter(Boolean)
        .join(" · ")}
    >
      {courante ? (
        <span className="lo-regle-aide">Installée</span>
      ) : (
        <button type="button" className="locaryn-btn-ghost" disabled={occupe} onClick={onInstaller}>
          {occupe ? "Installation…" : installee ? "Choisir" : "Installer"}
        </button>
      )}
    </LigneReglage>
  );
}
