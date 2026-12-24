import { Icon, type IconName, LoSkeleton } from "@locaryn/ui-core";
import type { ReactNode } from "react";

type LigneProps = {
  icone?: IconName;
  nom: string;
  aide?: string;
  onClick: () => void;
  disabled?: boolean;
  /** Le choix en place, dans une liste de choix. */
  choisi?: boolean;
  ton?: "danger";
  /** À droite : rien par défaut, une ligne de menu agit tout de suite. */
  fin?: ReactNode;
};

/** Une ligne à toucher, son icône devant : menus et feuilles. */
export function LigneMenu(props: LigneProps) {
  const { icone, nom, aide, onClick, disabled, choisi, ton, fin } = props;
  return (
    <button
      type="button"
      className="lm-ligne"
      data-ton={ton}
      disabled={disabled}
      aria-pressed={choisi}
      onClick={onClick}
    >
      {icone && <Icon name={icone} size={20} />}
      <span className="lo-regle-texte">
        <span className="lo-regle-nom">{nom}</span>
        {aide && <span className="lo-regle-aide">{aide}</span>}
      </span>
      {fin}
      {choisi && <Icon name="check" size={18} />}
    </button>
  );
}

/** Chercher dans une longue liste. */
export function Recherche({
  valeur,
  onChange,
  invite,
}: {
  valeur: string;
  onChange: (v: string) => void;
  invite: string;
}) {
  return (
    <div className="lo-recherche">
      <Icon name="search" size={18} />
      <input
        type="search"
        enterKeyHint="search"
        value={valeur}
        placeholder={invite}
        aria-label={invite}
        onChange={(e) => onChange(e.target.value)}
      />
      {valeur && (
        <button
          type="button"
          className="lo-icone"
          aria-label="Effacer la recherche"
          onClick={() => onChange("")}
        >
          <Icon name="close" size={18} />
        </button>
      )}
    </div>
  );
}

/** La place d'une liste qu'on lit. */
export function SqueletteListe({ lignes = 4, quoi }: { lignes?: number; quoi: string }) {
  return (
    <div className="lm-squelette" role="status">
      <span className="locaryn-sr-only">{quoi}</span>
      {Array.from({ length: lignes }, (_, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: une ligne en attente n'a pas d'autre identité que sa place.
        <LoSkeleton key={i} width={`${88 - i * 14}%`} />
      ))}
    </div>
  );
}

/** Une lecture qui a échoué, et de quoi la refaire. */
export function Echec({ texte, onReprendre }: { texte: string; onReprendre?: () => void }) {
  return (
    <div className="lm-echec" role="alert">
      <Icon name="warning" size={18} />
      <span>{texte}</span>
      {onReprendre && (
        <button type="button" className="locaryn-btn-ghost" onClick={onReprendre}>
          Réessayer
        </button>
      )}
    </div>
  );
}
