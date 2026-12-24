import { useState } from "react";
import {
  type ExtensionPermission,
  type InstalledExtension,
  PERMISSION_LABELS,
  core,
} from "../lib/core";
import { ModalShell } from "./ModalShell";
import { LigneBascule } from "./reglages/Reglage";

type Props = {
  extension: InstalledExtension;
  /** Cases cochées au départ (tout pour une installation, l'existant pour une édition). */
  initialGrants: Set<ExtensionPermission>;
  /** Appelé une fois les permissions enregistrées ; `enable` = activer
   *  l'extension. Attendu avant que la modale ne se ferme. */
  onDone: (ext: InstalledExtension, enable: boolean) => void | Promise<void>;
  /** Échap, ou un clic à côté : rien n'est accordé ni enregistré. */
  onFermer: () => void;
};

/**
 * La fenêtre d'autorisations d'une extension. Partagée entre l'installation
 * depuis le catalogue, l'installation depuis la fenêtre d'ajout (dépôt /
 * dossier / ZIP) et l'édition des permissions déjà accordées.
 *
 * Refuser une permission n'empêche pas le chargement : l'extension tourne
 * sans la fonctionnalité concernée.
 */
export function ExtensionPermissionsModal({ extension, initialGrants, onDone, onFermer }: Props) {
  const [grants, setGrants] = useState<Set<ExtensionPermission>>(() => new Set(initialGrants));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(enable: boolean) {
    setBusy(true);
    setError(null);
    try {
      await core.setExtensionPermissions(extension.id, [...grants]);
      if (enable) await core.setExtensionEnabled(extension.id, true);
      // Le callback peut être asynchrone (rafraîchissement du panneau parent) :
      // attendu ici pour qu'un échec soit attrapé et affiché, pas perdu.
      await onDone(extension, enable);
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }

  function basculer(droit: ExtensionPermission, accorde: boolean) {
    const suite = new Set(grants);
    if (accorde) suite.add(droit);
    else suite.delete(droit);
    setGrants(suite);
  }

  const nom = extension.display_name || extension.name;
  return (
    <ModalShell label={`Autorisations de ${nom}`} onClose={onFermer} style={{ width: 540 }}>
      <h3 className="lo-groupe-titre">{`Autorisations de ${nom}`}</h3>
      <p className="lo-regle-aide">
        Refusez ce qui ne vous sert pas : l'extension marchera sans cette partie.
      </p>
      {error && <div className="locaryn-vp-error">{error}</div>}
      {extension.permissions.map((p) => (
        <LigneBascule
          key={p.permission}
          nom={PERMISSION_LABELS[p.permission]}
          aide={p.reason}
          actif={grants.has(p.permission)}
          onChange={(accorde) => basculer(p.permission, accorde)}
        />
      ))}
      <div className="lo-fin">
        <button
          type="button"
          className="locaryn-btn-ghost"
          disabled={busy}
          onClick={() => void save(false)}
        >
          Enregistrer sans activer
        </button>
        <button
          type="button"
          className="locaryn-btn-primary"
          disabled={busy}
          onClick={() => void save(true)}
        >
          Autoriser et activer
        </button>
      </div>
    </ModalShell>
  );
}
