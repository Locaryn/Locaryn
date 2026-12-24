import { ContextRing, LoSpinner, afficherMessage, echecVisible } from "@locaryn/ui-core";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRythme } from "../../hooks/useRythme";
import { type ContextStatus, api } from "../../lib/core";
import { Feuille } from "../Feuille";

type Props = {
  conversationId: string | null;
  /** Le modèle répond : la jauge se relit à la fin du tour. */
  occupe: boolean;
  actif: boolean;
  /** La conversation a été résumée : le fil est à relire. */
  onCompressee: () => void;
};

/** Le temps d'appui qui résume la conversation, le même que sur le bureau. */
const APPUI_MS = 1200;
const RELECTURE_MS = 6000;

const POSTES = [
  { key: "messages", label: "Messages", color: "var(--ctx-messages)" },
  { key: "system", label: "Consignes du système", color: "var(--ctx-system)" },
  { key: "tools", label: "Outils intégrés", color: "var(--ctx-tools)" },
  { key: "mcp_tools", label: "Outils des connecteurs", color: "var(--ctx-mcp)" },
] as const;

const RAYON = 9;
const TOUR = 2 * Math.PI * RAYON;

/** Maintenir pour agir, toucher pour ouvrir : le même bouton, deux gestes. */
function useAppui(maintenir: () => void, toucher: () => void) {
  const minuterie = useRef<number | null>(null);
  const long = useRef(false);
  const [appui, setAppui] = useState(false);
  const relacher = () => {
    if (minuterie.current !== null) window.clearTimeout(minuterie.current);
    minuterie.current = null;
    setAppui(false);
  };
  const gestes = {
    onPointerDown: () => {
      long.current = false;
      setAppui(true);
      minuterie.current = window.setTimeout(() => {
        relacher();
        long.current = true;
        maintenir();
      }, APPUI_MS);
    },
    onPointerUp: relacher,
    onPointerLeave: relacher,
    onPointerCancel: relacher,
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
    // Un appui long ne doit pas, en plus, ouvrir le détail au relâcher.
    onClick: () => !long.current && toucher(),
  };
  return { appui, gestes };
}

function useContexte({ conversationId, occupe, actif, onCompressee }: Props) {
  const [etat, setEtat] = useState<ContextStatus | null>(null);
  const [compression, setCompression] = useState(false);

  const relire = useCallback(async () => {
    if (!conversationId) return;
    try {
      setEtat(await api.contextStatus(conversationId));
    } catch (e) {
      console.warn("jauge de contexte illisible :", e);
    }
  }, [conversationId]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: `occupe` déclenche la relecture à la fin d'un tour.
  useEffect(() => {
    void relire();
  }, [relire, occupe]);
  useRythme(relire, RELECTURE_MS, actif && !occupe && conversationId !== null);

  const compresser = async () => {
    if (!conversationId || compression) return;
    setCompression(true);
    try {
      const retires = await api.compressContext(conversationId);
      afficherMessage(retires > 0 ? "Conversation résumée" : "Rien à résumer pour l'instant");
      onCompressee();
      await relire();
    } catch (e) {
      echecVisible("Résumé impossible")(e);
    } finally {
      setCompression(false);
    }
  };
  return { etat, compression, compresser };
}

function Detail({ etat }: { etat: ContextStatus | null }) {
  if (!etat?.window) {
    return (
      <p className="lm-texte">Le moteur ne dit pas sa taille : le modèle est sans doute arrêté.</p>
    );
  }
  const { used, window: fenetre, parts, deferred_count = 0, deferred_tokens = 0 } = etat;
  if (!parts) {
    return (
      <p className="lm-texte">
        {used.toLocaleString("fr-FR")} jetons sur {fenetre.toLocaleString("fr-FR")}
      </p>
    );
  }
  return (
    <ContextRing
      window={fenetre}
      parts={POSTES.flatMap((p) => {
        const tokens = parts.find((x) => x.key === p.key)?.tokens;
        return tokens === undefined ? [] : [{ ...p, tokens }];
      })}
      extra={
        deferred_count > 0
          ? { label: `Outils en réserve (${deferred_count})`, tokens: deferred_tokens }
          : null
      }
    />
  );
}

/**
 * La mémoire de la conversation, en anneau dans la barre. Toucher ouvre le
 * détail ; maintenir résume les vieux échanges, comme sur la jauge du bureau.
 */
export function Jauge(props: Props) {
  const { etat, compression, compresser } = useContexte(props);
  const [ouverte, setOuverte] = useState(false);
  const { appui, gestes } = useAppui(
    () => void compresser(),
    () => setOuverte(true),
  );
  if (!props.conversationId) return null;
  const part = etat?.window ? Math.min(1, etat.used / etat.window) : 0;
  const ton = part >= 0.9 ? "danger" : part >= 0.75 ? "alerte" : undefined;

  return (
    <>
      <button
        type="button"
        className="lo-icone lm-jauge"
        data-ton={ton}
        data-appui={appui}
        aria-label={`Mémoire de la conversation : ${Math.round(part * 100)} % utilisés`}
        aria-description="Maintenir pour résumer les vieux échanges"
        {...gestes}
      >
        {compression ? (
          <LoSpinner size="sm" />
        ) : (
          <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden>
            <circle className="lm-jauge-piste" cx="12" cy="12" r={RAYON} />
            <circle
              className="lm-jauge-part"
              cx="12"
              cy="12"
              r={RAYON}
              strokeDasharray={TOUR}
              strokeDashoffset={TOUR * (1 - part)}
            />
            <circle className="lm-jauge-appui" cx="12" cy="12" r={RAYON} strokeDasharray={TOUR} />
          </svg>
        )}
      </button>
      {ouverte && (
        <Feuille
          titre="Mémoire de la conversation"
          precision={`${etat?.messages ?? 0} messages`}
          onFermer={() => setOuverte(false)}
          pied={
            <button
              type="button"
              className="locaryn-btn-ghost"
              disabled={!etat?.compressible || compression}
              onClick={() => {
                setOuverte(false);
                void compresser();
              }}
            >
              Résumer les vieux échanges
            </button>
          }
        >
          <Detail etat={etat} />
          <p className="lm-texte">
            Résumer garde les derniers messages tels quels et remplace les anciens par un résumé.
            Maintenir l'anneau fait la même chose.
          </p>
        </Feuille>
      )}
    </>
  );
}
