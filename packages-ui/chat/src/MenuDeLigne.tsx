import { Icon, type IconName, garderDansLaFenetre } from "@locaryn/ui-core";
import { useEffect, useRef, useState } from "react";

export interface ChoixDeLigne<T extends string> {
  id: T;
  label: string;
  hint: string;
  /** Un choix risqué : son nom s'écrit en rouge. */
  danger?: boolean;
}

interface Props<T extends string> {
  icone: IconName;
  /** Ce que règle le menu : « Réflexion », « Autorisation ». */
  titre: string;
  valeur: T;
  choix: ChoixDeLigne<T>[];
  onChange: (v: T) => void;
  disabled?: boolean;
  /** Le réglage en place mérite l'attention : il s'écrit en rouge. */
  alerte?: boolean;
  /** La valeur reste écrite dans une fenêtre étroite, où les autres se
   *  réduisent à leur icône. */
  toujoursLisible?: boolean;
}

/**
 * Un réglage de la ligne sous le champ de saisie : une icône et la valeur en
 * place, sans cadre. Le menu s'ouvre vers le haut, se parcourt aux flèches et
 * dit ce que chaque choix change.
 */
export function MenuDeLigne<T extends string>(props: Props<T>) {
  const { icone, titre, valeur, choix, onChange, disabled, alerte, toujoursLisible } = props;
  const [ouvert, setOuvert] = useState(false);
  const boite = useRef<HTMLDivElement>(null);
  const bouton = useRef<HTMLButtonElement>(null);
  const courant = choix.find((c) => c.id === valeur) ?? choix[0];

  useEffect(() => {
    if (!ouvert) return;
    boite.current?.querySelector<HTMLElement>('[aria-selected="true"]')?.focus();
    const dehors = (e: MouseEvent) => {
      if (!boite.current?.contains(e.target as Node)) setOuvert(false);
    };
    document.addEventListener("mousedown", dehors);
    return () => document.removeEventListener("mousedown", dehors);
  }, [ouvert]);

  const fermer = () => {
    setOuvert(false);
    bouton.current?.focus();
  };

  function auClavier(e: React.KeyboardEvent) {
    if (!ouvert) return;
    if (e.key === "Escape") {
      e.stopPropagation();
      fermer();
      return;
    }
    // Tab quitte le menu : il se ferme, et la touche repart de son bouton.
    if (e.key === "Tab") {
      fermer();
      return;
    }
    const pas = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
    if (!pas) return;
    e.preventDefault();
    const lignes = [...(boite.current?.querySelectorAll<HTMLElement>('[role="option"]') ?? [])];
    const ici = lignes.indexOf(document.activeElement as HTMLElement);
    lignes[(ici + pas + lignes.length) % lignes.length]?.focus();
  }

  return (
    <div
      className={`locaryn-reglage${toujoursLisible ? " is-lisible" : ""}`}
      ref={boite}
      onKeyDown={auClavier}
    >
      <button
        ref={bouton}
        type="button"
        className={`locaryn-reglage-bouton${alerte ? " is-alerte" : ""}`}
        disabled={disabled}
        onClick={() => setOuvert((v) => !v)}
        aria-haspopup="listbox"
        aria-expanded={ouvert}
        aria-label={titre}
        aria-description={courant.label}
        title={`${titre} : ${courant.label}`}
      >
        <Icon name={icone} size={15} />
        <span className="locaryn-reglage-valeur">{courant.label}</span>
      </button>
      {ouvert && (
        <div
          ref={garderDansLaFenetre}
          className="locaryn-menu-haut"
          role="listbox"
          aria-label={titre}
          tabIndex={-1}
        >
          {choix.map((c) => (
            <button
              key={c.id}
              type="button"
              role="option"
              aria-selected={c.id === valeur}
              className={`locaryn-menu-choix${c.danger ? " is-danger" : ""}`}
              onClick={() => {
                onChange(c.id);
                fermer();
              }}
            >
              <span className="locaryn-menu-texte">
                <span>{c.label}</span>
                <small>{c.hint}</small>
              </span>
              {c.id === valeur && <Icon name="check" size={16} />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
