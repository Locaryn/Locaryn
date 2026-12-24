import { open } from "@tauri-apps/plugin-shell";
import { type ReactNode, useEffect, useState } from "react";
import {
  type AppInfo,
  type LlamaRuntimeStatus,
  type RuntimeCapabilities,
  type UpdatePrefs,
  core,
  coreMode,
} from "../lib/core";
import { afficherMessage, echecJournalise } from "../lib/messages";
import { PRESENTATION_REPLAY } from "../lib/presentation";
import { useProfile } from "../lib/profile";
import { JournauxSettings } from "./JournauxSettings";
import { MAJ_AUTO_CHANGEE, demanderVerification } from "./UpdateDialog";
import { LigneBascule, LigneReglage, RepliReglages } from "./reglages/Reglage";

/** Page GitHub des versions — la référence pour l'installation manuelle. */
const RELEASES_URL = "https://github.com/Locaryn/Locaryn/releases/latest";
const CLE_MORPHS_BETA = "locaryn_show_beta_morphs";

const LICENCES = [
  { nom: "llama.cpp · ggml", licence: "MIT" },
  { nom: "stable-diffusion.cpp", licence: "MIT" },
  { nom: "Locaryn (cœur)", licence: "Apache-2.0 · module entreprise BSL-1.1" },
];

type Etat = {
  info: AppInfo | null;
  caps: RuntimeCapabilities | null;
  runtime: LlamaRuntimeStatus | null;
};

/** Ce que la machine dit d'elle-même, lu une fois. */
function useEtatDuSysteme(): Etat {
  const [etat, setEtat] = useState<Etat>({ info: null, caps: null, runtime: null });
  useEffect(() => {
    let annule = false;
    const poser = (morceau: Partial<Etat>) => {
      if (!annule) setEtat((avant) => ({ ...avant, ...morceau }));
    };
    core
      .appInfo()
      .then((info) => poser({ info }))
      .catch(echecJournalise("AboutSettings : appInfo"));
    core
      .runtimeCapabilities()
      .then((caps) => poser({ caps }))
      .catch(echecJournalise("AboutSettings : runtimeCapabilities"));
    core
      .llamaRuntimeStatus()
      .then((runtime) => poser({ runtime }))
      .catch(echecJournalise("AboutSettings : llamaRuntimeStatus"));
    return () => {
      annule = true;
    };
  }, []);
  return etat;
}

/** La version, ses mises à jour, les journaux et les licences. */
export function AboutSettings() {
  const { info, caps, runtime } = useEtatDuSysteme();
  const simple = useProfile().mode === "simple";
  return (
    <>
      <Version info={info} />
      <MisesAJour simple={simple} />
      <LigneReglage nom="Présentation" aide="Refaire le tour de l'application.">
        <button
          type="button"
          className="locaryn-btn-ghost"
          onClick={() => window.dispatchEvent(new Event(PRESENTATION_REPLAY))}
        >
          Revoir
        </button>
      </LigneReglage>
      <JournauxSettings />
      <RepliReglages titre="Système" aide="Moteur, carte graphique et dossiers.">
        <Systeme info={info} caps={caps} runtime={runtime} />
      </RepliReglages>
      <RepliReglages titre="Licences" aide="Les logiciels libres embarqués.">
        {LICENCES.map((l) => (
          <Donnee key={l.nom} nom={l.nom}>
            {l.licence}
          </Donnee>
        ))}
        <p className="lo-regle-aide">
          Les notices complètes sont dans <code>THIRD_PARTY_LICENSES/</code>. Les modèles ne sont
          jamais fournis avec l'application : chacun garde sa propre licence.
        </p>
      </RepliReglages>
    </>
  );
}

function phraseDeVersion(info: AppInfo | null): string {
  if (coreMode !== "tauri") return "Aperçu dans le navigateur : pas de mise à jour ici.";
  if (info?.platform === "linux") {
    return "Sur Linux, téléchargez la dernière version depuis GitHub.";
  }
  if (!info) return "…";
  const emulee = info.emulated ? ` (application ${info.arch} émulée)` : "";
  return `${info.platform} · ${info.host_arch ?? info.arch}${emulee}`;
}

function Version({ info }: { info: AppInfo | null }) {
  const automatique = coreMode === "tauri" && info?.platform !== "linux";
  return (
    <>
      <LigneReglage
        nom={<span data-no-translate>{info?.version ? `Locaryn ${info.version}` : "Locaryn"}</span>}
        repere="Mises à jour"
        aide={phraseDeVersion(info)}
        avant={<img src="/locaryn-logo.png" alt="" width={44} height={44} />}
      >
        <button
          type="button"
          className="locaryn-btn-ghost"
          onClick={() => void open(RELEASES_URL).catch(echecJournalise("Page des versions"))}
        >
          Versions sur GitHub
        </button>
        {automatique && (
          <button
            type="button"
            className="locaryn-btn-ghost"
            onClick={() => demanderVerification()}
          >
            Vérifier
          </button>
        )}
      </LigneReglage>
      {info?.emulated && info.platform === "windows" && (
        <p className="lo-alerte">
          Cette machine est ARM64 : la version x64 tourne sous émulation, plus lentement. Installez{" "}
          <code>_arm64-setup.exe</code> depuis GitHub. Le moteur de conversation, lui, est déjà
          natif.
        </p>
      )}
    </>
  );
}

/** Les deux réglages gardés par le cœur ; un échec remet l'interrupteur. */
function usePreferencesDeMaj() {
  // Cochée par défaut : une installation neuve se tient à jour seule.
  const [prefs, setPrefs] = useState<UpdatePrefs>({ automatic: true, beta: false });
  useEffect(() => {
    core
      .getUpdatePrefs()
      .then(setPrefs)
      .catch((e) => console.warn("réglage des mises à jour illisible :", e));
  }, []);

  function changer(suivantes: UpdatePrefs) {
    const avant = prefs;
    setPrefs(suivantes);
    core
      .setUpdatePrefs(suivantes)
      .then(() => window.dispatchEvent(new CustomEvent(MAJ_AUTO_CHANGEE)))
      .catch((e) => {
        console.warn("réglage des mises à jour non enregistré :", e);
        afficherMessage("Réglage des mises à jour non enregistré.", "error");
        setPrefs(avant);
      });
  }
  return { prefs, changer };
}

function MisesAJour({ simple }: { simple: boolean }) {
  const { prefs, changer } = usePreferencesDeMaj();
  const [morphsBeta, setMorphsBeta] = useState(
    () => localStorage.getItem(CLE_MORPHS_BETA) !== "false",
  );
  const essais = (
    <>
      <LigneBascule
        nom="Versions bêta"
        aide="Recevoir les pré-versions de l'application avant tout le monde."
        actif={prefs.beta}
        onChange={(beta) => changer({ ...prefs, beta })}
      />
      <LigneBascule
        nom="Morphs en bêta"
        aide="Montrer dans le catalogue ceux qui ne sont pas encore vérifiés."
        actif={morphsBeta}
        onChange={(v) => {
          setMorphsBeta(v);
          localStorage.setItem(CLE_MORPHS_BETA, String(v));
          window.dispatchEvent(new CustomEvent("locaryn-settings-changed"));
        }}
      />
    </>
  );
  return (
    <>
      <LigneBascule
        nom="Mises à jour automatiques"
        aide="L'application et les morphs, quand vous ne vous en servez pas."
        actif={prefs.automatic}
        onChange={(automatic) => changer({ ...prefs, automatic })}
      />
      {simple ? <RepliReglages titre="Versions d'essai">{essais}</RepliReglages> : essais}
    </>
  );
}

function Donnee({ nom, children }: { nom: string; children: ReactNode }) {
  return (
    <LigneReglage nom={nom} compacte>
      <span className="lo-valeur">{children}</span>
    </LigneReglage>
  );
}

/** Ce que le moteur voit, pas ce que l'application détecte : une carte que le
 *  pilote Vulkan n'expose pas reste inutilisée. */
function carteDuMoteur(runtime: LlamaRuntimeStatus): string {
  if (runtime.devices == null) return "le moteur n'a pas répondu";
  if (runtime.devices.length > 0) return runtime.devices.join(" · ");
  return "aucune : mettez à jour le pilote graphique (Vulkan), puis relancez Locaryn";
}

function Systeme({ info, caps, runtime }: Etat) {
  const version = caps?.runtime_version ?? runtime?.version ?? runtime?.pinned ?? "—";
  return (
    <>
      <Donnee nom="Moteur">
        {`llama.cpp ${version}${runtime?.up_to_date === false ? " · à mettre à niveau au prochain démarrage" : ""}`}
      </Donnee>
      {runtime?.installed && <Donnee nom="Carte du moteur">{carteDuMoteur(runtime)}</Donnee>}
      <Donnee nom="Mode de connexion">{info?.mode ?? "local"}</Donnee>
      <Donnee nom="Dossier de données">{info?.data_dir ?? "—"}</Donnee>
      <Donnee nom="Base de données">{info?.db_path ?? "—"}</Donnee>
    </>
  );
}
