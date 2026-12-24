import { useEffect, useState } from "react";
import { core } from "../lib/core";
import { LigneReglage } from "./reglages/Reglage";

/** Les durées proposées, en secondes ; 0 : jamais. */
const CHOIX: { secs: number; libelle: string }[] = [
  { secs: 5 * 60, libelle: "5 minutes" },
  { secs: 15 * 60, libelle: "15 minutes" },
  { secs: 30 * 60, libelle: "30 minutes" },
  { secs: 60 * 60, libelle: "1 heure" },
  { secs: 2 * 60 * 60, libelle: "2 heures" },
  { secs: 0, libelle: "Toujours" },
];

/** Combien de temps un modèle inutilisé reste en mémoire avant d'être éjecté. */
export function EjectDelaySetting() {
  const [secs, setSecs] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    core
      .ejectDelay()
      .then(setSecs)
      .catch((e) => setError(String(e)));
  }, []);

  async function choisir(valeur: number) {
    setBusy(true);
    setError(null);
    try {
      setSecs(await core.setEjectDelay(valeur));
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }

  // Un délai réglé à la main hors de la liste reste affiché tel quel.
  const horsListe = secs !== null && !CHOIX.some((c) => c.secs === secs);

  return (
    <>
      <LigneReglage
        nom="Garder le modèle en mémoire"
        pour="reglage-ejection"
        aide={
          secs === 0
            ? "Il garde sa mémoire vidéo jusqu'à ce que vous l'éjectiez."
            : "Sans conversation pendant ce temps, il quitte la mémoire."
        }
      >
        <select
          id="reglage-ejection"
          className="locaryn-select"
          value={secs ?? ""}
          disabled={busy || secs === null}
          onChange={(e) => void choisir(Number(e.target.value))}
        >
          {horsListe && <option value={secs ?? 0}>{Math.round((secs ?? 0) / 60)} minutes</option>}
          {CHOIX.map((c) => (
            <option key={c.secs} value={c.secs}>
              {c.libelle}
            </option>
          ))}
        </select>
      </LigneReglage>
      {error && <div className="locaryn-vp-error">{error}</div>}
    </>
  );
}
