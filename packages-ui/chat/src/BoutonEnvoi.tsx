import { Icon, LoSpinner } from "@locaryn/ui-core";

interface Props {
  /** Il y a de quoi envoyer. */
  pret: boolean;
  /** La conversation se crée pour ce premier message. */
  creation: boolean;
  /** Une réponse est en cours. */
  reponse: boolean;
  /** L'arrêt est demandé, le moteur ne l'a pas encore fait. */
  arret: boolean;
  onEnvoyer: () => void;
  onArreter: () => void;
}

export function BoutonArret({ arret, onArreter }: Pick<Props, "arret" | "onArreter">) {
  const titre = arret ? "Arrêt en cours…" : "Arrêter la réponse";
  return (
    <button
      type="button"
      className="locaryn-envoi is-arret"
      // Le second clic d'un double-clic sur Envoyer tombe ici : il ne doit pas
      // couper la réponse qu'on vient de demander.
      onClick={(e) => {
        if (e.detail < 2) onArreter();
      }}
      disabled={arret}
      title={titre}
      aria-label={titre}
    >
      {arret ? <LoSpinner size="sm" /> : <Icon name="square" size={16} />}
    </button>
  );
}

/**
 * Le rond au bout du champ : envoyer, ou arrêter tant qu'une réponse s'écrit et
 * que le champ est vide. Même taille et même place dans tous ses états.
 */
export function BoutonEnvoi({ pret, creation, reponse, arret, onEnvoyer, onArreter }: Props) {
  if (reponse && !pret) return <BoutonArret arret={arret} onArreter={onArreter} />;
  const titre = creation
    ? "Création de la conversation…"
    : reponse
      ? "Mettre en attente, après cette réponse"
      : "Envoyer (Entrée). Maj+Entrée va à la ligne";
  return (
    <button
      type="button"
      className="locaryn-envoi"
      onClick={onEnvoyer}
      disabled={!pret}
      title={titre}
      aria-label={reponse ? titre : "Envoyer le message"}
    >
      {creation ? <LoSpinner size="sm" /> : <Icon name="arrow-up" size={19} />}
    </button>
  );
}
