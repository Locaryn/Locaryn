import { useCallback, useEffect, useMemo, useState } from "react";
import { type McpServerInfo, type McpToolInfo, core } from "../lib/core";
import { ModalShell } from "./ModalShell";
import { ChampRecherche } from "./reglages/ChampRecherche";
import { LigneBascule } from "./reglages/Reglage";

type Props = {
  server: McpServerInfo;
  onClose: () => void;
  /** Après un démarrage ou un changement : l'écran parent rafraîchit sa liste. */
  onChanged: () => void;
};

function messageOf(e: unknown): string {
  return String(e).replace(/^Error:\s*/, "");
}

/**
 * Les outils qu'un connecteur MCP offre au modèle, avec une case par outil.
 *
 * Décocher un outil l'interdit au modèle : il ne lui est pas proposé et un appel
 * qui le viserait quand même est refusé. C'est le moyen de garder un connecteur
 * utile (lire, créer) tout en fermant ce qui détruit (tout effacer, écraser).
 * Le choix s'enregistre à chaque case, sans bouton de validation.
 */
export function McpToolsDialog({ server, onClose, onChanged }: Props) {
  const [tools, setTools] = useState<McpToolInfo[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState("");

  const load = useCallback(async () => {
    setError(null);
    try {
      setTools(await core.listMcpTools(server.name));
    } catch (e) {
      setTools(null);
      setError(messageOf(e));
    }
  }, [server.name]);

  useEffect(() => {
    if (server.running) void load();
  }, [server.running, load]);

  async function startAndLoad() {
    setBusy(true);
    setError(null);
    try {
      await core.startMcpServer(server.name);
      onChanged();
      await load();
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(false);
    }
  }

  /** Enregistre la nouvelle liste ; en cas d'échec, remet l'état d'avant. */
  async function apply(next: McpToolInfo[]) {
    const previous = tools;
    setTools(next);
    try {
      await core.setMcpDisabledTools(
        server.name,
        next.filter((t) => !t.enabled).map((t) => t.name),
      );
      onChanged();
    } catch (e) {
      setTools(previous);
      setError(messageOf(e));
    }
  }

  const visible = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!tools) return [];
    if (!q) return tools;
    return tools.filter(
      (t) => t.name.toLowerCase().includes(q) || (t.description ?? "").toLowerCase().includes(q),
    );
  }, [tools, filter]);

  function toggle(name: string) {
    if (!tools) return;
    void apply(tools.map((t) => (t.name === name ? { ...t, enabled: !t.enabled } : t)));
  }

  function setAll(enabled: boolean) {
    if (!tools) return;
    const shown = new Set(visible.map((t) => t.name));
    void apply(tools.map((t) => (shown.has(t.name) ? { ...t, enabled } : t)));
  }

  const enabledCount = tools?.filter((t) => t.enabled).length ?? 0;

  return (
    <ModalShell label={`Outils de ${server.name}`} onClose={onClose} style={{ width: 640 }}>
      <h3 className="lo-groupe-titre">{`Outils de ${server.name}`}</h3>
      <p className="lo-regle-aide">Le modèle ne peut appeler que ceux qui sont allumés.</p>
      {error && <div className="locaryn-vp-error">{error}</div>}
      {!server.running && !tools && (
        <div className="lo-vide">
          <p>Ce connecteur est arrêté. Sa liste d'outils vient de lui.</p>
          <button
            type="button"
            className="locaryn-btn-primary"
            disabled={busy}
            onClick={() => void startAndLoad()}
          >
            {busy ? "Démarrage…" : "Démarrer"}
          </button>
        </div>
      )}
      {server.running && !tools && !error && (
        <p className="lo-vide" role="status">
          Lecture des outils…
        </p>
      )}
      {tools && (
        <>
          <div className="lo-barre">
            <ChampRecherche valeur={filter} libelle="Chercher un outil" onChange={setFilter} />
            <span className="lo-regle-aide" aria-live="polite">
              {`${enabledCount} sur ${tools.length} activés`}
            </span>
            <button type="button" className="locaryn-btn-ghost" onClick={() => setAll(true)}>
              Tout activer
            </button>
            <button type="button" className="locaryn-btn-ghost" onClick={() => setAll(false)}>
              Tout couper
            </button>
          </div>
          <div className="lo-choix-liste">
            {visible.map((t) => (
              <Outil key={t.name} outil={t} onChange={() => toggle(t.name)} />
            ))}
            {visible.length === 0 && <p className="lo-vide">Aucun outil ne correspond.</p>}
          </div>
        </>
      )}
      <div className="lo-fin">
        <button type="button" className="locaryn-btn-ghost" onClick={onClose}>
          Fermer
        </button>
      </div>
    </ModalShell>
  );
}

function Outil({ outil: t, onChange }: { outil: McpToolInfo; onChange: () => void }) {
  return (
    <LigneBascule
      nom={
        <span title={`Autoriser l'outil ${t.name}`} data-no-translate>
          {t.name}
        </span>
      }
      aide={
        <>
          {t.description && (
            <span className="lo-une-ligne" title={t.description}>
              {t.description}
            </span>
          )}
          {t.destructive && <span className="lo-erreur">Peut effacer ou écraser</span>}
          {t.read_only && <span className="lo-discret">Lecture seule</span>}
        </>
      }
      actif={t.enabled}
      onChange={onChange}
    />
  );
}
