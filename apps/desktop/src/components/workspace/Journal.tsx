import { useCallback, useEffect, useState } from "react";
import { core } from "../../lib/core";

/** Les journaux de l'application et du service, relus à la demande. */
export function Journal() {
  const [texte, setTexte] = useState<string | null>(null);
  const lire = useCallback(() => {
    setTexte(null);
    core
      .journauxRassembler()
      .then(setTexte)
      .catch((e: unknown) => {
        console.warn("Journaux illisibles :", e);
        setTexte(e instanceof Error ? e.message : String(e));
      });
  }, []);
  useEffect(() => lire(), [lire]);
  return (
    <div className="lc-journal">
      {texte === null ? <p>Lecture…</p> : <pre data-select-scope>{texte}</pre>}
      <button type="button" className="lt-vider" disabled={texte === null} onClick={lire}>
        Actualiser
      </button>
    </div>
  );
}
