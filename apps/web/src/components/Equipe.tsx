import { Attente, CommandesOuvertes } from "@locaryn/ui-chat";
import { Icon, decrireOutil, dureeEnClair, echecJournalise } from "@locaryn/ui-core";
import { useEffect, useMemo, useState } from "react";
import { api } from "../lib/api";
import { accesCommandes } from "../lib/conversation";
import { type Element, appliquer, clore, vivant } from "../lib/fil";
import { type Magasin, creerMagasin, useMagasin } from "../lib/magasin";
import { useSuiviDuBas } from "../lib/suivi-du-bas";
import type { SousAgent } from "../lib/types";
import { Fenetre } from "./Fenetre";
import { LigneDuFil, grouper } from "./LigneDuFil";

const ETATS: Record<SousAgent["etat"], { point: string; mot: string }> = {
  en_cours: { point: "cours", mot: "Au travail" },
  attend_un_accord: { point: "accord", mot: "Attend votre accord" },
  fini: { point: "fini", mot: "Terminé" },
  echec: { point: "echec", mot: "En échec" },
};

/** Ce qu'il fait en ce moment : son dernier outil, sinon son état. */
function activite({ etat, outil }: SousAgent): string {
  if (etat !== "en_cours" || !outil) return ETATS[etat].mot;
  const { verbe, cible } = decrireOutil(outil.tool, outil.args, "running", "");
  return `${verbe} ${cible}`;
}

async function suivre(id: string, fil: Magasin<Element[]>, signal: AbortSignal): Promise<void> {
  const flux = await api.follow(id, signal);
  if (!flux) return;
  for await (const ev of flux) fil.changer((f) => appliquer(f, ev));
  fil.changer(clore);
}

/** Le fil d'un sous-agent, depuis son début, tant que son travail se diffuse. */
function useFilAgent(id: string): Element[] {
  const fil = useMemo(() => creerMagasin<Element[]>([]), []);
  useEffect(() => {
    const ecoute = new AbortController();
    fil.changer(() => []);
    suivre(id, fil, ecoute.signal).catch((e: unknown) => {
      if (!ecoute.signal.aborted) echecJournalise("Suivi du sous-agent")(e);
    });
    return () => ecoute.abort();
  }, [id, fil]);
  return useMagasin(fil);
}

/** Le travail d'un sous-agent, en direct, par-dessus la conversation. */
function FenetreAgent({ agent, onFermer }: { agent: SousAgent; onFermer: () => void }) {
  const elements = useFilAgent(agent.id);
  const commandes = useMemo(() => accesCommandes(agent.id), [agent.id]);
  const travaille = agent.etat === "en_cours";
  const blocs = grouper(elements);
  const { zone, auDefilement } = useSuiviDuBas(agent.id);
  return (
    <Fenetre
      label={`Sous-agent ${agent.nom}`}
      className="web-fenetre web-fenetre-agent"
      onFermer={onFermer}
    >
      <div className="web-agent">
        <header className="web-agent-tete">
          <h2>{agent.nom}</h2>
          <span className="la-nom la-mot">
            {ETATS[agent.etat].mot}, {dureeEnClair(agent.secondes * 1000)}
          </span>
          <button type="button" className="web-icone" aria-label="Fermer" onClick={onFermer}>
            <Icon name="x" size={18} />
          </button>
        </header>
        <div className="web-agent-fil" ref={zone} onScroll={auDefilement}>
          <CommandesOuvertes.Provider value={commandes}>
            {blocs.map((bloc, i) => (
              <LigneDuFil key={bloc.id} bloc={bloc} enCours={travaille && i === blocs.length - 1} />
            ))}
          </CommandesOuvertes.Provider>
          {travaille && !vivant(elements) && <Attente texte="Réfléchit" />}
        </div>
      </div>
    </Fenetre>
  );
}

/**
 * Les sous-agents au travail, une ligne chacun, tant que l'outil qui les a
 * lancés n'a pas rendu. Un clic ouvre leur fil.
 */
export function Equipe({ agents }: { agents: SousAgent[] }) {
  const [ouvert, setOuvert] = useState<string | null>(null);
  const choisi = agents.find((a) => a.id === ouvert);
  return (
    <>
      <ul className="web-equipe" aria-label="Sous-agents au travail">
        {agents.map((a) => (
          <li key={a.id}>
            <button
              type="button"
              className="web-equipe-ligne"
              title="Suivre son travail"
              onClick={() => setOuvert(a.id)}
            >
              <span className="la-pt" data-etat={ETATS[a.etat].point} aria-hidden="true" />
              <strong>{a.nom}</strong>
              <span className="la-nom" data-etat={ETATS[a.etat].point}>
                {activite(a)}
              </span>
              <span className="la-temps">{dureeEnClair(a.secondes * 1000)}</span>
              <Icon name="caret-right" size={14} />
            </button>
          </li>
        ))}
      </ul>
      {choisi && <FenetreAgent agent={choisi} onFermer={() => setOuvert(null)} />}
    </>
  );
}
