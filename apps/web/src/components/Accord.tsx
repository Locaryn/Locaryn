import { AttentionStrip } from "@locaryn/ui-chat";
import { decrireOutil } from "@locaryn/ui-core";
import type { DemandeAccord, PorteeAccord } from "../lib/types";

const RISQUES: Record<DemandeAccord["risk"], string> = {
  low: "Lecture seule",
  medium: "Modification",
  high: "Risque élevé",
  critical: "Risque critique",
};

const PORTEES: { id: PorteeAccord; label: string }[] = [
  { id: "once", label: "Oui, cette fois" },
  { id: "session", label: "Oui, dans cette conversation" },
  { id: "always", label: "Oui, toujours" },
];

interface Props {
  demande: DemandeAccord;
  /** Le sous-agent qui le demande, si ce n'est pas la conversation. */
  agent?: string;
  onRepondre: (oui: boolean, portee: PorteeAccord) => void;
}

/**
 * Un outil attend l'accord de la personne : le même îlot que les questions du
 * modèle, avec ce qui va se passer écrit en entier.
 */
export function Accord({ demande, agent, onRepondre }: Props) {
  const { verbe, cible } = decrireOutil(demande.tool, demande.args, "running", "");
  // Un risque critique se redemande à chaque fois : le service refuse mieux.
  const portees = demande.risk === "critical" ? PORTEES.slice(0, 1) : PORTEES;
  const auteur = agent ? `Sous-agent « ${agent} ». ` : "";
  const raison = demande.reason ? ` : ${demande.reason}` : "";
  return (
    <AttentionStrip
      item={{
        id: demande.call_id,
        project_id: null,
        session_id: null,
        urgency: "question",
        title: `Autoriser « ${verbe} ${cible.split("\n")[0].slice(0, 80)} » ?`,
        detail: `${auteur}${RISQUES[demande.risk]}${raison}`,
        choices: [...portees, { id: "non", label: "Non" }].map((c) => ({ ...c, hint: null })),
        free_text: null,
        asked_at: "",
        blocking: true,
      }}
      onAnswer={(_, { choice }) => {
        const portee = portees.find((p) => p.id === choice)?.id;
        onRepondre(portee !== undefined, portee ?? "once");
      }}
      onDismiss={() => onRepondre(false, "once")}
    >
      <pre className="web-accord-detail">
        {demande.diff ?? JSON.stringify(demande.args, null, 2)}
      </pre>
    </AttentionStrip>
  );
}
