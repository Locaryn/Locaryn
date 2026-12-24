import { Attente, SqueletteDuFil } from "@locaryn/ui-chat";
import { Icon } from "@locaryn/ui-core";
import { type ReactNode, useState } from "react";
import type { EtatFil } from "../lib/conversation";
import { vivant } from "../lib/fil";
import { useSuiviDuBas } from "../lib/suivi-du-bas";
import { Equipe } from "./Equipe";
import { LigneDuFil, grouper } from "./LigneDuFil";

/** Au-delà, les premiers messages attendent qu'on les demande. */
const VISIBLES = 60;

interface Props {
  /** La conversation affichée ; `null` à l'accueil. */
  id: string | null;
  etat: EtatFil;
  accueil: ReactNode;
  onSuite: (texte: string) => void;
  onModifier: () => void;
}

/** Le fil : les messages, les outils, les images, et ce qu'on attend. */
export function Fil({ id, etat, accueil, onSuite, onModifier }: Props) {
  const [tous, setTous] = useState(false);
  const occupe = etat.reponse !== "repos";
  const blocs = grouper(etat.elements);
  const caches = tous ? 0 : Math.max(0, blocs.length - VISIBLES);
  const derniereDemande = blocs.findLast((b) => b.kind === "demande")?.id;
  const attente = etat.prepare ?? (occupe && !vivant(etat.elements) ? "Réfléchit" : null);
  const vide = blocs.length === 0 && !occupe;
  const { zone, detache, auBas, auDefilement } = useSuiviDuBas(id, vide);

  let contenu: ReactNode;
  if (id && etat.chargement !== "fait" && vide) contenu = <SqueletteDuFil />;
  else if (vide && !etat.erreur) contenu = accueil;
  else {
    contenu = (
      <div className="locaryn-chat-column">
        {etat.erreur && <p className="lo-erreur">{etat.erreur}</p>}
        {caches > 0 && (
          <button type="button" className="locaryn-fil-precedents" onClick={() => setTous(true)}>
            Afficher les messages précédents
          </button>
        )}
        {blocs.slice(caches).map((bloc, i, visibles) => (
          <div key={bloc.id} className="locaryn-msg-anim">
            <LigneDuFil
              bloc={bloc}
              enCours={occupe && i === visibles.length - 1}
              onModifier={!occupe && bloc.id === derniereDemande ? onModifier : undefined}
            />
          </div>
        ))}
        {etat.equipe.length > 0 && <Equipe agents={etat.equipe} />}
        {attente && etat.accords.length === 0 && !etat.question && <Attente texte={attente} />}
        {!occupe && etat.suites.length > 0 && (
          <div className="locaryn-followups">
            <span className="locaryn-followups-label">Et ensuite ?</span>
            {etat.suites.map((s) => (
              <button key={s} type="button" className="locaryn-followup" onClick={() => onSuite(s)}>
                {s}
              </button>
            ))}
          </div>
        )}
      </div>
    );
  }
  return (
    <div className="locaryn-chat-scroll" ref={zone} onScroll={auDefilement}>
      {contenu}
      {detache && !vide && (
        <button type="button" className="locaryn-jump-bottom" onClick={auBas}>
          <Icon name="arrow-down" size={15} />
          {occupe ? "Suivre la réponse" : "Dernier message"}
        </button>
      )}
    </div>
  );
}
