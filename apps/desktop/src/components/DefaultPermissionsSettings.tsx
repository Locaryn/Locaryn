import { useEffect, useState } from "react";
import { type TrustLevel, core } from "../lib/core";
import { TRUST_LEVELS, trustInfo } from "../lib/trust";
import { LigneReglage } from "./reglages/Reglage";

/**
 * Les permissions que portent les nouvelles conversations libres.
 *
 * Un projet ouvert a les siennes, choisies a sa creation. Ce reglage decide
 * pour les conversations qu'on ouvre pour poser une question — celles qui
 * n'appartiennent a personne d'autre qu'a la personne qui les ouvre.
 */
export function DefaultPermissionsSettings() {
  const [niveau, setNiveau] = useState<TrustLevel | null>(null);
  const [busy, setBusy] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);

  useEffect(() => {
    core
      .defaultTrust()
      .then(setNiveau)
      .catch((e) => setErreur(String(e)));
  }, []);

  async function choisir(v: TrustLevel) {
    setBusy(true);
    setErreur(null);
    try {
      const suivant = await core.setDefaultTrust(v);
      setNiveau(suivant);
    } catch (e) {
      setErreur(String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <LigneReglage
        nom="Nouvelles conversations"
        pour="reglage-confiance"
        aide={niveau ? trustInfo(niveau).hint : "…"}
        plus="Les conversations déjà ouvertes gardent leurs permissions ; chacune se règle depuis son panneau de réglages. Un projet a les siennes."
      >
        <select
          id="reglage-confiance"
          className="locaryn-select"
          value={niveau ?? ""}
          disabled={busy || niveau === null}
          onChange={(e) => {
            const choisi = TRUST_LEVELS.find((n) => n.value === e.target.value);
            if (choisi) void choisir(choisi.value);
          }}
        >
          {TRUST_LEVELS.map((n) => (
            <option key={n.value} value={n.value}>
              {n.label}
            </option>
          ))}
        </select>
      </LigneReglage>
      {erreur && <div className="locaryn-vp-error">{erreur}</div>}
    </>
  );
}
