import { useEffect, useState } from "react";
import { type ModelPreferences, core } from "../lib/core";
import { LigneReglage } from "./reglages/Reglage";

/** Models that can actually synthesize speech; tokenizer/config files are not choices. */
function isTtsModel(model: string): boolean {
  const lower = model.toLowerCase();
  if (/tokenizer|config\.json|vocab\.json|merges\.txt|preprocessor_config/i.test(lower)) {
    return false;
  }
  return (
    /piper|xtts|coqui|melotts|kokoro|parler|chatterbox|voxcpm2|omnivoice|f5[-_.]?tts|qwen3[-_.]?tts|moss[-_.]?tts|higgs[-_.]?tts|vibevoice|pocket[-_.]?tts/.test(
      lower,
    ) || lower.endsWith(".onnx")
  );
}

/** The model used by the Studio when no voice model was selected in the current task. */
export function TtsModelSetting() {
  const [models, setModels] = useState<string[]>([]);
  const [preferences, setPreferences] = useState<ModelPreferences | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [saved, providers] = await Promise.all([
          core.getModelPreferences(),
          core.listProviders(),
        ]);
        const active = providers.find((p) => p.is_active) ?? providers[0];
        const installed = active ? await core.listModels(active.endpoint) : [];
        if (cancelled) return;
        setPreferences(saved);
        setModels([...new Set(installed.filter(isTtsModel))]);
      } catch (e) {
        if (!cancelled) setError(String(e));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  async function choose(ttsModel: string | null) {
    if (!preferences) return;
    setPreferences({ ...preferences, tts_model: ttsModel });
    setBusy(true);
    setError(null);
    try {
      // Relu avant d'écrire : le réglage voisin partage ce fichier, et la
      // copie lue à l'ouverture effaçait le choix qu'on venait d'y faire.
      const actuelles = await core.getModelPreferences();
      await core.setModelPreferences({ ...actuelles, tts_model: ttsModel });
    } catch (e) {
      setPreferences(preferences);
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <LigneReglage
        nom="Modèle de voix"
        pour="reglage-voix"
        aide={
          preferences && models.length === 0
            ? "Aucun modèle de voix installé : le catalogue en propose."
            : "Utilisé quand aucune voix n'est choisie dans le Studio."
        }
      >
        <select
          id="reglage-voix"
          className="locaryn-select"
          value={preferences?.tts_model ?? ""}
          disabled={busy || !preferences}
          onChange={(e) => void choose(e.target.value || null)}
        >
          <option value="">Automatique</option>
          {preferences?.tts_model && !models.includes(preferences.tts_model) && (
            <option value={preferences.tts_model}>{preferences.tts_model} — non installé</option>
          )}
          {models.map((model) => (
            <option key={model} value={model}>
              {model}
            </option>
          ))}
        </select>
      </LigneReglage>
      {error && <div className="locaryn-vp-error">{error}</div>}
    </>
  );
}
