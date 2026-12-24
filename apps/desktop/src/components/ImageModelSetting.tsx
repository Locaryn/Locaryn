import { useEffect, useState } from "react";
import { type ModelPreferences, core } from "../lib/core";
import { LigneReglage } from "./reglages/Reglage";

function isImageModel(model: string): boolean {
  const lower = model.toLowerCase();
  if (/tokenizer|config\.json|vocab\.json|merges\.txt|preprocessor_config/i.test(lower)) {
    return false;
  }
  return /sd|flux|diffusion|stable|z-image|sdxl|dall-e|imagen|qwen3-image/i.test(lower);
}

/** Les modèles qu'annonce l'extension d'image, si elle tourne. */
async function modelesDeLExtension(): Promise<string[]> {
  try {
    const res = await core.invokeExtensionTool("list_image_models", {});
    if (!res) return [];
    const parsed = typeof res === "string" ? JSON.parse(res) : res;
    if (Array.isArray(parsed)) return parsed;
    return Array.isArray(parsed?.models) ? parsed.models : [];
  } catch (e) {
    console.info("[Modèle d'image] aucune extension ne répond :", e);
    return [];
  }
}

/** Les modèles d'image déjà installés pour le moteur actif. */
async function modelesInstalles(): Promise<string[]> {
  try {
    const providers = await core.listProviders();
    const active = providers.find((p) => p.is_active) ?? providers[0];
    return active ? (await core.listModels(active.endpoint)).filter(isImageModel) : [];
  } catch (e) {
    console.warn("[Modèle d'image] modèles installés illisibles :", e);
    return [];
  }
}

/** The default diffusion model used for image generation tasks. */
export function ImageModelSetting() {
  const [models, setModels] = useState<string[]>([]);
  const [preferences, setPreferences] = useState<ModelPreferences | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [saved, extension, installes] = await Promise.all([
          core.getModelPreferences(),
          modelesDeLExtension(),
          modelesInstalles(),
        ]);
        if (cancelled) return;
        setPreferences(saved);
        setModels([...new Set([...extension, ...installes])]);
      } catch (e) {
        if (!cancelled) setError(String(e));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  async function choose(imageModel: string | null) {
    if (!preferences) return;
    setPreferences({ ...preferences, image_model: imageModel });
    setBusy(true);
    setError(null);
    try {
      // Relu avant d'écrire : le réglage voisin partage ce fichier, et la
      // copie lue à l'ouverture effaçait le choix qu'on venait d'y faire.
      const actuelles = await core.getModelPreferences();
      await core.setModelPreferences({ ...actuelles, image_model: imageModel });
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
        nom="Modèle d'image"
        pour="reglage-image"
        aide={
          preferences && models.length === 0
            ? "Aucun modèle d'image installé."
            : "Pour les illustrations du chat et le Studio."
        }
      >
        <select
          id="reglage-image"
          className="locaryn-select"
          value={preferences?.image_model ?? ""}
          disabled={busy || !preferences}
          onChange={(e) => void choose(e.target.value || null)}
        >
          <option value="">Automatique</option>
          {preferences?.image_model && !models.includes(preferences.image_model) && (
            <option value={preferences.image_model}>
              {preferences.image_model} — non installé
            </option>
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
