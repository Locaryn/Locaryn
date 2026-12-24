import { useEffect, useState } from "react";
import { GroupeReglages, LigneReglage } from "../components/reglages/Reglage";
import {
  type InferenceConfig,
  type LoraAdapter,
  type RuntimeCapabilities,
  core,
} from "../lib/core";
import { echecJournalise } from "../lib/messages";

type Props = {
  onOpenMarketplace?: () => void;
  onOpenSettings?: () => void;
};

/** What can genuinely be done to a model from this app, and what cannot. */
const POSSIBLE = [
  { nom: "Adaptateurs LoRA", aide: "Charger des .gguf et régler leur intensité, sans redémarrer." },
  { nom: "Précision", aide: "Choisir Q4, Q5, Q6 ou Q8 au téléchargement." },
  { nom: "Compression du cache", aide: "Un contexte plus long, à mémoire vidéo égale." },
  { nom: "Partage avec la mémoire vive", aide: "Des modèles plus gros que la carte graphique." },
  { nom: "Décodage spéculatif", aide: "Un petit modèle accélère les réponses d'un grand." },
];

const AILLEURS = [
  { nom: "Entraînement LoRA ou QLoRA", aide: "En Python, avec Unsloth ou PEFT." },
  { nom: "Distillation", aide: "Un petit modèle apprend d'un grand, en Python." },
  { nom: "Retrait des refus", aide: "Une chirurgie des poids, en Python." },
];

/**
 * Model studio: everything the app can really do to a model, stated honestly.
 * llama.cpp is an inference engine — it applies adapters and quantized weights
 * but cannot train. Operations that need a training stack are listed as such,
 * with the practical path (do it in Python, run the result here).
 */
export function ModelStudioView({ onOpenMarketplace, onOpenSettings }: Props) {
  const [caps, setCaps] = useState<RuntimeCapabilities | null>(null);
  const [cfg, setCfg] = useState<InferenceConfig | null>(null);
  const [lora, setLora] = useState<LoraAdapter[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    core
      .runtimeCapabilities()
      .then((c) => {
        if (!cancelled) setCaps(c);
      })
      .catch(echecJournalise("ModelStudioView : runtimeCapabilities"));
    core
      .getInferenceConfig()
      .then((c) => {
        if (!cancelled) setCfg(c);
      })
      .catch(echecJournalise("ModelStudioView : getInferenceConfig"));
    core
      .listLoraAdapters()
      .then((l) => {
        if (!cancelled) setLora(l);
      })
      .catch(echecJournalise("ModelStudioView : listLoraAdapters"));
    return () => {
      cancelled = true;
    };
  }, []);

  const adaptateurs = cfg?.lora_adapters ?? [];
  return (
    <section className="locaryn-view-container">
      <div className="lo-page">
        <header className="lo-page-tete">
          <div className="lo-regle-texte">
            <h2>Adapter un modèle</h2>
            <p className="lo-regle-aide">
              Ce que Locaryn sait faire, et ce qui se prépare ailleurs.
            </p>
          </div>
          {onOpenMarketplace && (
            <button type="button" className="locaryn-btn-primary" onClick={onOpenMarketplace}>
              Trouver un modèle
            </button>
          )}
        </header>
        <GroupeReglages titre="Ici">
          {POSSIBLE.map((d) => (
            <LigneReglage key={d.nom} nom={d.nom} aide={d.aide}>
              {d === POSSIBLE[0] && onOpenSettings && (
                <button type="button" className="locaryn-btn-ghost" onClick={onOpenSettings}>
                  Gérer
                </button>
              )}
            </LigneReglage>
          ))}
        </GroupeReglages>
        {adaptateurs.length > 0 && (
          <GroupeReglages titre="Adaptateurs chargés">
            {adaptateurs.map((p) => (
              <LigneReglage key={p} compacte nom={<span data-no-translate>{p}</span>}>
                <span className="lo-valeur">
                  {lora?.find((a) => a.path === p)?.scale?.toFixed(2) ?? "—"}
                </span>
              </LigneReglage>
            ))}
          </GroupeReglages>
        )}
        <GroupeReglages
          titre="Ailleurs"
          aide="Ce moteur exécute les modèles, il ne les entraîne pas. Le résultat, en GGUF, se charge ensuite ici."
        >
          {AILLEURS.map((n) => (
            <LigneReglage key={n.nom} compacte nom={n.nom} aide={n.aide} />
          ))}
        </GroupeReglages>
        {caps && (
          <p className="lo-note" data-no-translate>
            {[
              caps.runtime_installed ? `llama.cpp ${caps.runtime_version ?? ""}` : "llama.cpp —",
              caps.weight_formats.join(", "),
            ].join(" · ")}
          </p>
        )}
      </div>
    </section>
  );
}
