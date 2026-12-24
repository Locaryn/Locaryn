import { Icon, LoProgress } from "@locaryn/ui-core";
import { dureeEnClair, useHorloge } from "../lib/duree";
import { ouvrirAgent, useEquipes } from "../lib/equipesAgents";
import { openTab } from "../lib/workspace";
import { avancement, titreEquipe } from "./sousAgents/mots";

/**
 * Les sous-agents que cette conversation a lancés, tant qu'ils travaillent.
 *
 * `lancer_sous_agent` rend la main tout de suite : sans cette carte, rien dans
 * le fil ne disait qu'une tâche tournait. Une seule carte pour toute l'équipe,
 * qu'ils soient un ou cent vingt ; un clic ouvre leur travail à côté. Elle
 * disparaît à la fin : les comptes rendus arrivent alors dans la conversation.
 */
export function SousAgentsEnCours({ sessionId }: { sessionId: string }) {
  const equipe = useEquipes(sessionId).at(-1);
  const active = equipe !== undefined && equipe.fin === null;
  const maintenant = useHorloge(active);
  if (!active) return null;

  const total = equipe.agents.length;
  const seul = total === 1;
  const enCours = equipe.actifs.length;
  const attendent = equipe.actifs.filter((a) => a.etat === "accord").length;
  return (
    <button
      type="button"
      className="la-carte"
      title="Suivre leur travail"
      onClick={() => {
        ouvrirAgent(sessionId, seul ? equipe.agents[0].id : null);
        openTab("tasks");
      }}
    >
      <span className="la-carte-rang">
        <strong data-no-translate={seul ? "" : undefined}>{titreEquipe(equipe)}</strong>
        <span className="la-compte">
          {seul ? dureeEnClair(maintenant - equipe.debut) : `${equipe.termines} sur ${total}`}
        </span>
        <Icon name="caret-right" size={14} />
      </span>
      <LoProgress value={seul ? null : equipe.termines / total} />
      <span className="la-carte-rang la-carte-bas">
        <span className="la-nom">{avancement(equipe)}</span>
        {attendent > 0 ? (
          <span className="la-mot" data-etat="accord">
            {`${attendent} attend${attendent > 1 ? "ent" : ""} votre accord`}
          </span>
        ) : (
          !seul && <span aria-live="polite">{`${enCours} au travail`}</span>
        )}
      </span>
    </button>
  );
}
