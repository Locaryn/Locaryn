import {
  ECOSYSTEM_LABELS,
  type ExtensionEcosystem,
  type ExtensionPermission,
  type ExtensionSourcePreview,
  PERMISSION_LABELS,
} from "../../lib/core";
import { useI18n } from "../../lib/i18n";
import { LigneReglage } from "../reglages/Reglage";

/** Ce qu'une source contient, lu avant d'installer quoi que ce soit. */
export function ApercuSource({ apercu }: { apercu: ExtensionSourcePreview }) {
  const { lang } = useI18n();
  const description =
    lang === "en" ? (apercu.descriptionEn ?? apercu.description) : apercu.description;
  const famille = ECOSYSTEM_LABELS[apercu.ecosystem as ExtensionEcosystem] ?? apercu.ecosystem;
  const droits = apercu.requested_permissions.map(
    (p) => PERMISSION_LABELS[p as ExtensionPermission] ?? p,
  );
  return (
    <div className="lo-large">
      <LigneReglage
        nom={<span data-no-translate>{apercu.name}</span>}
        aide={
          <>
            {description && <span>{description}</span>}
            <span className="lo-faits lo-discret" data-no-translate>
              <span>{famille}</span>
              {apercu.version && <span>{`v${apercu.version}`}</span>}
              {apercu.author && <span>{apercu.author}</span>}
              <span>{apercu.manifest_file}</span>
            </span>
          </>
        }
      />
      {droits.length > 0 && <LigneReglage compacte nom="Demande" aide={droits.join(", ")} />}
      {apercu.mcp_servers.map((s) => (
        <LigneReglage
          key={s.name}
          compacte
          nom={<span data-no-translate>{s.name}</span>}
          aide={
            <span className="lo-code-ligne" data-no-translate>
              {s.command ?? s.url}
            </span>
          }
        />
      ))}
    </div>
  );
}
