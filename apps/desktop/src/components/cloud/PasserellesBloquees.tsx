import { useCallback, useEffect, useState } from "react";
import { type CloudProvider, type InstalledExtension, core } from "../../lib/core";
import { autoriserEtDemarrer } from "../../lib/passerelle";

/** Un moteur de la machine que l'application ne peut pas démarrer. */
interface Blocage {
  provider: CloudProvider;
  extension: InstalledExtension;
}

/**
 * Les moteurs de la machine dont la passerelle ne peut pas démarrer, faute de
 * la permission « shell ». Sans elle, l'application ne lance jamais la
 * passerelle : aucun modèle, aucune étiquette, aucun filtre, et rien ne
 * disait pourquoi. Le bandeau le dit, et accorde la permission d'un clic.
 */
export function PasserellesBloquees({ providers }: { providers: CloudProvider[] }) {
  const [blocages, setBlocages] = useState<Blocage[]>([]);
  const [occupe, setOccupe] = useState<string | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);

  const lire = useCallback(async () => {
    const locaux = providers.filter((p) => p.is_local && p.can_start);
    if (locaux.length === 0) {
      setBlocages([]);
      return;
    }
    try {
      const extensions = await core.listExtensions();
      const trouves: Blocage[] = [];
      for (const provider of locaux) {
        const extension = extensions.find((e) => e.id === provider.extension_id);
        const shell = extension?.permissions.find((p) => p.permission === "shell");
        if (extension?.enabled && shell && !shell.granted) trouves.push({ provider, extension });
      }
      setBlocages(trouves);
    } catch (e) {
      console.warn("[Moteurs] permissions des extensions illisibles :", e);
    }
  }, [providers]);

  useEffect(() => {
    void lire();
  }, [lire]);

  async function accorder({ provider, extension }: Blocage) {
    setOccupe(provider.id);
    setErreur(null);
    try {
      await autoriserEtDemarrer(extension.id, provider.id);
      await lire();
    } catch (e) {
      setErreur(String(e).replace(/^Error:\s*/, ""));
    } finally {
      setOccupe(null);
    }
  }

  if (blocages.length === 0) return null;
  return (
    <div className="locaryn-passerelle-bloquee" role="status">
      {blocages.map((b) => (
        <div key={b.provider.id} className="locaryn-passerelle-bloquee-ligne">
          <span>
            <strong>{b.extension.display_name || b.extension.name}</strong> ne peut pas démarrer son
            moteur : la permission « Exécuter des commandes » n'est pas accordée. Ses modèles et ses
            filtres n'apparaîtront pas tant qu'elle manque.
          </span>
          <button
            type="button"
            className="locaryn-btn-primary"
            style={{ minHeight: 44, flex: "none" }}
            disabled={occupe === b.provider.id}
            onClick={() => void accorder(b)}
          >
            {occupe === b.provider.id ? "Démarrage…" : "Accorder et démarrer"}
          </button>
        </div>
      ))}
      {erreur && <p className="locaryn-field-hint">{erreur}</p>}
    </div>
  );
}
