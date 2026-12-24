import { BoutonArret, BoutonEnvoi } from "@locaryn/ui-chat";
import { Icon, type PieceJointe, echecVisible, lirePiece } from "@locaryn/ui-core";
import { type ReactNode, useLayoutEffect, useRef } from "react";
import { api } from "../lib/api";

export interface Brouillon {
  texte: string;
  pieces: PieceJointe[];
}

/** Lit des fichiers choisis, collés ou déposés ; un refus se dit et n'arrête pas les autres. */
export async function lirePieces(fichiers: File[]): Promise<PieceJointe[]> {
  const lues = await Promise.all(
    fichiers.map((f) =>
      lirePiece(f, api.documentText).catch(echecVisible(`Lecture de « ${f.name} »`)),
    ),
  );
  return lues.filter((p) => p !== null);
}

function Pieces({ pieces, onRetirer }: { pieces: PieceJointe[]; onRetirer: (id: string) => void }) {
  if (pieces.length === 0) return null;
  return (
    <div className="locaryn-attach-strip">
      {pieces.map((p) => (
        <div
          key={p.id}
          className={`locaryn-attach-chip${p.genre === "texte" ? " locaryn-attach-chip-doc" : ""}`}
        >
          {p.apercu ? (
            <img src={p.apercu} alt={p.nom} />
          ) : (
            <span className="locaryn-attach-doc" title={p.nom}>
              <Icon name="file-text" size={14} />
              <span className="locaryn-attach-doc-name">{p.nom}</span>
            </span>
          )}
          <button
            type="button"
            className="locaryn-attach-remove"
            aria-label={`Retirer ${p.nom}`}
            onClick={() => onRetirer(p.id)}
          >
            <Icon name="close" size={13} />
          </button>
        </div>
      ))}
    </div>
  );
}

interface Props {
  brouillon: Brouillon;
  onChange: (b: Brouillon) => void;
  reponse: "repos" | "encours" | "arret";
  creation: boolean;
  onEnvoyer: () => void;
  onArreter: () => void;
  /** Un clavier tactile : Entrée va à la ligne, le bouton envoie. */
  tactile: boolean;
  /** La ligne de réglages, sous le champ. */
  children: ReactNode;
}

/** Le champ de saisie : une pastille, et une ligne discrète dessous. */
export function Saisie(props: Props) {
  const { brouillon, onChange, reponse, creation, onEnvoyer, onArreter, tactile, children } = props;
  const champ = useRef<HTMLTextAreaElement>(null);
  const choix = useRef<HTMLInputElement>(null);
  const { texte, pieces } = brouillon;
  const occupe = reponse !== "repos";
  const pret = !creation && (texte.trim() !== "" || pieces.length > 0);

  // biome-ignore lint/correctness/useExhaustiveDependencies: la hauteur suit le texte, lu dans le champ.
  useLayoutEffect(() => {
    if (!champ.current) return;
    champ.current.style.height = "0";
    champ.current.style.height = `${champ.current.scrollHeight}px`;
  }, [texte]);

  async function joindre(fichiers: File[]) {
    const lues = await lirePieces(fichiers);
    if (lues.length > 0) onChange({ texte, pieces: [...pieces, ...lues] });
    champ.current?.focus();
  }

  return (
    <>
      <div className="locaryn-composer-card">
        <Pieces
          pieces={pieces}
          onRetirer={(id) => onChange({ texte, pieces: pieces.filter((p) => p.id !== id) })}
        />
        <div className="locaryn-saisie">
          <input
            ref={choix}
            type="file"
            multiple
            hidden
            onChange={(e) => {
              void joindre([...(e.target.files ?? [])]);
              e.target.value = "";
            }}
          />
          <button
            type="button"
            className="locaryn-saisie-joindre"
            title="Joindre des images ou des fichiers"
            aria-label="Joindre"
            onClick={() => choix.current?.click()}
          >
            <Icon name="plus" size={20} />
          </button>
          <textarea
            ref={champ}
            className="locaryn-composer-input"
            rows={1}
            placeholder="Écrivez à Locaryn"
            aria-label="Votre message"
            value={texte}
            onChange={(e) => onChange({ texte: e.target.value, pieces })}
            onPaste={(e) => {
              const fichiers = [...e.clipboardData.files];
              if (fichiers.length === 0) return;
              e.preventDefault();
              void joindre(fichiers);
            }}
            onKeyDown={(e) => {
              if (e.key !== "Enter" || e.shiftKey || tactile || e.nativeEvent.isComposing) return;
              e.preventDefault();
              if (pret) onEnvoyer();
            }}
          />
          {occupe && pret && <BoutonArret arret={reponse === "arret"} onArreter={onArreter} />}
          <BoutonEnvoi
            pret={pret}
            creation={creation}
            reponse={occupe}
            arret={reponse === "arret"}
            onEnvoyer={onEnvoyer}
            onArreter={onArreter}
          />
        </div>
      </div>
      <div className="locaryn-composer-ligne">{children}</div>
    </>
  );
}
