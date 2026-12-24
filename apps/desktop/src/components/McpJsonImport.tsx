import { useState } from "react";
import { type ImportMcpResult, type McpJsonPreview, core } from "../lib/core";
import { LigneBascule, LigneReglage } from "./reglages/Reglage";

const EXEMPLE = `{
  "mcpServers": {
    "mon-connecteur": { "url": "https://exemple.com/mcp" }
  }
}`;

type Props = {
  onDone: (result: ImportMcpResult) => void;
  onCancel: () => void;
};

function messageOf(e: unknown): string {
  return String(e).replace(/^Error:\s*/, "");
}

/**
 * Ajouter des connecteurs MCP en collant le bloc `mcpServers` des instructions d'un
 * serveur.
 *
 * Deux temps, parce qu'un bloc copié depuis une page web contient une commande
 * qui s'exécutera sur cette machine : on la relit telle qu'elle sera lancée, et
 * rien n'est enregistré ni démarré avant l'accord explicite de la personne.
 */
export function McpJsonImport({ onDone, onCancel }: Props) {
  const [text, setText] = useState("");
  const [name, setName] = useState("");
  const [review, setReview] = useState<McpJsonPreview[] | null>(null);
  const [start, setStart] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function verify() {
    setBusy(true);
    setError(null);
    try {
      setReview(await core.previewMcpJson(text, name));
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(false);
    }
  }

  async function approve() {
    setBusy(true);
    setError(null);
    try {
      onDone(await core.importMcpJson(text, name, start));
    } catch (e) {
      setError(messageOf(e));
      setBusy(false);
    }
  }

  if (review) {
    const blocked = review.some((r) => r.exists);
    return (
      <div className="lo-formulaire">
        {error && <div className="locaryn-vp-error">{error}</div>}
        <p className="lo-regle-aide">
          Relisez ce qui sera lancé sur cet ordinateur. Rien ne tourne avant votre accord.
        </p>
        <div className="lo-large">
          {review.map((r) => (
            <ServeurRelu key={r.name} serveur={r} />
          ))}
          <LigneBascule nom="Démarrer dès l'ajout" actif={start} onChange={setStart} />
        </div>
        {blocked && (
          <p className="lo-regle-aide">
            Un connecteur porte déjà ce nom : retirez-le, ou changez le nom dans le JSON.
          </p>
        )}
        <div className="lo-large lo-fin">
          <button type="button" className="locaryn-btn-ghost" onClick={() => setReview(null)}>
            Retour
          </button>
          <button
            type="button"
            className="locaryn-btn-primary"
            disabled={busy || blocked}
            onClick={() => void approve()}
          >
            {busy ? "Ajout…" : "Approuver et ajouter"}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="lo-formulaire">
      {error && <div className="locaryn-vp-error">{error}</div>}
      <label className="lo-large">
        Bloc mcpServers, copié des instructions du serveur
        <textarea
          className="locaryn-input"
          rows={6}
          placeholder={EXEMPLE}
          value={text}
          spellCheck={false}
          onChange={(e) => setText(e.target.value)}
        />
      </label>
      <label className="lo-large">
        Nom, seulement si le JSON n'en contient pas
        <input className="locaryn-input" value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      <div className="lo-large lo-fin">
        <button type="button" className="locaryn-btn-ghost" onClick={onCancel}>
          Annuler
        </button>
        <button
          type="button"
          className="locaryn-btn-primary"
          disabled={busy || !text.trim()}
          onClick={() => void verify()}
        >
          {busy ? "Lecture…" : "Vérifier"}
        </button>
      </div>
    </div>
  );
}

/** Un connecteur du bloc, tel qu'il sera lancé : la commande entière, jamais
 *  coupée, puisque c'est elle qu'on approuve. */
function ServeurRelu({ serveur: r }: { serveur: McpJsonPreview }) {
  return (
    <LigneReglage
      nom={<span data-no-translate>{r.name}</span>}
      aide={
        <>
          <code className="lo-code-ligne">{r.target}</code>
          {r.env_keys.length > 0 && <span>{`Variables : ${r.env_keys.join(", ")}`}</span>}
          {r.header_keys.length > 0 && <span>{`En-têtes : ${r.header_keys.join(", ")}`}</span>}
        </>
      }
    >
      <span className={r.exists ? "lo-erreur" : "lo-regle-aide"}>
        {r.exists ? "Existe déjà" : r.transport === "stdio" ? "Commande locale" : "Adresse HTTP"}
      </span>
    </LigneReglage>
  );
}
