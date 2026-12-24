import { Icon } from "@locaryn/ui-core";
import { useI18n } from "../../lib/i18n";
import { plainSpeedWord } from "../../lib/plainLanguage";
import { useSimpleUi } from "../../lib/profile";
import type { GraviteNote, NoteReponse } from "../../lib/rapports";
import { formatRate } from "../SpeedBadge";
import type { MessageSpeed } from "./MessageBubble";
import { NoteReponseBoutons } from "./NoteReponseBoutons";

function VitesseReponse({ speed }: { speed: MessageSpeed }) {
  const simple = useSimpleUi();
  const { lang } = useI18n();
  return (
    <span
      className="locaryn-msg-speed"
      title={`${speed.generated} jetons écrits à ${formatRate(speed.generation)} par seconde ; le prompt a été lu à ${formatRate(speed.prompt)} par seconde. Mesuré par le moteur.`}
    >
      {simple
        ? plainSpeedWord(speed.generation, lang)
        : `${formatRate(speed.generation)} jetons/s · ${speed.generated} jetons`}
    </span>
  );
}

interface Props {
  copie: boolean;
  onCopier: () => void;
  onRate?: (note: NoteReponse, gravite: GraviteNote) => Promise<void>;
  heure: { court: string; complet: string } | null;
  at?: string;
  speed?: MessageSpeed;
}

/**
 * Ce qu'on peut faire d'une réponse, dessous : copier, noter. Sa place est
 * hors du flux, dans l'intervalle entre deux messages : il apparaît au survol
 * ou au clavier sans rien pousser.
 */
export function PiedReponse({ copie, onCopier, onRate, heure, at, speed }: Props) {
  const titre = copie ? "Copié" : "Copier la réponse";
  return (
    <div className="locaryn-msg-pied">
      <button
        type="button"
        className="locaryn-msg-action"
        data-done={copie}
        onClick={onCopier}
        title={titre}
        aria-label={titre}
      >
        <Icon name={copie ? "check" : "copy"} size={16} />
      </button>
      {onRate && <NoteReponseBoutons onRate={onRate} />}
      {heure && (
        <time className="locaryn-msg-heure" dateTime={at} title={heure.complet}>
          {heure.court}
        </time>
      )}
      {speed && speed.generation > 0 && <VitesseReponse speed={speed} />}
    </div>
  );
}
