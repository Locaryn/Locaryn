import { Icon } from "@locaryn/ui-core";
import { useEffect, useRef } from "react";

type Props = {
  /** `null` : la recherche est fermée. */
  recherche: string | null;
  onRecherche: (texte: string | null) => void;
  onAccueil: () => void;
  onReplier: () => void;
};

function ChampRecherche({
  texte,
  onRecherche,
}: { texte: string; onRecherche: Props["onRecherche"] }) {
  const champ = useRef<HTMLInputElement>(null);
  useEffect(() => champ.current?.focus(), []);
  return (
    <div className="lc-recherche">
      <Icon name="magnifying-glass" size={16} />
      <input
        ref={champ}
        type="search"
        value={texte}
        placeholder="Rechercher une conversation"
        aria-label="Rechercher une conversation"
        onChange={(e) => onRecherche(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== "Escape") return;
          e.preventDefault();
          onRecherche(null);
        }}
      />
      <button
        type="button"
        className="lw-icon-btn"
        aria-label="Fermer la recherche"
        title="Fermer la recherche"
        onClick={() => onRecherche(null)}
      >
        <Icon name="x" size={14} />
      </button>
    </div>
  );
}

/** La tête de la colonne : le nom de l'application, ou la recherche. */
export function TeteDuRail({ recherche, onRecherche, onAccueil, onReplier }: Props) {
  const loupe = useRef<HTMLButtonElement>(null);
  const ouverte = recherche !== null;
  const avant = useRef(ouverte);
  useEffect(() => {
    if (!ouverte && avant.current) loupe.current?.focus();
    avant.current = ouverte;
  }, [ouverte]);

  if (ouverte) {
    return (
      <header className="lc-tete">
        <ChampRecherche texte={recherche} onRecherche={onRecherche} />
      </header>
    );
  }
  return (
    <header className="lc-tete">
      <button type="button" className="lc-marque" data-no-translate onClick={onAccueil}>
        Locaryn
      </button>
      <button
        type="button"
        className="lw-icon-btn lc-replier"
        aria-label="Replier la colonne"
        title="Replier la colonne"
        onClick={onReplier}
      >
        <Icon name="sidebar-simple" size={18} />
      </button>
      <button
        ref={loupe}
        type="button"
        className="lw-icon-btn"
        aria-label="Rechercher une conversation"
        title="Rechercher une conversation"
        onClick={() => onRecherche("")}
      >
        <Icon name="magnifying-glass" size={18} />
      </button>
    </header>
  );
}
