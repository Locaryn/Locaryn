import { Icon, type IconName } from "@locaryn/ui-core";
import { useEffect, useRef, useState } from "react";
import { FREE_CHAT_PATH } from "../../lib/constants";
import { type InstalledExtension, type Project, core } from "../../lib/core";
import { focusPremiereEntree, navigationMenu, useMenuUnique } from "../../lib/menuUnique";
import { echecJournalise } from "../../lib/messages";
import { ModalShell } from "../ModalShell";
import { getSlotContributions } from "../extensions/SlotRegistry";

export type WorkspaceKind = "local" | "ssh" | "remote" | "none" | "cloud" | "temp";

export interface WorkspaceSelection {
  kind: WorkspaceKind;
  /** Project (local) or SSH server id; null for none/cloud/temp. */
  id: string | null;
  label: string;
  path?: string | null;
  extensionId?: string | null;
}

export interface ExtensionWorkspaceTarget {
  id: string;
  name: string;
  address: string;
  extensionId: string;
}

const STORAGE_SSH_WORKSPACES = "locaryn_ssh_workspaces";

function loadSavedSshWorkspaces(): ExtensionWorkspaceTarget[] {
  try {
    const raw = localStorage.getItem(STORAGE_SSH_WORKSPACES);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function saveSshWorkspaces(list: ExtensionWorkspaceTarget[]): void {
  try {
    localStorage.setItem(STORAGE_SSH_WORKSPACES, JSON.stringify(list));
  } catch {
    // ignore
  }
}

type Props = {
  value: WorkspaceSelection;
  onChange: (next: WorkspaceSelection) => void;
  /** Add a local project by path (same flow as the sidebar). */
  onAddProject?: () => void;
  /** Whether the app is currently connected to a Locaryn remote server or cloud. */
  cloudConnected?: boolean;
  remoteServerName?: string | null;
  extensions?: InstalledExtension[];
};

/**
 * Where the agent works: a local folder, an extension-provided SSH server,
 * a remote environment, or standalone.
 * Sits on the line below the composer so the active working environment is always visible and configurable.
 */
export function WorkspacePicker({
  value,
  onChange,
  onAddProject,
  cloudConnected,
  remoteServerName,
  extensions = [],
}: Props) {
  const { menu, ouvrir, fermer } = useMenuUnique<true>();
  const open = menu !== null;
  const [projects, setProjects] = useState<Project[]>([]);
  const [sshWorkspaces, setSshWorkspaces] =
    useState<ExtensionWorkspaceTarget[]>(loadSavedSshWorkspaces);
  const [addSshModalOpen, setAddSshModalOpen] = useState(false);
  const [sshName, setSshName] = useState("");
  const [sshHost, setSshHost] = useState("");
  const [sshUser, setSshUser] = useState("root");
  const [sshPath, setSshPath] = useState("/root");
  const bouton = useRef<HTMLButtonElement>(null);

  // The extension that brings remote workspaces, whichever it is: the first
  // one declaring a `chat.workspaces` slot or a remote-workspace capability.
  const workspaceSlots = getSlotContributions(extensions, "chat.workspaces");
  const remoteProvider =
    extensions.find((e) => e.enabled && workspaceSlots.some((s) => s.extensionId === e.id)) ??
    extensions.find(
      (e) =>
        e.enabled &&
        (e.capabilities?.includes("ssh-remote-exec") ||
          e.capabilities?.includes("remote-workspace")),
    );
  const hasSshExtension = remoteProvider !== undefined;

  useEffect(() => {
    if (!open) return;
    core
      .listProjects()
      .then((list) => setProjects(list.filter((p) => p.path !== FREE_CHAT_PATH)))
      .catch(echecJournalise("WorkspacePicker : listProjects"));
    setSshWorkspaces(loadSavedSshWorkspaces());
  }, [open]);

  /** Un choix est fait : le menu se ferme et le focus revient à son bouton. */
  function refermer() {
    bouton.current?.focus();
    fermer();
  }

  function handleSaveNewSsh() {
    const name = sshName.trim() || sshHost.trim() || "Serveur SSH";
    const host = sshHost.trim();
    const user = sshUser.trim() || "root";
    const targetPath = sshPath.trim() || "~";
    if (!host) return;

    const address = `${user}@${host}:${targetPath}`;
    const newTarget: ExtensionWorkspaceTarget = {
      id: `ssh_${Date.now()}`,
      name,
      address,
      extensionId: remoteProvider?.name ?? "",
    };

    const updated = [...sshWorkspaces, newTarget];
    setSshWorkspaces(updated);
    saveSshWorkspaces(updated);

    onChange({
      kind: "ssh",
      id: newTarget.id,
      label: newTarget.name,
      path: newTarget.address,
      extensionId: newTarget.extensionId,
    });

    setAddSshModalOpen(false);
    setSshName("");
    setSshHost("");
    setSshUser("root");
    setSshPath("/root");
  }

  function handleRemoveSsh(id: string) {
    const updated = sshWorkspaces.filter((s) => s.id !== id);
    setSshWorkspaces(updated);
    saveSshWorkspaces(updated);
    if (value.kind === "ssh" && value.id === id) {
      onChange({ kind: "none", id: null, label: "Dossier de travail", path: null });
    }
  }

  const isCustomSelected =
    (value.kind === "local" || value.kind === "ssh" || value.kind === "remote") &&
    Boolean(
      value.id ||
        (value.label &&
          value.label !== "Temporaire" &&
          value.label !== "Dossier de travail" &&
          value.label !== "None"),
    );

  const displayIcon: IconName =
    value.kind === "ssh" ? "server" : value.kind === "remote" ? "server" : "project";
  const displayLabel = value.label || "Dossier de travail";
  const displayTitle = value.path ?? value.label;

  return (
    <div className="locaryn-ws">
      <button
        ref={bouton}
        type="button"
        className={`locaryn-reglage-bouton${isCustomSelected ? " is-choisi" : ""}`}
        onClick={() => (open ? fermer() : ouvrir(true))}
        aria-haspopup="menu"
        aria-expanded={open}
        data-menu-trigger=""
        title={displayTitle}
      >
        <Icon name={displayIcon} size={15} />
        <span className="locaryn-reglage-valeur">{displayLabel}</span>
      </button>

      {open && (
        <div
          ref={focusPremiereEntree}
          className="locaryn-ws-menu"
          role="menu"
          tabIndex={-1}
          onKeyDown={navigationMenu}
        >
          {/* ── Dossiers locaux ── */}
          <div className="locaryn-ws-sep">Dossiers locaux</div>

          {onAddProject && (
            <button
              type="button"
              role="menuitem"
              className="locaryn-ws-item"
              onClick={() => {
                refermer();
                onAddProject();
              }}
            >
              <Icon name="plus" size={16} />
              <span className="locaryn-ws-item-text">
                <span>Ouvrir un dossier local</span>
                <span className="locaryn-ws-item-hint">Choisir un dossier sur cette machine</span>
              </span>
            </button>
          )}

          {projects.map((p) => (
            <button
              key={p.id}
              type="button"
              role="menuitem"
              className={`locaryn-ws-item${value.kind === "local" && value.id === p.id ? " locaryn-active" : ""}`}
              onClick={() => {
                onChange({ kind: "local", id: p.id, label: p.name, path: p.path });
                refermer();
              }}
              title={p.path}
            >
              <Icon name="project" size={16} />
              <span className="locaryn-ws-item-text">
                <span>{p.name}</span>
                <span className="locaryn-ws-item-hint">{p.path}</span>
              </span>
            </button>
          ))}

          {/* ── Emplacements distants, apportés par l'extension qui les fournit ── */}
          {hasSshExtension && (
            <>
              <div className="locaryn-ws-sep">
                Emplacements SSH ({remoteProvider?.display_name || remoteProvider?.name})
              </div>

              <button
                type="button"
                role="menuitem"
                className="locaryn-ws-item"
                onClick={() => {
                  refermer();
                  setAddSshModalOpen(true);
                }}
              >
                <Icon name="plus" size={16} />
                <span className="locaryn-ws-item-text">
                  <span>Ajouter un emplacement SSH</span>
                  <span className="locaryn-ws-item-hint">
                    Définir un serveur et dossier distant pour le chat
                  </span>
                </span>
              </button>

              {sshWorkspaces.map((s) => (
                <div
                  key={s.id}
                  className={`locaryn-ws-item${value.kind === "ssh" && value.id === s.id ? " locaryn-active" : ""}`}
                >
                  <button
                    type="button"
                    role="menuitem"
                    className="locaryn-ws-item-choix"
                    title={s.address}
                    onClick={() => {
                      onChange({
                        kind: "ssh",
                        id: s.id,
                        label: s.name,
                        path: s.address,
                        extensionId: s.extensionId,
                      });
                      refermer();
                    }}
                  >
                    <Icon name="server" size={16} />
                    <span className="locaryn-ws-item-text" data-no-translate>
                      <span>{s.name}</span>
                      <span className="locaryn-ws-item-hint">{s.address}</span>
                    </span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="locaryn-icon-btn"
                    onClick={() => handleRemoveSsh(s.id)}
                    aria-label={`Retirer ${s.name}`}
                    title="Retirer cet emplacement"
                  >
                    <Icon name="close" size={16} />
                  </button>
                </div>
              ))}
            </>
          )}

          {/* ── Serveur distant / Mode client ── */}
          {cloudConnected && (
            <>
              <div className="locaryn-ws-sep">Serveur distant</div>

              <button
                type="button"
                role="menuitem"
                className={`locaryn-ws-item${value.kind === "remote" ? " locaryn-active" : ""}`}
                onClick={() => {
                  onChange({
                    kind: "remote",
                    id: "remote",
                    label: remoteServerName ? `Serveur (${remoteServerName})` : "Serveur distant",
                    path: "remote://server",
                  });
                  refermer();
                }}
                title="Exécuter et travailler dans l'environnement du serveur distant"
              >
                <Icon name="server" size={16} />
                <span className="locaryn-ws-item-text">
                  <span>
                    {remoteServerName ? `Serveur ${remoteServerName}` : "Serveur distant"}{" "}
                    (Connecté)
                  </span>
                  <span className="locaryn-ws-item-hint">
                    Environnement de travail du serveur distant
                  </span>
                </span>
              </button>
            </>
          )}

          {/* ── Réinitialiser (Conversation libre) ── */}
          {isCustomSelected && (
            <>
              <div className="locaryn-ws-sep">Réinitialiser</div>
              <button
                type="button"
                role="menuitem"
                className="locaryn-ws-item"
                onClick={() => {
                  onChange({ kind: "none", id: null, label: "Dossier de travail", path: null });
                  refermer();
                }}
              >
                <Icon name="close" size={16} />
                <span className="locaryn-ws-item-text">
                  <span>Aucun dossier spécifique</span>
                  <span className="locaryn-ws-item-hint">
                    Conversation libre sans dossier assigné
                  </span>
                </span>
              </button>
            </>
          )}
        </div>
      )}

      {/* Modal d'ajout rapide d'emplacement SSH */}
      {addSshModalOpen && (
        <ModalShell
          onClose={() => setAddSshModalOpen(false)}
          label="Ajouter un emplacement de travail SSH"
          style={{ width: 440 }}
        >
          <h3 className="lo-groupe-titre">Ajouter un emplacement de travail SSH</h3>
          <form
            className="lo-formulaire"
            onSubmit={(e) => {
              e.preventDefault();
              handleSaveNewSsh();
            }}
          >
            <label className="lo-large">
              Nom
              <input
                className="locaryn-input"
                placeholder="ex: Serveur Prod"
                value={sshName}
                onChange={(e) => setSshName(e.target.value)}
              />
            </label>
            <label>
              Utilisateur
              <input
                className="locaryn-input"
                placeholder="ubuntu"
                value={sshUser}
                onChange={(e) => setSshUser(e.target.value)}
              />
            </label>
            <label>
              Hôte / IP
              <input
                className="locaryn-input"
                placeholder="192.168.1.100 ou srv.domaine.com"
                value={sshHost}
                onChange={(e) => setSshHost(e.target.value)}
              />
            </label>
            <label className="lo-large">
              Répertoire distant cible
              <input
                className="locaryn-input"
                placeholder="/var/www/mon-projet ou /root"
                value={sshPath}
                onChange={(e) => setSshPath(e.target.value)}
              />
            </label>
            <div className="lo-large lo-fin">
              <button
                type="button"
                className="locaryn-btn-ghost"
                onClick={() => setAddSshModalOpen(false)}
              >
                Annuler
              </button>
              <button type="submit" className="locaryn-btn-primary" disabled={!sshHost.trim()}>
                Sélectionner cet emplacement
              </button>
            </div>
          </form>
        </ModalShell>
      )}
    </div>
  );
}
