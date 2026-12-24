import { Icon } from "@locaryn/ui-core";
import { useState } from "react";
import type { UseThemeReturn } from "../hooks/useTheme";
import { type Project, type Session, type TrustLevel, core } from "../lib/core";
import { TRUST_LEVELS, trustInfo } from "../lib/trust";
import { ModalShell } from "./ModalShell";
import { PerformancePanel } from "./PerformancePanel";
import { SessionTrustControl } from "./SessionTrustControl";
import { ChoixReglage, GroupeReglages, LigneReglage } from "./reglages/Reglage";

import { confirmer, informer } from "../lib/dialog";
type Props = {
  theme: UseThemeReturn;
  /** Open the full-page application settings (everything, not just this chat). */
  onOpenFullSettings?: () => void;
  /** Le projet de la conversation en cours, quand il y en a un. */
  activeProject?: Project | null;
  /** La conversation ouverte : ses permissions se règlent dans l'onglet
   *  Permissions, avec ou sans projet. */
  activeSession?: Session | null;
  onTrustLevelChange?: (level: TrustLevel) => void;
  /** Après archivage, pour que l'appelant retire le projet de ses listes. */
  onProjectArchived?: (project: Project) => void;
};

type Tab = "performance" | "permissions";
const ONGLETS: { value: Tab; label: string }[] = [
  { value: "performance", label: "Performance" },
  { value: "permissions", label: "Autorisations" },
];

export function SettingsPanel({
  theme,
  onOpenFullSettings,
  activeProject,
  activeSession,
  onTrustLevelChange,
  onProjectArchived,
}: Props) {
  const { settingsOpen, setSettingsOpen } = theme;
  const [tab, setTab] = useState<Tab>("performance");
  const [archiving, setArchiving] = useState(false);

  async function archive() {
    if (!activeProject) return;
    const ok = await confirmer(
      `Archiver « ${activeProject.name} » ?\n\nLe projet disparaît de la liste. Ses conversations restent sur le disque.`,
    );
    if (!ok) return;
    setArchiving(true);
    try {
      await core.archiveProject(activeProject.id);
      onProjectArchived?.(activeProject);
      setSettingsOpen(false);
    } catch (e) {
      void informer(String(e).replace(/^Error:\s*/, ""), "Archivage impossible");
    } finally {
      setArchiving(false);
    }
  }

  if (!settingsOpen) return null;

  const fermer = () => setSettingsOpen(false);
  return (
    <ModalShell label="Réglages de la conversation" onClose={fermer} style={{ width: 720 }}>
      <header className="lo-page-tete">
        <h3 className="lo-groupe-titre lo-regle-texte">Réglages de la conversation</h3>
        <button type="button" className="lo-icone" aria-label="Fermer" onClick={fermer}>
          <Icon name="close" size={16} />
        </button>
      </header>
      <div className="lo-barre">
        <ChoixReglage
          label="Réglages de la conversation"
          valeur={tab}
          options={ONGLETS}
          onChange={setTab}
        />
        {onOpenFullSettings && (
          <button
            type="button"
            className="lo-suite"
            onClick={() => {
              fermer();
              onOpenFullSettings();
            }}
          >
            Tous les réglages <Icon name="forward" size={14} />
          </button>
        )}
      </div>

      {tab === "performance" && <PerformancePanel />}
      {tab === "permissions" && (
        <>
          <GroupeReglages titre="Cette conversation">
            {activeSession ? (
              <SessionTrustControl sessionId={activeSession.id} />
            ) : (
              <p className="lo-vide">
                Envoyez un premier message : ses droits se règlent ensuite ici.
              </p>
            )}
          </GroupeReglages>
          {activeProject && (
            <GroupeReglages
              titre="Projet"
              aide={<span data-no-translate>{activeProject.name}</span>}
            >
              <LigneReglage
                nom="Ce que l'agent peut faire seul"
                aide={trustInfo(activeProject.trust_level).hint}
                pour="perm-trust"
              >
                <select
                  id="perm-trust"
                  className="locaryn-select"
                  value={activeProject.trust_level}
                  onChange={(e) => {
                    const choisi = TRUST_LEVELS.find((n) => n.value === e.target.value);
                    if (choisi) onTrustLevelChange?.(choisi.value);
                  }}
                >
                  {TRUST_LEVELS.map((n) => (
                    <option key={n.value} value={n.value}>
                      {n.label}
                    </option>
                  ))}
                </select>
              </LigneReglage>
              <LigneReglage
                nom="Archiver le projet"
                aide="Il quitte la liste ; ses conversations restent sur le disque."
              >
                <button
                  type="button"
                  className="locaryn-btn-ghost"
                  disabled={archiving}
                  onClick={() => void archive()}
                >
                  Archiver
                </button>
              </LigneReglage>
            </GroupeReglages>
          )}
        </>
      )}
    </ModalShell>
  );
}
