import { Icon, LigneReglage, decrireOutil, dureeEnClair } from "@locaryn/ui-core";
import { useState } from "react";
import type { SousAgent } from "../../lib/core";
import { useEquipe } from "../../lib/equipe";
import { Feuille } from "../Feuille";

const ETATS: Record<SousAgent["etat"], { point: string; mot: string }> = {
  en_cours: { point: "cours", mot: "Au travail" },
  attend_un_accord: { point: "accord", mot: "Attend votre accord" },
  fini: { point: "fini", mot: "Terminé" },
  echec: { point: "echec", mot: "En échec" },
};

/** Son dernier outil en quelques mots, s'il en a utilisé un. */
function dernierOutil({ outil }: SousAgent): string | null {
  if (!outil) return null;
  const { verbe, cible } = decrireOutil(outil.tool, outil.args, "running", "");
  return `${verbe} ${cible}`;
}

function Ligne({ agent, onOuvrir }: { agent: SousAgent; onOuvrir: () => void }) {
  const { point, mot } = ETATS[agent.etat];
  return (
    <li>
      <button type="button" className="lm-equipe-ligne" onClick={onOuvrir}>
        <span className="la-pt" data-etat={point} aria-hidden />
        <strong>{agent.nom}</strong>
        <span className="la-nom" data-etat={point}>
          {(agent.etat === "en_cours" && dernierOutil(agent)) || mot}
        </span>
        <span className="la-temps">{dureeEnClair(agent.secondes * 1000)}</span>
        <Icon name="caret-right" size={14} />
      </button>
    </li>
  );
}

function FeuilleAgent({ agent, onFermer }: { agent: SousAgent; onFermer: () => void }) {
  const { nom, etape, etat, actions, secondes } = agent;
  return (
    <Feuille titre={nom} precision={etape ?? "Sous-agent"} onFermer={onFermer}>
      <LigneReglage nom="État" aide={`${ETATS[etat].mot}, ${dureeEnClair(secondes * 1000)}`} />
      <LigneReglage nom="Dernier outil" aide={dernierOutil(agent) ?? "Aucun pour l'instant"} />
      <LigneReglage nom="Outils utilisés" aide={String(actions)} />
    </Feuille>
  );
}

/** Les sous-agents au travail, une ligne chacun, entre le fil et le champ. */
export function Equipe() {
  const agents = useEquipe();
  const [ouvert, setOuvert] = useState<string | null>(null);
  const choisi = agents.find((a) => a.id === ouvert);
  if (agents.length === 0) return null;
  return (
    <>
      <ul className="lm-equipe" aria-label="Sous-agents au travail">
        {agents.map((a) => (
          <Ligne key={a.id} agent={a} onOuvrir={() => setOuvert(a.id)} />
        ))}
      </ul>
      {choisi && <FeuilleAgent agent={choisi} onFermer={() => setOuvert(null)} />}
    </>
  );
}
