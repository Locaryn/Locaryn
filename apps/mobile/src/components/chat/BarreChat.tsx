import { Icon } from "@locaryn/ui-core";
import { useMemo } from "react";
import type { PhoneExtension } from "../../lib/core";
import { UpdateButton } from "../UpdateButton";
import { ExtensionSlot } from "../extensions/ExtensionSlot";
import { Jauge } from "./Jauge";

type Props = {
  titre: string;
  lieu: string;
  /** Sur une tablette, l'historique est déjà à l'écran. */
  onHistorique?: () => void;
  /** Le choix ne vaut qu'avant le premier message : ensuite il disparaît. */
  ephemere?: { actif: boolean; basculer: () => void };
  onNouvelle?: () => void;
  conversation: string | null;
  occupe: boolean;
  actif: boolean;
  onCompressee: () => void;
  extensions: PhoneExtension[];
  onAller: (destination: string) => void;
  onMiseAJour: () => void;
};

/** La barre du chat : où l'on est, et les quelques gestes qui s'y rapportent. */
export function BarreChat(props: Props) {
  const { ephemere, extensions, onAller } = props;
  const contexte = useMemo(() => ({ onNavigate: onAller }), [onAller]);
  return (
    <header className="lm-tete">
      {props.onHistorique && (
        <button
          type="button"
          className="lo-icone"
          onClick={props.onHistorique}
          aria-label="Ouvrir l'historique"
        >
          <Icon name="menu" size={22} />
        </button>
      )}
      <div className="lm-tete-textes">
        <h1 className="lm-tete-titre">{props.titre}</h1>
        <p>{props.lieu}</p>
      </div>
      <UpdateButton onOpen={props.onMiseAJour} />
      <ExtensionSlot extensions={extensions} name="topbar.actions" context={contexte} />
      <ExtensionSlot extensions={extensions} name="chat.header" context={contexte} />
      <Jauge
        conversationId={props.conversation}
        occupe={props.occupe}
        actif={props.actif}
        onCompressee={props.onCompressee}
      />
      {ephemere && (
        <button
          type="button"
          className="lo-icone"
          onClick={ephemere.basculer}
          aria-pressed={ephemere.actif}
          aria-label="Conversation éphémère"
        >
          <Icon name="private" size={20} />
        </button>
      )}
      {props.onNouvelle && (
        <button
          type="button"
          className="lo-icone"
          onClick={props.onNouvelle}
          aria-label="Nouvelle conversation"
        >
          <Icon name="plus" size={22} />
        </button>
      )}
    </header>
  );
}
