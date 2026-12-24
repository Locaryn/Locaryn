// Les réglages de chargement du modèle, dans la barre latérale droite.
//
// Ce que le moteur ne peut changer qu'en rechargeant le modèle : la part
// posée sur la carte graphique, les lots, le cache KV, le décodage
// spéculatif. Ils vivaient dans un écran de réglages à part ; ils sont ici, à
// côté des réglages de génération, avec un seul bouton pour les appliquer.

import { useCallback, useEffect, useRef, useState } from "react";
import { type InferenceConfig, type KvCacheType, core } from "../lib/core";
import { ChampNombre } from "./reglages/ChampNombre";
import { GroupeReglages, LigneBascule, LigneReglage } from "./reglages/Reglage";

/** Les modes de décodage spéculatif proposés, tels que le moteur les nomme. */
const SPECULATIFS: { id: string; libelle: string }[] = [
  { id: "none", libelle: "Aucun" },
  { id: "draft-mtp", libelle: "MTP (tête intégrée au modèle)" },
  { id: "draft-simple", libelle: "Modèle brouillon" },
  { id: "ngram-simple", libelle: "N-grammes (sans second modèle)" },
];

const CACHES: { id: KvCacheType; libelle: string }[] = [
  { id: "f16", libelle: "F16 — précision complète" },
  { id: "q8_0", libelle: "Q8 — moitié moins de mémoire" },
  { id: "q4_0", libelle: "Q4 — le plus léger" },
];

type Props = {
  /** Recharger le modèle chargé : le moteur relit la configuration. */
  onReload: () => Promise<void>;
  /** Un modèle est en mémoire : le bouton recharge, sinon il enregistre. */
  modelLoaded: boolean;
};

function Nombre({
  id,
  libelle,
  aide,
  valeur,
  min,
  max,
  pas = 1,
  onChange,
}: {
  id: string;
  libelle: string;
  aide?: string;
  valeur: number;
  min: number;
  max: number;
  pas?: number;
  onChange: (v: number) => void;
}) {
  return (
    <LigneReglage nom={libelle} aide={aide} pour={id} compacte>
      <ChampNombre id={id} valeur={valeur} min={min} max={max} pas={pas} onChange={onChange} />
    </LigneReglage>
  );
}

const CONFIG_CHANGEE = "locaryn:inference-config-changed";
const messageDe = (e: unknown) => String(e).replace(/^Error:\s*/, "");

/**
 * La configuration du moteur et ce qui y a été changé ici.
 *
 * Le même fichier s'écrit aussi depuis le curseur de contexte et la fenêtre
 * « Réglages de la conversation ». On ne garde donc que les champs touchés, et
 * on les pose sur la configuration relue au moment d'écrire : renvoyer celle
 * lue à l'ouverture du volet effaçait les réglages faits ailleurs entre-temps.
 */
function useChargement({ onReload, modelLoaded }: Props) {
  const [lue, setLue] = useState<InferenceConfig | null>(null);
  const [morceaux, setMorceaux] = useState<Partial<InferenceConfig>>({});
  const [occupe, setOccupe] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  /** L'annonce en cours est la nôtre : `lue` est déjà à jour. */
  const annonce = useRef(false);

  const relire = useCallback(() => {
    if (annonce.current) return;
    core.getInferenceConfig().then(setLue, (e: unknown) => setErreur(messageDe(e)));
  }, []);
  useEffect(() => {
    relire();
    window.addEventListener(CONFIG_CHANGEE, relire);
    return () => window.removeEventListener(CONFIG_CHANGEE, relire);
  }, [relire]);

  async function ecrire() {
    const suivante = { ...(await core.getInferenceConfig()), ...morceaux };
    await core.setInferenceConfig(suivante);
    setLue(suivante);
    annonce.current = true;
    window.dispatchEvent(new Event(CONFIG_CHANGEE));
    annonce.current = false;
  }

  async function appliquer() {
    setOccupe(true);
    setErreur(null);
    try {
      await ecrire();
      if (modelLoaded) await onReload();
      // Un réglage changé pendant le rechargement reste à appliquer.
      setMorceaux((m) => (m === morceaux ? {} : m));
    } catch (e) {
      setErreur(messageDe(e));
    } finally {
      setOccupe(false);
    }
  }

  return {
    cfg: lue && { ...lue, ...morceaux },
    modifie: Object.keys(morceaux).length > 0,
    poser: (morceau: Partial<InferenceConfig>) => setMorceaux((m) => ({ ...m, ...morceau })),
    occupe,
    erreur,
    appliquer,
  };
}

export function LoadSettings(props: Props) {
  const { cfg, modifie, poser, occupe, erreur, appliquer } = useChargement(props);
  const { modelLoaded } = props;

  if (!cfg) {
    return erreur ? <div className="locaryn-vp-error">{erreur}</div> : null;
  }

  const speculatif = cfg.spec_type ?? "none";

  return (
    <GroupeReglages titre="Chargement du modèle">
      <Nombre
        id="lmc-gpu"
        libelle="Couches sur la carte graphique"
        aide="-1 : autant que la mémoire vidéo le permet. 0 : processeur seul."
        valeur={cfg.gpu_layers}
        min={-1}
        max={999}
        onChange={(v) => poser({ gpu_layers: v })}
      />
      <Nombre
        id="lmc-threads"
        libelle="Fils du processeur"
        aide="0 : choisi automatiquement."
        valeur={cfg.cpu_threads}
        min={0}
        max={256}
        onChange={(v) => poser({ cpu_threads: v })}
      />
      <Nombre
        id="lmc-batch"
        libelle="Lot d'évaluation"
        aide="Jetons lus d'un coup. Plus grand : lecture plus rapide, plus de mémoire."
        valeur={cfg.batch_size}
        min={32}
        max={8192}
        pas={32}
        onChange={(v) => poser({ batch_size: v })}
      />
      <Nombre
        id="lmc-ubatch"
        libelle="Lot physique"
        aide="0 : choisi pour votre carte."
        valeur={cfg.ubatch_size ?? 0}
        min={0}
        max={8192}
        pas={32}
        onChange={(v) => poser({ ubatch_size: v })}
      />
      <Nombre
        id="lmc-slots"
        libelle="Réponses simultanées"
        aide="Chaque emplacement se partage la fenêtre de contexte."
        valeur={cfg.parallel_slots}
        min={1}
        max={16}
        onChange={(v) => poser({ parallel_slots: v })}
      />
      <Nombre
        id="lmc-checkpoints"
        libelle="Points de reprise du contexte"
        aide="0 : valeur du moteur."
        valeur={cfg.ctx_checkpoints ?? 0}
        min={0}
        max={256}
        onChange={(v) => poser({ ctx_checkpoints: v })}
      />

      <LigneReglage nom="Cache KV" pour="lmc-kv" compacte>
        <select
          id="lmc-kv"
          className="locaryn-select"
          value={cfg.kv_cache_type}
          onChange={(e) => poser({ kv_cache_type: e.target.value as KvCacheType })}
        >
          {CACHES.map((c) => (
            <option key={c.id} value={c.id}>
              {c.libelle}
            </option>
          ))}
        </select>
      </LigneReglage>

      <LigneBascule
        compacte
        nom="Flash attention"
        aide="Moins de mémoire vidéo ; nécessaire pour un cache KV compressé."
        actif={cfg.flash_attention}
        onChange={(v) => poser({ flash_attention: v })}
      />
      <LigneBascule
        compacte
        nom="Cache KV unifié"
        aide="Un seul cache partagé entre les réponses simultanées."
        actif={cfg.kv_unified ?? false}
        onChange={(v) => poser({ kv_unified: v })}
      />
      <LigneBascule
        compacte
        nom="Cache KV sur la carte graphique"
        actif={cfg.kv_offload ?? true}
        onChange={(v) => poser({ kv_offload: v })}
      />
      <LigneBascule
        compacte
        nom="Garder le modèle en mémoire"
        aide="Le système ne le déplace pas vers le disque."
        actif={cfg.keep_in_memory ?? false}
        onChange={(v) => poser({ keep_in_memory: v })}
      />
      <LigneBascule
        compacte
        nom="Chargement par mmap"
        actif={cfg.use_mmap}
        onChange={(v) => poser({ use_mmap: v })}
      />

      <LigneReglage nom="Décodage spéculatif" pour="lmc-spec" compacte>
        <select
          id="lmc-spec"
          className="locaryn-select"
          value={speculatif}
          onChange={(e) => poser({ spec_type: e.target.value })}
        >
          {SPECULATIFS.map((m) => (
            <option key={m.id} value={m.id}>
              {m.libelle}
            </option>
          ))}
        </select>
      </LigneReglage>
      {speculatif !== "none" && (
        <>
          <Nombre
            id="lmc-draft-max"
            libelle="Jetons proposés, au plus"
            aide="0 : valeur du moteur."
            valeur={cfg.spec_draft_max ?? 0}
            min={0}
            max={64}
            onChange={(v) => poser({ spec_draft_max: v })}
          />
          <Nombre
            id="lmc-draft-min"
            libelle="Jetons proposés, au moins"
            valeur={cfg.spec_draft_min ?? 0}
            min={0}
            max={64}
            onChange={(v) => poser({ spec_draft_min: v })}
          />
          <Nombre
            id="lmc-draft-p"
            libelle="Probabilité minimale"
            aide="0 : valeur du moteur."
            valeur={cfg.spec_draft_p_min ?? 0}
            min={0}
            max={1}
            pas={0.05}
            onChange={(v) => poser({ spec_draft_p_min: v })}
          />
        </>
      )}

      {erreur && <div className="locaryn-vp-error">{erreur}</div>}
      <div className="lo-fin">
        <button
          type="button"
          className="locaryn-btn-ghost"
          disabled={occupe || !modifie}
          onClick={() => void appliquer()}
        >
          {occupe
            ? "Rechargement…"
            : modelLoaded
              ? "Appliquer et recharger le modèle"
              : "Enregistrer pour le prochain chargement"}
        </button>
      </div>
    </GroupeReglages>
  );
}
