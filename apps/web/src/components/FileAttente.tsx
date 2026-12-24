import { Icon } from "@locaryn/ui-core";
import type { EnAttente } from "../lib/conversation";

interface Props {
  file: EnAttente[];
  /** Une réponse est en cours : la file partira toute seule. */
  occupe: boolean;
  onRetirer: (m: EnAttente) => void;
  onEnvoyer: () => void;
}

/** Ce qui partira ensuite, juste au-dessus de ce qu'on écrit. */
export function FileAttente({ file, occupe, onRetirer, onEnvoyer }: Props) {
  if (file.length === 0) return null;
  return (
    <section className="locaryn-queue" aria-label="Messages en attente">
      <header className="locaryn-queue-head">
        <span>
          {occupe ? "Après cette réponse" : "En pause"} · {file.length} message
          {file.length > 1 ? "s" : ""}
        </span>
        {!occupe && (
          <button type="button" className="locaryn-queue-btn" onClick={onEnvoyer}>
            Envoyer maintenant
          </button>
        )}
      </header>
      <ol className="locaryn-queue-list">
        {file.map((m) => (
          <li
            key={m.id}
            className={`locaryn-queue-item${m.remis ? " locaryn-queue-item--remis" : ""}`}
          >
            <div className="locaryn-queue-body">
              <span className="locaryn-queue-text" title={m.texte}>
                {m.texte || m.pieces.map((p) => p.nom).join(", ")}
              </span>
              {m.remis && occupe && (
                <span className="locaryn-queue-state">
                  <span className="locaryn-queue-pulse" aria-hidden="true" />
                  Remis, lu à la prochaine étape
                </span>
              )}
            </div>
            <button
              type="button"
              className="locaryn-queue-btn locaryn-queue-btn--icon"
              onClick={() => onRetirer(m)}
              aria-label={`Retirer de la file : ${m.texte}`}
              title="Retirer de la file"
            >
              <Icon name="x" size={13} />
            </button>
          </li>
        ))}
      </ol>
    </section>
  );
}
