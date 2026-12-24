import { useEffect, useState } from "react";
import { type MicroModel, core } from "../lib/core";
import { LigneReglage } from "./reglages/Reglage";

/** Ce qu'on enregistre pour dire « celui de la conversation », côté socle
 *  `locaryn_config::MICRO_MODEL_ACTIF`. */
const MODELE_ACTIF = "@actif";

/**
 * Le modèle des micro-tâches.
 *
 * Nommer une conversation à partir de son sujet, ranger, résumer : des travaux
 * de quelques mots, qui n'ont pas besoin du modèle qui tient la conversation et
 * ne doivent pas lui prendre son tour. Par défaut c'est le modèle déjà chargé :
 * il ne coûte aucune mémoire. « Aucun » les désactive, et une conversation garde
 * alors le titre tiré de sa première phrase.
 */
export function MicroModelSetting() {
  const [state, setState] = useState<MicroModel | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    core
      .microModel()
      .then(setState)
      .catch((e) => setError(String(e)));
  }, []);

  async function choose(model: string | null) {
    setBusy(true);
    setError(null);
    try {
      setState(await core.setMicroModel(model));
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <LigneReglage
        nom="Modèle des petites tâches"
        pour="reglage-petites-taches"
        aide="Il donne leur titre aux conversations. Un titre écrit par vous n'est jamais remplacé."
        plus={
          state?.model === MODELE_ACTIF
            ? "Rien n'est chargé ni déchargé : la petite tâche passe par le modèle déjà en mémoire. C'est le choix le plus rapide, et le seul qui ne prenne pas de VRAM."
            : "Un modèle dédié — un Qwen 1,5 à 3 milliards, un Gemma compact — répond mieux à ces questions courtes, mais le moteur n'en tient qu'un à la fois : chaque titre sort le modèle de conversation de la mémoire, charge celui-ci, puis recharge l'autre."
        }
      >
        <select
          id="reglage-petites-taches"
          className="locaryn-select"
          value={state?.model ?? (state ? "" : MODELE_ACTIF)}
          disabled={busy || !state}
          onChange={(e) => void choose(e.target.value || null)}
        >
          <option value={MODELE_ACTIF}>Celui de la conversation</option>
          <option value="">Aucun</option>
          {state?.available.map((m) => (
            <option key={m} value={m}>
              {m}
            </option>
          ))}
        </select>
      </LigneReglage>
      {error && <div className="locaryn-vp-error">{error}</div>}
    </>
  );
}
