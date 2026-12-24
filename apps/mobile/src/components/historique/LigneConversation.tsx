import { Icon } from "@locaryn/ui-core";
import { useEffect, useRef } from "react";
import type { Conversation } from "../../lib/core";

const APPUI_LONG_MS = 480;

/** Un appui prolongé, sans déclencher le toucher au relâcher. */
function useAppuiLong(geste: () => void) {
  const minuterie = useRef<number | null>(null);
  const fait = useRef(false);
  const annuler = () => {
    if (minuterie.current !== null) window.clearTimeout(minuterie.current);
    minuterie.current = null;
  };
  // biome-ignore lint/correctness/useExhaustiveDependencies: seul le démontage compte.
  useEffect(() => annuler, []);
  const jouer = () => {
    annuler();
    if (fait.current) return;
    fait.current = true;
    geste();
  };
  return {
    fait,
    gestes: {
      onPointerDown: () => {
        fait.current = false;
        minuterie.current = window.setTimeout(jouer, APPUI_LONG_MS);
      },
      onPointerUp: annuler,
      onPointerCancel: annuler,
      onPointerLeave: annuler,
      // Le geste système (menu contextuel de la vue web) fait la même chose.
      onContextMenu: (e: React.MouseEvent) => {
        e.preventDefault();
        jouer();
      },
    },
  };
}

type Props = {
  conversation: Conversation;
  courante: boolean;
  onOuvrir: () => void;
  onMenu: () => void;
  /** En sélection : la ligne se coche au lieu de s'ouvrir. */
  cochee?: boolean;
  onCocher?: () => void;
};

/** Une conversation : toucher l'ouvre, un appui prolongé montre ses actions. */
export function LigneConversation(props: Props) {
  const { conversation, courante, onOuvrir, onMenu, cochee, onCocher } = props;
  const { fait, gestes } = useAppuiLong(onMenu);

  if (onCocher) {
    return (
      <button type="button" className="lc-ligne" aria-pressed={cochee} onClick={onCocher}>
        <span className="lm-coche" data-cochee={cochee} aria-hidden>
          {cochee && <Icon name="check" size={13} />}
        </span>
        <span className="lc-ligne-nom">{conversation.title}</span>
      </button>
    );
  }
  return (
    <div className="lc-session">
      <button
        type="button"
        className={`lc-ligne${courante ? " is-actif" : ""}`}
        aria-current={courante ? "true" : undefined}
        onClick={() => !fait.current && onOuvrir()}
        {...gestes}
      >
        <span className="lc-ligne-nom">{conversation.title}</span>
      </button>
      <button
        type="button"
        className="lc-ligne-plus"
        aria-label={`Actions de ${conversation.title}`}
        onClick={onMenu}
      >
        <Icon name="more" size={18} />
      </button>
    </div>
  );
}
