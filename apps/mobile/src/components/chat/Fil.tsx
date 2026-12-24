import { Attente, AttenteReponse, SqueletteDuFil, type ToolEntry, ToolRun } from "@locaryn/ui-chat";
import {
  Icon,
  LoProgress,
  allerAuBas,
  decrireOutil,
  nouveauSuivi,
  suivreDefilement,
} from "@locaryn/ui-core";
import { type ReactNode, type RefObject, useEffect, useMemo, useRef, useState } from "react";
import type { Phase } from "../../hooks/useReponse";
import type { BrouillonOutil, Message } from "../../lib/core";
import { dernierRang, vivant } from "../../lib/fil";
import { Echec } from "../Lignes";
import { Equipe } from "./Equipe";
import { Demande, Reponse } from "./Message";

type Bloc = { cle: string; message: Message; rang: number } | { cle: string; outils: ToolEntry[] };

/** Les appels d'outils qui se suivent tiennent dans une même suite de lignes. */
function grouper(messages: Message[]): Bloc[] {
  const blocs: Bloc[] = [];
  messages.forEach((message, rang) => {
    if (!message.outil) {
      blocs.push({ cle: message.id, message, rang });
      return;
    }
    const { callId, tool, args, status, output, live } = message.outil;
    const appel: ToolEntry = { id: callId, tool, args, status, output, live };
    const dernier = blocs[blocs.length - 1];
    if (dernier && "outils" in dernier) dernier.outils.push(appel);
    else blocs.push({ cle: message.id, outils: [appel] });
  });
  return blocs;
}

/** Un appel que le modèle est en train d'écrire : un fichier peut prendre des
 *  minutes, et rien ne bougerait. */
function Brouillon({ brouillon }: { brouillon: BrouillonOutil }) {
  const { tool, path, chars, tail } = brouillon;
  const { verbe } = decrireOutil(tool, { path }, "running", "");
  return (
    <div className="locaryn-outils">
      <div className="locaryn-outil is-running">
        <div className="locaryn-outil-ligne">
          <span className="locaryn-outil-verbe lo-lum">{verbe}</span>
          <span className="locaryn-outil-cible">{path}</span>
          <span className="locaryn-outil-resultat">{chars.toLocaleString("fr-FR")} caractères</span>
        </div>
        <LoProgress value={null} label="Écriture en cours" />
        {tail && <pre className="locaryn-outil-pre lm-brouillon">{tail}</pre>}
      </div>
    </div>
  );
}

/**
 * Suivre la fin du fil tant qu'on la lit. Le contenu et la fenêtre sont tous
 * deux observés : une réponse s'allonge, et le clavier raccourcit l'écran.
 * `vide` : l'accueil ne suit rien, il se lit depuis son titre.
 */
function useSuivre(boite: RefObject<HTMLDivElement>, conversation: string | null, vide: boolean) {
  const suivi = useRef(nouveauSuivi());
  const [loin, setLoin] = useState(false);

  // biome-ignore lint/correctness/useExhaustiveDependencies: changer de conversation remet la vue en bas, d'où qu'on vienne.
  useEffect(() => {
    suivi.current = nouveauSuivi();
    if (!vide) allerAuBas(boite.current, suivi.current);
  }, [conversation, boite]);

  useEffect(() => {
    const el = boite.current;
    if (vide || !el?.firstElementChild) return;
    const vue = new ResizeObserver(() => allerAuBas(el, suivi.current));
    vue.observe(el);
    vue.observe(el.firstElementChild);
    return () => vue.disconnect();
  }, [boite, vide]);

  const auDefilement = () => {
    if (boite.current) setLoin(!suivreDefilement(boite.current, suivi.current));
  };
  const revenir = () => {
    suivi.current.colle = true;
    boite.current?.scrollTo({ top: boite.current.scrollHeight, behavior: "smooth" });
  };
  return { loin, auDefilement, revenir };
}

type Props = {
  messages: Message[];
  conversation: string | null;
  ouverture: boolean;
  occupe: boolean;
  phase: Phase;
  suivantes: string[];
  erreur: string | null;
  accueil: ReactNode;
  onSuivante: (texte: string) => void;
  onModifier: (rang: number) => void;
  onReprendre?: () => void;
};

function Suivantes({ liste, onChoisir }: { liste: string[]; onChoisir: (t: string) => void }) {
  if (liste.length === 0) return null;
  return (
    <div className="locaryn-followups">
      <span className="locaryn-followups-label">Et ensuite ?</span>
      {liste.map((s) => (
        <button key={s} type="button" className="locaryn-followup" onClick={() => onChoisir(s)}>
          {s}
        </button>
      ))}
    </div>
  );
}

function Attendre({ phase }: { phase: Phase }) {
  if (phase === "arrete") return <Attente texte="S'arrête" />;
  if (phase === "resume") return <Attente texte="Résume les anciens échanges" />;
  return <AttenteReponse phase={phase} modele="Le modèle se prépare" />;
}

/** Les messages d'une conversation, du plus ancien au plus récent. */
export function Fil(props: Props) {
  const { messages, conversation, occupe, erreur, onModifier } = props;
  const boite = useRef<HTMLDivElement>(null);
  const vide = messages.length === 0;
  const { loin, auDefilement, revenir } = useSuivre(boite, conversation, vide);
  const blocs = useMemo(() => grouper(messages), [messages]);
  const derniere = dernierRang(messages, (m) => m.role === "user");

  function rendre(b: Bloc): ReactNode {
    if ("outils" in b) return <ToolRun key={b.cle} entries={b.outils} />;
    const { message, rang } = b;
    if (message.brouillon) return <Brouillon key={b.cle} brouillon={message.brouillon} />;
    if (message.role === "user") {
      const modifiable = !occupe && rang === derniere;
      return (
        <Demande
          key={b.cle}
          message={message}
          onModifier={modifiable ? () => onModifier(rang) : undefined}
        />
      );
    }
    return (
      <Reponse key={b.cle} message={message} enCours={occupe && rang === messages.length - 1} />
    );
  }

  return (
    <>
      <div className="lm-fil-cadre">
        <div className="lm-fil" ref={boite} onScroll={auDefilement}>
          <div className="lm-fil-contenu">
            {vide && props.ouverture && <SqueletteDuFil />}
            {vide && !props.ouverture && !erreur && props.accueil}
            {(!vide || erreur) && (
              <div className="locaryn-chat-column">
                {blocs.map(rendre)}
                {occupe && !vivant(messages) && <Attendre phase={props.phase} />}
                {!occupe && <Suivantes liste={props.suivantes} onChoisir={props.onSuivante} />}
                {erreur && <Echec texte={erreur} onReprendre={props.onReprendre} />}
              </div>
            )}
          </div>
        </div>
        {loin && !vide && (
          <button type="button" className="lm-au-bas" onClick={revenir} aria-label="Aller en bas">
            <Icon name="arrow-down" size={18} />
          </button>
        )}
      </div>
      <Equipe />
    </>
  );
}
