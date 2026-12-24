import { useCallback, useEffect, useMemo, useState } from "react";
import {
  type ExtensionConfig,
  type ExtensionField,
  type ExtensionMcpServer,
  type InstalledExtension,
  core,
} from "../lib/core";
import { ExtensionSecrets } from "./ExtensionSecrets";
import { ModalShell } from "./ModalShell";
import { ChampConfig, type ResultatAction } from "./extensions/ChampConfig";
import { type BrouillonServeur, ServeursExtension } from "./extensions/ServeursExtension";
import { GroupeReglages } from "./reglages/Reglage";

/**
 * Le formulaire de réglages d'une extension.
 *
 * Ce composant ne connaît aucune extension en particulier : il reçoit un
 * schéma déclaré par le manifeste et le dessine. C'est ce qui permet à une
 * extension d'ajouter ses propres réglages sans qu'une ligne soit écrite ici,
 * et à l'application de n'en garder aucune trace quand l'extension est
 * désinstallée — les valeurs vivent dans le dossier du plugin, pas ici.
 */

type Props = {
  extension: InstalledExtension;
  onClose: () => void;
};

const GENERAL = "Général";

let envSeq = 0;
/** Ce qu'un bouton d'action montre : le champ `message` d'un résultat JSON,
 *  sinon le texte tel quel. Un outil de morph répond en JSON ; la personne
 *  doit lire des étapes, pas un objet. */
export function messageDeResultat(texte: string): string {
  try {
    const v: unknown = JSON.parse(texte);
    if (v && typeof v === "object" && "message" in v) {
      const m = (v as { message: unknown }).message;
      if (typeof m === "string" && m.trim()) return m;
    }
  } catch {
    // Pas du JSON : le texte est déjà lisible.
  }
  return texte;
}

function nextEnvId(): string {
  envSeq += 1;
  return `env-${envSeq}`;
}

export function ExtensionConfigPanel({ extension, onClose }: Props) {
  const [config, setConfig] = useState<ExtensionConfig | null>(null);
  const [draft, setDraft] = useState<Record<string, unknown>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  /** Modèles installés, pour les champs `model`. */
  const [modeles, setModeles] = useState<string[]>([]);
  /** Champ `action` en cours d'exécution, et la réponse de l'outil par champ. */
  const [actionBusy, setActionBusy] = useState<string | null>(null);
  const [actionResult, setActionResult] = useState<Record<string, ResultatAction>>({});

  // Les serveurs MCP déclarés par l'extension : env + auto-start éditables,
  // à côté du formulaire de schéma. La commande/URL et le transport viennent
  // du fichier du plugin et ne sont pas modifiables ici.
  const [mcpServers, setMcpServers] = useState<ExtensionMcpServer[] | null>(null);
  const [mcpDrafts, setMcpDrafts] = useState<Record<string, BrouillonServeur>>({});
  const [mcpBusy, setMcpBusy] = useState(false);
  const [mcpError, setMcpError] = useState<string | null>(null);
  const [mcpSaved, setMcpSaved] = useState(false);

  const load = useCallback(async () => {
    try {
      const cfg = await core.getExtensionConfig(extension.id);
      setConfig(cfg);
      setDraft({ ...cfg.values });
    } catch (e) {
      setError(String(e));
    }
    // Non-fatal : un champ `model` sans liste n'est qu'un select vide — le
    // reste du formulaire vit sans lui.
    core
      .listModels("127.0.0.1")
      .then(setModeles)
      .catch((e) => {
        console.warn("[Extensions] modèles illisibles :", e);
        setModeles([]);
      });
    // Non-fatal : le formulaire de schéma fonctionne même si la lecture des
    // serveurs MCP échoue (extension sans serveur, fichier illisible…).
    try {
      const servers = await core.getExtensionMcpServers(extension.id);
      setMcpServers(servers);
      setMcpDrafts(
        Object.fromEntries(
          servers.map((s) => [
            s.name,
            {
              env: Object.entries(s.env).map(([key, value]) => ({
                id: nextEnvId(),
                key,
                value,
              })),
              auto_start: s.auto_start,
            },
          ]),
        ),
      );
    } catch (e) {
      console.warn("[Extensions] connecteurs illisibles :", e);
      setMcpServers([]);
    }
  }, [extension.id]);

  useEffect(() => {
    load();
  }, [load]);

  const dirty = useMemo(() => {
    if (!config) return false;
    return Object.keys(draft).some(
      (k) => JSON.stringify(draft[k]) !== JSON.stringify(config.values[k]),
    );
  }, [draft, config]);

  const groups = useMemo(() => {
    if (!config?.schema) return [];
    const map = new Map<string, [string, ExtensionField][]>();
    for (const [key, field] of Object.entries(config.schema)) {
      const g = field.group?.trim() || GENERAL;
      const list = map.get(g) ?? [];
      list.push([key, field]);
      map.set(g, list);
    }
    return [...map.entries()];
  }, [config]);

  async function save(): Promise<boolean> {
    setBusy(true);
    setError(null);
    try {
      const next = await core.setExtensionConfig(extension.id, draft);
      setConfig(next);
      setDraft({ ...next.values });
      setSaved(true);
      setTimeout(() => setSaved(false), 2500);
      return true;
    } catch (e) {
      setError(String(e));
      return false;
    } finally {
      setBusy(false);
    }
  }

  /** Un champ `action` : appelle l'outil de l'extension et montre sa réponse. */
  async function runAction(key: string, field: ExtensionField) {
    if (!field.tool) return;
    setActionBusy(key);
    try {
      // L'action lit les réglages enregistrés : un choix fait juste avant
      // (« Votre navigateur », par exemple) était ignoré tant qu'on n'avait
      // pas cliqué « Enregistrer ».
      if (dirty && !(await save())) {
        setActionResult((prev) => ({
          ...prev,
          [key]: { ok: false, text: "Réglages non enregistrés : action annulée." },
        }));
        return;
      }
      const text = messageDeResultat(await core.invokeExtensionTool(field.tool, {}));
      setActionResult((prev) => ({ ...prev, [key]: { ok: true, text } }));
    } catch (e) {
      setActionResult((prev) => ({ ...prev, [key]: { ok: false, text: String(e) } }));
    } finally {
      setActionBusy(null);
    }
  }

  function set(key: string, value: unknown) {
    setDraft((prev) => ({ ...prev, [key]: value }));
  }

  // --- Serveurs MCP : éditeur de variables d'environnement + auto-start -----

  function setEnvRow(server: string, index: number, key: string, value: string) {
    setMcpDrafts((prev) => {
      const rows = [...(prev[server]?.env ?? [])];
      rows[index] = { ...rows[index], key, value };
      return {
        ...prev,
        [server]: { env: rows, auto_start: prev[server]?.auto_start ?? false },
      };
    });
  }

  function addEnvRow(server: string) {
    setMcpDrafts((prev) => ({
      ...prev,
      [server]: {
        env: [...(prev[server]?.env ?? []), { id: nextEnvId(), key: "", value: "" }],
        auto_start: prev[server]?.auto_start ?? false,
      },
    }));
  }

  function removeEnvRow(server: string, index: number) {
    setMcpDrafts((prev) => {
      const rows = [...(prev[server]?.env ?? [])];
      rows.splice(index, 1);
      return {
        ...prev,
        [server]: { env: rows, auto_start: prev[server]?.auto_start ?? false },
      };
    });
  }

  function setAutoStart(server: string, value: boolean) {
    setMcpDrafts((prev) => ({
      ...prev,
      [server]: { env: prev[server]?.env ?? [], auto_start: value },
    }));
  }

  async function saveMcp() {
    if (!mcpServers) return;
    setMcpBusy(true);
    setMcpError(null);
    try {
      const servers: ExtensionMcpServer[] = mcpServers.map((s) => {
        const d = mcpDrafts[s.name] ?? { env: [], auto_start: s.auto_start };
        const env: Record<string, string> = {};
        for (const row of d.env) {
          if (row.key.trim()) env[row.key.trim()] = row.value;
        }
        return {
          name: s.name,
          transport: s.transport,
          target: s.target,
          env,
          auto_start: d.auto_start,
        };
      });
      const next = await core.setExtensionMcpServers(extension.id, servers);
      setMcpServers(next);
      setMcpDrafts(
        Object.fromEntries(
          next.map((s) => [
            s.name,
            {
              env: Object.entries(s.env).map(([key, value]) => ({
                id: nextEnvId(),
                key,
                value,
              })),
              auto_start: s.auto_start,
            },
          ]),
        ),
      );
      setMcpSaved(true);
      setTimeout(() => setMcpSaved(false), 2500);
    } catch (e) {
      setMcpError(String(e));
    } finally {
      setMcpBusy(false);
    }
  }

  const hasSchema = !!config?.schema && Object.keys(config.schema).length > 0;
  const vide = config !== null && !hasSchema && !config.secrets?.length && !mcpServers?.length;
  const nom = extension.display_name || extension.name;

  return (
    <ModalShell label={`Réglages de ${nom}`} onClose={onClose} style={{ width: 680 }}>
      <h3 className="lo-groupe-titre">{`Réglages de ${nom}`}</h3>
      <p className="lo-regle-aide" data-no-translate>
        {[`v${extension.version}`, extension.author].filter(Boolean).join(" · ")}
      </p>
      {error && <div className="locaryn-vp-error">{error}</div>}
      {!config && !error && (
        <p className="lo-vide" role="status">
          Chargement…
        </p>
      )}
      {vide && <p className="lo-vide">Rien à régler pour cette extension.</p>}

      {groups.map(([group, fields]) => (
        <GroupeReglages key={group} titre={groups.length > 1 ? group : undefined}>
          {fields.map(([key, field]) => (
            <ChampConfig
              key={key}
              cle={key}
              champ={field}
              valeur={draft[key]}
              modeles={modeles}
              onChange={(v) => set(key, v)}
              action={{
                occupe: actionBusy === key,
                resultat: actionResult[key],
                lancer: () => void runAction(key, field),
              }}
            />
          ))}
        </GroupeReglages>
      ))}
      {config?.secrets && config.secrets.length > 0 && (
        <ExtensionSecrets declares={config.secrets} />
      )}
      {mcpServers && (
        <ServeursExtension
          serveurs={mcpServers}
          brouillons={mcpDrafts}
          onVariable={setEnvRow}
          onAjouter={addEnvRow}
          onRetirer={removeEnvRow}
          onDemarrage={setAutoStart}
          erreur={mcpError}
          occupe={mcpBusy}
          enregistre={mcpSaved}
          onEnregistrer={() => void saveMcp()}
        />
      )}

      <div className="lo-fin">
        <span className="lo-regle-aide lo-regle-texte" role="status">
          {saved ? "Enregistré." : dirty ? "Modifications non enregistrées." : ""}
        </span>
        <button type="button" className="locaryn-btn-ghost" onClick={onClose}>
          Fermer
        </button>
        {hasSchema && (
          <button
            type="button"
            className="locaryn-btn-primary"
            disabled={busy || !dirty}
            onClick={() => void save()}
          >
            Enregistrer
          </button>
        )}
      </div>
    </ModalShell>
  );
}
