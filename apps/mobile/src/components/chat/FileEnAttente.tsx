import { Icon } from "@locaryn/ui-core";
import { useState } from "react";
import type { EnFile, FileAttente } from "../../hooks/useFileAttente";

function Message({
  q,
  onMaintenant,
  onRetirer,
}: {
  q: EnFile;
  onMaintenant: () => void;
  onRetirer: () => void;
}) {
  return (
    <li className="lm-file-ligne">
      <span className="lo-regle-texte">
        <span className="lo-regle-nom lo-une-ligne">
          {q.texte || q.pieces.map((p) => p.nom).join(", ")}
        </span>
        {q.remis && <span className="lo-regle-aide">Remis, lu à la prochaine étape</span>}
      </span>
      {!q.remis && (
        <button type="button" className="lm-lien" onClick={onMaintenant}>
          Maintenant
        </button>
      )}
      <button
        type="button"
        className="lo-icone"
        onClick={onRetirer}
        aria-label="Retirer de la file"
      >
        <Icon name="close" size={18} />
      </button>
    </li>
  );
}

type Props = {
  attente: FileAttente;
  occupe: boolean;
  onMaintenant: (q: EnFile) => void;
};

/** Les messages écrits pendant une réponse : ils partent seuls, dans l'ordre. */
export function FileEnAttente({ attente, occupe, onMaintenant }: Props) {
  const [reduite, setReduite] = useState(false);
  const { file, pause } = attente;
  if (file.length === 0) return null;
  const etat = pause ? "En pause" : occupe ? "Après cette réponse" : "Envoi";
  return (
    <section className="lm-file" aria-label="Messages en attente">
      <div className="lm-file-tete">
        <button
          type="button"
          className="lm-lien"
          aria-expanded={!reduite}
          onClick={() => setReduite((v) => !v)}
        >
          {etat}, {file.length} {file.length > 1 ? "messages" : "message"}
          <Icon name="caret-down" size={14} />
        </button>
        {pause && !occupe && (
          <button
            type="button"
            className="locaryn-btn-ghost"
            onClick={() => attente.setPause(false)}
          >
            Reprendre
          </button>
        )}
      </div>
      {!reduite && (
        <ol>
          {file.map((q) => (
            <Message
              key={q.id}
              q={q}
              onMaintenant={() => onMaintenant(q)}
              onRetirer={() => void attente.retirer(q)}
            />
          ))}
        </ol>
      )}
    </section>
  );
}
