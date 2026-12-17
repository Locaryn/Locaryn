import { Icon, isIconName } from "@locaryn/ui-core";
import { useCallback, useEffect, useMemo, useState } from "react";
import { type ConnectorType, type ImportMcpResult, type McpServerInfo, core } from "../lib/core";
import { McpJsonImport } from "./McpJsonImport";
import { McpToolsDialog } from "./McpToolsDialog";
import { ModalShell } from "./ModalShell";

import { confirmer } from "../lib/dialog";
type ConnectorFilter = "all" | "connection" | "mcp";

/** L'entrée « personnalisé » du service : décrite en phrase, jamais en carte. */
const MCP_CUSTOM_TYPE = "mcp_custom";

function isMcpType(type: ConnectorType): boolean {
  return type.category === "extension" || type.type_id.startsWith("mcp");
}

function connectorCategoryLabel(type: ConnectorType): string {
  return isMcpType(type) ? "Connecteur MCP" : "Connecteur";
}

type EtatConnecteur = "connecte" | "attente" | "arrete";

/** Connecté, démarré mais son application n'est pas ouverte, ou arrêté. */
function etatMcp(m: McpServerInfo): EtatConnecteur {
  if (!m.running) return "arrete";
  return m.companion && !m.companion.running ? "attente" : "connecte";
}

const ORDRE_ETAT: Record<EtatConnecteur, number> = { connecte: 0, attente: 1, arrete: 2 };

/** Les connectés d'abord : ce sont ceux que le modèle peut utiliser. */
function trierMcp(liste: McpServerInfo[]): McpServerInfo[] {
  return [...liste].sort((a, b) => ORDRE_ETAT[etatMcp(a)] - ORDRE_ETAT[etatMcp(b)]);
}

function resumeMcp(liste: McpServerInfo[]): string {
  const n = (e: EtatConnecteur) => liste.filter((m) => etatMcp(m) === e).length;
  const morceaux = [
    `${n("connecte")} connecté${n("connecte") > 1 ? "s" : ""}`,
    n("attente") > 0 ? `${n("attente")} en attente de son application` : "",
    n("arrete") > 0 ? `${n("arrete")} arrêté${n("arrete") > 1 ? "s" : ""}` : "",
  ];
  return morceaux.filter(Boolean).join(" · ");
}

/** L'état écrit en toutes lettres, pas seulement une couleur. */
function EtatMcp({ server }: { server: McpServerInfo }) {
  const etat = etatMcp(server);
  const libelle =
    etat === "connecte"
      ? "Connecté"
      : etat === "attente"
        ? `${server.companion?.name ?? "Application"} fermé`
        : "Arrêté";
  const icone = etat === "connecte" ? "check-circle" : etat === "attente" ? "warning" : "minus";
  return (
    <span className={`locaryn-mcp-etat locaryn-mcp-etat-${etat}`}>
      <Icon name={icone} size={13} />
      {libelle}
    </span>
  );
}

export function ConnectorsSettings() {
  const [tab, setTab] = useState<"browse" | "installed">("browse");
  const [categoryFilter, setCategoryFilter] = useState<ConnectorFilter>("all");
  const [types, setTypes] = useState<ConnectorType[]>([]);

  // Custom MCP Modal state
  const [mcpFormOpen, setMcpFormOpen] = useState(false);
  const [mcpMode, setMcpMode] = useState<"json" | "form">("json");
  // Le connecteur dont on règle les outils (liste, cases à cocher).
  const [toolsFor, setToolsFor] = useState<string | null>(null);
  const [mcpName, setMcpName] = useState("");
  const [mcpType, setMcpType] = useState<"stdio" | "http">("stdio");
  const [mcpCommand, setMcpCommand] = useState("");
  const [mcpEnv, setMcpEnv] = useState("");
  const [mcpEnvError, setMcpEnvError] = useState<string | null>(null);
  const [mcpServers, setMcpServers] = useState<McpServerInfo[]>([]);
  const [mcpBusy, setMcpBusy] = useState<string | null>(null);
  const [mcpError, setMcpError] = useState<string | null>(null);
  // « Catalogue des connecteurs » (nom de code : allègement) : désactivé par
  // défaut, le modèle voit toutes les commandes de ses connecteurs. Activé, il
  // voit un connecteur par ligne et charge ses commandes à la demande — les
  // petits modèles ne noient pas leur fenêtre sous des définitions inutiles.
  const [alleger, setAlleger] = useState<boolean | null>(null);
  useEffect(() => {
    core
      .outilsAlleges()
      .then(setAlleger)
      .catch((e: unknown) => console.warn("réglage des outils illisible :", e));
  }, []);
  async function basculerAllegement() {
    if (alleger === null) return;
    try {
      setAlleger(await core.definirOutilsAlleges(!alleger));
    } catch (e) {
      setMcpError(String(e).replace(/^Error:\s*/, ""));
    }
  }

  const refresh = useCallback(async () => {
    try {
      setMcpServers(await core.listMcpServers());
    } catch {
      setMcpServers([]);
    }
  }, []);

  useEffect(() => {
    core
      .listConnectorTypes()
      .then(setTypes)
      .catch(() => setTypes([]));
    refresh();
  }, [refresh]);

  // L'état d'un connecteur change sans l'application : un logiciel qu'on
  // ouvre ou qu'on ferme, un serveur qui s'arrête. Tant que l'écran est
  // ouvert, il se relit — et à chaque retour sur la fenêtre.
  useEffect(() => {
    const id = window.setInterval(() => void refresh(), 10_000);
    const auRetour = () => void refresh();
    window.addEventListener("focus", auRetour);
    return () => {
      window.clearInterval(id);
      window.removeEventListener("focus", auRetour);
    };
  }, [refresh]);

  async function saveCustomMcp() {
    const name = mcpName.trim();
    const target = mcpCommand.trim();
    if (!name || !target || nomErreur) return;
    // Le JSON est validé ici, avant d'aller chez Rust : le message exact reste
    // affiché dans la modale, au bon endroit, et rien ne s'enregistre à moitié.
    let env: Record<string, string> = {};
    const rawEnv = mcpEnv.trim();
    if (rawEnv) {
      let parsed: unknown;
      try {
        parsed = JSON.parse(rawEnv);
      } catch {
        setMcpEnvError('JSON invalide — attendu un objet, ex. { "API_KEY": "…" }');
        return;
      }
      const entries = Object.entries(parsed ?? {});
      if (
        typeof parsed !== "object" ||
        parsed === null ||
        Array.isArray(parsed) ||
        !entries.every(([, v]) => typeof v === "string")
      ) {
        setMcpEnvError("JSON invalide — attendu un objet dont les valeurs sont des chaînes.");
        return;
      }
      env = Object.fromEntries(entries);
    }
    setMcpBusy("__add__");
    setMcpError(null);
    try {
      setMcpServers(
        await core.addMcpServer({ name, transport: mcpType, target, env, autoStart: true }),
      );
      try {
        await core.startMcpServer(name);
      } catch (e) {
        setMcpError(String(e));
      }
      setMcpServers(await core.listMcpServers());
      setMcpFormOpen(false);
      setMcpName("");
      setMcpCommand("");
      setMcpEnv("");
      setTab("installed");
    } catch (e) {
      setMcpError(String(e));
    } finally {
      setMcpBusy(null);
    }
  }

  function onMcpImported(result: ImportMcpResult) {
    setMcpServers(result.servers);
    setMcpError(result.errors.length > 0 ? result.errors.join(" ") : null);
    setMcpFormOpen(false);
    setTab("installed");
  }

  async function toggleMcp(server: McpServerInfo) {
    setMcpBusy(server.name);
    setMcpError(null);
    try {
      if (server.running) {
        await core.stopMcpServer(server.name);
      } else {
        await core.startMcpServer(server.name);
      }
      setMcpServers(await core.listMcpServers());
    } catch (e) {
      setMcpError(String(e));
    } finally {
      setMcpBusy(null);
    }
  }

  async function removeMcp(server: McpServerInfo) {
    if (!(await confirmer(`Retirer « ${server.name} » ?`))) return;
    setMcpBusy(server.name);
    try {
      setMcpServers(await core.removeMcpServer(server.name));
    } catch (e) {
      setMcpError(String(e));
    } finally {
      setMcpBusy(null);
    }
  }

  // La carte « Connecteur MCP Personnalisé » n'a pas sa place dans la grille :
  // le bouton d'ajout au-dessus ouvre déjà la même modale, et une carte qui
  // répète ce bouton faisait croire à deux façons d'ajouter. Son texte reste,
  // en phrase sous le bouton — une explication, pas un second appel à l'action.
  const customType = useMemo(() => types.find((t) => t.type_id === MCP_CUSTOM_TYPE), [types]);
  const connectorTypes = types.filter(
    (t) => t.type_id !== MCP_CUSTOM_TYPE && (t.category === "connector" || isMcpType(t)),
  );
  const filteredTypes = connectorTypes.filter((t) => {
    if (categoryFilter === "all") return true;
    return categoryFilter === "mcp" ? isMcpType(t) : !isMcpType(t);
  });
  const activeCount = mcpServers.length;

  // Le nom devient un segment des noms d'outils que voit le modèle
  // (`mcp__<nom>__<outil>`) : la même règle que Rust, dite à la frappe
  // plutôt qu'à l'enregistrement — un champ vide n'est pas une erreur,
  // c'est juste un formulaire pas encore rempli.
  const nomPropre = mcpName.trim();
  const nomErreur =
    nomPropre && !/^[A-Za-z0-9_-]+$/.test(nomPropre)
      ? "Le nom ne peut contenir que des lettres, des chiffres, « - » et « _ »."
      : null;

  return (
    <div className="locaryn-conn-settings">
      <div className="locaryn-connector-intro">
        <div>
          <h3>Connecteurs MCP</h3>
          <p>
            Les <strong>Connecteurs MCP</strong> exposent des outils, contextes et accès de données
            externes (bases de données, fichiers, APIs distantes) directement aux modèles d'IA via
            le standard Model Context Protocol. Contrairement aux <em>Plugins</em>, ils n'injectent
            pas d'écrans ou de composants graphiques dans l'application hôte.
          </p>
        </div>
        <div className="locaryn-connector-legend" aria-label="Familles de connecteurs">
          <span title="Passerelle technique d'outils pour les modèles de langage">
            <strong>Connecteur MCP</strong> · outils exposés à l'agent
          </span>
          <span title="Accès réseau ou machine sans modification d'UI">
            <strong>Connecteur</strong> · pont de données ou service
          </span>
        </div>
      </div>
      <div className="locaryn-conn-budget">
        <div className="locaryn-conn-budget-text">
          <strong>Catalogue des connecteurs</strong>
          <p>
            Désactivé : le modèle reçoit d'un coup toutes les commandes des connecteurs actifs.
            Activé : il reçoit d'abord une ligne par connecteur — son nom, ce qu'il fait, combien de
            commandes — et charge un connecteur entier quand la demande le désigne. Les connecteurs
            cités avec « @ » restent toujours chargés, et les outils intégrés aussi. Utile avec les
            petits modèles, qui se perdent dans des listes de commandes. Pour retirer un outil
            précis, utilisez « Configurer » sur son connecteur.
          </p>
          <p>
            Mode économe : activé, il retire aussi l'instantané du projet joint à chaque message
            (liste et contenu des petits fichiers). Moins de jetons par requête sur un gros projet,
            mais davantage d'allers-retours.
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={alleger === true}
          aria-label="Catalogue des connecteurs"
          className={`locaryn-switch${alleger ? " locaryn-switch-on" : ""}`}
          disabled={alleger === null}
          onClick={() => void basculerAllegement()}
        >
          <span className="locaryn-switch-knob" aria-hidden="true" />
        </button>
      </div>
      <div
        className="locaryn-store-tabs"
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          marginBottom: "16px",
        }}
      >
        <div style={{ display: "flex", gap: "8px" }}>
          <button
            type="button"
            className={`locaryn-tab-btn${tab === "browse" ? " locaryn-active" : ""}`}
            onClick={() => setTab("browse")}
          >
            Catalogue
          </button>
          <button
            type="button"
            className={`locaryn-tab-btn${tab === "installed" ? " locaryn-active" : ""}`}
            onClick={() => setTab("installed")}
          >
            Configurés ({activeCount})
          </button>
        </div>

        {tab === "browse" && (
          <div style={{ display: "flex", gap: "6px" }}>
            <button
              type="button"
              className={`locaryn-filter-btn${categoryFilter === "all" ? " locaryn-active" : ""}`}
              onClick={() => setCategoryFilter("all")}
            >
              Tous
            </button>
            <button
              type="button"
              className={`locaryn-filter-btn${categoryFilter === "mcp" ? " locaryn-active" : ""}`}
              onClick={() => setCategoryFilter("mcp")}
            >
              Connecteurs MCP
            </button>
            <button
              type="button"
              className={`locaryn-filter-btn${categoryFilter === "connection" ? " locaryn-active" : ""}`}
              onClick={() => setCategoryFilter("connection")}
            >
              Connexions
            </button>
          </div>
        )}
      </div>

      {tab === "browse" ? (
        <>
          <div className="locaryn-connector-add-row" style={{ marginBottom: "16px" }}>
            <button
              type="button"
              className="locaryn-btn-primary"
              onClick={() => {
                setMcpError(null);
                setMcpEnvError(null);
                setMcpFormOpen(true);
              }}
            >
              + Ajouter un connecteur MCP personnalisé…
            </button>
          </div>

          {customType && (
            <p className="locaryn-field-hint" style={{ margin: "-4px 0 16px", maxWidth: "720px" }}>
              <strong>{customType.display_name}</strong> — {customType.summary}
            </p>
          )}

          <div className="locaryn-model-grid">
            {filteredTypes.map((t) => {
              const isMcp = isMcpType(t);
              return (
                <div key={t.type_id} className="locaryn-box-card">
                  <div className="locaryn-box-head">
                    <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                      <span className="locaryn-connector-icon">
                        {/* Le service renvoie un nom du jeu ; tout le reste
                            retombe sur la prise, jamais sur du texte brut. */}
                        <Icon name={isIconName(t.icon) ? t.icon : "extensions"} size={16} />
                      </span>
                      <div>
                        <h3 className="locaryn-box-name">{t.display_name}</h3>
                        <span className="locaryn-box-brand">{connectorCategoryLabel(t)}</span>
                      </div>
                    </div>
                    {t.source === "built-in" && (
                      <span className="locaryn-badge-builtin">Intégré</span>
                    )}
                  </div>
                  <p className="locaryn-box-desc">{t.summary}</p>
                  {t.install_hint && (
                    <code className="locaryn-connector-cmd" title="Commande par défaut">
                      {t.install_hint}
                    </code>
                  )}

                  {/* Une carte MCP n'a plus d'action : l'ajout passe par le
                      bouton du haut, une seule porte vers la modale. */}
                  {!isMcp && (
                    <div
                      style={{
                        marginTop: "auto",
                        paddingTop: "12px",
                        borderTop: "1px solid var(--border)",
                        display: "flex",
                        justifyContent: "flex-end",
                      }}
                    >
                      <button type="button" className="locaryn-btn-ghost" disabled>
                        Bientôt disponible
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </>
      ) : (
        <div>
          <h3 style={{ fontSize: "var(--text-md)", marginBottom: "12px" }}>
            Connecteurs MCP ({mcpServers.length})
          </h3>
          {activeCount === 0 ? (
            <div className="locaryn-card" style={{ padding: 20, marginBottom: 28 }}>
              <strong>Aucun connecteur MCP configuré</strong>
              <p className="locaryn-field-hint" style={{ margin: "6px 0 14px" }}>
                Une carte du catalogue décrit une possibilité ; elle n'est comptée ici qu'après
                l'enregistrement d'un connecteur MCP.
              </p>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <button
                  type="button"
                  className="locaryn-btn-primary"
                  onClick={() => setTab("browse")}
                >
                  Parcourir le catalogue
                </button>
                <button
                  type="button"
                  className="locaryn-btn-ghost"
                  onClick={() => {
                    setMcpError(null);
                    setMcpEnvError(null);
                    setMcpFormOpen(true);
                  }}
                >
                  Ajouter un connecteur MCP
                </button>
              </div>
            </div>
          ) : null}

          {mcpServers.length > 0 && <p className="locaryn-mcp-resume">{resumeMcp(mcpServers)}</p>}
          {mcpServers.length > 0 && (
            <div className="locaryn-model-grid" style={{ marginBottom: "28px" }}>
              {trierMcp(mcpServers).map((m) => (
                <div key={m.name} className={`locaryn-box-card locaryn-mcp-card-${etatMcp(m)}`}>
                  <div className="locaryn-box-head">
                    <div>
                      <h3 className="locaryn-box-name">{m.name}</h3>
                      <span className="locaryn-box-brand">{m.transport}</span>
                    </div>
                    <EtatMcp server={m} />
                  </div>
                  <code className="locaryn-connector-cmd">{m.target}</code>
                  {m.env && Object.keys(m.env).length > 0 && (
                    <code
                      className="locaryn-connector-cmd"
                      title="Variables d'environnement : les valeurs restent masquées, ce sont souvent des clés d'API"
                    >
                      {Object.keys(m.env).length <= 4
                        ? Object.keys(m.env).join(", ")
                        : `${Object.keys(m.env).length} variables d'environnement`}
                    </code>
                  )}
                  <p className="locaryn-box-desc">
                    {m.running
                      ? m.tools.length > 0
                        ? `${m.tools.length} outil${m.tools.length > 1 ? "s" : ""} : ${m.tools.slice(0, 4).join(", ")}${m.tools.length > 4 ? "…" : ""}`
                        : "Démarré, mais ce serveur n'annonce aucun outil."
                      : "Arrêté."}
                  </p>
                  {m.running && m.companion && !m.companion.running && (
                    <p
                      className="locaryn-box-desc"
                      style={{ color: "var(--warning, var(--danger))" }}
                    >
                      {m.companion.name} n'est pas ouvert : ses outils ne répondront pas. Ouvrez{" "}
                      {m.companion.name}, l'état se met à jour tout seul.
                    </p>
                  )}
                  <div
                    style={{
                      marginTop: "auto",
                      paddingTop: "12px",
                      borderTop: "1px solid var(--border)",
                      display: "flex",
                      justifyContent: "space-between",
                    }}
                  >
                    <button
                      type="button"
                      className="locaryn-btn-ghost"
                      style={{ color: "var(--danger)", fontSize: "12px" }}
                      disabled={mcpBusy === m.name}
                      onClick={() => removeMcp(m)}
                    >
                      Retirer
                    </button>
                    <div style={{ display: "flex", gap: "8px" }}>
                      <button
                        type="button"
                        className="locaryn-btn-ghost"
                        title="Voir les outils que le modèle peut appeler, et en interdire certains"
                        onClick={() => setToolsFor(m.name)}
                      >
                        Configurer
                        {(m.disabled_tools?.length ?? 0) > 0 && (
                          <span className="locaryn-mcp-tools-badge">
                            {m.disabled_tools?.length} off
                          </span>
                        )}
                      </button>
                      <button
                        type="button"
                        className={`locaryn-btn-${m.running ? "ghost" : "primary"}`}
                        disabled={mcpBusy === m.name}
                        onClick={() => toggleMcp(m)}
                      >
                        {mcpBusy === m.name ? "…" : m.running ? "Arrêter" : "Démarrer"}
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
          {mcpError && (
            <div className="locaryn-vp-error" style={{ marginBottom: "28px" }}>
              {mcpError}
            </div>
          )}
        </div>
      )}

      {toolsFor && mcpServers.find((s) => s.name === toolsFor) && (
        <McpToolsDialog
          server={mcpServers.find((s) => s.name === toolsFor) as McpServerInfo}
          onClose={() => setToolsFor(null)}
          onChanged={() => void refresh()}
        />
      )}

      {/* Custom MCP Modal */}
      {mcpFormOpen && (
        <ModalShell
          label="Ajouter un connecteur MCP"
          onClose={() => setMcpFormOpen(false)}
          style={{ maxWidth: 540 }}
        >
          <div className="locaryn-mcp-modes" role="tablist" aria-label="Mode d'ajout">
            <button
              type="button"
              role="tab"
              aria-selected={mcpMode === "json"}
              className={`locaryn-tab-btn${mcpMode === "json" ? " locaryn-active" : ""}`}
              onClick={() => setMcpMode("json")}
            >
              Coller du JSON
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mcpMode === "form"}
              className={`locaryn-tab-btn${mcpMode === "form" ? " locaryn-active" : ""}`}
              onClick={() => setMcpMode("form")}
            >
              Formulaire
            </button>
          </div>
          {mcpMode === "json" ? (
            <McpJsonImport onDone={onMcpImported} onCancel={() => setMcpFormOpen(false)} />
          ) : (
            <>
              {mcpError && <div className="locaryn-vp-error">{mcpError}</div>}
              <div className="locaryn-field">
                <label htmlFor="mcp-name" className="locaryn-field-label">
                  Nom du connecteur MCP
                </label>
                <input
                  id="mcp-name"
                  className="locaryn-input"
                  placeholder="graphify"
                  value={mcpName}
                  onChange={(e) => setMcpName(e.target.value)}
                />
                {nomErreur ? (
                  <p className="locaryn-field-hint" style={{ color: "var(--danger)" }}>
                    {nomErreur}
                  </p>
                ) : (
                  <p className="locaryn-field-hint">
                    Ce nom préfixe les outils vus par le modèle : lettres, chiffres, « - » et « _ »
                    uniquement.
                  </p>
                )}
              </div>
              <div className="locaryn-field">
                <label htmlFor="mcp-transport" className="locaryn-field-label">
                  Protocole Transport
                </label>
                <select
                  id="mcp-transport"
                  className="locaryn-select"
                  value={mcpType}
                  onChange={(e) => setMcpType(e.target.value as "stdio" | "http")}
                >
                  <option value="stdio">Commande locale (npx, uvx, python…)</option>
                  <option value="http">Adresse HTTP</option>
                </select>
              </div>
              <div className="locaryn-field">
                <label htmlFor="mcp-target" className="locaryn-field-label">
                  {mcpType === "stdio" ? "Commande à lancer" : "Adresse du serveur"}
                </label>
                <input
                  id="mcp-target"
                  className="locaryn-input"
                  placeholder={
                    mcpType === "stdio"
                      ? "npx -y @modelcontextprotocol/server-filesystem D:/Documents"
                      : "https://exemple.com/mcp"
                  }
                  value={mcpCommand}
                  onChange={(e) => setMcpCommand(e.target.value)}
                />
              </div>
              <div className="locaryn-field">
                <label htmlFor="mcp-env" className="locaryn-field-label">
                  Variables d'environnement (JSON, optionnel)
                </label>
                <textarea
                  id="mcp-env"
                  className="locaryn-input"
                  rows={4}
                  style={{ resize: "vertical", fontFamily: "monospace" }}
                  placeholder={'{ "API_KEY": "votre-clé" }'}
                  value={mcpEnv}
                  onChange={(e) => {
                    setMcpEnv(e.target.value);
                    setMcpEnvError(null);
                  }}
                />
                {mcpEnvError ? (
                  <p className="locaryn-field-hint" style={{ color: "var(--danger)" }}>
                    {mcpEnvError}
                  </p>
                ) : (
                  <p className="locaryn-field-hint">
                    Transmises au processus du serveur — c'est ici qu'une clé d'API se passe, pas
                    dans la commande.
                  </p>
                )}
              </div>
              <div
                className="locaryn-field-actions"
                style={{
                  marginTop: "16px",
                  display: "flex",
                  gap: "8px",
                  justifyContent: "flex-end",
                }}
              >
                <button
                  type="button"
                  className="locaryn-btn-ghost"
                  onClick={() => setMcpFormOpen(false)}
                >
                  Annuler
                </button>
                <button
                  type="button"
                  className="locaryn-btn-primary"
                  disabled={mcpBusy === "__add__"}
                  onClick={saveCustomMcp}
                >
                  {mcpBusy === "__add__" ? "Démarrage…" : "Enregistrer et démarrer"}
                </button>
              </div>
            </>
          )}
        </ModalShell>
      )}
    </div>
  );
}
