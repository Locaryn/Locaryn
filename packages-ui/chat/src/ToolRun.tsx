import { type EtatOutil, Icon, estOutilWeb } from "@locaryn/ui-core";
import { memo, useState } from "react";
import { ToolCard } from "./ToolCard";

export type ToolEntry = {
  id: string;
  tool: string;
  args: unknown;
  status: EtatOutil;
  output: string;
  live?: string;
  /** La commande que cet appel a laissée ouverte, quand il est le dernier à
   *  l'avoir suivie. */
  ouverte?: string;
  /** L'appel n'a pas commencé : il attend l'accord de la personne. */
  accord?: boolean;
};

type Props = {
  entries: ToolEntry[];
};

/** « 6 outils utilisés, 1 en échec » : la ligne au-dessus d'une longue suite. */
function resume(entries: ToolEntry[]): string {
  const rates = entries.filter((e) => e.status === "error").length;
  const quoi = entries.every((e) => estOutilWeb(e.tool)) ? "recherches web" : "outils utilisés";
  return `${entries.length} ${quoi}${rates > 0 ? `, ${rates} en échec` : ""}`;
}

/** Au-delà, les premiers appels se replient derrière une ligne : une réponse
 *  qui lance trente commandes ne doit pas noyer son propre texte. */
const VISIBLES = 4;

/**
 * Une suite d'appels d'outils : une ligne fine par appel, les derniers
 * seulement quand il y en a beaucoup. Le détail de chacun est à un clic.
 */
export const ToolRun = memo(function ToolRun({ entries }: Props) {
  const [ouvert, setOuvert] = useState(false);
  if (entries.length === 0) return null;
  const longue = entries.length > VISIBLES;

  return (
    <div className="locaryn-outils">
      {longue && (
        <button
          type="button"
          className="locaryn-outils-tout"
          onClick={() => setOuvert(!ouvert)}
          aria-expanded={ouvert}
        >
          <span>{resume(entries)}</span>
          <span className="locaryn-outils-tout-voir">{ouvert ? "Replier" : "Tout voir"}</span>
          <Icon name="caret-down" size={14} />
        </button>
      )}
      {(longue && !ouvert ? entries.slice(1 - VISIBLES) : entries).map((e) => (
        <ToolCard
          key={e.id}
          tool={e.tool}
          args={e.args}
          status={e.status}
          output={e.output}
          live={e.live}
          ouverte={e.ouverte}
          accord={e.accord}
        />
      ))}
    </div>
  );
}, memesAppels);

/** Les appels sont regroupés dans un tableau neuf à chaque jeton : c'est leur
 *  contenu qui dit si la carte a changé. */
function memesAppels(avant: Props, apres: Props): boolean {
  return (
    avant.entries.length === apres.entries.length &&
    avant.entries.every((a, i) => {
      const b = apres.entries[i];
      return (
        a.id === b.id &&
        a.tool === b.tool &&
        a.args === b.args &&
        a.status === b.status &&
        a.output === b.output &&
        a.live === b.live &&
        a.ouverte === b.ouverte &&
        a.accord === b.accord
      );
    })
  );
}
