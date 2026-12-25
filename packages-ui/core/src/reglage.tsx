import { type ReactNode, useId } from "react";
import { Icon, type IconName } from "./icons";
import { LoSwitch } from "./switch";

/**
 * Les briques des réglages.
 *
 * Un volet est une suite de groupes ; un groupe, une suite de lignes séparées
 * par un filet : le nom et sa précision à gauche, la commande à droite. Aucune
 * carte, aucun cadre : tous les volets se lisent donc de la même façon, et la
 * recherche des réglages retrouve chaque ligne par `data-reglage`.
 */

type GroupeProps = {
  titre?: string;
  /** Le nom cherché, quand le groupe n'a pas de titre à lui. */
  repere?: string;
  aide?: ReactNode;
  /** Commande du groupe entier, à droite du titre. */
  action?: ReactNode;
  children: ReactNode;
};

export function GroupeReglages({ titre, repere, aide, action, children }: GroupeProps) {
  return (
    <section className="lo-groupe" data-reglage={repere ?? titre}>
      {(titre || aide || action) && (
        <header className="lo-groupe-tete">
          <div className="lo-regle-texte">
            {titre && <h3 className="lo-groupe-titre">{titre}</h3>}
            {aide && <p className="lo-regle-aide">{aide}</p>}
          </div>
          {action}
        </header>
      )}
      {children}
    </section>
  );
}

type LigneProps = {
  nom: ReactNode;
  /** Le nom cherché, quand `nom` n'est pas un simple texte. */
  repere?: string;
  aide?: ReactNode;
  /** L'explication longue, repliée : utile une fois, encombrante ensuite. */
  plus?: ReactNode;
  /** Le champ que le nom désigne, s'il y en a un. */
  pour?: string;
  idNom?: string;
  /** La commande passe sous le texte et prend toute la largeur. */
  large?: boolean;
  /** Une simple donnée : la ligne se resserre. */
  compacte?: boolean;
  /** Ce qui précède le nom : avatar, icône, case. */
  avant?: ReactNode;
  /** Clic droit sur la ligne : ouvre le menu qu'elle porte. */
  onMenu?: (ligne: HTMLElement) => void;
  children?: ReactNode;
};

export function LigneReglage(props: LigneProps) {
  const { nom, repere, aide, plus, pour, idNom, avant, onMenu, children } = props;
  return (
    <div
      className="lo-regle"
      data-large={props.large}
      data-compacte={props.compacte}
      data-reglage={repere ?? (typeof nom === "string" ? nom : undefined)}
      onContextMenu={
        onMenu &&
        ((e) => {
          e.preventDefault();
          e.stopPropagation();
          onMenu(e.currentTarget);
        })
      }
    >
      {avant && <div className="lo-regle-avant">{avant}</div>}
      <div className="lo-regle-texte">
        {pour ? (
          <label className="lo-regle-nom" htmlFor={pour}>
            {nom}
          </label>
        ) : (
          <span className="lo-regle-nom" id={idNom}>
            {nom}
          </span>
        )}
        {aide && <div className="lo-regle-aide">{aide}</div>}
        {plus && <Precision>{plus}</Precision>}
      </div>
      {children && <div className="lo-regle-commande">{children}</div>}
    </div>
  );
}

type BasculeProps = Omit<LigneProps, "pour" | "idNom" | "large"> & {
  actif: boolean;
  onChange: (actif: boolean) => void;
  disabled?: boolean;
};

/** Une ligne dont la commande est un interrupteur. */
export function LigneBascule({ actif, onChange, disabled, children, ...ligne }: BasculeProps) {
  const id = useId();
  return (
    <LigneReglage {...ligne} idNom={id}>
      {children}
      <LoSwitch checked={actif} onChange={onChange} disabled={disabled} labelledBy={id} />
    </LigneReglage>
  );
}

type LienProps = {
  nom: ReactNode;
  aide?: ReactNode;
  /** Une donnée à droite, avant le chevron : une date, un nombre. */
  valeur?: ReactNode;
  disabled?: boolean;
  onClick: () => void;
};

/** Une ligne qui s'ouvre tout entière : une fiche, une conversation, un projet. */
export function LigneLien({ nom, aide, valeur, disabled, onClick }: LienProps) {
  return (
    <button type="button" className="lo-regle lo-lien" disabled={disabled} onClick={onClick}>
      <span className="lo-regle-texte">
        <span className="lo-regle-nom">{nom}</span>
        {aide && <span className="lo-regle-aide">{aide}</span>}
      </span>
      {valeur && <span className="lo-regle-aide">{valeur}</span>}
      <Icon name="forward" size={16} />
    </button>
  );
}

export type OptionChoix<T> = { value: T; label: string; icon?: IconName; titre?: string };

type ChoixProps<T> = {
  label: string;
  valeur: T | null;
  options: readonly OptionChoix<T>[];
  onChange: (valeur: T) => void;
  disabled?: boolean;
};

/** Quelques choix qui s'excluent, visibles ensemble. */
export function ChoixReglage<T extends string | number>(props: ChoixProps<T>) {
  const { label, valeur, options, onChange, disabled } = props;
  return (
    <fieldset className="lo-choix" aria-label={label} disabled={disabled}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          className="lo-choix-option"
          aria-pressed={valeur === o.value}
          title={o.titre}
          onClick={() => onChange(o.value)}
        >
          {o.icon && <Icon name={o.icon} size={15} />}
          {o.label}
        </button>
      ))}
    </fieldset>
  );
}

/** Le détail d'une ligne, à un clic. */
export function Precision({
  titre = "En savoir plus",
  children,
}: {
  titre?: string;
  children: ReactNode;
}) {
  return (
    <details className="lo-precision">
      <summary>{titre}</summary>
      <div className="lo-precision-corps">{children}</div>
    </details>
  );
}

/** Un ensemble de lignes secondaires, replié sous une ligne entière. */
export function RepliReglages({
  titre,
  aide,
  children,
}: {
  titre: string;
  aide?: string;
  children: ReactNode;
}) {
  return (
    <details className="lo-repli" data-reglage={titre}>
      <summary>
        <span className="lo-regle-texte">
          <span className="lo-regle-nom">{titre}</span>
          {aide && <span className="lo-regle-aide">{aide}</span>}
        </span>
        <Icon name="caret-down" size={16} />
      </summary>
      <div className="lo-repli-corps">{children}</div>
    </details>
  );
}

/** Un état en un point et quelques mots : « En mémoire », « Arrêté ». */
export function EtatPoint({
  ton = "repos",
  children,
}: {
  ton?: "actif" | "repos" | "alerte" | "erreur";
  children: ReactNode;
}) {
  return (
    <span className="lo-etat" data-ton={ton}>
      <i aria-hidden="true" />
      {children}
    </span>
  );
}
