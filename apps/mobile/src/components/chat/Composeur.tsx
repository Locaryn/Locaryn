import { BoutonEnvoi } from "@locaryn/ui-chat";
import { Icon, type PieceJointe, TRUST_LEVELS } from "@locaryn/ui-core";
import { type RefObject, useLayoutEffect, useMemo, useState } from "react";
import type { PhoneExtension } from "../../lib/core";
import { ExtensionSlot } from "../extensions/ExtensionSlot";
import { Joindre } from "./Joindre";
import { Niveaux } from "./Niveaux";

function Pieces({ pieces, onRetirer }: { pieces: PieceJointe[]; onRetirer: (id: string) => void }) {
  if (pieces.length === 0) return null;
  return (
    <div className="locaryn-attach-strip">
      {pieces.map((p) => (
        <div key={p.id} className="locaryn-attach-chip">
          {p.apercu ? (
            <img src={p.apercu} alt={p.nom} />
          ) : (
            <span className="locaryn-attach-doc">
              <Icon name="file-text" size={16} />
              <span className="locaryn-attach-doc-name">{p.nom}</span>
            </span>
          )}
          <button
            type="button"
            className="locaryn-attach-remove"
            aria-label={`Retirer ${p.nom}`}
            onClick={() => onRetirer(p.id)}
          >
            <Icon name="close" size={14} />
          </button>
        </div>
      ))}
    </div>
  );
}

type Props = {
  saisie: RefObject<HTMLTextAreaElement>;
  texte: string;
  setTexte: (maj: string | ((avant: string) => string)) => void;
  pieces: PieceJointe[];
  setPieces: (maj: (avant: PieceJointe[]) => PieceJointe[]) => void;
  occupe: boolean;
  ephemere: boolean;
  niveau: string | null;
  onNiveau: (niveau: string) => Promise<void>;
  extensions: PhoneExtension[];
  onEnvoyer: () => void;
  onArreter: () => void;
  onAller: (destination: string) => void;
};

/** Le champ de saisie, ses pièces jointes, et la ligne qui dit les règles. */
export function Composeur(props: Props) {
  const { saisie, texte, setTexte, pieces, setPieces, occupe, niveau, onEnvoyer, onAller } = props;
  const [feuille, setFeuille] = useState<"joindre" | "niveaux" | null>(null);
  const regle = TRUST_LEVELS.find((n) => n.value === niveau);

  // La hauteur suit le texte, d'où qu'il vienne : la frappe, une extension,
  // un message qu'on reprend.
  useLayoutEffect(() => {
    const el = saisie.current;
    if (!el) return;
    el.style.height = "auto";
    if (texte) el.style.height = `${el.scrollHeight}px`;
  }, [saisie, texte]);

  const contexte = useMemo(
    () => ({
      input: texte,
      setInput: setTexte,
      send: onEnvoyer,
      canCompose: true,
      onNavigate: onAller,
    }),
    [texte, setTexte, onEnvoyer, onAller],
  );

  return (
    <div className="locaryn-composer">
      <div className="locaryn-composer-card">
        <Pieces
          pieces={pieces}
          onRetirer={(id) => setPieces((l) => l.filter((p) => p.id !== id))}
        />
        <div className="locaryn-saisie">
          <button
            type="button"
            className="locaryn-saisie-joindre"
            aria-label="Joindre une image ou un fichier"
            onClick={() => setFeuille("joindre")}
          >
            <Icon name="plus" size={21} />
          </button>
          <textarea
            ref={saisie}
            className="locaryn-composer-input"
            rows={1}
            aria-label="Votre message"
            placeholder={occupe ? "Message suivant" : "Votre message"}
            value={texte}
            onChange={(e) => setTexte(e.target.value)}
          />
          <BoutonEnvoi
            pret={texte.trim() !== "" || pieces.length > 0}
            creation={false}
            reponse={occupe}
            arret={false}
            onEnvoyer={onEnvoyer}
            onArreter={props.onArreter}
          />
        </div>
      </div>
      <div className="locaryn-composer-ligne">
        <button
          type="button"
          className={`locaryn-reglage-bouton${niveau === "unrestricted" ? " is-alerte" : ""}`}
          aria-haspopup="dialog"
          onClick={() => setFeuille("niveaux")}
        >
          <Icon name="shield" size={16} />
          {regle?.label ?? "Autorisation"}
        </button>
        <span className="locaryn-composer-ligne-espace" />
        <ExtensionSlot extensions={props.extensions} name="composer.toolbar" context={contexte} />
        {props.ephemere && <span className="locaryn-composer-mesure">Non enregistrée</span>}
      </div>
      {feuille === "joindre" && (
        <Joindre
          onFermer={() => setFeuille(null)}
          onJoindre={(l) =>
            setPieces((avant) => [...avant, ...l.filter((x) => !avant.some((y) => y.id === x.id))])
          }
        />
      )}
      {feuille === "niveaux" && (
        <Niveaux niveau={niveau} onChoisir={props.onNiveau} onFermer={() => setFeuille(null)} />
      )}
    </div>
  );
}
