import { LoProgress, LoSkeleton, useChrono } from "@locaryn/ui-core";
import { useRef } from "react";

/** Avant ce délai, un compteur de secondes n'apprend rien et distrait. */
const CHRONO_APRES_S = 3;

/** Une attente sans fin connue : le fil, ce qui se passe, depuis combien de temps. */
export function Attente({ texte }: { texte: string }) {
  const secondes = useChrono(true);
  return (
    <div className="locaryn-attente" role="status">
      <LoProgress value={null} />
      <div className="locaryn-attente-ligne">
        <span className="lo-lum">{texte}</span>
        {secondes >= CHRONO_APRES_S && <span aria-hidden="true">{secondes} s</span>}
      </div>
    </div>
  );
}

/** Ce qu'on attend avant le premier mot (voir `attente` dans ChatPanel). */
export type PhaseAttente = "charge" | "lit" | "attend";

const ETAPES = ["Chargement en mémoire", "Lecture de la conversation", "Premiers mots"];

/**
 * L'attente d'une réponse. Le modèle est déjà en mémoire : un fil et un mot. Il
 * faut l'y mettre : les étapes, parce que monter des gigaoctets prend assez de
 * temps pour qu'une ligne muette passe pour un blocage.
 */
export function AttenteReponse({ phase, modele }: { phase: PhaseAttente; modele: string }) {
  const aCharge = useRef(false);
  if (phase === "charge") aCharge.current = true;
  const secondes = useChrono(true);
  if (!aCharge.current) return <Attente texte={phase === "lit" ? ETAPES[1] : "Réfléchit"} />;

  const rang = phase === "charge" ? 0 : 1;
  return (
    <div className="locaryn-attente" role="status">
      <div className="locaryn-attente-ligne">
        <strong data-no-translate>{modele}</strong>
        <span aria-hidden="true">{secondes > 0 && `${secondes} s`}</span>
      </div>
      <LoProgress value={null} />
      <ol className="locaryn-attente-etapes">
        {ETAPES.map((nom, i) => (
          <li key={nom} data-etat={i < rang ? "fini" : i === rang ? "encours" : "attente"}>
            {nom}
          </li>
        ))}
      </ol>
    </div>
  );
}

/** La place d'une conversation qu'on ouvre, le temps de la lire. */
export function SqueletteDuFil() {
  return (
    <div className="locaryn-chat-column locaryn-fil-squelette" role="status">
      <span className="locaryn-sr-only">Ouverture de la conversation</span>
      <LoSkeleton width="46%" height={44} radius={16} />
      <LoSkeleton width="92%" />
      <LoSkeleton width="78%" />
      <LoSkeleton width="64%" />
    </div>
  );
}
