import { useEffect, useState } from "react";
import { type UpdateStatus, api, coreMode } from "../lib/core";

/**
 * Le raccourci vers la mise à jour, dans la barre du chat.
 *
 * Il n'existe que si une version plus récente existe vraiment, et n'installe
 * rien lui-même : il mène à l'écran où l'on voit ce que la version apporte.
 */
export function UpdateButton({ onOpen }: { onOpen: () => void }) {
  const [etat, setEtat] = useState<UpdateStatus | null>(null);

  useEffect(() => {
    // Dans un navigateur, il n'y a rien à installer.
    if (coreMode !== "tauri") return;
    let annule = false;
    api
      .checkUpdate()
      .then((s) => {
        if (!annule) setEtat(s);
      })
      // Elle se retentera au prochain lancement, sans s'imposer à l'écran.
      .catch((e) => console.warn("mise à jour non vérifiée :", e));
    return () => {
      annule = true;
    };
  }, []);

  if (!etat?.available || !etat.download_url) return null;
  return (
    <button
      type="button"
      className="lm-lien"
      onClick={onOpen}
      aria-label={`Version ${etat.latest}`}
    >
      Mettre à jour
    </button>
  );
}
