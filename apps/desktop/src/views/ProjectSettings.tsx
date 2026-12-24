import { useEffect, useState } from "react";
import { MenuActions } from "../components/reglages/MenuActions";
import { GroupeReglages, LigneReglage } from "../components/reglages/Reglage";
import { type Project, type RagStatus, core } from "../lib/core";
import { confirmer, informer } from "../lib/dialog";
import { echecVisible } from "../lib/messages";
import { trustInfo } from "../lib/trust";

type Props = {
  projects: Project[];
  /** Called after a project is archived so the caller can refresh its list. */
  onArchived?: (p: Project) => void;
};

/**
 * Les projets : ce que l'agent y fait seul, les documents indexés, et leur
 * rangement. Une ligne par projet, le reste dans son menu.
 */
export function ProjectSettings({ projects, onArchived }: Props) {
  return (
    <GroupeReglages repere="Projets">
      {projects.length === 0 && (
        <p className="lo-vide">Aucun projet. Ajoutez-en un depuis la barre latérale.</p>
      )}
      {projects.map((p) => (
        <LigneProjet key={p.id} projet={p} onArchived={onArchived} />
      ))}
    </GroupeReglages>
  );
}

function resumeIndex(rag: RagStatus | null): string {
  if (!rag) return "…";
  if (rag.chunk_count === 0) return "Aucun document indexé";
  return `${rag.chunk_count} extraits de ${rag.sources.length} documents indexés`;
}

function LigneProjet({
  projet,
  onArchived,
}: { projet: Project; onArchived?: (p: Project) => void }) {
  const [rag, setRag] = useState<RagStatus | null>(null);
  const [occupe, setOccupe] = useState(false);

  useEffect(() => {
    let annule = false;
    core
      .ragStatus(projet.id)
      .then((s) => {
        if (!annule) setRag(s);
      })
      .catch((e) => console.warn(`[Projets] index de « ${projet.name} » illisible :`, e));
    return () => {
      annule = true;
    };
  }, [projet.id, projet.name]);

  async function agir(titre: string, action: () => Promise<void>) {
    setOccupe(true);
    try {
      await action();
    } catch (e) {
      void informer(String(e).replace(/^Error:\s*/, ""), titre);
    } finally {
      setOccupe(false);
    }
  }

  async function archiver() {
    const ok = await confirmer(
      `Archiver « ${projet.name} » ?\n\nLe projet disparaît de la liste. Ses conversations restent sur le disque.`,
    );
    if (!ok) return;
    await agir("Archivage impossible", async () => {
      await core.archiveProject(projet.id);
      onArchived?.(projet);
    });
  }

  async function effacerIndex() {
    if (!(await confirmer("Effacer l'index de ce projet ?"))) return;
    await agir("Effacement impossible", async () => {
      await core.ragClear(projet.id);
      setRag(await core.ragStatus(projet.id));
    });
  }

  const confiance = trustInfo(projet.trust_level);
  return (
    <LigneReglage
      nom={<span data-no-translate>{projet.name}</span>}
      repere={projet.name}
      aide={
        <>
          <span title={confiance.hint}>{confiance.label}</span>
          {" · "}
          <span>{resumeIndex(rag)}</span>
          <br />
          <span data-no-translate>{projet.path}</span>
        </>
      }
    >
      <button
        type="button"
        className="locaryn-btn-ghost"
        onClick={() =>
          core.openModelsFolder(projet.path).catch(echecVisible("Ouverture du dossier du projet"))
        }
      >
        Ouvrir le dossier
      </button>
      <MenuActions
        label={`Autres actions pour ${projet.name}`}
        actions={[
          {
            icon: "trash",
            label: "Effacer l'index",
            disabled: occupe || !rag || rag.chunk_count === 0,
            onClick: () => void effacerIndex(),
          },
          {
            icon: "archive",
            label: "Archiver le projet",
            danger: true,
            disabled: occupe,
            onClick: () => void archiver(),
          },
        ]}
      />
    </LigneReglage>
  );
}
