import { ImagesDuMessage, ReasoningBlock, SuiviDeForge } from "@locaryn/ui-chat";
import {
  Icon,
  type IconName,
  afficherMessage,
  echecVisible,
  splitReasoning,
  useTexteFluide,
} from "@locaryn/ui-core";
import { type ReactNode, memo } from "react";
import type { Message } from "../../lib/core";
import { adresseMedia, copierTexte } from "../../lib/presse-papiers";
import { ImageEnGrand } from "./ImageEnGrand";
import { TexteMarkdown } from "./TexteMarkdown";

function copier(texte: string): void {
  copierTexte(texte)
    .then(() => afficherMessage("Message copié", "success"))
    .catch(echecVisible("Copie impossible"));
}

function Action(props: { icone: IconName; nom: string; onClick: () => void }) {
  return (
    <button type="button" className="lm-action" aria-label={props.nom} onClick={props.onClick}>
      <Icon name={props.icone} size={17} />
    </button>
  );
}

function Images({ message, nom }: { message: Message; nom: string }): ReactNode {
  const images = message.images ?? [];
  if (images.length === 0 && !message.forge) return null;
  return (
    <>
      <ImagesDuMessage
        images={images.map(adresseMedia)}
        forge={message.forge}
        neuves={message.forged}
        nom={nom}
        enGrand={(ouverte) => <ImageEnGrand {...ouverte} images={images} />}
      />
      {message.forge && <SuiviDeForge forge={message.forge} />}
    </>
  );
}

type DemandeProps = {
  message: Message;
  /** Le dernier message : il peut se reprendre. */
  onModifier?: () => void;
};

/** Ce que la personne a écrit, à droite. */
export const Demande = memo(function Demande({ message, onModifier }: DemandeProps) {
  const { content, fichiers = [], luEnCours } = message;
  return (
    <div className="lm-demande locaryn-msg-anim">
      <Images message={message} nom="Image jointe" />
      {(content || fichiers.length > 0) && (
        <div className="locaryn-msg-user">
          {fichiers.length > 0 && (
            <div className="locaryn-msg-files">
              {fichiers.map((nom) => (
                <span key={nom} className="locaryn-msg-file">
                  <Icon name="file-text" size={15} />
                  <span className="locaryn-msg-file-name">{nom}</span>
                </span>
              ))}
            </div>
          )}
          {content && <div className="locaryn-msg-text">{content}</div>}
        </div>
      )}
      <div className="lm-actions">
        {luEnCours && <span className="locaryn-msg-heure">Lu pendant la tâche</span>}
        {onModifier && <Action icone="edit" nom="Modifier le message" onClick={onModifier} />}
        {content && <Action icone="copy" nom="Copier le message" onClick={() => copier(content)} />}
      </div>
    </div>
  );
});

type ReponseProps = { message: Message; enCours: boolean };

/** Ce que le modèle répond : du texte simple, sa réflexion repliée au-dessus. */
export const Reponse = memo(function Reponse({ message, enCours }: ReponseProps) {
  const fluide = useTexteFluide(message.content);
  const { reasoning, answer, reasoningInProgress } = splitReasoning(fluide);
  const { mesure } = message;
  return (
    <div className="lm-reponse">
      <ReasoningBlock reasoning={reasoning} inProgress={reasoningInProgress && enCours} />
      {answer.trim() && <TexteMarkdown texte={answer} />}
      <Images message={message} nom="Image créée" />
      {!enCours && answer.trim() && (
        <div className="lm-actions">
          <Action
            icone="copy"
            nom="Copier la réponse"
            onClick={() => copier(splitReasoning(message.content).answer.trim())}
          />
          {mesure && mesure.parSeconde > 0 && (
            <span className="locaryn-msg-speed">
              {mesure.parSeconde.toLocaleString("fr-FR", { maximumFractionDigits: 1 })} jetons/s
            </span>
          )}
        </div>
      )}
    </div>
  );
});
