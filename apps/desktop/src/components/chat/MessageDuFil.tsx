import { Icon } from "@locaryn/ui-core";
import { memo } from "react";
import type { GraviteNote, NoteReponse } from "../../lib/rapports";
import {
  type MediaForge,
  type MessageAttachment,
  MessageBubble,
  type MessageSpeed,
} from "./MessageBubble";

/** Ce que le fil affiche d'un message. */
export type MessageAffiche = {
  id: string;
  role: "user" | "assistant";
  text: string;
  at?: string;
  images?: string[];
  imagePaths?: Array<string | undefined>;
  speed?: MessageSpeed;
  attachments?: MessageAttachment[];
  luEnCours?: boolean;
  verification?: "memoire" | "choix";
  forge?: MediaForge;
  forged?: boolean;
};

/** Ce qu'un message peut demander au panneau. L'objet garde son identité d'un
 *  rendu à l'autre : c'est la condition pour que `memo` serve à quelque chose. */
export type ActionsDuFil = {
  noter: (id: string, note: NoteReponse, gravite: GraviteNote) => Promise<void>;
  modifier: () => void;
  executer: (code: string, lang: string) => void;
};

type Props = {
  message: MessageAffiche;
  /** Délai d'entrée, en millisecondes ; `null` : sans animation. */
  delai: number | null;
  enCours: boolean;
  notable: boolean;
  modifiable: boolean;
  runTarget: string | null;
  actions: ActionsDuFil;
};

/**
 * Un message du fil, redessiné seulement quand il change.
 *
 * Le panneau se redessine à chaque jeton, à chaque frappe et à chaque relecture
 * de la jauge. Sans cette barrière, tous les messages repassaient par le rendu
 * Markdown à chaque fois : la page se figeait plus d'une seconde toutes les
 * cinq secondes sur une longue conversation, et sans arrêt pendant une réponse.
 */
export const MessageDuFil = memo(function MessageDuFil({
  message: it,
  delai,
  enCours,
  notable,
  modifiable,
  runTarget,
  actions,
}: Props) {
  return (
    <div
      className={it.verification ? "locaryn-msg-anim locaryn-msg-attente" : "locaryn-msg-anim"}
      style={delai === null ? { animation: "none" } : { animationDelay: `${delai}ms` }}
    >
      <MessageBubble
        role={it.role}
        text={it.text}
        images={it.images}
        imagePaths={it.imagePaths}
        enCours={enCours}
        speed={it.speed}
        attachments={it.attachments}
        forge={it.forge}
        forged={it.forged}
        at={it.at}
        onRate={notable ? (note, gravite) => actions.noter(it.id, note, gravite) : undefined}
        canEdit={modifiable}
        onEdit={actions.modifier}
        onRunCode={it.role === "assistant" ? actions.executer : undefined}
        runTarget={runTarget}
      />
      {it.luEnCours && (
        <div className="locaryn-msg-lu">
          <Icon name="check" size={12} />
          Lu pendant la tâche
        </div>
      )}
      {it.verification && (
        <div className="locaryn-msg-lu locaryn-msg-verif" role="status">
          {it.verification === "memoire"
            ? "Vérification de la mémoire…"
            : "En attente de votre choix…"}
        </div>
      )}
    </div>
  );
});
