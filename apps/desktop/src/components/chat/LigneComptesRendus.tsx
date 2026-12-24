import { Icon } from "@locaryn/ui-core";

interface Props {
  nombre: number;
  ouvert: boolean;
  onBasculer: () => void;
}

/**
 * Les comptes rendus de sous-agents en attente, sur une seule ligne : une
 * équipe de cent agents remplissait la file et cachait ce que la personne y
 * avait écrit. Un clic les montre un par un.
 */
export function LigneComptesRendus({ nombre, ouvert, onBasculer }: Props) {
  return (
    <li className="locaryn-queue-item">
      <button
        type="button"
        className="locaryn-queue-fold"
        aria-expanded={ouvert}
        onClick={onBasculer}
      >
        <Icon name="caret-down" size={12} />
        <span className="locaryn-queue-text">{`${nombre} comptes rendus de sous-agents`}</span>
      </button>
    </li>
  );
}
