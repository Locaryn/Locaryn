import { useState } from "react";
import type { Project, TrustLevel } from "../lib/core";
import { echecVisible } from "../lib/messages";
import { TRUST_LEVELS, trustInfo } from "../lib/trust";
import { ModalShell } from "./ModalShell";
import { ProjectContextSettings } from "./ProjectContextSettings";
import { LigneReglage } from "./reglages/Reglage";

type Props = {
  project: Project | null;
  isOpen: boolean;
  onClose: () => void;
  onSave?: (updated: Project) => Promise<void>;
};

/** Ce qui ne vaut que pour un projet : la liberté laissée à l'agent, et ce
 *  qu'il doit savoir. Les fiches s'enregistrent dès leur ajout. */
export function ProjectSettingsModal({ project, isOpen, ...reste }: Props) {
  // Monté avec le projet : ouvert avant lui, le choix partait toujours du
  // niveau le plus strict, et « Enregistrer » l'appliquait sans prévenir.
  if (!isOpen || !project) return null;
  return <Fenetre key={project.id} project={project} {...reste} />;
}

type FenetreProps = { project: Project } & Pick<Props, "onClose" | "onSave">;

function Fenetre({ project, onClose, onSave }: FenetreProps) {
  const [trustLevel, setTrustLevel] = useState<TrustLevel>(project.trust_level);

  /** Un refus se voit, et la fenêtre reste ouverte sur le choix. */
  async function enregistrer() {
    await onSave?.({ ...project, trust_level: trustLevel }).catch(
      echecVisible("Enregistrement du projet"),
    );
  }

  return (
    <ModalShell onClose={onClose} label="Réglages du projet" style={{ width: 640 }}>
      <h3 className="lo-groupe-titre" data-no-translate>
        {project.name}
      </h3>
      <p className="lo-regle-aide" data-no-translate>
        {project.path}
      </p>
      <LigneReglage
        nom="Ce que l'agent peut faire seul"
        aide={trustInfo(trustLevel).hint}
        pour="projset-trust"
      >
        <select
          id="projset-trust"
          className="locaryn-select"
          value={trustLevel}
          onChange={(e) =>
            setTrustLevel(TRUST_LEVELS.find((n) => n.value === e.target.value)?.value ?? trustLevel)
          }
        >
          {TRUST_LEVELS.map((n) => (
            <option key={n.value} value={n.value}>
              {n.label}
            </option>
          ))}
        </select>
      </LigneReglage>
      <ProjectContextSettings projectId={project.id} />
      <div className="lo-fin">
        <button type="button" className="locaryn-btn-ghost" onClick={onClose}>
          Annuler
        </button>
        <button type="button" className="locaryn-btn-primary" onClick={() => void enregistrer()}>
          Enregistrer
        </button>
      </div>
    </ModalShell>
  );
}
