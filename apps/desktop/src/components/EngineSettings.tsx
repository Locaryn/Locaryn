import { useCallback, useEffect, useState } from "react";
import {
  type InferenceConfig,
  type InferenceEngineInfo,
  type InstalledExtension,
  type LlamaRuntimeStatus,
  type LoraAdapter,
  type RuntimeCapabilities,
  core,
} from "../lib/core";
import { echecJournalise } from "../lib/messages";
import { isNsfwLora } from "../lib/modelSafety";
import { getSlotContributions } from "./extensions/SlotRegistry";
import { MenuActions } from "./reglages/MenuActions";
import {
  EtatPoint,
  GroupeReglages,
  LigneReglage,
  Precision,
  RepliReglages,
} from "./reglages/Reglage";

interface EngineSpec {
  id: string;
  name: string;
  category: string;
  requiredCapability?: string[];
}

/** Les moteurs qui calculent autre chose que du texte, selon les capacités
 *  que les extensions actives apportent. */
const MOTEURS_MEDIAS: EngineSpec[] = [
  {
    id: "stable-diffusion",
    name: "stable-diffusion.cpp",
    category: "Génération et retouche d'images",
    requiredCapability: ["image-gen", "image-editor"],
  },
  {
    id: "tts-engine",
    name: "Kokoro, Piper",
    category: "Voix",
    requiredCapability: ["voice-tts", "voice-cloning"],
  },
  {
    id: "music-engine",
    name: "MusicGen",
    category: "Musique",
    requiredCapability: ["music-gen"],
  },
  {
    id: "video-engine",
    name: "Wan2.1, LTX-Video",
    category: "Vidéo",
    requiredCapability: ["video-gen"],
  },
  {
    id: "3d-engine",
    name: "TripoSR, Shap-E",
    category: "Modèles 3D",
    requiredCapability: ["3d-gen"],
  },
  {
    id: "airllm-engine",
    name: "AirLLM",
    category: "Très grands modèles sur petite carte",
    requiredCapability: ["airllm"],
  },
  {
    id: "training-engine",
    name: "Unsloth, PEFT",
    category: "Entraînement",
    requiredCapability: ["model-training"],
  },
];

const CAPS: { key: keyof RuntimeCapabilities; label: string; hint: string }[] = [
  { key: "chat", label: "Chat / outils", hint: "Génération de texte + appels d'outils (agent)" },
  { key: "vision", label: "Vision (images)", hint: "Lecture d'images via projecteur mmproj" },
  { key: "embeddings", label: "Embeddings / RAG", hint: "Vecteurs pour la recherche augmentée" },
  {
    key: "image_gen",
    label: "Génération d'images",
    hint: "Diffusion locale (stable-diffusion.cpp)",
  },
  {
    key: "finetune",
    label: "LoRA (adaptateurs)",
    hint: "Applique/permute des LoRA .gguf — l'entraînement se fait en Python",
  },
  {
    key: "distributed",
    label: "Inférence distribuée",
    hint: "Répartit les couches sur plusieurs machines (RPC)",
  },
  {
    key: "speculative_decoding",
    label: "Décodage spéculatif",
    hint: "Modèle draft pour accélérer la génération",
  },
  {
    key: "kv_quant",
    label: "Compression KV",
    hint: "Cache 4/8-bit pour contexte long à VRAM égale",
  },
];

/**
 * Les moteurs qui calculent les jetons : le runtime integre et ceux qu'une
 * extension apporte, dans une seule liste.
 *
 * Un moteur d'extension arrive avec ce que son manifeste declare — son nom, les
 * formats de poids qu'il sert, ce qu'il exige de la machine. Rien ici n'est
 * ecrit pour un moteur en particulier : la liste vient du socle.
 */
function useMoteurs() {
  const [engines, setEngines] = useState<InferenceEngineInfo[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);

  const recharger = useCallback(async () => {
    try {
      setEngines(await core.listInferenceEngines());
    } catch (e) {
      setErreur(messageDe(e));
      setEngines((avant) => avant ?? []);
    }
  }, []);
  useEffect(() => {
    void recharger();
  }, [recharger]);

  async function agir(engine: string, action: (engine: string) => Promise<unknown>) {
    setBusy(engine);
    setErreur(null);
    try {
      await action(engine);
      await recharger();
    } catch (e) {
      setErreur(messageDe(e));
    } finally {
      setBusy(null);
    }
  }
  return {
    engines,
    busy,
    erreur,
    demarrer: (engine: string) => agir(engine, (id) => core.startInferenceEngine(id)),
    arreter: (engine: string) => agir(engine, (id) => core.stopInferenceEngine(id)),
  };
}

function messageDe(e: unknown): string {
  return String(e).replace(/^Error:\s*/, "");
}

function ChatEngines() {
  const { engines, busy, erreur, demarrer, arreter } = useMoteurs();
  const [journal, setJournal] = useState<{ engine: string; texte: string } | null>(null);

  async function voirJournal(engine: string) {
    if (journal?.engine === engine) {
      setJournal(null);
      return;
    }
    try {
      setJournal({ engine, texte: await core.inferenceEngineLog(engine, 120) });
    } catch (e) {
      setJournal({ engine, texte: messageDe(e) });
    }
  }

  // Un moteur qu'aucune extension n'apporte et qui ne repond pas n'est pas un
  // moteur installe : les lister tous ferait passer pour absents quatre
  // runtimes que l'utilisateur n'a jamais demandes.
  const visibles = (engines ?? []).filter(
    (e) => e.extension !== null || e.healthy || e.active || e.engine === "llama_cpp",
  );
  return (
    <>
      {erreur && <div className="locaryn-vp-error">{erreur}</div>}
      {visibles.map((e) => (
        <div key={e.engine}>
          <LigneReglage nom={<span data-no-translate>{e.label}</span>} aide={descriptionDe(e)}>
            <EtatPoint ton={e.active ? "actif" : "repos"}>
              {e.active ? "Actif" : e.healthy ? "En marche" : "Arrêté"}
            </EtatPoint>
            <button
              type="button"
              className="locaryn-btn-ghost"
              disabled={busy === e.engine || e.unmetRequirement !== null}
              onClick={() => void demarrer(e.engine)}
            >
              {e.active ? "Redémarrer" : "Utiliser"}
            </button>
            <MenuActions
              label={`Autres actions pour ${e.label}`}
              actions={[
                ...(e.owned
                  ? [
                      {
                        icon: "x-circle" as const,
                        label: "Arrêter",
                        disabled: busy === e.engine,
                        onClick: () => void arreter(e.engine),
                      },
                    ]
                  : []),
                ...(e.logPath
                  ? [
                      {
                        icon: "file-text" as const,
                        label: "Voir le journal",
                        onClick: () => void voirJournal(e.engine),
                      },
                    ]
                  : []),
              ]}
            />
          </LigneReglage>
          {journal?.engine === e.engine && (
            <pre className="lo-bloc" data-select-scope data-no-translate>
              {journal.texte || "—"}
            </pre>
          )}
        </div>
      ))}
    </>
  );
}

/** D'où vient le moteur, ce qu'il sert, et ce qui lui manque s'il ne part pas. */
function descriptionDe(e: InferenceEngineInfo): string {
  if (e.unmetRequirement) return e.unmetRequirement;
  const origine = e.extension
    ? [`${e.extension}${e.extensionVersion ? ` ${e.extensionVersion}` : ""}`]
    : [];
  return [...origine, ...e.formats, ...(e.model ? [e.model] : [])].join(" · ");
}

/** Le moteur intégré : sa version, son installation et sa mise à niveau. */
function MoteurIntegre({
  runtime,
  onInstalle,
}: { runtime: LlamaRuntimeStatus | null; onInstalle: (r: LlamaRuntimeStatus) => void }) {
  const [avance, setAvance] = useState<{ pct: number; etape: string } | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);

  async function installer() {
    setErreur(null);
    setAvance({ pct: 0, etape: "Préparation…" });
    try {
      onInstalle(
        await core.setupLlamaRuntime("vulkan", (pct, etape) =>
          setAvance((avant) => ({ pct, etape: etape || (avant?.etape ?? "") })),
        ),
      );
    } catch (e) {
      setErreur(messageDe(e));
    } finally {
      setAvance(null);
    }
  }

  return (
    <>
      <LigneReglage
        nom="Moteur de conversation"
        aide={avance ? avance.etape : etatDuRuntime(runtime)}
      >
        {avance ? (
          <div className="lo-jauge">
            <i style={{ width: `${avance.pct}%` }} />
          </div>
        ) : (
          runtime &&
          !runtime.up_to_date && (
            <button type="button" className="locaryn-btn-primary" onClick={() => void installer()}>
              {runtime.installed ? "Mettre à niveau" : "Installer"}
            </button>
          )
        )}
      </LigneReglage>
      {erreur && <div className="locaryn-vp-error">{erreur}</div>}
    </>
  );
}

function etatDuRuntime(r: LlamaRuntimeStatus | null): string {
  if (!r) return "…";
  if (r.up_to_date) return `llama.cpp ${r.version}, à jour. Locaryn s'en occupe seul.`;
  if (r.installed) return `llama.cpp ${r.version ?? "?"}. La version ${r.pinned} est disponible.`;
  return "Pas encore installé. Il faut l'installer pour discuter avec un modèle local.";
}

function Capacites({ caps }: { caps: RuntimeCapabilities | null }) {
  return (
    <RepliReglages titre="Capacités" aide="Ce que le moteur sait faire avec vos modèles.">
      {CAPS.map((c) => (
        <LigneReglage key={c.key} nom={c.label} aide={c.hint} compacte>
          <EtatPoint ton={caps?.[c.key] ? "actif" : "repos"}>
            {caps?.[c.key] ? "Disponible" : "Absent"}
          </EtatPoint>
        </LigneReglage>
      ))}
      {caps && caps.unavailable.length > 0 && (
        <div className="lo-regle-aide">
          <span>Hors de sa portée</span>
          <ul>
            {caps.unavailable.map((format) => (
              <li key={format}>{format}</li>
            ))}
          </ul>
        </div>
      )}
    </RepliReglages>
  );
}

/**
 * Le moteur local : lequel calcule les réponses, sa version, ce qu'il sait
 * faire et les adaptateurs qu'il charge.
 */
export function EngineSettings({ activeCapabilities = [] }: { activeCapabilities?: string[] }) {
  const [runtime, setRuntime] = useState<LlamaRuntimeStatus | null>(null);
  const [caps, setCaps] = useState<RuntimeCapabilities | null>(null);
  const [extensions, setExtensions] = useState<InstalledExtension[]>([]);

  useEffect(() => {
    let annule = false;
    core
      .llamaRuntimeStatus()
      .then((r) => !annule && setRuntime(r))
      .catch(echecJournalise("EngineSettings : llamaRuntimeStatus"));
    core
      .listExtensions()
      .then((l) => !annule && setExtensions(l))
      .catch(echecJournalise("EngineSettings : listExtensions"));
    return () => {
      annule = true;
    };
  }, []);

  // Relues après une installation : le moteur neuf en sait peut-être plus.
  const versionDuMoteur = runtime?.version;
  // biome-ignore lint/correctness/useExhaustiveDependencies: la version sert de déclencheur.
  useEffect(() => {
    core
      .runtimeCapabilities()
      .then(setCaps)
      .catch(echecJournalise("EngineSettings : runtimeCapabilities"));
  }, [versionDuMoteur]);

  const autres = [
    ...MOTEURS_MEDIAS.filter((e) =>
      e.requiredCapability?.some((c) => activeCapabilities.includes(c)),
    ),
    ...getSlotContributions(extensions, "engines.runtimes").map((s) => ({
      id: s.id,
      name: s.label || s.id,
      category: s.category || s.hint || s.extensionName,
    })),
  ];

  return (
    <>
      <MoteurIntegre runtime={runtime} onInstalle={setRuntime} />
      <ChatEngines />
      {autres.map((e) => (
        <LigneReglage key={e.id} nom={<span data-no-translate>{e.name}</span>} aide={e.category}>
          <EtatPoint ton="actif">Prêt</EtatPoint>
        </LigneReglage>
      ))}
      <Capacites caps={caps} />
      <Adaptateurs />
    </>
  );
}

/** Les adaptateurs chargés avec le modèle, et leur intensité en direct. */
function useAdaptateurs() {
  const [cfg, setCfg] = useState<InferenceConfig | null>(null);
  const [enDirect, setEnDirect] = useState<LoraAdapter[]>([]);
  const [erreur, setErreur] = useState<string | null>(null);

  useEffect(() => {
    let annule = false;
    core
      .getInferenceConfig()
      .then((c) => !annule && setCfg(c))
      .catch(echecJournalise("EngineSettings : getInferenceConfig"));
    core
      .listLoraAdapters()
      .then((l) => !annule && setEnDirect(l))
      // Serveur arrêté : aucune intensité à régler, la liste suffit.
      .catch(echecJournalise("EngineSettings : listLoraAdapters"));
    return () => {
      annule = true;
    };
  }, []);

  async function enregistrer(lora_adapters: string[], accord?: boolean) {
    if (!cfg) return;
    const suivant = { ...cfg, lora_adapters };
    setCfg(suivant);
    setErreur(null);
    try {
      // Le reste a pu être réglé ailleurs depuis l'ouverture de cet écran.
      await core.setInferenceConfig(
        { ...(await core.getInferenceConfig()), lora_adapters },
        accord,
      );
    } catch (e) {
      setCfg(cfg);
      setErreur(messageDe(e));
    }
  }

  async function regler(id: number, scale: number) {
    setEnDirect((avant) => avant.map((a) => (a.id === id ? { ...a, scale } : a)));
    try {
      await core.setLoraAdapters([{ id, scale }]);
    } catch (e) {
      setErreur(messageDe(e));
    }
  }
  return {
    chemins: cfg?.lora_adapters ?? [],
    pret: cfg !== null,
    enDirect,
    erreur,
    enregistrer,
    regler,
  };
}

function Adaptateurs() {
  const { chemins, pret, enDirect, erreur, enregistrer, regler } = useAdaptateurs();
  return (
    <GroupeReglages
      titre="Adaptateurs LoRA"
      aide="De petits fichiers qui orientent le modèle. Ajout et retrait au prochain chargement."
    >
      {chemins.map((p) => (
        <LigneReglage key={p} nom={<span data-no-translate>{p}</span>} compacte>
          <button
            type="button"
            className="locaryn-btn-ghost"
            onClick={() =>
              void enregistrer(
                chemins.filter((x) => x !== p),
                chemins.some((x) => x !== p && isNsfwLora(x)) || undefined,
              )
            }
          >
            Retirer
          </button>
        </LigneReglage>
      ))}
      {enDirect.map((a) => (
        <LigneReglage
          key={a.id}
          nom={<span data-no-translate>{a.path || `#${a.id}`}</span>}
          aide="Intensité, sans redémarrer."
        >
          <input
            type="range"
            className="lo-curseur"
            aria-label="Intensité"
            min={0}
            max={1}
            step={0.05}
            value={a.scale}
            onChange={(e) => void regler(a.id, Number.parseFloat(e.target.value))}
          />
          <span className="lo-valeur lo-valeur-curseur">{a.scale.toFixed(2)}</span>
        </LigneReglage>
      ))}
      <AjoutAdaptateur
        pret={pret}
        onAjouter={(p, accord) => {
          if (!chemins.includes(p)) void enregistrer([...chemins, p], accord);
        }}
      />
      {erreur && <div className="locaryn-vp-error">{erreur}</div>}
      <Precision>
        L'entraînement se fait en Python (Unsloth, PEFT), puis <code>convert_lora_to_gguf.py</code>{" "}
        produit le fichier à charger ici.
      </Precision>
    </GroupeReglages>
  );
}

function AjoutAdaptateur({
  pret,
  onAjouter,
}: { pret: boolean; onAjouter: (chemin: string, accord?: boolean) => void }) {
  const [chemin, setChemin] = useState("");
  const [accord, setAccord] = useState(false);
  const sensible = isNsfwLora(chemin);
  const propre = chemin.trim();
  return (
    <form
      className="lo-formulaire"
      onSubmit={(e) => {
        e.preventDefault();
        if (!propre || (sensible && !accord)) return;
        onAjouter(propre, sensible ? accord : undefined);
        setChemin("");
        setAccord(false);
      }}
    >
      <input
        className="locaryn-input"
        placeholder="Chemin d'un adaptateur .gguf"
        aria-label="Chemin d'un adaptateur .gguf"
        value={chemin}
        spellCheck={false}
        autoCapitalize="off"
        autoCorrect="off"
        onChange={(e) => {
          setChemin(e.target.value);
          setAccord(false);
        }}
      />
      <button
        type="submit"
        className="locaryn-btn-ghost"
        disabled={!pret || !propre || (sensible && !accord)}
      >
        Ajouter
      </button>
      {sensible && (
        <label className="lo-case">
          <input type="checkbox" checked={accord} onChange={(e) => setAccord(e.target.checked)} />
          <span>
            Cet adaptateur est classé NSFW ou sans garde-fous. Je prends la responsabilité de son
            usage.
          </span>
        </label>
      )}
    </form>
  );
}
