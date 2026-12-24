import { Icon, LoProgress } from "@locaryn/ui-core";
import { useEffect, useRef, useState } from "react";
import { dureeEnClair, useHorloge } from "../../lib/duree";
import {
  type Equipe,
  equipesDe,
  oublierEquipe,
  ouvrirAgent,
  useAgentOuvert,
  useEquipes,
  useSousAgents,
} from "../../lib/equipesAgents";
import { type AppTask, TASK_META, taskCenter, useTasks } from "../../lib/taskCenter";
import { Plan } from "../TaskCenter";
import { ConversationAgent } from "../sousAgents/ConversationAgent";
import { Bilan, EquipeVue } from "../sousAgents/EquipeVue";
import { titreEquipe } from "../sousAgents/mots";

function Tache({ t, maintenant }: { t: AppTask; maintenant: number }) {
  const [ouvert, setOuvert] = useState(false);
  const meta = TASK_META[t.type];
  const fin = t.status === "running" ? maintenant : t.updatedAt;
  const etapes = t.steps?.length ?? 0;
  return (
    <li className={`lt-tache is-${t.status}`}>
      <button
        type="button"
        className="lt-tete"
        aria-expanded={etapes > 0 ? ouvert : undefined}
        disabled={etapes === 0}
        onClick={() => setOuvert((v) => !v)}
      >
        <Icon name={meta.icon} size={16} />
        <span className="lt-corps">
          <span className="lt-libelle">{t.label}</span>
          <span className="lt-detail">
            {meta.label}
            {t.detail ? ` · ${t.detail}` : ""}
            {etapes > 0 &&
              ` · étape ${Math.min((t.stepIndex ?? 0) + (t.status === "running" ? 1 : 0), etapes)}/${etapes}`}
          </span>
        </span>
        <span className="lt-etat">
          {t.status === "done" && <Icon name="check" size={14} title="Terminé" />}
          {t.status === "error" && <Icon name="warning" size={14} title="Échec" />}
          <span className="la-temps">{dureeEnClair(fin - t.createdAt)}</span>
        </span>
      </button>
      {typeof t.progress === "number" && t.status === "running" && (
        <LoProgress value={t.progress / 100} label={t.label} />
      )}
      {t.error && <p className="lt-erreur">{t.error}</p>}
      {ouvert && <Plan t={t} />}
    </li>
  );
}

/** Une équipe d'avant, ou celle d'une autre conversation : une ligne. */
function LigneEquipe({ equipe, onOuvrir }: { equipe: Equipe; onOuvrir: () => void }) {
  const maintenant = useHorloge(equipe.fin === null);
  return (
    <li className="lt-tache">
      <button type="button" className="lt-tete" onClick={onOuvrir}>
        <Icon name={TASK_META.subagent.icon} size={16} />
        <span className="lt-corps">
          <span
            className="lt-libelle"
            data-no-translate={equipe.agents.length === 1 ? "" : undefined}
          >
            {titreEquipe(equipe)}
          </span>
          <span className="lt-detail">
            <Bilan equipe={equipe} />
          </span>
        </span>
        <span className="lt-etat">
          <span className="la-temps">
            {dureeEnClair((equipe.fin ?? maintenant) - equipe.debut)}
          </span>
          <Icon name="caret-right" size={14} />
        </span>
      </button>
    </li>
  );
}

/** Les équipes au travail pour d'autres conversations que celle affichée. */
function useEquipesAilleurs(sessionId: string | null): Equipe[] {
  const tous = useSousAgents();
  const parents = [...new Set(tous.map((a) => a.parent))].filter((p) => p !== sessionId);
  return parents.flatMap((p) => equipesDe(tous, p)).filter((e) => e.fin === null);
}

function TachesDeFond({ taches }: { taches: AppTask[] }) {
  const maintenant = useHorloge(taches.some((t) => t.status === "running"));
  if (taches.length === 0) return null;
  const parEtat = [...taches].sort(
    (a, b) => Number(b.status === "running") - Number(a.status === "running"),
  );
  return (
    <ul className="lt-liste" aria-label="Tâches de fond">
      {parEtat.map((t) => (
        <Tache key={t.id} t={t} maintenant={maintenant} />
      ))}
    </ul>
  );
}

/** Au retour de la conversation d'un agent, le clavier reprend sur son point ou sa ligne. */
function rendreLeFocus(panneau: HTMLElement | null, agent: string) {
  const cible =
    panneau?.querySelector<HTMLElement>(`[data-agent="${CSS.escape(agent)}"]`) ??
    panneau?.querySelector<HTMLElement>("button");
  cible?.focus({ preventScroll: true });
}

function useFocusAuRetour(ouvert: string | null) {
  const panneau = useRef<HTMLDivElement>(null);
  const quitte = useRef<string | null>(null);
  useEffect(() => {
    if (ouvert) quitte.current = ouvert;
    else if (quitte.current) {
      rendreLeFocus(panneau.current, quitte.current);
      quitte.current = null;
    }
  }, [ouvert]);
  return panneau;
}

/** Retirer les équipes et les tâches finies ; ce qui tourne reste. */
function Vider({ equipes, taches }: { equipes: Equipe[]; taches: AppTask[] }) {
  const finies = equipes.filter((e) => e.fin !== null);
  const tachesFinies = taches.filter((t) => t.status !== "running");
  if (finies.length === 0 && tachesFinies.length === 0) return null;
  return (
    <button
      type="button"
      className="lt-vider"
      onClick={() => {
        for (const e of finies) oublierEquipe(e);
        for (const t of tachesFinies) taskCenter.remove(t.id);
      }}
    >
      Effacer ce qui est terminé
    </button>
  );
}

function RienEnCours() {
  return (
    <div className="lw-empty">
      <p>Aucune tâche pour l'instant.</p>
      <p>
        Les sous-agents que le modèle lance, les plans et les téléchargements apparaissent ici
        pendant qu'ils tournent.
      </p>
    </div>
  );
}

/**
 * L'onglet « Tâches » : ce qui tourne en arrière-plan pendant que la
 * conversation continue. L'équipe de sous-agents d'abord, dont chaque point
 * ouvre une conversation ; puis les équipes d'avant, celles des autres
 * conversations, les plans, les téléchargements et les générations.
 */
export function TasksTab({ sessionId }: { sessionId: string | null }) {
  const taches = useTasks().filter((t) => t.type !== "subagent");
  const equipes = useEquipes(sessionId);
  const ailleurs = useEquipesAilleurs(sessionId);
  const ouvert = useAgentOuvert(sessionId);
  const [choisie, setChoisie] = useState<string | null>(null);

  const affichee = equipes.find((e) => e.id === choisie) ?? equipes.at(-1);
  const sienne = [...equipes, ...ailleurs].find((e) => e.agents.some((a) => a.id === ouvert));
  const agent = sienne?.agents.find((a) => a.id === ouvert);
  const ouvrir = (id: string | null) => {
    if (sessionId) ouvrirAgent(sessionId, id);
  };
  const panneau = useFocusAuRetour(ouvert);
  if (agent && sienne) {
    return (
      <ConversationAgent
        agent={agent}
        equipe={sienne.agents}
        onRetour={() => ouvrir(null)}
        onOuvrir={ouvrir}
      />
    );
  }

  const autres = equipes.filter((e) => e !== affichee).reverse();
  if (!affichee && ailleurs.length === 0 && taches.length === 0) return <RienEnCours />;
  return (
    <div className="lt-panneau" ref={panneau}>
      {affichee && <EquipeVue key={affichee.id} equipe={affichee} onOuvrir={ouvrir} />}
      {autres.length > 0 && (
        <ul className="lt-liste" aria-label="Équipes précédentes">
          {autres.map((e) => (
            <LigneEquipe key={e.id} equipe={e} onOuvrir={() => setChoisie(e.id)} />
          ))}
        </ul>
      )}
      {ailleurs.length > 0 && (
        <>
          <h3 className="lt-titre">Dans d'autres conversations</h3>
          <ul className="lt-liste">
            {ailleurs.map((e) => (
              <LigneEquipe key={e.id} equipe={e} onOuvrir={() => ouvrir(e.agents[0].id)} />
            ))}
          </ul>
        </>
      )}
      <TachesDeFond taches={taches} />
      <Vider equipes={equipes} taches={taches} />
    </div>
  );
}
