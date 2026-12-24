import { useState } from "react";
import { type ExtensionPermission, type InstalledExtension, core } from "../lib/core";
import { ExtensionPermissionsModal } from "./ExtensionPermissionsModal";
import { LigneReglage } from "./reglages/Reglage";

type Props = {
  /** L'extension du serveur, marquée `device_install_pending`. */
  extension: InstalledExtension;
};

/**
 * Un compagnon d'appareil du serveur, pas encore installé sur ce poste.
 *
 * L'application ne sait rien de ce qu'il fait : elle dit seulement qu'il doit
 * tourner ici pour agir sur ce poste, et propose de l'installer — avec ses
 * autorisations, décidées comme pour toute installation. Une fois activé, son
 * propre panneau prend la place de cette carte.
 */
export function DeviceCompanionCard({ extension }: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toAuthorize, setToAuthorize] = useState<InstalledExtension | null>(null);

  async function install() {
    if (!extension.source) {
      setError("Le serveur n'indique pas d'où installer cette extension.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      setToAuthorize(await core.installExtensionOnDevice(extension.source));
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <LigneReglage
        nom="À installer aussi sur cet appareil"
        aide={
          <>
            <span>
              Le serveur auquel ce poste est connecté utilise cette extension, et elle agit sur
              chaque machine.
            </span>{" "}
            {extension.description}
          </>
        }
      >
        <button
          type="button"
          className="locaryn-btn-primary"
          disabled={busy}
          onClick={() => void install()}
        >
          {busy ? "Installation…" : "Installer ici"}
        </button>
      </LigneReglage>
      {error && <div className="locaryn-vp-error">{error}</div>}
      {toAuthorize && (
        <ExtensionPermissionsModal
          onFermer={() => setToAuthorize(null)}
          extension={toAuthorize}
          initialGrants={
            new Set<ExtensionPermission>(toAuthorize.permissions.map((p) => p.permission))
          }
          onDone={() => {
            setToAuthorize(null);
            window.dispatchEvent(new Event("locaryn:extensions-changed"));
          }}
        />
      )}
    </>
  );
}
