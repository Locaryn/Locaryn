import { Icon } from "@locaryn/ui-core";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  type HfModelCandidate,
  type HfModelSelection,
  type HfRepoInspection,
  type InstalledExtension,
  type LlmfitCatalogEntry,
  type ModelFit,
  type ModelMetric,
  core,
  formatBytes,
  getHfToken,
} from "../lib/core";
import { type ModeleDeCarte, appareilsDeclares } from "../lib/etiquettesMateriel";
import {
  type ExtensionMarketplaceCatalog,
  garderExtensionsActives,
  loadExtensionMarketplaces,
} from "../lib/extensionMarketplace";
import { t, useI18n } from "../lib/i18n";
import {
  type AttentionShape,
  type DisplayLang,
  MODEL_CATEGORIES,
  type ModelCategory,
  type ModelCategoryDefinition,
  type ModelDownloadSource,
  type ModelFamily,
  type ModelVariant,
  SIZE_BUCKETS,
  categoryLabelText,
  clearRegistryCache,
  familyDescription,
  fetchFullRegistry,
  fetchHuggingFaceModels,
  isCloudOnlyFamily,
} from "../lib/modelRegistry";
import { classifyModel, nsfwReason } from "../lib/modelSafety";
import { HardwareBenchmarkModal } from "./HardwareBenchmarkModal";
import { MlxConseil } from "./MlxConseil";
import { ResponsibilityGate } from "./ResponsibilityGate";
import { SpeedBadge, findMetric } from "./SpeedBadge";
import { Tiroir } from "./Tiroir";
import {
  BadgeEnLigne,
  etiquettesDeCarte,
  useCloudProviders,
  useModelesEnLigne,
} from "./cloud/CloudProviderFolder";
import { PasserellesBloquees } from "./cloud/PasserellesBloquees";
import { AjoutParLien } from "./modeles/AjoutParLien";
import { ChoixVariante } from "./modeles/ChoixVariante";
import { InfoAirllm } from "./modeles/InfoAirllm";
import { LigneFamille, type TonCompat } from "./modeles/LigneFamille";
import { LigneVariante } from "./modeles/LigneVariante";
import { conseilQuantification, hfRepoSource } from "./modeles/quantifications";
import { ChampRecherche } from "./reglages/ChampRecherche";
import type { ActionMenu } from "./reglages/MenuActions";
import {
  ChoixReglage,
  LigneBascule,
  LigneLien,
  LigneReglage,
  type OptionChoix,
  RepliReglages,
} from "./reglages/Reglage";

import { confirmer } from "../lib/dialog";
import { echecJournalise, echecVisible } from "../lib/messages";

const CONTENUS: OptionChoix<"all" | "safe" | "uncensored" | "nsfw">[] = [
  { value: "all", label: "Tous" },
  { value: "safe", label: "Tout public" },
  { value: "uncensored", label: "Sans limite" },
  { value: "nsfw", label: "NSFW" },
];

const ORDRES = [
  { id: "compat", label: "Compatibles d'abord" },
  { id: "newest", label: "Plus récents" },
  { id: "pulls", label: "Plus populaires" },
  { id: "name", label: "Nom (A → Z)" },
] as const;

/** Ce que les étiquettes d'appareil lisent d'une famille : une carte par
 *  taille. Les modèles de la boutique se téléchargent en GGUF. */
function cartesDeFamille(nom: string, variantes: ModelVariant[]): ModeleDeCarte[] {
  return variantes.map((v) => ({
    textes: [v.tag, `${nom} ${v.size}`],
    format: "GGUF",
    paramsB: v.params,
  }));
}

type Props = {
  /** Download / Install model to local storage. */
  onInstall: (
    tag: string,
    onProgress?: (pct: number) => void,
    heretic?: boolean,
    consent?: boolean,
    selection?: HfModelSelection,
    downloads?: ModelDownloadSource[],
  ) => Promise<void> | void;
  /** Cancel an active model download in progress. */
  onCancelInstall?: () => Promise<void> | void;
  /** Delete an installed model locally. */
  onDelete?: (tag: string) => Promise<void> | void;
  /** Model tags actually available on the server (for "installed" flags). */
  installed?: string[];
  /** Open training / obliteration view. */
  onOpenTraining: () => void;
  /** Select an installed model for Chat view. */
  onSelectModelForChat?: (tag: string) => void;
  /** Launch an AirLLM model: activates the AirLlm provider and opens Chat. */
  onLaunchAirllm: (repo: string) => Promise<void>;
  /** Active extension capabilities currently installed/enabled. */
  activeCapabilities?: string[];
  /** Enabled extensions may contribute data-only Marketplace catalogues. */
  activeExtensions?: InstalledExtension[];
};

/**
 * Curated AirLLM-compatible models (HF repo + full-precision size). AirLLM
 * loads one transformer layer at a time, so a 4 Go de VRAM suffit même pour
 * des modèles de 70B+ ; les MoE (Kimi K3, Qwen3-235B) streament un expert à
 * la fois (~3 Go de VRAM). Tous ces repos sont ouverts (pas de token gated) :
 * si un repo devient gated, l'install échouera avec un message clair.
 *
 * `sizeGb` = poids fp16 bruts du dépôt. AirLLM convertit ensuite les couches
 * en shards (≈2× l'espace pendant la première conversion, puis l'original
 * peut être supprimé via `delete_original`).
 */
const AIRLLM_MODELS: Record<string, { repo: string; sizeGb: number }> = {
  "deepseek-r1-70b-airllm": { repo: "deepseek-ai/DeepSeek-R1-Distill-Llama-70B", sizeGb: 140 },
  "deepseek-r1-70b-gguf": { repo: "deepseek-ai/DeepSeek-R1-Distill-Llama-70B", sizeGb: 140 },
  "deepseek-r1": { repo: "deepseek-ai/DeepSeek-R1-Distill-Llama-70B", sizeGb: 140 },
  deepseek_r1: { repo: "deepseek-ai/DeepSeek-R1-Distill-Llama-70B", sizeGb: 140 },
  "llama-3.3-70b-airllm": { repo: "unsloth/Llama-3.3-70B-Instruct", sizeGb: 140 },
  "llama3.3": { repo: "unsloth/Llama-3.3-70B-Instruct", sizeGb: 140 },
  "llama3.1": { repo: "unsloth/Meta-Llama-3.1-70B-Instruct", sizeGb: 140 },
  llama4: { repo: "unsloth/Llama-4-Scout-17B-16E-Instruct", sizeGb: 34 },
  "qwen2.5-72b-airllm": { repo: "Qwen/Qwen2.5-72B-Instruct", sizeGb: 145 },
  "qwen2.5-72b-gguf": { repo: "Qwen/Qwen2.5-72B-Instruct", sizeGb: 145 },
  "qwen2.5": { repo: "Qwen/Qwen2.5-72B-Instruct", sizeGb: 145 },
  qwen2_5: { repo: "Qwen/Qwen2.5-72B-Instruct", sizeGb: 145 },
  qwen3: { repo: "Qwen/Qwen3-235B-A22B-Instruct-2507", sizeGb: 470 },
  "mistral-nemo-airllm": { repo: "mistralai/Mistral-Nemo-Instruct-2407", sizeGb: 27 },
  "mistral-nemo": { repo: "mistralai/Mistral-Nemo-Instruct-2407", sizeGb: 27 },
  "mixtral-8x7b-airllm": { repo: "mistralai/Mixtral-8x7B-Instruct-v0.1", sizeGb: 90 },
  "qwen2.5-coder-32b-airllm": { repo: "Qwen/Qwen2.5-Coder-32B-Instruct", sizeGb: 65 },
  mistral: { repo: "mistralai/Mistral-7B-Instruct-v0.3", sizeGb: 30 },
  gemma4: { repo: "google/gemma-4-31b-it", sizeGb: 62 },
};

/** Find the AirLLM HuggingFace repo & size metadata for a model family. */
function getAirllmEntry(f: ModelFamily): { repo: string; sizeGb: number } | undefined {
  if (AIRLLM_MODELS[f.id]) return AIRLLM_MODELS[f.id];
  const v = f.variants.find((v) => v.tag.startsWith("airllm:"));
  if (v) return { repo: v.tag.replace(/^airllm:/, ""), sizeGb: v.storageGb };
  return undefined;
}

/** What the core chat engine does on its own. Anything else belongs to a morph. */
const CORE_CAPABILITIES = new Set(["chat", "instruct", "code", "vision", "reasoning", "audio"]);

/** Every capability a family declares, core flags included. */
function familyMarketplaceCapabilities(family: ModelFamily): Set<string> {
  const capabilities = new Set(family.marketplaceCapabilities ?? []);
  if (family.instruct) capabilities.add("chat");
  if (family.code) capabilities.add("code");
  if (family.vision) capabilities.add("vision");
  if (family.reasoning) capabilities.add("reasoning");
  if (family.audio) capabilities.add("audio");
  return capabilities;
}

/**
 * Hides a family that needs a capability no enabled morph provides. Applied
 * before cards, brands and years are derived, so disabling a morph removes all
 * of its Marketplace traces in the same render. The core names no specialised
 * capability: whatever is not in `CORE_CAPABILITIES` must come from a morph.
 */
function isFamilyAvailableForCapabilities(
  family: ModelFamily,
  activeCapabilities: string[],
): boolean {
  const specialised = [...familyMarketplaceCapabilities(family)].filter(
    (capability) => !CORE_CAPABILITIES.has(capability) && capability !== "uncensored",
  );
  return (
    specialised.length === 0 ||
    specialised.some((capability) => activeCapabilities.includes(capability))
  );
}

const EMPTY_EXTENSION_MARKETPLACE: ExtensionMarketplaceCatalog = {
  categories: [],
  models: [],
  claims: [],
};

/**
 * The badges of a card: the core's own (engine, chat abilities), then one per
 * morph category the family belongs to, with the label the morph declared.
 */
function capBadges(
  f: ModelFamily,
  morphCategories: ModelCategoryDefinition[] = [],
  lang: DisplayLang = "fr",
): string[] {
  const caps: string[] = [];
  if (f.source === "airllm" || f.variants.some((v) => v.quants.includes("airllm"))) {
    caps.push("AirLLM");
  }
  const owned = familyMarketplaceCapabilities(f);
  for (const category of morphCategories) {
    if (category.matches.some((capability) => owned.has(capability))) {
      caps.push(categoryLabelText(category, lang));
    }
  }
  if (f.vision) caps.push("Vision");
  if (f.code) caps.push("Code");
  if (f.reasoning) caps.push(t("Raisonnement"));
  if (f.instruct) caps.push("Instruct");
  return caps;
}

function getQuantTag(baseTag: string, quant: string): string {
  if (!quant || quant === "default") return baseTag;
  if (quant === "cloud") return baseTag;

  // Expand hf.co/ shorthand to a real URL so the backend can download it.
  const tag = baseTag.startsWith("hf.co/")
    ? baseTag.replace("hf.co/", "https://huggingface.co/")
    : baseTag;

  if (tag.startsWith("http://") || tag.startsWith("https://")) {
    const m = tag.match(/-(q[4568]_[a-z0-9_]+|f16|fp16)\.gguf$/i);
    if (m) {
      // Hugging Face distingue les majuscules : le quant du catalogue
      // (`q4_K_M`) recopié tel quel donnait `Qwen3.5-4B-q4_K_M.gguf`, absent
      // d'un dépôt qui publie `Qwen3.5-4B-Q4_K_M.gguf`. Même quant : l'URL
      // reste celle du catalogue. Autre quant : la casse suit celle du dépôt.
      const actuel = m[1];
      if (actuel.toLowerCase() === quant.toLowerCase()) return tag;
      const voulu = quant.toLowerCase() === "fp16" ? "f16" : quant;
      const casse =
        actuel === actuel.toUpperCase()
          ? voulu.toUpperCase()
          : actuel === actuel.toLowerCase()
            ? voulu.toLowerCase()
            : voulu;
      return `${tag.slice(0, m.index)}-${casse}.gguf`;
    }
    return tag;
  }

  const qLower = quant.toLowerCase();
  if (/-(q[4568]_[a-z0-9_]+|fp16|f16)$/i.test(baseTag)) {
    return baseTag.replace(/-(q[4568]_[a-z0-9_]+|fp16|f16)$/i, `-${qLower}`);
  }

  // Une étiquette Ollama (`qwen3:8b`) désigne déjà une quantisation
  // précise du registre : ne rien transformer.
  if (baseTag.includes(":")) return baseTag;

  if (qLower === "q4_k_m" || qLower === "q4_0") {
    return baseTag;
  }
  return `${baseTag}-${qLower}`;
}

function getQuantStorageGb(baseStorageGb: number, quant: string): number {
  if (!quant || quant === "default") return baseStorageGb;
  const q = quant.toLowerCase();
  if (q.includes("q4")) return Math.round(baseStorageGb * 10) / 10;
  if (q.includes("q5")) return Math.round(baseStorageGb * 1.15 * 10) / 10;
  if (q.includes("q6")) return Math.round(baseStorageGb * 1.3 * 10) / 10;
  if (q.includes("q8")) return Math.round(baseStorageGb * 1.6 * 10) / 10;
  if (q.includes("fp16") || q.includes("f16")) return Math.round(baseStorageGb * 2.8 * 10) / 10;
  return baseStorageGb;
}

// ── Hardware compatibility ────────────────────────────────────────────────
// Turns a model's memory footprint + the detected PC into an intuitive verdict
// so the user never has to fiddle with size filters to know what will run.
type HwSpec = { total_ram_gb: number; total_vram_gb: number };
type CompatLevel = "cloud" | "gpu" | "offload" | "airllm" | "heavy" | "unknown";
type Compat = { level: CompatLevel; label: string; short: string; ton: TonCompat };

const COMPAT_RANK: Record<CompatLevel, number> = {
  cloud: 0,
  gpu: 1,
  offload: 2,
  airllm: 3,
  heavy: 4,
  unknown: 5,
};

/** localStorage key for the AirLLM (low-VRAM inference engine) toggle. */
const AIRLLM_KEY = "locaryn_model_airllm_v1";

/**
 * Hardware verdict for one variant.
 * With `airllm` on, models that would not run on this PC (too heavy for its
 * VRAM/RAM) are converted to AirLLM execution — the open-source engine that
 * loads transformer layers one at a time so a 4 GB VRAM GPU can run 70B+.
 */
function variantCompat(
  storageGb: number,
  hw: HwSpec | null,
  airllm = false,
  fit?: ModelFit,
): Compat {
  // L'estimation native prime : elle tient compte du contexte réglé et de la
  // mémoire réellement libre, là où la taille du fichier ne dit rien des deux.
  if (fit) return compatFromFit(fit, airllm);
  if (storageGb === 0) {
    return {
      level: "unknown",
      label: t("Modèle local"),
      short: "Local",
      ton: "repos",
    };
  }
  if (!hw) {
    return {
      level: "unknown",
      label: t("Analyse PC requise pour estimer"),
      short: "?",
      ton: "repos",
    };
  }
  const vram = hw.total_vram_gb || 0;
  const ram = hw.total_ram_gb || 0;
  const need = storageGb * 1.15; // weights + ~15% for KV cache / overhead
  if (vram > 0 && need <= vram) {
    return {
      level: "gpu",
      label: t("Tient dans votre VRAM — fluide sur GPU"),
      short: t("Fluide GPU"),
      ton: "actif",
    };
  }
  if (need <= ram * 0.85) {
    return {
      level: "offload",
      label: t("Trop gros pour la VRAM, mais tourne via la RAM (offload CPU, plus lent)"),
      short: t("OK via RAM"),
      ton: "alerte",
    };
  }
  if (airllm) {
    return {
      level: "airllm",
      label: t(
        "Trop lourd pour la VRAM/RAM de ce PC, mais exécutable localement via AirLLM " +
          "(chargement des couches une par une — un GPU 4 Go de VRAM suffit)",
      ),
      short: "AirLLM",
      ton: "alerte",
    };
  }
  return {
    level: "heavy",
    label: t("Dépasse la mémoire de ce PC — non recommandé"),
    short: t("Trop lourd"),
    ton: "erreur",
  };
}

/**
 * Deux jeux d'estimations disent-ils la même chose ?
 *
 * Le tri des familles dépend des estimations, et les estimations sont
 * recalculées quand la liste change : sans cette comparaison, chaque réponse
 * relancerait un calcul identique en boucle. Le message porte les chiffres
 * libres du moment, donc une vraie évolution de la mémoire se voit ici.
 */
function sameFits(a: Record<string, ModelFit>, b: Record<string, ModelFit>): boolean {
  const keys = Object.keys(a);
  if (keys.length !== Object.keys(b).length) return false;
  return keys.every((key) => a[key]?.message === b[key]?.message);
}

/**
 * Clé d'estimation.
 *
 * À paramètres, quantification et taille égaux, la réponse est la même : deux
 * cents lignes de catalogue ne demandent qu'une poignée de calculs distincts.
 */
function fitKey(
  params: number,
  quant: string,
  storageGb: number,
  attention?: AttentionShape,
): string {
  const forme = attention ? `|${attention.layers}x${attention.kv_heads}x${attention.head_dim}` : "";
  return `${params}|${quant}|${storageGb}${forme}`;
}

/**
 * Le verdict natif, traduit en pastille.
 *
 * L'estimation connaît ce que la taille du fichier ignore : le cache
 * d'attention pour le contexte réglé, le nombre de couches qui tiennent
 * vraiment sur le GPU, et le débit qui en découle. La pastille dit donc ce qui
 * va se passer, pas seulement si ça rentre.
 */
function compatFromFit(fit: ModelFit, airllm: boolean): Compat {
  const speed = fit.tokens_per_second > 0 ? ` — ~${fmtTokPerSec(fit.tokens_per_second)}` : "";
  if (fit.placement === "gpu") {
    return {
      level: "gpu",
      label: fit.message,
      short: t(`Fluide GPU${speed}`),
      ton: "actif",
    };
  }
  if (fit.placement === "partage") {
    return {
      level: "offload",
      label: fit.message,
      short: t(`${fit.gpu_layers}/${fit.total_layers} couches GPU${speed}`),
      ton: "alerte",
    };
  }
  if (fit.placement === "ram") {
    return {
      level: "offload",
      label: fit.message,
      short: `RAM${speed}`,
      ton: "alerte",
    };
  }
  if (airllm) {
    return {
      level: "airllm",
      label: `${fit.message} AirLLM charge les couches une par une : le modèle tourne quand même, beaucoup plus lentement.`,
      short: "AirLLM",
      ton: "alerte",
    };
  }
  return {
    level: "heavy",
    label: fit.message,
    short: t("Trop lourd"),
    ton: "erreur",
  };
}

function familyBestCompat(
  variants: {
    storageGb: number;
    params?: number;
    quants?: string[];
    attention?: AttentionShape;
  }[],
  hw: HwSpec | null,
  airllm = false,
  fits?: Record<string, ModelFit>,
): Compat {
  if (variants.length === 0) return variantCompat(0, hw, airllm);
  const best = variants.reduce((a, b) => (a.storageGb <= b.storageGb ? a : b));
  const quant = best.quants?.[0];
  const fit =
    fits && best.params !== undefined && quant
      ? fits[fitKey(best.params, quant, best.storageGb, best.attention)]
      : undefined;
  return variantCompat(best.storageGb, hw, airllm, fit);
}

/**
 * Rough AirLLM throughput estimate (tokens/s) for a converted (too heavy)
 * variant on this PC. AirLLM loads transformer layers one at a time, so the
 * dominant costs are layer reloads (VRAM residency, RAM cache, disk stream)
 * plus GPU compute. MoE models only move their active experts per token.
 */
function estimateAirllmTokPerSec(
  storageGb: number,
  hw: HwSpec | null,
  sizeLabel: string,
  fallbackSizeGb?: number,
): number | null {
  if (!hw) return null;
  const isMoe = /moe/i.test(sizeLabel);
  const vram = Math.max(hw.total_vram_gb || 0, 1); // AirLLM still needs some GPU
  const ram = Math.max(hw.total_ram_gb || 0, 1);
  // Cloud-only variants (storageGb = 0) fall back to the curated repo size.
  // Réaffecter le paramètre masquait la valeur reçue : la taille effective
  // porte donc son propre nom.
  const effectiveGb = storageGb <= 0 && fallbackSizeGb ? fallbackSizeGb : storageGb;
  const modelGb = Math.max(effectiveGb, 0.5);
  // Base curve (dense, mid GPU): ~21 tok/s for a 5 GB model, ~2.5 tok/s for 40 GB.
  let tok = 90 / modelGb ** 0.9;
  // More VRAM keeps more layers resident → fewer reloads per token.
  tok *= Math.min(1.15, 0.65 + 0.09 * vram);
  // RAM caches layers between passes; beyond RAM, layers stream from disk.
  const cached = Math.min(1, (ram * 0.75) / modelGb);
  tok *= 0.55 + 0.45 * cached;
  // MoE only moves the active experts per token → much faster.
  if (isMoe) tok *= 8;
  // CPU-only: no GPU compute, noticeably slower.
  if (!(hw.total_vram_gb > 0)) tok *= 0.5;
  return Math.max(tok, 0.05);
}

function fmtTokPerSec(t: number): string {
  return t >= 10 ? `${Math.round(t)} tok/s` : `${t.toFixed(1)} tok/s`;
}

/**
 * L'entrée installée qui correspond à cette variante du catalogue, ou `null`.
 *
 * Le catalogue nomme une variante (`qwen3.5:4b`, une adresse Hugging Face) ;
 * le disque la range sous un autre nom (`unsloth__Qwen3.5-4B-GGUF/…gguf`).
 * C'est cette entrée-là qu'il faut supprimer : envoyer le nom du catalogue
 * ne trouvait aucun fichier, et « Supprimer » ne faisait rien.
 */
function installedEntry(
  tag: string,
  installedSet: Set<string>,
  variantHint?: string,
): string | null {
  if (!tag) return null;
  if (installedSet.has(tag)) return tag;
  if (installedSet.has(`${tag}:latest`)) return `${tag}:latest`;
  const fileName = tag.startsWith("http") ? (tag.split("/").pop() ?? tag) : tag;
  if (installedSet.has(fileName)) return fileName;

  // Étiquette du registre Ollama (`qwen3:8b`, `ollama/llama3.2:3b`) : le
  // pull l'écrit sous `{name}_{tag}.gguf`.
  {
    const bare = tag.replace(/^ollama\//, "");
    if (bare.includes(":") && !bare.includes("/")) {
      const asFile = `${bare.replace(":", "_")}.gguf`;
      if (installedSet.has(asFile)) return asFile;
      const asFileLower = asFile.toLowerCase();
      for (const inst of installedSet) {
        if (inst.toLowerCase() === asFileLower) return inst;
      }
    }
  }

  // HuggingFace repo URLs (e.g. https://huggingface.co/coqui/XTTS-v2, deliberate-v2, etc.)
  if (tag.startsWith("https://huggingface.co/")) {
    const repoPart = tag.replace("https://huggingface.co/", "").replace(/\/+$/, "");
    const dirName = repoPart.replace("/", "__");
    if (installedSet.has(dirName)) return dirName;
    const hint = variantHint?.toLowerCase().replace(/[^a-z0-9]+/g, "");
    if (hint) {
      for (const inst of installedSet) {
        const normalized = inst.toLowerCase().replace(/[^a-z0-9]+/g, "");
        if (
          inst.toLowerCase().startsWith(`${dirName.toLowerCase()}/`) &&
          normalized.includes(hint)
        ) {
          return inst;
        }
      }
    }
  }

  // Exact or normalized filename match (case-insensitive)
  const tagLower = tag.toLowerCase();
  const fileLower = fileName.toLowerCase();
  for (const inst of installedSet) {
    const instLower = inst.toLowerCase();
    if (instLower === fileLower || instLower === tagLower) {
      return inst;
    }
  }
  return null;
}

function isVariantInstalled(tag: string, installedSet: Set<string>, variantHint?: string): boolean {
  return installedEntry(tag, installedSet, variantHint) !== null;
}

/** La carte ne quitte l'état qu'au bout de ce délai, pour que la grille ne
 *  saute pas avant qu'on ait vu ce qui partait. */
const SHATTER_MS = 620;

/** Le nombre d'éclats. Assez pour que ça se disloque, pas assez pour ramer. */
const SHARD_COUNT = 28;

/**
 * Les éclats d'une suppression : ils divergent depuis le centre de la ligne,
 * dans les tons de l'accent. Purement décoratifs, donc muets.
 */
function Shards() {
  return (
    <span className="locaryn-shards" aria-hidden="true">
      {Array.from({ length: SHARD_COUNT }, (_, i) => {
        const angle = (i / SHARD_COUNT) * Math.PI * 2;
        const reach = 40 + (i % 5) * 14;
        return (
          <span
            // biome-ignore lint/suspicious/noArrayIndexKey: les éclats n'ont pas d'identité — leur seule différence est leur rang, qui fixe l'angle.
            key={i}
            className="locaryn-shard"
            style={
              {
                "--tx": `${Math.cos(angle) * reach}px`,
                "--ty": `${Math.sin(angle) * reach}px`,
                "--rot": `${(i % 2 ? 1 : -1) * (90 + (i % 5) * 40)}deg`,
                animationDelay: `${(i % 7) * 12}ms`,
              } as React.CSSProperties
            }
          />
        );
      })}
    </span>
  );
}

/**
 * L'éditeur d'une famille, sans le repackager.
 *
 * Le catalogue écrit la marque comme un chemin : « Alibaba / Qwen / unsloth »
 * désigne un modèle de Qwen réempaqueté par unsloth. La maquette n'affiche que
 * l'éditeur — c'est lui qu'on cherche, pas qui a refait l'archive.
 */
function editeur(marque: string): string {
  return marque.split(" / ")[0].trim();
}

export function ModelBrowser({
  onInstall,
  onCancelInstall,
  onDelete,
  onOpenTraining,
  onSelectModelForChat,
  onLaunchAirllm,
  installed = [],
  activeCapabilities = [],
  activeExtensions = [],
}: Props) {
  const { providers: fournisseurs } = useCloudProviders();
  const enLigne = useModelesEnLigne(fournisseurs);
  const [query, setQuery] = useState("");
  /**
   * Vitesses relevées sur cette machine. Un modèle jamais lancé ici n'en a
   * pas : la carte reste muette plutôt que d'afficher une estimation.
   */
  const [metrics, setMetrics] = useState<ModelMetric[]>([]);
  useEffect(() => {
    void core
      .listModelMetrics()
      .then(setMetrics)
      .catch(echecJournalise("ModelBrowser : listModelMetrics"));
  }, []);
  const [customDownloadModalOpen, setCustomDownloadModalOpen] = useState(false);
  const [extensionMarketplace, setExtensionMarketplace] = useState<ExtensionMarketplaceCatalog>(
    EMPTY_EXTENSION_MARKETPLACE,
  );

  useEffect(() => {
    let cancelled = false;
    // Les modèles d'une extension retirée partent tout de suite ; les autres
    // restent affichés pendant la relecture. Vider tout le catalogue faisait
    // disparaître les modèles et remettait les filtres à zéro (#229).
    setExtensionMarketplace((prev) => garderExtensionsActives(prev, activeExtensions));
    void loadExtensionMarketplaces(activeExtensions, core.refreshExtensionAsset)
      .then((catalogue) => {
        if (!cancelled) setExtensionMarketplace(catalogue);
      })
      .catch((e) => {
        console.warn("[Marketplace] catalogues des extensions illisibles :", e);
      })
      .finally(() => {
        if (!cancelled) setExtensionsResolved(true);
      });
    return () => {
      cancelled = true;
    };
  }, [activeExtensions]);

  const marketplaceCategories = useMemo(() => {
    const categories = new Map<string, ModelCategoryDefinition>();
    for (const item of [...MODEL_CATEGORIES, ...extensionMarketplace.categories]) {
      if (!categories.has(item.id)) categories.set(item.id, item);
    }
    return [...categories.values()];
  }, [extensionMarketplace.categories]);

  // The categories a morph brought: they also label the cards.
  const morphCategories = useMemo(
    () => extensionMarketplace.categories.filter((c) => c.id !== "all"),
    [extensionMarketplace.categories],
  );

  // An extension's filters exist only while its data slot is enabled.
  const visibleCategories = useMemo(() => {
    return marketplaceCategories.filter((category) => {
      if (!category.requires?.length) return true;
      return category.requires.some((capability) => activeCapabilities.includes(capability));
    });
  }, [activeCapabilities, marketplaceCategories]);

  const [category, setCategory] = useState<ModelCategory>("all");

  useEffect(() => {
    if (category !== "all" && !visibleCategories.some((c) => c.id === category)) {
      setCategory("all");
    }
  }, [visibleCategories, category]);

  const [brand, setBrand] = useState("all");
  const [size, setSize] = useState("all");
  const [yearFilter, setYearFilter] = useState("all");
  const [sortBy, setSortBy] = useState<"compat" | "newest" | "name" | "pulls">("compat");
  const [onlyFinetunable, setOnlyFinetunable] = useState(false);
  const [riskFilter, setRiskFilter] = useState<"all" | "safe" | "uncensored" | "nsfw">("all");
  const [onlyRecommended, setOnlyRecommended] = useState(false);
  /** Un appareil déclaré par un moteur de la machine (« npu ») : seuls les
   *  modèles qui y tournent, entièrement ou en partie. */
  const [appareilFiltre, setAppareilFiltre] = useState<string | null>(null);
  const appareils = useMemo(
    () => appareilsDeclares(enLigne, fournisseurs),
    [enLigne, fournisseurs],
  );
  // Le moteur désinstallé emporte son filtre.
  useEffect(() => {
    if (appareilFiltre && !appareils.includes(appareilFiltre)) setAppareilFiltre(null);
  }, [appareils, appareilFiltre]);
  // AirLLM : basculer l'affichage pour afficher et exécuter les très gros modèles
  // via le moteur AirLLM (chargement des couches une par une sur petit GPU).
  const [airllmEnabled, setAirllmEnabled] = useState<boolean>(() => {
    try {
      return localStorage.getItem(AIRLLM_KEY) === "1";
    } catch {
      return false;
    }
  });
  const [airllmModalOpen, setAirllmModalOpen] = useState(false);
  const [airllmInstalled, setAirllmInstalled] = useState<Set<string>>(new Set());
  const [airllmBusy, setAirllmBusy] = useState<Record<string, boolean>>({});
  const [airllmLog, setAirllmLog] = useState<string[]>([]);
  const [airllmError, setAirllmError] = useState<string | null>(null);
  const [selectedQuants, setSelectedQuants] = useState<Record<string, string>>({});
  const { lang } = useI18n();

  useEffect(() => {
    try {
      localStorage.setItem(AIRLLM_KEY, airllmEnabled ? "1" : "0");
    } catch {
      // localStorage unavailable — the toggle just won't persist.
    }
  }, [airllmEnabled]);

  // Dynamic API Models & Registry
  const [registryModels, setRegistryModels] = useState<ModelFamily[]>([]);
  const [isLoadingRegistry, setIsLoadingRegistry] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<number | null>(null);
  const [liveApiModels, setLiveApiModels] = useState<ModelFamily[]>([]);
  const [isFetchingLive, setIsFetchingLive] = useState(false);
  /**
   * Ce qui décide de l'ordre des cartes est-il arrivé ?
   *
   * Le tri met en tête ce qui tourne sur ce PC : il dépend du catalogue, du
   * matériel détecté, des catalogues des extensions et des estimations
   * natives, qui arrivent chacun à leur heure. Afficher la grille dès la
   * première réponse la faisait se réordonner trois fois sous les yeux —
   * des modèles apparaissaient, puis disparaissaient au profit d'autres.
   */
  const [registryResolved, setRegistryResolved] = useState(false);
  const [hardwareResolved, setHardwareResolved] = useState(false);
  const [extensionsResolved, setExtensionsResolved] = useState(false);
  const [catalogueReady, setCatalogueReady] = useState(false);

  const [installProgress, setInstallProgress] = useState<Record<string, number>>({});
  const [deletingTag, setDeletingTag] = useState<string | null>(null);

  const [hardwareModalOpen, setHardwareModalOpen] = useState(false);
  const [hardwareSpec, setHardwareSpec] = useState<{
    total_ram_gb: number;
    total_vram_gb: number;
  } | null>(null);
  /** Estimations natives, par clé « paramètres | quantification | taille ». */
  const [fits, setFits] = useState<Record<string, ModelFit>>({});
  const [nsfwGateOpen, setNsfwGateOpen] = useState(false);
  const [pendingNsfwInstall, setPendingNsfwInstall] = useState<{
    tag: string;
    heretic: boolean;
    downloads?: ModelDownloadSource[];
    preferredQuant?: string;
  } | null>(null);
  /** L'étiquette dont on cherche la variante dans le dépôt, le temps de le lire. */
  const [resolvingTag, setResolvingTag] = useState<string | null>(null);
  /** Repository inspection is deliberately explicit: a HF repo may contain
   * Q3/Q4/Q8, instruct/base and several sharded checkpoints. */
  const [repoInspection, setRepoInspection] = useState<HfRepoInspection | null>(null);
  const [repoInstallContext, setRepoInstallContext] = useState<{
    source: string;
    familyName: string;
    heretic: boolean;
    consent: boolean;
    downloads?: ModelDownloadSource[];
  } | null>(null);
  const [repoCandidateId, setRepoCandidateId] = useState<string>("");
  const [repoInspecting, setRepoInspecting] = useState(false);
  const [repoInspectionError, setRepoInspectionError] = useState<string | null>(null);

  const installedSet = useMemo(() => new Set(installed), [installed]);

  // Refresh the list of AirLLM-downloaded models on mount.
  useEffect(() => {
    let active = true;
    core
      .airllmInstalled()
      .then((models) => {
        if (active) setAirllmInstalled(new Set(models.map((m) => m.repo)));
      })
      .catch(echecJournalise("ModelBrowser : airllmInstalled"));
    return () => {
      active = false;
    };
  }, []);

  // Auto-detect the PC on mount so compatibility is shown without the user
  // having to open the hardware modal or toggle any filter.
  useEffect(() => {
    let active = true;
    core
      .checkHardware()
      .then((hw) => {
        if (active && hw) {
          const vram =
            hw.total_vram_gb > 128 ? Math.round(hw.total_vram_gb / 1024) : hw.total_vram_gb;
          setHardwareSpec({ total_ram_gb: hw.total_ram_gb, total_vram_gb: vram });
        }
      })
      .catch((e) => {
        console.warn("[Marketplace] détection du matériel impossible :", e);
      })
      .finally(() => {
        if (active) setHardwareResolved(true);
      });
    return () => {
      active = false;
    };
  }, []);

  // Load full registry dynamically on mount
  useEffect(() => {
    let active = true;
    setIsLoadingRegistry(true);
    fetchFullRegistry()
      .then((res) => {
        if (active) {
          setRegistryModels(res.families);
          setLastUpdated(res.lastFetched ?? Date.now());
          setIsLoadingRegistry(false);
        }
      })
      .catch((e) => {
        console.warn("[Marketplace] catalogue illisible :", e);
        if (active) setIsLoadingRegistry(false);
      })
      .finally(() => {
        if (active) setRegistryResolved(true);
      });
    return () => {
      active = false;
    };
  }, []);

  // Background refresh: re-sync with Ollama and HuggingFace every hour even
  // while this browser stays open (no remount needed). fetchFullRegistry only
  // refetches when the 1h cache is stale, so a manual refresh mid-hour is
  // never doubled — the tick just returns the fresh cache.
  useEffect(() => {
    const interval = setInterval(
      () => {
        fetchFullRegistry()
          .then((res) => {
            setRegistryModels(res.families);
            setLastUpdated(res.lastFetched ?? Date.now());
          })
          // La dernière bonne liste reste affichée.
          .catch(echecJournalise("ModelBrowser : relecture du catalogue"));
      },
      60 * 60 * 1000,
    );
    return () => clearInterval(interval);
  }, []);

  const capabilityFamilies = useMemo(
    () =>
      [...registryModels, ...liveApiModels, ...extensionMarketplace.models].filter((family) =>
        isFamilyAvailableForCapabilities(family, activeCapabilities),
      ),
    [registryModels, liveApiModels, extensionMarketplace.models, activeCapabilities],
  );

  const allBrands = useMemo(() => {
    return Array.from(new Set(capabilityFamilies.map((f) => f.brand)))
      .filter(
        (b) => b && !b.toLowerCase().includes("claude") && !b.toLowerCase().includes("anthropic"),
      )
      .sort();
  }, [capabilityFamilies]);

  /**
   * Les marques mises en puces : les plus fournies, et rien d'autre.
   *
   * Le catalogue en compte plus de deux cents, parce qu'une marque y est
   * parfois un chemin complet (« Alibaba / Qwen / AirLLM »). Toutes en puces,
   * la barre faisait 1800px de haut. Les autres restent dans la liste
   * déroulante, sous « Avancé », qui les porte toutes.
   */
  const topBrands = useMemo(() => {
    const compte = new Map<string, number>();
    for (const f of capabilityFamilies) {
      if (!f.brand) continue;
      const b = f.brand.toLowerCase();
      if (b.includes("claude") || b.includes("anthropic")) continue;
      const nom = editeur(f.brand);
      compte.set(nom, (compte.get(nom) ?? 0) + 1);
    }
    return [...compte.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "fr"))
      .slice(0, 10)
      .map(([nom]) => nom);
  }, [capabilityFamilies]);

  const years = useMemo(() => {
    const ySet = new Set(capabilityFamilies.map((f) => f.releaseYear));
    return Array.from(ySet).sort((a, b) => b - a);
  }, [capabilityFamilies]);

  useEffect(() => {
    if (brand !== "all" && !allBrands.includes(brand) && !topBrands.includes(brand)) {
      setBrand("all");
    }
  }, [brand, allBrands, topBrands]);

  useEffect(() => {
    if (yearFilter !== "all" && !years.includes(Number(yearFilter))) setYearFilter("all");
  }, [yearFilter, years]);

  /**
   * La liste filtrée, sans le tri.
   *
   * Le tri consulte les estimations de compatibilité (`fits`), et l'effet qui
   * les calcule part de cette liste. Tant que filtrage et tri vivaient dans un
   * seul useMemo, chaque estimation reconstruisait le tableau trié, l'effet
   * repartait, et React coupait sur « Maximum update depth exceeded » dès que
   * les pastilles se mettaient à jour. Le filtrage ignore `sortBy` et `fits` :
   * l'effet d'estimation ne se réveille plus que sur un vrai changement de
   * catalogue ou de filtres.
   */
  const filteredFamilies = useMemo(() => {
    const q = query.trim().toLowerCase();
    const bucket = SIZE_BUCKETS.find((b) => b.id === size);
    const catalogSource = capabilityFamilies;
    const activeCategory = visibleCategories.find((item) => item.id === category);

    return catalogSource
      .map((f) => {
        // Exclude any cloud-only or remote-hosted model entirely, as well as Claude / Anthropic.
        if (
          isCloudOnlyFamily(f) ||
          f.variants.some((v) => v.quants.includes("cloud") || v.tag.includes(":cloud")) ||
          f.brand.toLowerCase().includes("claude") ||
          f.brand.toLowerCase().includes("anthropic") ||
          f.name.toLowerCase().includes("claude")
        ) {
          return null;
        }

        const matchingVariants = f.variants.filter((v) => {
          if (v.quants.includes("cloud") || v.tag.includes(":cloud")) return false;
          if (bucket && !bucket.test(v.params)) return false;
          if (onlyRecommended) {
            const ram = hardwareSpec?.total_ram_gb || 16;
            // A model is recommended if its storage requirement doesn't exceed 85% of total system RAM.
            // With AirLLM enabled, heavy models still run locally (layer-by-layer
            // offloading), so they pass too.
            if (!airllmEnabled && v.storageGb > ram * 0.85) return false;
          }
          return true;
        });

        if (matchingVariants.length === 0) return null;

        if (
          activeCategory &&
          activeCategory.id !== "all" &&
          !activeCategory.matches.some((capability) =>
            familyMarketplaceCapabilities(f).has(capability),
          )
        ) {
          return null;
        }

        if (brand !== "all" && f.brand !== brand && editeur(f.brand) !== brand) return null;
        if (yearFilter !== "all" && f.releaseYear.toString() !== yearFilter) return null;
        if (onlyFinetunable && !f.finetunable) return null;
        if (riskFilter !== "all") {
          const risk = classifyModel(`${f.name} ${f.id}`, { uncensored: f.uncensored }).risk;
          if (riskFilter === "safe" && risk !== "safe") return null;
          if (riskFilter === "uncensored" && risk !== "uncensored") return null;
          if (riskFilter === "nsfw" && risk !== "nsfw") return null;
        }
        if (
          appareilFiltre &&
          !etiquettesDeCarte(enLigne, fournisseurs, cartesDeFamille(f.name, matchingVariants)).some(
            (e) => e.appareil === appareilFiltre,
          )
        ) {
          return null;
        }
        if (
          q &&
          !`${f.name} ${f.brand} ${f.description} ${f.descriptionEn ?? ""} ${f.releaseDate}`
            .toLowerCase()
            .includes(q)
        ) {
          return null;
        }

        return {
          ...f,
          variants: matchingVariants,
        };
      })
      .filter((f): f is ModelFamily => f !== null);
  }, [
    query,
    category,
    brand,
    size,
    yearFilter,
    onlyFinetunable,
    riskFilter,
    onlyRecommended,
    capabilityFamilies,
    visibleCategories,
    hardwareSpec,
    airllmEnabled,
    appareilFiltre,
    enLigne,
    fournisseurs,
  ]);

  const families = useMemo(() => {
    return [...filteredFamilies].sort((a, b) => {
      if (sortBy === "compat") {
        // Compatible-first: models that run on this PC float to the top,
        // then newest within the same compatibility tier. With AirLLM on,
        // heavy models convert to AirLLM execution and move up.
        const ra =
          COMPAT_RANK[familyBestCompat(a.variants, hardwareSpec, airllmEnabled, fits).level];
        const rb =
          COMPAT_RANK[familyBestCompat(b.variants, hardwareSpec, airllmEnabled, fits).level];
        if (ra !== rb) return ra - rb;
        return b.releaseDate.localeCompare(a.releaseDate);
      }
      if (sortBy === "pulls") {
        return (b.pulls || 0) - (a.pulls || 0);
      }
      if (sortBy === "newest") {
        return b.releaseDate.localeCompare(a.releaseDate);
      }
      return a.name.localeCompare(b.name);
    });
  }, [filteredFamilies, sortBy, hardwareSpec, airllmEnabled, fits]);

  /**
   * Le catalogue s'affiche par lots, et non d'un seul coup.
   *
   * Mesuré : 232 familles rendues ensemble, environ 6 700 nœuds — la fenêtre
   * se figeait plusieurs secondes à l'ouverture du marketplace, sans pouvoir
   * fermer le panneau ni annuler. Le rendu était le coût, pas le réseau : le
   * catalogue était déjà arrivé.
   *
   * Un lot suffit à remplir plus d'un écran. Le suivant arrive quand on
   * approche du bas, et la liste redevient courte dès qu'un filtre change —
   * sinon revenir à « tout » après avoir déroulé 200 cartes les rendrait
   * toutes en même temps, et l'on retrouverait le gel.
   */
  const LOT = 24;
  const [lots, setLots] = useState(1);
  const sentinelle = useRef<HTMLDivElement | null>(null);

  // La signature des filtres, et non leur contenu : deux objets égaux mais
  // distincts déclencheraient une remise à zéro à chaque rendu.
  const signatureFiltres = `${query}|${category}|${brand}|${size}|${yearFilter}|${sortBy}|${onlyFinetunable}|${riskFilter}|${onlyRecommended}|${appareilFiltre}`;
  const [filtresVus, setFiltresVus] = useState(signatureFiltres);
  if (filtresVus !== signatureFiltres) {
    // Ajusté pendant le rendu plutôt que dans un effet : React reprend
    // aussitôt, et la liste n'est jamais peinte longue avant de raccourcir.
    setFiltresVus(signatureFiltres);
    setLots(1);
  }

  const visibles = useMemo(() => families.slice(0, lots * LOT), [families, lots]);
  const resteACharger = visibles.length < families.length;

  /**
   * Le lot suivant, au défilement.
   *
   * Un écouteur de défilement plutôt qu'un `IntersectionObserver` : celui-ci
   * ne délivrait aucun rappel dans le navigateur intégré des essais — pas même
   * l'appel initial que la spécification garantit — et un mécanisme
   * invérifiable n'a rien à faire ici. Le calcul reste à un rectangle par
   * événement, en écoute passive.
   *
   * Le bouton de la bande fait la même chose sans dépendre du défilement : une
   * molette absente, un pavé tactile, un lecteur d'écran, et le catalogue
   * reste atteignable.
   */
  const plusDeLots = useCallback(() => {
    setLots((n) => n + 1);
  }, []);

  useEffect(() => {
    const cible = sentinelle.current;
    if (!cible || !resteACharger) return;
    // Le conteneur qui défile vraiment, et non un parent au hasard : la vue
    // du marketplace défile dans son propre cadre, pas dans la fenêtre.
    let scroller: HTMLElement | null = cible.parentElement;
    while (scroller) {
      const style = getComputedStyle(scroller);
      if (/(auto|scroll)/.test(style.overflowY) && scroller.scrollHeight > scroller.clientHeight) {
        break;
      }
      scroller = scroller.parentElement;
    }
    const source: HTMLElement | Window = scroller ?? window;

    const regarder = () => {
      const haut = cible.getBoundingClientRect().top;
      // Une longueur d'écran d'avance : le lot suivant est prêt avant qu'on
      // n'atteigne le bas, donc le défilement ne s'interrompt pas.
      if (haut < window.innerHeight + 600) plusDeLots();
    };
    source.addEventListener("scroll", regarder, { passive: true });
    // Un premier examen sans attendre : si la bande est déjà dans l'écran —
    // liste courte, fenêtre haute — le lot suivant part sans qu'on ait à
    // défiler.
    regarder();
    return () => source.removeEventListener("scroll", regarder);
    // L'écouteur survit aux lots suivants : il n'y a rien à réarmer, chaque
    // événement de défilement remesure. Une bande restée dans l'écran sans
    // qu'on défile est le cas du bouton.
  }, [resteACharger, plusDeLots]);

  // Estimation native de toute la liste visible, en un appel.
  //
  // Sans elle, la pastille de compatibilité ne connaîtrait que la taille du
  // fichier : elle ignorerait le cache d'attention, qui dépasse les poids sur
  // les contextes longs, et annoncerait « fluide GPU » pour un modèle qui
  // débordera au chargement. Le calcul est dédoublonné, et retardé le temps
  // que l'utilisateur finisse de taper.
  useEffect(() => {
    let active = true;
    const entries = new Map<string, LlmfitCatalogEntry>();
    for (const family of filteredFamilies) {
      for (const variant of family.variants) {
        const quants = variant.quants.length > 0 ? variant.quants : ["q4_K_M"];
        for (const quant of quants) {
          const storageGb = getQuantStorageGb(variant.storageGb, quant);
          const key = fitKey(variant.params, quant, storageGb, variant.attention);
          if (!entries.has(key)) {
            entries.set(key, {
              id: key,
              parameters_b: variant.params,
              quant,
              size_gb: storageGb,
              attention: variant.attention,
            });
          }
        }
      }
    }
    if (entries.size === 0) {
      // Conserver l'objet vide existant plutot que d'en poser un neuf : la
      // liste des familles depend de `fits`, donc un nouvel objet la
      // recalculait, ce qui relancait cet effet — une boucle de rendu sans fin
      // des que la liste etait vide, au chargement comme sur un filtre sans
      // resultat.
      setFits((prev) => (Object.keys(prev).length === 0 ? prev : {}));
      return;
    }
    const timer = setTimeout(() => {
      const keys = [...entries.keys()];
      core
        .llmfitCatalog([...entries.values()])
        .then((reports) => {
          if (!active) return;
          const next: Record<string, ModelFit> = {};
          keys.forEach((key, index) => {
            const report = reports[index];
            if (report) next[key] = report;
          });
          setFits((prev) => (sameFits(prev, next) ? prev : next));
        })
        // Sans estimation, les pastilles retombent sur la taille du fichier, qui
        // reste une réponse : approximative, mais pas fausse.
        .catch(echecJournalise("ModelBrowser : llmfitCatalog"));
    }, 250);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [filteredFamilies]);

  // La grille paraît une fois, déjà dans son ordre. Les estimations ne
  // dépendent que de la machine : dès qu'une première passe est là, celles
  // qui suivent ne font qu'ajouter, sans renverser le classement.
  useEffect(() => {
    if (catalogueReady) return;
    const estimations = families.length === 0 || Object.keys(fits).length > 0;
    if (registryResolved && hardwareResolved && extensionsResolved && estimations) {
      setCatalogueReady(true);
    }
  }, [
    catalogueReady,
    registryResolved,
    hardwareResolved,
    extensionsResolved,
    families.length,
    fits,
  ]);

  // Une source qui ne répond jamais ne doit pas laisser l'écran vide : passé
  // ce délai, on montre ce qu'on a.
  useEffect(() => {
    const timer = setTimeout(() => setCatalogueReady(true), 8000);
    return () => clearTimeout(timer);
  }, []);

  async function handleFetchLiveApiModels() {
    setIsFetchingLive(true);
    try {
      const q = query.trim() || "gguf";
      const gguf = await fetchHuggingFaceModels(q);
      setLiveApiModels(gguf);
    } catch (e) {
      echecVisible("Recherche sur HuggingFace")(e);
    } finally {
      setIsFetchingLive(false);
    }
  }

  function makeSelection(
    inspection: HfRepoInspection,
    candidate: HfModelCandidate,
  ): HfModelSelection {
    const supportFiles = Array.from(
      new Set([...inspection.support_files, ...candidate.support_files]),
    );
    return {
      repo: inspection.repo,
      files: candidate.files,
      support_files: supportFiles,
      label: candidate.label,
    };
  }

  /**
   * Installer un modèle.
   *
   * `preferredQuant` : la quantification déjà choisie sur la carte ou dans le
   * panneau de détail. La choisir, c'est avoir répondu à la question que pose
   * la fenêtre des variantes — la reposer n'a pas de sens. Sans elle, la
   * fenêtre complète s'ouvre, pour qui veut comparer.
   */
  function requestInstall(
    tag: string,
    familyName: string,
    heretic: boolean,
    downloads?: ModelDownloadSource[],
    preferredQuant?: string,
  ) {
    if (classifyModel(`${familyName} ${tag}`).risk !== "safe") {
      setPendingNsfwInstall({ tag, heretic, downloads, preferredQuant });
      setNsfwGateOpen(true);
      return;
    }
    void beginModelInstall(
      tag,
      familyName,
      heretic,
      false,
      undefined,
      downloads,
      false,
      preferredQuant,
    );
  }

  /** Deux écritures d'une même quantification : « Q4_K_M », « q4_k_m ». */
  function sameQuant(a: string | null | undefined, b: string): boolean {
    const norm = (q: string) => q.toLowerCase().replace(/[^a-z0-9]/g, "");
    return Boolean(a) && norm(a as string) === norm(b);
  }

  async function beginModelInstall(
    tag: string,
    familyName: string,
    heretic: boolean,
    consent: boolean,
    selection?: HfModelSelection,
    downloads?: ModelDownloadSource[],
    // « Installer le dépôt complet » est déjà une décision prise devant la
    // liste. Sans ce drapeau, l'appel repassait par l'inspection, qui rouvrait
    // la même fenêtre : le bouton ne pouvait rien installer.
    skipInspection = false,
    preferredQuant?: string,
  ) {
    const chosenSelection = selection;
    const repo = !chosenSelection && !skipInspection ? hfRepoSource(tag) : null;
    if (repo && preferredQuant) {
      // La variante voulue est cherchée dans le dépôt sans rien ouvrir. Si
      // elle y est, elle s'installe ; sinon — dépôt qui nomme ses fichiers
      // autrement, lecture impossible — la fenêtre s'ouvre et dit pourquoi.
      setResolvingTag(tag);
      try {
        const inspection = await core.inspectHuggingFaceRepo(repo, getHfToken());
        const voulue = inspection.candidates.find((c) => sameQuant(c.quantization, preferredQuant));
        if (voulue) {
          setRepoInspection(null);
          setRepoInstallContext(null);
          await handleInstallModel(
            repo,
            heretic,
            consent,
            makeSelection(inspection, voulue),
            downloads,
          );
          return;
        }
      } catch (e) {
        console.warn("[Marketplace] dépôt illisible, ouverture du choix des variantes :", e);
      } finally {
        setResolvingTag(null);
      }
    }
    if (repo) {
      setRepoInspecting(true);
      setRepoInspectionError(null);
      setRepoInspection({
        repo: repo.replace("https://huggingface.co/", ""),
        candidates: [],
        support_files: [],
        total_bytes: 0,
        warning: null,
        suggested_repo: null,
      });
      setRepoInstallContext({ source: repo, familyName, heretic, consent, downloads });
      try {
        const inspection = await core.inspectHuggingFaceRepo(repo, getHfToken());
        const sortedCandidates = [...inspection.candidates].sort((a, b) => {
          const adviceA = conseilQuantification(a.quantization, a.format);
          const adviceB = conseilQuantification(b.quantization, b.format);
          return adviceB.priority - adviceA.priority;
        });
        const bestCandidate =
          sortedCandidates.find(
            (c) => conseilQuantification(c.quantization, c.format).isRecommended,
          ) ?? sortedCandidates[0];

        // Le dépôt est présenté, toujours. La condition d'avant exigeait
        // *plusieurs* variantes : un dépôt qui n'en expose qu'une — ou aucune,
        // comme un paquet TTS multi-fichiers — refermait la fenêtre au bout
        // d'une demi-seconde et téléchargeait tout sans rien demander. Ce que
        // l'utilisateur choisit, il doit le voir avant que ça descende.
        setRepoInspection({ ...inspection, candidates: sortedCandidates });
        setRepoInstallContext({ source: repo, familyName, heretic, consent, downloads });
        setRepoCandidateId(bestCandidate?.id ?? "");
        return;
      } catch (e) {
        setRepoInspectionError(String(e).replace(/^Error:\s*/, ""));
        setRepoInspection({
          repo: repo.replace("https://huggingface.co/", ""),
          candidates: [],
          support_files: [],
          total_bytes: 0,
          warning: null,
          suggested_repo: null,
        });
        setRepoInstallContext({ source: repo, familyName, heretic, consent, downloads });
        return;
      } finally {
        setRepoInspecting(false);
      }
    }

    setRepoInspection(null);
    setRepoInstallContext(null);
    await handleInstallModel(tag, heretic, consent, chosenSelection, downloads);
  }

  async function handleInstallModel(
    tag: string,
    heretic?: boolean,
    consent = false,
    selection?: HfModelSelection,
    downloads?: ModelDownloadSource[],
  ) {
    // One global pull is allowed by the desktop shell; keep the progress key
    // equal to the repository/file tag so the card remains in sync after the
    // user chose a candidate in the modal.
    const progressKey = tag;
    setInstallProgress((prev) => ({ ...prev, [progressKey]: 0 }));
    try {
      await onInstall(
        tag,
        (pct) => {
          setInstallProgress((prev) => ({ ...prev, [progressKey]: pct }));
        },
        heretic,
        consent,
        selection,
        downloads,
      );
    } catch (e) {
      // onInstall (App.tsx) reports through son propre centre de tâches et
      // ne devrait donc jamais rejeter — mais s'il le fait un jour (une
      // future implémentation, un autre hôte), le clic ne doit pas
      // redevenir silencieux : c'est exactement ce bogue-ci qui laissait
      // « Installer » ne rien faire ni rien dire.
      console.error("Model install failed", e);
    } finally {
      setInstallProgress((prev) => {
        const copy = { ...prev };
        delete copy[progressKey];
        return copy;
      });
    }
  }

  function confirmNsfwInstall() {
    setNsfwGateOpen(false);
    if (pendingNsfwInstall) {
      const { tag, heretic, downloads, preferredQuant } = pendingNsfwInstall;
      setPendingNsfwInstall(null);
      void beginModelInstall(tag, tag, heretic, true, undefined, downloads, false, preferredQuant);
    }
  }

  function confirmRepoCandidate() {
    if (!repoInspection || !repoInstallContext) return;
    const candidate = repoInspection.candidates.find((item) => item.id === repoCandidateId);
    if (!candidate) return;
    const { source, familyName, heretic, consent, downloads } = repoInstallContext;
    void beginModelInstall(
      source,
      familyName,
      heretic,
      consent,
      makeSelection(repoInspection, candidate),
      downloads,
    );
  }

  function inspectSuggestedRepo() {
    if (!repoInspection?.suggested_repo || !repoInstallContext) return;
    const { familyName, heretic, consent, downloads } = repoInstallContext;
    const source = `https://huggingface.co/${repoInspection.suggested_repo}`;
    setRepoInspection(null);
    setRepoInstallContext(null);
    void beginModelInstall(source, familyName, heretic, consent, undefined, downloads);
  }

  async function handleCancelInstall(tag: string) {
    try {
      await onCancelInstall?.();
    } finally {
      setInstallProgress((prev) => {
        const copy = { ...prev };
        delete copy[tag];
        return copy;
      });
    }
  }

  async function handleDeleteModel(tag: string) {
    if (
      !(await confirmer(
        `Voulez-vous vraiment supprimer le modèle local "${tag}" pour libérer de l'espace disque ?`,
      ))
    ) {
      return;
    }
    setDeletingTag(tag);
    // La ligne se disloque d'abord, elle ne quitte la liste qu'ensuite : sans
    // ce délai la grille saute avant qu'on ait vu ce qui partait.
    await new Promise((resolve) => setTimeout(resolve, SHATTER_MS));
    try {
      await onDelete?.(tag);
    } finally {
      setDeletingTag(null);
    }
  }

  /** Make sure the AirLLM Python runtime is installed (venv + package). */
  async function ensureAirllmRuntime(onLine: (l: string) => void) {
    const st = await core.airllmStatus();
    if (!st.python) {
      throw new Error("Python introuvable — installez Python 3.10+ (Paramètres → Système).");
    }
    if (!st.airllmInstalled || !st.torch) {
      onLine("Installation du moteur AirLLM (pip install airllm)…");
      await core.airllmSetup(onLine);
    }
  }

  /** Install (if needed) then launch an AirLLM model. */
  async function handleAirllmInstall(f: ModelFamily) {
    const entry = getAirllmEntry(f);
    if (!entry) {
      setAirllmModalOpen(true);
      return;
    }
    const repo = entry.repo;
    setAirllmError(null);
    setAirllmLog([]);
    setAirllmBusy((prev) => ({ ...prev, [repo]: true }));
    const onLine = (l: string) => setAirllmLog((prev) => [...prev.slice(-40), l]);
    try {
      await ensureAirllmRuntime(onLine);
      const installed = await core.airllmInstalled();
      if (!installed.some((m) => m.repo === repo)) {
        onLine(`Téléchargement des poids ${repo} (~${entry.sizeGb} Go fp16)…`);
        await core.airllmInstall(repo, onLine);
      }
      const after = await core.airllmInstalled();
      setAirllmInstalled(new Set(after.map((m) => m.repo)));
      setAirllmLog((prev) => [...prev, `${repo} prêt — démarrage du moteur AirLLM…`]);
      await onLaunchAirllm(repo);
    } catch (e) {
      setAirllmError(String(e).replace(/^Error:\s*/, ""));
    } finally {
      setAirllmBusy((prev) => ({ ...prev, [repo]: false }));
    }
  }

  // La famille ouverte dans le tiroir de droite. La maquette ouvre le détail
  // là plutôt que de déplier la carte : une carte dépliée pousse toute la
  // grille, et on perd de vue ce qu'on comparait.
  const [drawerFamily, setDrawerFamily] = useState<string | null>(null);

  function fermerDepot() {
    setRepoInspection(null);
    setRepoInstallContext(null);
  }

  function installerDepotEntier() {
    if (!repoInstallContext) return;
    const { source, familyName, heretic, consent, downloads } = repoInstallContext;
    fermerDepot();
    void beginModelInstall(source, familyName, heretic, consent, undefined, downloads, true);
  }

  function telechargerLien(source: string) {
    const repo = hfRepoSource(source);
    if (repo) void beginModelInstall(repo, source, false, false);
    else requestInstall(source, source, false);
  }

  async function rafraichirCatalogue() {
    clearRegistryCache();
    setIsLoadingRegistry(true);
    try {
      const res = await fetchFullRegistry();
      setRegistryModels(res.families);
      setLastUpdated(res.lastFetched ?? Date.now());
    } catch (e) {
      echecVisible("Actualisation du catalogue")(e);
    } finally {
      setIsLoadingRegistry(false);
    }
  }

  const parNiveau = families.reduce<Record<CompatLevel, number>>(
    (n, f) => {
      n[familyBestCompat(f.variants, hardwareSpec, airllmEnabled, fits).level]++;
      return n;
    },
    { cloud: 0, gpu: 0, offload: 0, airllm: 0, heavy: 0, unknown: 0 },
  );

  function ligneFamille(f: ModelFamily) {
    const params = f.variants.map((v) => v.params);
    const [min, max] = [Math.min(...params), Math.max(...params)];
    const risque = classifyModel(`${f.name} ${f.id}`, { uncensored: f.uncensored });
    return (
      <LigneFamille
        key={f.id}
        nom={f.name}
        description={familyDescription(f, lang)}
        compat={familyBestCompat(f.variants, hardwareSpec, airllmEnabled, fits)}
        onOuvrir={() => setDrawerFamily(f.id)}
        faits={
          <>
            <span data-no-translate title={f.brand}>
              {editeur(f.brand)}
            </span>
            <span>{min === max ? `${min}B` : `${min}B à ${max}B`}</span>
            {capBadges(f, morphCategories, lang).map((label) => (
              <span key={label}>{label}</span>
            ))}
            {etiquettesDeCarte(enLigne, fournisseurs, cartesDeFamille(f.name, f.variants)).map(
              (e) => (
                <BadgeEnLigne key={e.label} etiquette={e} />
              ),
            )}
            {risque.risk !== "safe" && (
              <span title={nsfwReason(`${f.name} ${f.id}`) ?? risque.label}>{risque.label}</span>
            )}
            <SpeedBadge metric={findMetric(metrics, f.id)} />
          </>
        }
      />
    );
  }

  async function lancerAirllm(repo: string) {
    setAirllmError(null);
    setAirllmLog([]);
    try {
      await onLaunchAirllm(repo);
    } catch (e) {
      setAirllmError(String(e));
    }
  }

  /** L'action d'une taille trop lourde pour ce PC, quand AirLLM est allumé. */
  function actionAirllm(f: ModelFamily) {
    const entree = getAirllmEntry(f);
    if (!entree) return { label: "Info AirLLM", onClick: () => setAirllmModalOpen(true) };
    if (airllmInstalled.has(entree.repo)) {
      return { label: "Lancer avec AirLLM", onClick: () => void lancerAirllm(entree.repo) };
    }
    const occupe = airllmBusy[entree.repo] === true;
    return {
      label: occupe ? "Installation…" : `Installer avec AirLLM (${entree.sizeGb} Go)`,
      titre: entree.repo,
      disabled: occupe,
      onClick: () => void handleAirllmInstall(f),
    };
  }

  function ligneVariante(f: ModelFamily, v: ModelVariant) {
    const quant = selectedQuants[v.tag] || v.quants[0] || "q4_K_M";
    const tag = getQuantTag(v.tag, quant);
    const stockage = getQuantStorageGb(v.storageGb, quant);
    const surDisque =
      installedEntry(tag, installedSet, quant) ?? installedEntry(v.tag, installedSet, quant);
    const installe =
      isVariantInstalled(tag, installedSet, quant) ||
      isVariantInstalled(v.tag, installedSet, quant);
    const progression = installProgress[tag] ?? installProgress[v.tag];
    const part = deletingTag !== null && [tag, v.tag, surDisque].includes(deletingTag);
    const compat = variantCompat(
      stockage,
      hardwareSpec,
      airllmEnabled,
      fits[fitKey(v.params, quant, stockage, v.attention)],
    );
    const airllm = compat.level === "airllm";
    const debit = airllm ? estimateAirllmTokPerSec(stockage, hardwareSpec, v.size) : null;
    const installer = (precision?: string) =>
      requestInstall(tag, f.name, Boolean(f.uncensored), v.downloads, precision);
    const action = installe
      ? { label: "Utiliser", onClick: () => onSelectModelForChat?.(tag) }
      : progression !== undefined
        ? { label: t(`Annuler (${progression}%)`), onClick: () => void handleCancelInstall(tag) }
        : airllm
          ? actionAirllm(f)
          : {
              label: resolvingTag === tag ? "Préparation…" : "Installer",
              disabled: resolvingTag !== null,
              onClick: () => installer(quant),
            };
    const menu: ActionMenu[] = installe
      ? [
          {
            icon: "trash",
            label: "Supprimer",
            danger: true,
            disabled: part,
            onClick: () => void handleDeleteModel(surDisque ?? tag),
          },
        ]
      : progression === undefined && hfRepoSource(tag)
        ? [
            {
              icon: "models",
              label: "Voir toutes les versions",
              disabled: resolvingTag !== null,
              onClick: () => installer(),
            },
          ]
        : [];
    return (
      <LigneVariante
        key={v.tag}
        taille={v.size}
        stockageGo={stockage}
        compat={compat}
        vitesse={debit === null ? null : `~${fmtTokPerSec(debit)}`}
        installe={installe}
        progression={progression}
        precisions={v.quants}
        precision={quant}
        onPrecision={(q) => setSelectedQuants((prev) => ({ ...prev, [v.tag]: q }))}
        action={action}
        menu={menu}
        depart={part ? <Shards /> : undefined}
      />
    );
  }

  const famille = drawerFamily ? families.find((f) => f.id === drawerFamily) : undefined;
  // Près du bouton qui l'a lancée : l'installation prend des minutes, et sa
  // panne se lisait sous un repli fermé, derrière la fiche.
  const suiviAirllm = airllmError ? (
    <div className="locaryn-vp-error" role="alert">
      {airllmError}
    </div>
  ) : (
    airllmLog.length > 0 && <pre className="lo-bloc">{airllmLog.slice(-6).join("\n")}</pre>
  );

  return (
    <div className="locaryn-models">
      <MlxConseil />
      <div className="lo-barre">
        <ChampRecherche valeur={query} libelle="Chercher un modèle" onChange={setQuery} />
        <select
          className="locaryn-select"
          value={size}
          onChange={(e) => setSize(e.target.value)}
          aria-label="Filtrer par taille"
        >
          <option value="all">Toutes les tailles</option>
          {SIZE_BUCKETS.map((b) => (
            <option key={b.id} value={b.id}>
              {b.label}
            </option>
          ))}
        </select>
        <select
          className="locaryn-select"
          value={brand}
          onChange={(e) => setBrand(e.target.value)}
          aria-label="Filtrer par marque"
        >
          <option value="all">Toutes les marques</option>
          <optgroup label="Les plus fournies">
            {topBrands.map((b) => (
              <option key={b} value={b}>
                {b}
              </option>
            ))}
          </optgroup>
          <optgroup label="Toutes">
            {allBrands
              .filter((b) => !topBrands.includes(b))
              .map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
          </optgroup>
        </select>
        {/* Un appareil déclaré par un moteur de la machine : son filtre est là
            dès que le moteur est installé. */}
        {appareils.length > 0 && (
          <select
            className="locaryn-select"
            value={appareilFiltre ?? ""}
            onChange={(e) => setAppareilFiltre(e.target.value || null)}
            aria-label="Filtrer par appareil"
          >
            <option value="">Tous les appareils</option>
            {appareils.map((a) => (
              <option key={a} value={a}>
                {`Compatible ${a.toUpperCase()}`}
              </option>
            ))}
          </select>
        )}
        <button
          type="button"
          className="locaryn-btn-primary"
          onClick={() => setCustomDownloadModalOpen(true)}
        >
          Ajouter par lien
        </button>
      </div>
      {appareilFiltre && enLigne.length === 0 && (
        <p className="lo-note">
          Le moteur ne publie encore aucun modèle pour cet appareil : seuls ceux qu'il accélère en
          partie s'affichent. « Vérifier », dans ses réglages, dit pourquoi.
        </p>
      )}

      <RepliReglages titre="Plus de filtres" aide="Usage, contenus, année, ordre et outils.">
        <LigneReglage nom="Usage">
          <select
            className="locaryn-select"
            aria-label="Usage"
            value={category}
            onChange={(e) =>
              setCategory(visibleCategories.find((x) => x.id === e.target.value)?.id ?? "all")
            }
          >
            {visibleCategories.map((x) => (
              <option key={x.id} value={x.id}>
                {categoryLabelText(x, lang)}
              </option>
            ))}
          </select>
        </LigneReglage>
        <LigneReglage nom="Contenus">
          <ChoixReglage
            label="Contenus"
            valeur={riskFilter}
            options={CONTENUS}
            onChange={setRiskFilter}
          />
        </LigneReglage>
        <LigneReglage nom="Année de sortie">
          <select
            className="locaryn-select"
            value={yearFilter}
            onChange={(e) => setYearFilter(e.target.value)}
            aria-label="Filtrer par année de sortie"
          >
            <option value="all">Toutes les années</option>
            {years.map((y) => (
              <option key={y} value={y.toString()}>
                {y}
              </option>
            ))}
          </select>
        </LigneReglage>
        <LigneReglage nom="Ordre">
          <select
            className="locaryn-select"
            value={sortBy}
            onChange={(e) => setSortBy(ORDRES.find((o) => o.id === e.target.value)?.id ?? "compat")}
            aria-label="Trier les modèles"
          >
            {ORDRES.map((o) => (
              <option key={o.id} value={o.id}>
                {o.label}
              </option>
            ))}
          </select>
        </LigneReglage>
        <LigneBascule
          nom="Seulement ce que mon PC fait tourner"
          actif={onlyRecommended}
          onChange={setOnlyRecommended}
        >
          <button
            type="button"
            className="locaryn-btn-ghost"
            onClick={() => setHardwareModalOpen(true)}
          >
            Analyser mon PC
          </button>
        </LigneBascule>
        <LigneBascule
          nom="Seulement les modèles réentraînables"
          aide="Ceux qui acceptent un adaptateur LoRA."
          actif={onlyFinetunable}
          onChange={setOnlyFinetunable}
        />
        <LigneBascule
          nom="AirLLM"
          aide="Fait tourner les modèles trop lourds, couche par couche. C'est lent."
          actif={airllmEnabled}
          onChange={setAirllmEnabled}
        />
        <LigneReglage
          nom="Catalogue"
          aide={
            lastUpdated
              ? `Relu toutes les heures, la dernière fois à ${new Date(lastUpdated).toLocaleTimeString()}.`
              : "Relu toutes les heures."
          }
        >
          <button
            type="button"
            className="locaryn-btn-ghost"
            disabled={isFetchingLive}
            onClick={() => void handleFetchLiveApiModels()}
          >
            {isFetchingLive ? "Recherche…" : "Chercher sur HuggingFace"}
          </button>
          <button
            type="button"
            className="locaryn-btn-ghost"
            disabled={isLoadingRegistry}
            onClick={() => void rafraichirCatalogue()}
          >
            {isLoadingRegistry ? "Chargement…" : "Actualiser"}
          </button>
        </LigneReglage>
        <LigneLien
          nom="Retirer les refus d'un modèle"
          aide="Le studio d'oblitération modifie une copie du modèle."
          onClick={onOpenTraining}
        />
      </RepliReglages>

      {!famille && suiviAirllm}
      <PasserellesBloquees providers={fournisseurs} />

      {/* Le catalogue arrive du réseau. Tant qu'il n'est pas là, on le dit : une
          liste partielle passait pour un catalogue erroné. */}
      {!catalogueReady ? (
        <p className="lo-vide" role="status" aria-live="polite">
          Préparation du catalogue. Vos modèles installés restent utilisables pendant ce temps.
        </p>
      ) : (
        <p className="lo-faits lo-note">
          <span>{`${families.length} modèles`}</span>
          {hardwareSpec ? (
            <>
              <span>{`${parNiveau.gpu} rapides sur ce PC`}</span>
              <span>{`${parNiveau.offload} plus lents`}</span>
              {airllmEnabled && <span>{`${parNiveau.airllm} avec AirLLM`}</span>}
              {parNiveau.heavy > 0 && <span>{`${parNiveau.heavy} trop lourds`}</span>}
            </>
          ) : (
            <span>Analyse de ce PC en cours</span>
          )}
        </p>
      )}
      {catalogueReady && families.length === 0 && (
        <p className="lo-vide">Aucun modèle ne correspond à vos filtres.</p>
      )}
      {catalogueReady && visibles.map(ligneFamille)}

      {/* Le repère qui déclenche le lot suivant, et qui dit où l'on en est :
          une liste coupée à 24 lignes passerait pour un catalogue tronqué. */}
      {resteACharger && (
        <div ref={sentinelle} className="lo-regle-tete lo-note">
          <span>{`${visibles.length} modèles affichés sur ${families.length}`}</span>
          <button type="button" className="locaryn-btn-ghost" onClick={plusDeLots}>
            Afficher les suivants
          </button>
        </div>
      )}

      {airllmModalOpen && <InfoAirllm onFermer={() => setAirllmModalOpen(false)} />}

      {/* Hardware Benchmark Modal */}
      <HardwareBenchmarkModal
        isOpen={hardwareModalOpen}
        onClose={() => setHardwareModalOpen(false)}
        onApplyFilter={(onlyRec, hw) => {
          setOnlyRecommended(onlyRec);
          if (hw) setHardwareSpec(hw);
        }}
      />

      {/* NSFW / unfiltered model consent gate */}
      <ResponsibilityGate
        open={nsfwGateOpen}
        what="l'installation d'un modèle classé NSFW / sans garde-fous"
        onAccept={confirmNsfwInstall}
        onCancel={() => {
          setNsfwGateOpen(false);
          setPendingNsfwInstall(null);
        }}
      />

      {repoInspection && repoInstallContext && (
        <ChoixVariante
          depot={repoInspection}
          lecture={repoInspecting}
          erreur={repoInspectionError}
          choisie={repoCandidateId}
          onChoisir={setRepoCandidateId}
          onInstaller={confirmRepoCandidate}
          onOuvrirConversion={inspectSuggestedRepo}
          onInstallerTout={installerDepotEntier}
          onFermer={fermerDepot}
        />
      )}
      {customDownloadModalOpen && (
        <AjoutParLien
          onTelecharger={telechargerLien}
          onFermer={() => setCustomDownloadModalOpen(false)}
        />
      )}

      {famille && (
        <Tiroir nom={famille.name} sousTitre={famille.brand} onFermer={() => setDrawerFamily(null)}>
          <p className="locaryn-drawer-desc">{familyDescription(famille, lang)}</p>
          <section>
            <h3 className="lo-groupe-titre">Tailles</h3>
            {famille.variants.map((v) => ligneVariante(famille, v))}
            {suiviAirllm}
          </section>
          <FicheFamille famille={famille} />
        </Tiroir>
      )}
    </div>
  );
}

/** Ce qu'on vérifie une fois, au bas de la fiche. */
function FicheFamille({ famille: f }: { famille: ModelFamily }) {
  const faits: [string, string | null | undefined][] = [
    ["Contexte", f.contextWindow],
    ["Licence", f.license],
    ["Sortie", f.releaseDate],
    ["Source", f.source === "huggingface" ? "HuggingFace" : null],
    ["Réentraînable", f.finetunable ? "LoRA" : null],
  ];
  return (
    <div>
      {faits.map(
        ([nom, valeur]) =>
          valeur && (
            <LigneReglage key={nom} nom={nom} compacte>
              <span className="lo-regle-aide" data-no-translate>
                {valeur}
              </span>
            </LigneReglage>
          ),
      )}
    </div>
  );
}
