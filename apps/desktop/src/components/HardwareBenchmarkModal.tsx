import { useCallback, useEffect, useState } from "react";
import { core } from "../lib/core";
import { MODEL_CATALOG } from "../lib/modelCatalog";
import { ModalShell } from "./ModalShell";
import { EtatPoint, LigneReglage } from "./reglages/Reglage";

/** D'autres machines que la sienne, pour savoir ce qu'elles feraient tourner. */
const PROFILS = [
  { id: "laptop", nom: "Portable simple", ram: 8, vram: 2, coeurs: 4 },
  { id: "gaming", nom: "PC de jeu", ram: 16, vram: 8, coeurs: 8 },
  { id: "mac", nom: "Mac Apple Silicon", ram: 32, vram: 24, coeurs: 10 },
  { id: "server", nom: "Station de travail", ram: 64, vram: 24, coeurs: 16 },
];
const RAM = [4, 8, 12, 16, 24, 32, 48, 64, 128];
const VRAM = [0, 2, 4, 6, 8, 10, 12, 16, 20, 24];
const COEURS = [2, 4, 6, 8, 10, 12, 14, 16, 24, 32, 64];

type QuantiteProps = {
  nom: string;
  valeurs: number[];
  valeur: number;
  libelle: (n: number) => string;
  onChange: (n: number) => void;
};

/** Une quantité de la machine : la valeur relevée s'ajoute aux valeurs usuelles. */
function Quantite({ nom, valeurs, valeur, libelle, onChange }: QuantiteProps) {
  return (
    <LigneReglage nom={nom}>
      <select
        className="locaryn-select"
        aria-label={nom}
        value={valeur}
        onChange={(e) => onChange(Number(e.target.value))}
      >
        {[...new Set([...valeurs, valeur])]
          .sort((a, b) => a - b)
          .map((n) => (
            <option key={n} value={n}>
              {libelle(n)}
            </option>
          ))}
      </select>
    </LigneReglage>
  );
}

type Props = {
  isOpen: boolean;
  onClose: () => void;
  onApplyFilter: (
    onlyRecommended: boolean,
    hw?: { total_ram_gb: number; total_vram_gb: number },
  ) => void;
};

export function HardwareBenchmarkModal({ isOpen, onClose, onApplyFilter }: Props) {
  const [ramGb, setRamGb] = useState<number>(16);
  const [vramGb, setVramGb] = useState<number>(8);
  const [cpuCores, setCpuCores] = useState<number>(8);
  const [preset, setPreset] = useState<string>("custom");
  const [isScanning, setIsScanning] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);

  /**
   * Relire la machine, pour de vrai.
   *
   * Les valeurs affichées sont celles que la détection renvoie, arrondies au
   * Go le plus proche — pas remontées au multiple de 4 supérieur, qui faisait
   * lire 24 Go à une machine de 21, ni remplacées par un profil type.
   */
  const scan = useCallback(async () => {
    setIsScanning(true);
    setScanError(null);
    try {
      const hw = await core.checkHardware();
      setRamGb(Math.max(1, Math.round(hw.total_ram_gb)));
      const rawV = Math.round(hw.total_vram_gb);
      const v = rawV > 128 ? Math.round(rawV / 1024) : rawV;
      setVramGb(Math.max(0, v));
      if (hw.cpu_cores) {
        setCpuCores(hw.cpu_cores);
      }
      setPreset("custom");
    } catch (e) {
      console.error("[Analyse du PC] détection impossible :", e);
      setScanError(`Détection impossible : ${String(e).replace(/^Error:\s*/, "")}`);
    } finally {
      setIsScanning(false);
    }
  }, []);

  // À l'ouverture, la machine réelle — jamais un profil type choisi à sa place.
  useEffect(() => {
    if (isOpen) void scan();
  }, [isOpen, scan]);

  if (!isOpen) return null;

  function applyPreset(id: string) {
    const profil = PROFILS.find((p) => p.id === id);
    if (!profil) {
      void scan();
      return;
    }
    setPreset(id);
    setRamGb(profil.ram);
    setVramGb(profil.vram);
    setCpuCores(profil.coeurs);
  }

  /** Une quantité changée à la main : ce n'est plus un profil type. */
  const regler = (poser: (n: number) => void) => (n: number) => {
    poser(n);
    setPreset("custom");
  };

  let optimalCount = 0;
  let mediumCount = 0;
  let heavyCount = 0;

  for (const family of MODEL_CATALOG) {
    for (const variant of family.variants) {
      if (variant.storageGb <= vramGb || (vramGb >= 4 && variant.storageGb <= ramGb * 0.45)) {
        optimalCount++;
      } else if (variant.storageGb <= ramGb * 0.85) {
        mediumCount++;
      } else {
        heavyCount++;
      }
    }
  }

  const partage = Math.round(ramGb * 0.85);
  return (
    <ModalShell label="Ce que ce PC fait tourner" onClose={onClose} style={{ width: 560 }}>
      <h3 className="lo-groupe-titre">Ce que ce PC fait tourner</h3>
      {scanError && <div className="locaryn-vp-error">{scanError}</div>}
      <LigneReglage nom="Machine">
        <select
          className="locaryn-select"
          aria-label="Machine"
          disabled={isScanning}
          value={preset}
          onChange={(e) => applyPreset(e.target.value)}
        >
          <option value="custom">Celle-ci</option>
          {PROFILS.map((p) => (
            <option key={p.id} value={p.id}>
              {p.nom}
            </option>
          ))}
        </select>
        <button
          type="button"
          className="locaryn-btn-ghost"
          onClick={() => void scan()}
          disabled={isScanning}
        >
          {isScanning ? "Lecture…" : "Relire"}
        </button>
      </LigneReglage>
      <Quantite
        nom="Mémoire vive"
        valeurs={RAM}
        valeur={ramGb}
        libelle={(n) => `${n} Go`}
        onChange={regler(setRamGb)}
      />
      <Quantite
        nom="Mémoire de la carte graphique"
        valeurs={VRAM}
        valeur={vramGb}
        libelle={(n) => (n === 0 ? "Aucune" : `${n} Go`)}
        onChange={regler(setVramGb)}
      />
      <Quantite
        nom="Cœurs du processeur"
        valeurs={COEURS}
        valeur={cpuCores}
        libelle={String}
        onChange={regler(setCpuCores)}
      />
      <div className="lo-barre">
        <EtatPoint ton="actif">{`${optimalCount} rapides`}</EtatPoint>
        <EtatPoint ton="alerte">{`${mediumCount} plus lents, jusqu'à ${partage} Go`}</EtatPoint>
        <EtatPoint ton="erreur">{`${heavyCount} trop lourds`}</EtatPoint>
      </div>
      <div className="lo-fin">
        <button
          type="button"
          className="locaryn-btn-ghost"
          onClick={() => {
            onApplyFilter(false);
            onClose();
          }}
        >
          Voir tous les modèles
        </button>
        <button
          type="button"
          className="locaryn-btn-primary"
          onClick={() => {
            onApplyFilter(true, { total_ram_gb: ramGb, total_vram_gb: vramGb });
            onClose();
          }}
        >
          Voir ceux qui conviennent
        </button>
      </div>
    </ModalShell>
  );
}
