import { Icon } from "@locaryn/ui-core";
import { Fragment, useState } from "react";
import { dureeEnClair, useHorloge } from "../../lib/duree";
import { type Equipe, type Etape, type SousAgent, enTravail } from "../../lib/equipesAgents";
import { Matrice } from "./Matrice";
import { bilan, dureeAgent, etatVisible, motEtat, titreEquipe } from "./mots";

/** Agents nommés sous une étape avant de replier les autres. */
const NOMMES = 5;

function LigneAgent({
  agent,
  maintenant,
  onOuvrir,
}: { agent: SousAgent; maintenant: number; onOuvrir: (id: string) => void }) {
  const etat = etatVisible(agent);
  const calme = etat === "cours" || etat === "fini";
  return (
    <li>
      <button
        type="button"
        className="la-ligne"
        data-agent={agent.id}
        onClick={() => onOuvrir(agent.id)}
      >
        <i className="la-pt" data-etat={etat} aria-hidden="true" />
        <span className="la-nom" data-no-translate title={agent.nom}>
          {agent.nom}
        </span>
        {calme ? (
          <span className="la-sr">{motEtat(agent)}</span>
        ) : (
          <span className="la-mot" data-etat={etat}>
            {motEtat(agent)}
          </span>
        )}
        <span className="la-temps" data-no-translate>
          {dureeAgent(agent, maintenant)}
        </span>
        <Icon name="caret-right" size={14} />
      </button>
    </li>
  );
}

/** Ce que l'étape nomme sans qu'on la déplie : qui travaille, qui a échoué. */
function aNommer(agents: SousAgent[]): SousAgent[] {
  const attention = agents.filter((a) => a.etat === "accord" || a.etat === "echec");
  return [...attention, ...agents.filter((a) => a.etat === "cours")];
}

function etatEtape(agents: SousAgent[]): ReturnType<typeof etatVisible> {
  if (agents.some((a) => a.etat === "accord")) return "accord";
  if (agents.some(enTravail)) return "cours";
  return agents.every((a) => a.etat === "echec") ? etatVisible(agents[0]) : "fini";
}

function EtapeVue({
  etape,
  nom,
  maintenant,
  onOuvrir,
}: { etape: Etape; nom: string; maintenant: number; onOuvrir: (id: string) => void }) {
  const [tous, setTous] = useState(false);
  const [survol, setSurvol] = useState<SousAgent | null>(null);
  const finis = etape.agents.filter((a) => !enTravail(a)).length;
  const nommes = tous ? etape.agents : aNommer(etape.agents).slice(0, NOMMES);
  const caches = aNommer(etape.agents).length - nommes.length;
  return (
    <section className="la-etape">
      <button
        type="button"
        className="la-etape-tete"
        aria-expanded={tous}
        title={tous ? "Ne montrer que ceux qui travaillent" : "Voir tous les agents de l'étape"}
        onClick={() => setTous((v) => !v)}
      >
        <i className="la-pt" data-etat={etatEtape(etape.agents)} aria-hidden="true" />
        <span className="la-nom">{nom}</span>
        <span className="la-compte" data-no-translate={survol ? "" : undefined}>
          {survol ? survol.nom : `${finis} sur ${etape.agents.length}`}
        </span>
        <Icon name={tous ? "caret-down" : "caret-right"} size={14} />
      </button>
      {etape.agents.length > 1 && (
        <Matrice agents={etape.agents} nom={nom} onOuvrir={onOuvrir} onSurvol={setSurvol} />
      )}
      {nommes.length > 0 && (
        <ul className="la-liste">
          {nommes.map((a) => (
            <LigneAgent key={a.id} agent={a} maintenant={maintenant} onOuvrir={onOuvrir} />
          ))}
        </ul>
      )}
      {!tous && caches > 0 && (
        <button type="button" className="la-autres" onClick={() => setTous(true)}>
          {`et ${caches} autre${caches > 1 ? "s" : ""} en cours`}
        </button>
      )}
    </section>
  );
}

function nomEtape(equipe: Equipe, rang: number): string {
  const { nom } = equipe.etapes[rang];
  if (nom) return nom;
  return equipe.etapes.length === 1 ? "En parallèle" : `Lot ${rang + 1}`;
}

export function Bilan({ equipe }: { equipe: Equipe }) {
  return bilan(equipe).map((mot, i) => (
    <Fragment key={mot}>
      {i > 0 && ", "}
      {mot}
    </Fragment>
  ));
}

/** Une équipe : son avancement, ses étapes, et chacun de ses agents. */
export function EquipeVue({
  equipe,
  onOuvrir,
}: { equipe: Equipe; onOuvrir: (id: string) => void }) {
  const maintenant = useHorloge(equipe.fin === null);
  const seul = equipe.agents.length === 1;
  return (
    <div className="la-equipe">
      <header className="la-tete">
        <h3 data-no-translate={seul ? "" : undefined}>{titreEquipe(equipe)}</h3>
        <span className="la-temps" data-no-translate>
          {dureeEnClair((equipe.fin ?? maintenant) - equipe.debut)}
        </span>
        <p>
          <Bilan equipe={equipe} />
        </p>
      </header>
      {equipe.etapes.map((etape, i) => (
        <EtapeVue
          key={etape.cle}
          etape={etape}
          nom={nomEtape(equipe, i)}
          maintenant={maintenant}
          onOuvrir={onOuvrir}
        />
      ))}
    </div>
  );
}
