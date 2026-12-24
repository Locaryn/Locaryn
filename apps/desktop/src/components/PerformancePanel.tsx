import { useCallback, useEffect, useRef, useState } from "react";
import {
  type CautionLevel,
  type InferenceConfig,
  type InferenceProfile,
  type KvCacheType,
  core,
} from "../lib/core";
import { echecVisible } from "../lib/messages";
import { useProfile } from "../lib/profile";
import { ChampNombre } from "./reglages/ChampNombre";
import {
  ChoixReglage,
  GroupeReglages,
  LigneBascule,
  LigneReglage,
  type OptionChoix,
  RepliReglages,
} from "./reglages/Reglage";

// ── Types ─────────────────────────────────────────────────────────────────────

/** `gpu_layers` qui laisse le moteur répartir les couches entre la carte et la
 *  mémoire vive, contexte fixé (`GPU_LAYERS_FIT` côté superviseur). */
const COUCHES_REPARTIES = -2;

type Placement = "auto" | "gpu" | "mixte" | "ram" | "disque";

/** Où tourne le modèle, dense ou à experts (les experts d'un MoE partent en
 *  mémoire vive d'abord). */
const PLACEMENTS: (OptionChoix<Placement> & { aide: string })[] = [
  {
    value: "auto",
    label: "Auto",
    aide: "Le modèle entier sur la carte s'il y tient, le contexte dans la mémoire vidéo qui reste.",
  },
  { value: "gpu", label: "Carte", aide: "Tout sur la carte graphique : le plus rapide." },
  {
    value: "mixte",
    label: "Carte + RAM",
    aide: "Pour un modèle plus gros que la carte : le reste va en mémoire vive.",
  },
  {
    value: "ram",
    label: "Processeur",
    aide: "La carte graphique reste libre. Bien plus lent.",
  },
  {
    value: "disque",
    label: "+ Disque",
    aide: "Pour un modèle énorme, plus gros que toute la mémoire. Très lent.",
  },
];

/** Le placement que décrit une configuration, ou `null` pour un réglage fin. */
function placementDe(cfg: InferenceConfig, prudence: CautionLevel | null): Placement | null {
  if (cfg.profile === "auto") return "auto";
  if (cfg.gpu_layers === 0) return "ram";
  if (cfg.gpu_layers === COUCHES_REPARTIES) return prudence === "risque" ? "disque" : "mixte";
  return cfg.gpu_layers === -1 && cfg.n_cpu_moe === 0 ? "gpu" : null;
}

/** Ce que change un placement dans la configuration. */
function reglagesDe(id: Placement, cfg: InferenceConfig): Partial<InferenceConfig> {
  if (id === "ram") return { gpu_layers: 0, n_cpu_moe: 0 };
  if (id === "gpu") return { gpu_layers: -1, n_cpu_moe: 0 };
  return {
    gpu_layers: COUCHES_REPARTIES,
    // Les experts d'un MoE en mémoire vive, l'attention sur la carte : sans
    // effet sur un modèle dense, dont les couches se répartissent seules.
    n_cpu_moe: -1,
    // Un contexte fixe : réparti, le moteur déplace des couches plutôt que de
    // rogner le contexte jusqu'à 8K.
    context_length: cfg.context_length || 16384,
    ...(id === "disque" ? { use_mmap: true } : {}),
  };
}

/** Les profils sans placement équivalent, toujours lisibles dans une configuration enregistrée. */
const ANCIENS_PROFILS: Record<string, string> = {
  eco: "Économe",
  balanced: "Équilibré",
  performance: "Performance",
  turbo: "Turbo",
  longctx: "Contexte long",
};

/** Nom lisible d'un profil, y compris « custom » : la pastille affichait le
 *  jeton interne (« balanced »). */
function nomDuProfil(id: string): string {
  if (id === "custom") return "Personnalisé";
  return ANCIENS_PROFILS[id] ?? id;
}

/** Le placement qui convient à la machine : sans carte graphique, le
 *  processeur ; avec, l'automatique, qui s'adapte à sa mémoire. */
function placementConseille(vramGo: number): Placement {
  return vramGo <= 0 ? "ram" : "auto";
}

const CACHES: OptionChoix<KvCacheType>[] = [
  { value: "f16", label: "Sans", titre: "FP16, standard" },
  { value: "q8_0", label: "Moitié", titre: "Q8 : deux fois moins de mémoire vidéo" },
  { value: "q4_0", label: "Quart", titre: "Q4 : quatre fois moins de mémoire vidéo" },
];

const CONTEXTES: OptionChoix<number>[] = [
  { label: "Auto", value: 0 },
  { label: "2K", value: 2048 },
  { label: "4K", value: 4096 },
  { label: "8K", value: 8192 },
  { label: "16K", value: 16384 },
  { label: "32K", value: 32768 },
  { label: "65K", value: 65536 },
  { label: "128K", value: 131072 },
];

const nombres = (valeurs: number[]): OptionChoix<number>[] =>
  valeurs.map((value) => ({ value, label: String(value) }));
const LOTS = nombres([128, 256, 512, 1024, 2048]);
const REQUETES = nombres([1, 2, 4, 8]);

type Materiel = { vram: number; ram: number; cores: number };
type Changement = (delta: Partial<InferenceConfig>) => void;
type VoletProps = { cfg: InferenceConfig; hw: Materiel | null; patch: Changement };

/** Les champs de `suivante` qui ne valent plus ce que valait `avant`. */
function changes(avant: InferenceConfig, suivante: InferenceConfig): Partial<InferenceConfig> {
  const differents = Object.entries(suivante).filter(
    ([cle, valeur]) => valeur !== avant[cle as keyof InferenceConfig],
  );
  return Object.fromEntries(differents);
}

/** N'écrit que ce qui a été réglé ici : le même fichier se règle aussi depuis
 *  le volet du modèle et les adaptateurs. */
async function ecrire(delta: Partial<InferenceConfig>): Promise<void> {
  await core.setInferenceConfig({ ...(await core.getInferenceConfig()), ...delta });
  // Le panneau du modèle et la jauge du chat relisent la fenêtre réglée.
  window.dispatchEvent(new Event("locaryn:inference-config-changed"));
}

/** La configuration du moteur, enregistrée 600 ms après le dernier geste. */
function useConfiguration() {
  const [cfg, setCfg] = useState<InferenceConfig | null>(null);
  const [hw, setHw] = useState<Materiel | null>(null);
  const [saved, setSaved] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [prudence, setPrudence] = useState<CautionLevel | null>(null);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const savedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // La dernière configuration connue, lue hors des mises à jour d'état : les
  // enregistrer depuis l'intérieur d'un setter les déclenchait deux fois en
  // mode strict, et sur une valeur qui n'était pas toujours la dernière.
  const cfgRef = useRef<InferenceConfig | null>(null);
  /** Réglée, pas encore écrite. */
  const enAttente = useRef<Partial<InferenceConfig> | null>(null);

  useEffect(() => {
    core
      .getInferenceConfig()
      .then((c) => {
        cfgRef.current = c;
        setCfg(c);
      })
      .catch((e: unknown) => setLoadError(String(e).replace(/^Error:\s*/, "")));
    core
      .checkHardware()
      .then((h) => setHw({ vram: h.total_vram_gb, ram: h.total_ram_gb, cores: h.cpu_cores ?? 4 }))
      .catch((e: unknown) => console.warn("matériel illisible", e));
    core
      .cautionLevel()
      .then(setPrudence)
      .catch((e: unknown) => console.warn("prudence illisible", e));
    return () => {
      if (saveTimer.current) clearTimeout(saveTimer.current);
      if (savedTimer.current) clearTimeout(savedTimer.current);
      // Quitter l'écran juste après un geste ne le perd pas.
      if (enAttente.current) {
        void ecrire(enAttente.current).catch(echecVisible("Enregistrement des performances"));
        enAttente.current = null;
      }
    };
  }, []);

  const autoSave = useCallback((delta: Partial<InferenceConfig>) => {
    if (saveTimer.current) clearTimeout(saveTimer.current);
    setSaved(false);
    /** Garder `d` à écrire, sans écraser un geste plus récent. */
    const garder = (d: Partial<InferenceConfig>) => {
      enAttente.current = { ...d, ...enAttente.current };
    };
    enAttente.current = { ...enAttente.current, ...delta };
    saveTimer.current = setTimeout(async () => {
      // Relu ici : une écriture ratée entre-temps a pu y remettre son réglage.
      const reste = enAttente.current;
      if (!reste) return;
      enAttente.current = null;
      try {
        await ecrire(reste);
        setSaved(true);
        if (savedTimer.current) clearTimeout(savedTimer.current);
        savedTimer.current = setTimeout(() => setSaved(false), 2500);
      } catch (e) {
        // Le prochain geste, ou la sortie de l'écran, le réécrira.
        garder(reste);
        setLoadError(`Enregistrement impossible : ${String(e).replace(/^Error:\s*/, "")}`);
      }
    }, 600);
  }, []);

  const commit = useCallback(
    (next: InferenceConfig) => {
      const delta = changes(cfgRef.current ?? next, next);
      cfgRef.current = next;
      setCfg(next);
      setLoadError(null);
      autoSave(delta);
    },
    [autoSave],
  );

  const patch = useCallback(
    (delta: Partial<InferenceConfig>) => {
      const prev = cfgRef.current;
      if (!prev) return;
      const next = { ...prev, ...delta };
      // Tout réglage manuel donne un profil personnalisé.
      if (!("profile" in delta)) next.profile = "custom";
      commit(next);
    },
    [commit],
  );

  const applyProfile = useCallback(
    async (id: InferenceProfile) => {
      try {
        const preset = await core.getProfilePreset(id);
        // Un profil règle la vitesse et la mémoire : ce qui a été ajouté à la
        // main (modèle brouillon, adaptateurs, autres machines) reste.
        const { draft_model_path, lora_adapters, rpc_servers } = cfgRef.current ?? preset;
        commit({ ...preset, draft_model_path, lora_adapters, rpc_servers });
      } catch (e) {
        setLoadError(`Profil indisponible : ${String(e).replace(/^Error:\s*/, "")}`);
      }
    },
    [commit],
  );

  /** Placer le modèle. Le disque demande en plus de lever le refus des modèles
   *  trop gros ; en revenir le rétablit. */
  const placer = useCallback(
    async (id: Placement) => {
      const prev = cfgRef.current;
      if (!prev) return;
      if (id === "auto") await applyProfile("auto");
      else patch(reglagesDe(id, prev));
      const voulue = id === "disque" ? "risque" : prudence === "risque" ? "equilibre" : null;
      if (!voulue || voulue === prudence) return;
      try {
        await core.setCautionLevel(voulue);
        setPrudence(voulue);
      } catch (e) {
        setLoadError(String(e).replace(/^Error:\s*/, ""));
      }
    },
    [applyProfile, patch, prudence],
  );

  return { cfg, hw, saved, loadError, prudence, patch, placer };
}

/** Comment le modèle s'exécute sur cette machine. */
export function PerformancePanel() {
  const { cfg, hw, saved, loadError, prudence, patch, placer } = useConfiguration();
  const simple = useProfile().mode === "simple";
  if (!cfg) return <p className="lo-vide">{loadError ?? "Chargement…"}</p>;

  const detail = (
    <>
      <GroupeReglages titre="Mémoire et contexte">
        <Memoire cfg={cfg} hw={hw} patch={patch} />
      </GroupeReglages>
      <GroupeReglages titre="Vitesse">
        <Vitesse cfg={cfg} hw={hw} patch={patch} />
      </GroupeReglages>
      <GroupeReglages titre="Très grands modèles">
        <TresGrandsModeles cfg={cfg} hw={hw} patch={patch} />
      </GroupeReglages>
    </>
  );
  return (
    <>
      {loadError && (
        <div className="locaryn-vp-error" role="alert">
          {loadError}
        </div>
      )}
      <Emplacement cfg={cfg} hw={hw} prudence={prudence} onPlacer={placer} />
      <p className="lo-note" aria-live="polite">
        {saved
          ? "Enregistré. S'applique au prochain chargement du modèle."
          : "Les changements s'appliquent au prochain chargement du modèle."}
      </p>
      {simple ? <RepliReglages titre="Réglages avancés">{detail}</RepliReglages> : detail}
    </>
  );
}

function Emplacement({
  cfg,
  hw,
  prudence,
  onPlacer,
}: {
  cfg: InferenceConfig;
  hw: Materiel | null;
  prudence: CautionLevel | null;
  onPlacer: (id: Placement) => Promise<void>;
}) {
  const actuel = placementDe(cfg, prudence);
  const connu = PLACEMENTS.find((p) => p.value === actuel);
  const conseille = PLACEMENTS.find((p) => hw && p.value === placementConseille(hw.vram));
  const machine = hw
    ? `${hw.vram.toFixed(1)} Go de mémoire vidéo, ${hw.ram.toFixed(0)} Go de mémoire vive, ${hw.cores} cœurs.`
    : "Machine en cours de lecture…";
  const conseil =
    conseille && conseille.value !== actuel ? ` Conseillé ici : ${conseille.label}.` : "";
  return (
    <>
      <LigneReglage nom="Cette machine" aide={machine} />
      <LigneReglage
        nom="Où tourne le modèle"
        large
        aide={`${connu ? connu.aide : `Profil en cours : ${nomDuProfil(cfg.profile)}, réglé à la main.`}${conseil}`}
      >
        <ChoixReglage
          label="Où tourne le modèle"
          valeur={actuel}
          options={PLACEMENTS}
          onChange={(id) => void onPlacer(id)}
        />
      </LigneReglage>
    </>
  );
}

/** « Toutes », « Processeur » ou « N couches » : le nombre de couches d'un
 *  modèle varie (24 à 80), un pourcentage sur une base supposée mentait. */
function couchesLisibles(n: number): string {
  if (n === COUCHES_REPARTIES) return "Réparties";
  if (n === -1) return "Toutes";
  return n === 0 ? "Processeur" : `${n} couches`;
}

function Curseur({
  id,
  valeur,
  max,
  libelle,
  onChange,
}: {
  id: string;
  valeur: number;
  max: number;
  libelle: string;
  onChange: (n: number) => void;
}) {
  return (
    <>
      <input
        id={id}
        type="range"
        className="lo-curseur"
        min={0}
        max={max}
        value={valeur}
        aria-valuetext={libelle}
        onChange={(e) => onChange(Number(e.target.value))}
      />
      <span className="lo-valeur lo-valeur-curseur">{libelle}</span>
    </>
  );
}

function Memoire({ cfg, patch }: VoletProps) {
  return (
    <>
      <LigneReglage
        nom="Fenêtre de contexte"
        pour="perf-contexte"
        aide="Ce que le modèle garde en tête : messages, fichiers lus, outils."
        plus="Auto prend toute la mémoire vidéo laissée libre par le modèle. Plus grand demande plus de mémoire vidéo ; si elle manque, des couches passent sur le processeur et tout ralentit."
      >
        <select
          id="perf-contexte"
          className="locaryn-select"
          value={cfg.context_length}
          onChange={(e) => patch({ context_length: Number(e.target.value) })}
        >
          {!CONTEXTES.some((c) => c.value === cfg.context_length) && (
            <option value={cfg.context_length}>{cfg.context_length}</option>
          )}
          {CONTEXTES.map((c) => (
            <option key={c.value} value={c.value}>
              {c.label}
            </option>
          ))}
        </select>
      </LigneReglage>
      <LigneReglage
        nom="Couches sur la carte"
        pour="perf-couches"
        aide="Ce qui n'y tient pas tourne sur le processeur."
      >
        <Curseur
          id="perf-couches"
          max={101}
          valeur={cfg.gpu_layers < 0 ? 101 : cfg.gpu_layers}
          libelle={couchesLisibles(cfg.gpu_layers)}
          onChange={(n) => patch({ gpu_layers: n >= 100 ? -1 : n })}
        />
      </LigneReglage>
      <LigneReglage
        nom="Compression du cache"
        aide="Réduit la place de la conversation en mémoire vidéo."
        plus="Moitié (Q8) : sans perte visible, deux fois plus de contexte sur la même carte. Quart (Q4) : un peu de précision en moins sur les longs échanges. La vitesse d'écriture ne change presque pas."
      >
        <ChoixReglage
          label="Compression du cache"
          valeur={cfg.kv_cache_type}
          options={CACHES}
          onChange={(v) => patch({ kv_cache_type: v })}
        />
      </LigneReglage>
    </>
  );
}

function Vitesse({ cfg, hw, patch }: VoletProps) {
  return (
    <>
      <LigneBascule
        nom="Flash Attention"
        aide="Moins de mémoire, plus rapide sur les longs contextes. À laisser activé."
        actif={cfg.flash_attention}
        onChange={(v) => patch({ flash_attention: v })}
      />
      <LigneBascule
        nom="Chargement par mmap"
        aide="Ouvre le modèle plus vite, avec moins de copies en mémoire vive."
        actif={cfg.use_mmap}
        onChange={(v) => patch({ use_mmap: v })}
      />
      <LigneReglage nom="Fils du processeur" pour="perf-fils">
        <Curseur
          id="perf-fils"
          max={hw?.cores ? hw.cores * 2 : 16}
          valeur={cfg.cpu_threads}
          libelle={cfg.cpu_threads === 0 ? "Auto" : String(cfg.cpu_threads)}
          onChange={(n) => patch({ cpu_threads: n })}
        />
      </LigneReglage>
      <LigneReglage
        nom="Taille de lot"
        aide="Plus grand : longues demandes lues plus vite, un peu plus de mémoire vidéo."
      >
        <ChoixReglage
          label="Taille de lot"
          valeur={cfg.batch_size}
          options={LOTS}
          onChange={(v) => patch({ batch_size: v })}
        />
      </LigneReglage>
      <LigneReglage nom="Requêtes en parallèle" aide="Utile quand plusieurs agents travaillent.">
        <ChoixReglage
          label="Requêtes en parallèle"
          valeur={cfg.parallel_slots}
          options={REQUETES}
          onChange={(v) => patch({ parallel_slots: v })}
        />
      </LigneReglage>
      <LigneReglage
        nom="Décodage spéculatif"
        pour="perf-brouillon"
        large
        aide="Un petit modèle propose les mots, le grand les valide : jusqu'à deux fois plus vite."
      >
        <input
          id="perf-brouillon"
          className="locaryn-input"
          placeholder="Chemin du petit modèle (.gguf)"
          value={cfg.draft_model_path}
          spellCheck={false}
          onChange={(e) => patch({ draft_model_path: e.target.value })}
        />
      </LigneReglage>
    </>
  );
}

type RepartitionMoe = "carte" | "processeur" | "partie";
const REPARTITIONS: OptionChoix<RepartitionMoe>[] = [
  { value: "carte", label: "Aucun" },
  { value: "processeur", label: "Tous", titre: "-cmoe" },
  { value: "partie", label: "Une partie", titre: "-ncmoe N" },
];

function repartitionDe(n: number): RepartitionMoe {
  if (n === 0) return "carte";
  return n < 0 ? "processeur" : "partie";
}

const COUCHES_MOE: Record<RepartitionMoe, number> = { carte: 0, processeur: -1, partie: 8 };

function TresGrandsModeles({ cfg, patch }: VoletProps) {
  return (
    <>
      <LigneReglage
        nom="Experts MoE sur le processeur"
        aide="Fait tourner un très grand modèle à experts sur une petite carte."
        plus="Les experts d'un modèle MoE (GLM, Qwen3-MoE, DeepSeek) restent en mémoire vive et l'attention sur la carte : bien plus rapide que de lire le modèle depuis le disque."
      >
        {cfg.n_cpu_moe > 0 && (
          <ChampNombre
            className="lo-nombre"
            libelle="Nombre de couches"
            min={1}
            max={999}
            valeur={cfg.n_cpu_moe}
            onChange={(n) => patch({ n_cpu_moe: n })}
          />
        )}
        <ChoixReglage
          label="Experts MoE sur le processeur"
          valeur={repartitionDe(cfg.n_cpu_moe)}
          options={REPARTITIONS}
          onChange={(v) => patch({ n_cpu_moe: COUCHES_MOE[v] })}
        />
      </LigneReglage>
      <LigneReglage
        nom="Calcul sur plusieurs machines"
        pour="perf-rpc"
        large
        aide={
          <>
            Les machines qui exécutent <code>ggml-rpc-server</code>. Vide : tout reste ici.
          </>
        }
      >
        <input
          id="perf-rpc"
          className="locaryn-input"
          placeholder="192.168.1.20:50052, 192.168.1.21:50052"
          value={cfg.rpc_servers}
          onChange={(e) => patch({ rpc_servers: e.target.value })}
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
        />
      </LigneReglage>
    </>
  );
}
