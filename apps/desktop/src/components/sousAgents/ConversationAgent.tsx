import { Icon, decrireOutil, renderMarkdown } from "@locaryn/ui-core";
import { useEffect, useRef, useState } from "react";
import { core } from "../../lib/core";
import { useHorloge } from "../../lib/duree";
import { type EntreeFil, type SousAgent, enTravail } from "../../lib/equipesAgents";
import { echecVisible } from "../../lib/messages";
import { splitReasoning } from "../../lib/reasoning";
import { dureeAgent, etatVisible, motEtat, resteAgent } from "./mots";

function Texte({ texte, className }: { texte: string; className: string }) {
  return (
    <div
      className={`${className} lw-viewer-md`}
      // biome-ignore lint/security/noDangerouslySetInnerHtml: rendu Markdown échappé par renderMarkdown, comme dans la conversation
      dangerouslySetInnerHTML={{ __html: renderMarkdown(texte) }}
    />
  );
}

/** Un moment du fil : la demande, une réflexion, un outil, un passage écrit. */
function Moment({ entree, vif }: { entree: EntreeFil; vif: boolean }) {
  if (entree.genre === "outil") {
    return (
      <div className="la-outil">
        <span title={entree.outil}>{decrireOutil(entree.outil, null, "ok", "").verbe}</span>
        {entree.cible && <span className="la-cible">{entree.cible}</span>}
      </div>
    );
  }
  if (entree.genre !== "texte") {
    return entree.genre === "resultat" ? (
      <Texte className="la-dit" texte={entree.texte} />
    ) : (
      <p className={`la-${entree.genre}`}>{entree.texte}</p>
    );
  }
  const { reasoning, answer } = splitReasoning(entree.texte);
  return (
    <>
      {reasoning && <p className="la-pense">{reasoning}</p>}
      {answer.trim() && <Texte className={`la-dit${vif ? " la-vif" : ""}`} texte={answer} />}
    </>
  );
}

/** Le fil, collé en bas tant que la personne ne remonte pas le lire. */
function Fil({ agent }: { agent: SousAgent }) {
  const boite = useRef<HTMLDivElement>(null);
  const colle = useRef(true);
  // biome-ignore lint/correctness/useExhaustiveDependencies: suivre chaque ajout au fil
  useEffect(() => {
    const el = boite.current;
    if (el && colle.current) el.scrollTop = el.scrollHeight;
  }, [agent.fil]);
  const actif = enTravail(agent);
  return (
    <div
      ref={boite}
      className="la-fil"
      data-no-translate
      onScroll={(e) => {
        const el = e.currentTarget;
        colle.current = el.scrollHeight - el.scrollTop - el.clientHeight < 32;
      }}
    >
      {agent.fil.map((entree, i) => (
        <Moment
          // biome-ignore lint/suspicious/noArrayIndexKey: un fil ne fait que s'allonger, l'ordre est stable
          key={i}
          entree={entree}
          vif={actif && i === agent.fil.length - 1}
        />
      ))}
    </div>
  );
}

function BoutonArret({ agent }: { agent: SousAgent }) {
  const [demande, setDemande] = useState(false);
  return (
    <button
      type="button"
      className="lw-icon-btn"
      aria-label="Arrêter ce sous-agent"
      title="Arrêter ce sous-agent"
      disabled={demande}
      onClick={() => {
        setDemande(true);
        core
          .stopSubagent(agent.parent, agent.id)
          .catch(echecVisible("Arrêt du sous-agent"))
          .finally(() => setDemande(false));
      }}
    >
      <Icon name="square" size={16} />
    </button>
  );
}

type Props = {
  agent: SousAgent;
  /** Ses coéquipiers, dans l'ordre où ils ont été lancés. */
  equipe: SousAgent[];
  onRetour: () => void;
  onOuvrir: (id: string) => void;
};

/** Passer à l'agent lancé juste avant, ou juste après. */
function Voisins({ agent, equipe, onOuvrir }: Pick<Props, "agent" | "equipe" | "onOuvrir">) {
  const rang = equipe.findIndex((a) => a.id === agent.id);
  if (equipe.length < 2) return null;
  return ([-1, 1] as const).map((pas) => {
    const mot = pas < 0 ? "Agent précédent" : "Agent suivant";
    const voisin = equipe[rang + pas];
    return (
      <button
        key={pas}
        type="button"
        className={`lw-icon-btn${pas < 0 ? " la-precedent" : ""}`}
        aria-label={mot}
        title={mot}
        disabled={!voisin}
        onClick={() => onOuvrir(voisin.id)}
      >
        <Icon name="caret-right" size={16} />
      </button>
    );
  });
}

/** La conversation d'un sous-agent, au fil du temps. */
export function ConversationAgent({ agent, equipe, onRetour, onOuvrir }: Props) {
  const maintenant = useHorloge(enTravail(agent));
  const reste = resteAgent(agent, maintenant);
  const retour = useRef<HTMLButtonElement>(null);
  useEffect(() => retour.current?.focus({ preventScroll: true }), []);
  return (
    <section
      className="la-conversation"
      aria-label={`Conversation de ${agent.nom}`}
      onKeyDown={(e) => {
        if (e.key === "Escape") onRetour();
      }}
    >
      <header className="la-barre">
        <button
          ref={retour}
          type="button"
          className="lw-icon-btn"
          aria-label="Revenir à l'équipe"
          title="Revenir à l'équipe"
          onClick={onRetour}
        >
          <Icon name="arrow-left" size={18} />
        </button>
        <div className="la-qui">
          <strong data-no-translate title={`${agent.nom}, ${agent.modele}`}>
            {agent.nom}
          </strong>
          <span className="la-sous">
            <span data-etat={etatVisible(agent)}>{motEtat(agent)}</span>
            <span data-no-translate>{dureeAgent(agent, maintenant)}</span>
            {reste && <span>{reste}</span>}
          </span>
        </div>
        <Voisins agent={agent} equipe={equipe} onOuvrir={onOuvrir} />
        {enTravail(agent) && <BoutonArret agent={agent} />}
      </header>
      <Fil key={agent.id} agent={agent} />
    </section>
  );
}
