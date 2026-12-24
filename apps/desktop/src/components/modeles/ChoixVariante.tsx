import { useEffect, useState } from "react";
import { type HfModelCandidate, type HfRepoInspection, formatBytes } from "../../lib/core";
import { ModalShell } from "../ModalShell";
import { ChoixReglage, Precision } from "../reglages/Reglage";
import { conseilQuantification, memoireMinimale } from "./quantifications";

type Filtre = "toutes" | "conseillees" | "legeres" | "fideles";

type Props = {
  depot: HfRepoInspection;
  /** Le dépôt est encore en cours de lecture. */
  lecture: boolean;
  erreur: string | null;
  choisie: string;
  onChoisir: (id: string) => void;
  onInstaller: () => void;
  onOuvrirConversion: () => void;
  onInstallerTout: () => void;
  onFermer: () => void;
};

const conseil = (c: HfModelCandidate) => conseilQuantification(c.quantization, c.format);

const FILTRES: Record<Filtre, (c: HfModelCandidate) => boolean> = {
  toutes: () => true,
  conseillees: (c) => conseil(c).isRecommended,
  legeres: (c) => conseil(c).category === "light",
  fideles: (c) => ["high", "max"].includes(conseil(c).category),
};

const NOMS: Record<Filtre, string> = {
  toutes: "Toutes",
  conseillees: "Conseillées",
  legeres: "Légères",
  fideles: "Fidèles",
};

/**
 * Un dépôt n'est pas un modèle : il en contient plusieurs versions, de poids et
 * de qualité différents. Une seule descend, celle qu'on choisit ici.
 */
export function ChoixVariante(props: Props) {
  const { depot, lecture, erreur, onFermer } = props;
  // Le clic qui ouvre la fenêtre se termine après elle : sans ce délai, il
  // retombe sur le voile et la referme aussitôt.
  const [ouverte] = useState(() => Date.now());
  const fermer = () => {
    if (!lecture && Date.now() - ouverte > 400) onFermer();
  };
  return (
    <ModalShell label="Choisir la version à installer" onClose={fermer} style={{ width: 640 }}>
      <h3 className="lo-groupe-titre">Choisir la version à installer</h3>
      <p className="lo-regle-aide" data-no-translate>
        {depot.repo}
      </p>
      {lecture ? (
        <p className="lo-vide" role="status">
          Lecture du dépôt…
        </p>
      ) : erreur ? (
        <div className="locaryn-vp-error">{erreur}</div>
      ) : (
        <Contenu {...props} />
      )}
      <Pied {...props} />
    </ModalShell>
  );
}

function Contenu({ depot, choisie, onChoisir }: Props) {
  const [filtre, setFiltre] = useState<Filtre>("toutes");
  // Un autre dépôt s'ouvre : le filtre du précédent n'a plus de sens.
  // biome-ignore lint/correctness/useExhaustiveDependencies: le dépôt déclenche.
  useEffect(() => setFiltre("toutes"), [depot.repo]);
  if (depot.suggested_repo) {
    return (
      <div className="lo-alerte">
        <p>{depot.warning}</p>
        <p>
          <span>Locaryn peut ouvrir une version prête à l'emploi :</span>{" "}
          <strong data-no-translate>{depot.suggested_repo}</strong>
        </p>
      </div>
    );
  }
  if (depot.candidates.length === 0) {
    return (
      <p className="lo-note">
        Aucune version séparée dans ce dépôt : il s'installe en entier, réglages compris.
      </p>
    );
  }
  const utiles = (Object.keys(FILTRES) as Filtre[]).filter((f) =>
    depot.candidates.some(FILTRES[f]),
  );
  return (
    <>
      {depot.candidates.length > 4 && (
        <div className="lo-barre">
          <ChoixReglage
            label="Filtrer les versions"
            valeur={filtre}
            options={utiles.map((f) => ({ value: f, label: NOMS[f] }))}
            onChange={setFiltre}
          />
        </div>
      )}
      <div className="lo-choix-liste">
        {depot.candidates.filter(FILTRES[filtre]).map((c) => (
          <Version
            key={c.id}
            version={c}
            choisie={c.id === choisie}
            onChoisir={() => onChoisir(c.id)}
          />
        ))}
      </div>
      <GuideSuffixes />
    </>
  );
}

type VersionProps = { version: HfModelCandidate; choisie: boolean; onChoisir: () => void };

function Version({ version: c, choisie, onChoisir }: VersionProps) {
  const { badge, advice } = conseil(c);
  const morceaux = [
    c.files.length > 1 ? `${c.files.length} fichiers` : "",
    c.support_files.length === 1 ? "1 fichier joint" : "",
    c.support_files.length > 1 ? `${c.support_files.length} fichiers joints` : "",
  ].filter(Boolean);
  return (
    <label className="lo-regle lo-version" data-choisie={choisie}>
      <input type="radio" name="version" checked={choisie} onChange={onChoisir} />
      <span className="lo-regle-texte">
        <span className="lo-regle-nom" data-no-translate>
          {c.label}
        </span>
        <span className="lo-regle-aide">{advice}</span>
        <span className="lo-faits lo-discret">
          <span>{badge}</span>
          <span>{memoireMinimale(c.total_bytes)}</span>
          {morceaux.map((m) => (
            <span key={m}>{m}</span>
          ))}
        </span>
      </span>
      <span className="lo-valeur">{formatBytes(c.total_bytes)}</span>
    </label>
  );
}

function GuideSuffixes() {
  return (
    <Precision titre="Comprendre les lettres et les chiffres">
      <ul className="lo-historique">
        <li>Q4_K_M : le bon équilibre entre vitesse, mémoire et qualité.</li>
        <li>Q3 et IQ : pour une machine modeste ou une carte de 4 à 8 Go.</li>
        <li>Q6_K : presque la qualité de Q8_0, avec 20 % de mémoire en moins.</li>
        <li>Q4_0 : une compression plus ancienne, un peu moins fine que Q4_K_M.</li>
        <li>S, M, L : la même compression, légère, moyenne ou plus fidèle.</li>
      </ul>
    </Precision>
  );
}

function Pied(props: Props) {
  const { depot, lecture, erreur, choisie, onFermer } = props;
  const [libelle, agir, retenu] = depot.suggested_repo
    ? (["Ouvrir la version prête", props.onOuvrirConversion, lecture] as const)
    : depot.candidates.length > 0
      ? (["Installer", props.onInstaller, lecture || !choisie] as const)
      : (["Installer tout le dépôt", props.onInstallerTout, lecture || erreur !== null] as const);
  return (
    <div className="lo-fin">
      <button type="button" className="locaryn-btn-ghost" disabled={lecture} onClick={onFermer}>
        Annuler
      </button>
      <button type="button" className="locaryn-btn-primary" disabled={retenu} onClick={agir}>
        {libelle}
      </button>
    </div>
  );
}
