import { Icon, useGesteRetenu } from "@locaryn/ui-core";
import { useEffect, useMemo, useRef, useState } from "react";
import { useProjets } from "../../hooks/useProjets";
import type { Conversation } from "../../lib/core";
import { api } from "../../lib/core";
import type { Destination } from "../../lib/destinations";
import { useCoucheRetour } from "../../lib/navigation";
import { Echec, Recherche, SqueletteListe } from "../Lignes";
import { BarreSelection, FeuillesHistorique, type Menu, useGestes } from "./Actions";
import { LigneConversation } from "./LigneConversation";

type Props = {
  /** Sur une tablette la colonne reste ouverte à côté du fil. */
  ouvert: boolean;
  conversations: Conversation[] | null;
  erreur: string | null;
  courante: string | null;
  destinations: Destination[];
  onOuvrir: (id: string) => void;
  onNouvelle: () => void;
  onAller: (destination: string) => void;
  onFermer: () => void;
  relire: () => Promise<void>;
};

const GLISSER_PX = 60;

/** Pousser l'historique vers la gauche le referme. */
function useGlisser(fermer: () => void) {
  const tiroir = useRef<HTMLElement>(null);
  const depart = useRef<{ x: number; y: number } | null>(null);
  useGesteRetenu(tiroir, (e) => {
    const d = depart.current;
    const { clientX, clientY } = e.touches[0];
    return d !== null && Math.abs(clientX - d.x) > Math.abs(clientY - d.y);
  });
  return {
    ref: tiroir,
    onTouchStart: (e: React.TouchEvent) => {
      depart.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
    },
    onTouchEnd: (e: React.TouchEvent) => {
      const d = depart.current;
      depart.current = null;
      if (!d) return;
      const dx = e.changedTouches[0].clientX - d.x;
      const dy = Math.abs(e.changedTouches[0].clientY - d.y);
      if (dx < -GLISSER_PX && dy < GLISSER_PX) fermer();
    },
  };
}

function useSelection(ouvert: boolean) {
  const [ids, setIds] = useState<string[] | null>(null);
  useEffect(() => {
    if (!ouvert) setIds(null);
  }, [ouvert]);
  const basculer = (id: string) =>
    setIds((l) => (l?.includes(id) ? l.filter((x) => x !== id) : [...(l ?? []), id]));
  return { ids, setIds, basculer };
}

/**
 * L'historique, comme la colonne de gauche de l'ordinateur : les projets,
 * les conversations libres, et au pied les autres écrans. Le serveur est le
 * même : ce qui se range ici se range là-bas.
 */
export function Historique(props: Props) {
  const { ouvert, conversations, courante, onFermer } = props;
  const projets = useProjets(ouvert);
  const { ids, setIds, basculer } = useSelection(ouvert);
  const [menu, setMenu] = useState<Menu | null>(null);
  const [cherche, setCherche] = useState("");
  const glisser = useGlisser(onFermer);
  const gestes = useGestes(async () => {
    setIds(null);
    await Promise.all([props.relire(), projets.relire()]);
  });
  useCoucheRetour(ids !== null, () => setIds(null));

  const trouvees = useMemo(() => {
    const mot = cherche.trim().toLowerCase();
    return conversations?.filter((c) => c.title.toLowerCase().includes(mot)) ?? null;
  }, [conversations, cherche]);

  const ligne = (c: Conversation) => (
    <li key={c.id}>
      <LigneConversation
        conversation={c}
        courante={c.id === courante}
        onOuvrir={() => props.onOuvrir(c.id)}
        onMenu={() => setMenu({ quoi: "conversation", conversation: c })}
        cochee={ids?.includes(c.id)}
        onCocher={ids ? () => basculer(c.id) : undefined}
      />
    </li>
  );

  return (
    <nav className="lm-historique" aria-label="Historique" {...glisser}>
      <Tete ids={ids} setIds={setIds} />
      <Recherche valeur={cherche} onChange={setCherche} invite="Chercher" />
      <div className="lc-defile">
        {!ids && !cherche && (
          <button type="button" className="lc-ligne lc-nouvelle" onClick={props.onNouvelle}>
            <Icon name="plus" size={18} />
            <span className="lc-ligne-nom">Nouvelle conversation</span>
          </button>
        )}
        {!cherche && (
          <Projets
            projets={projets}
            ligne={ligne}
            onCreer={ids ? undefined : () => setMenu({ quoi: "projet" })}
          />
        )}
        {props.erreur && conversations === null ? (
          <Echec texte={props.erreur} onReprendre={() => void props.relire()} />
        ) : (
          <Libres liste={trouvees} ligne={ligne} cherche={cherche !== ""} />
        )}
      </div>
      {ids ? (
        <BarreSelection
          ids={ids}
          occupe={gestes.occupe}
          onArchiver={() => void gestes.pourChacune(ids, (id) => api.archiveConversation(id, true))}
          onRanger={() => setMenu({ quoi: "ranger", ids, titre: `${ids.length} sélectionnées` })}
          onEffacer={() => setMenu({ quoi: "effacer", ids })}
        />
      ) : (
        <Pied destinations={props.destinations} onAller={props.onAller} />
      )}
      {menu && (
        <FeuillesHistorique
          menu={menu}
          setMenu={setMenu}
          projets={projets.projets}
          gestes={gestes}
          onSelectionner={(id) => setIds([id])}
          onProjetCree={projets.relire}
        />
      )}
    </nav>
  );
}

function Tete({ ids, setIds }: { ids: string[] | null; setIds: (l: string[] | null) => void }) {
  return (
    <div className="lm-historique-tete">
      <h2>{ids ? `${ids.length} sélectionnée${ids.length > 1 ? "s" : ""}` : "Locaryn"}</h2>
      <button type="button" className="lm-lien" onClick={() => setIds(ids ? null : [])}>
        {ids ? "Annuler" : "Sélectionner"}
      </button>
    </div>
  );
}

function Libres({
  liste,
  ligne,
  cherche,
}: {
  liste: Conversation[] | null;
  ligne: (c: Conversation) => React.ReactNode;
  cherche: boolean;
}) {
  if (liste === null) return <SqueletteListe quoi="Lecture des conversations" />;
  if (liste.length === 0) {
    return (
      <p className="lc-vide">{cherche ? "Aucun titre ne correspond." : "Aucune conversation."}</p>
    );
  }
  return <ul className="lc-liste">{liste.map(ligne)}</ul>;
}

function Projets({
  projets,
  ligne,
  onCreer,
}: {
  projets: ReturnType<typeof useProjets>;
  ligne: (c: Conversation) => React.ReactNode;
  onCreer?: () => void;
}) {
  const { projets: liste, deplie, contenus, erreur } = projets;
  return (
    <div className="lc-projets">
      {onCreer && (
        <button type="button" className="lc-ligne" onClick={onCreer}>
          <Icon name="folder-dashed" size={18} />
          <span className="lc-ligne-nom">Nouveau projet</span>
        </button>
      )}
      {liste?.map((p) => (
        <div key={p.id}>
          <button
            type="button"
            className="lc-ligne"
            aria-expanded={deplie === p.id}
            onClick={() => projets.basculer(p.id)}
          >
            <Icon name="project" size={18} />
            <span className="lc-ligne-nom">{p.name}</span>
            <span className="lc-chevron">
              <Icon name="caret-right" size={14} />
            </span>
          </button>
          {deplie === p.id && (
            <ul className="lc-liste lc-retrait">
              {contenus[p.id] === undefined && (
                <li>
                  <SqueletteListe quoi="Lecture du projet" lignes={2} />
                </li>
              )}
              {contenus[p.id]?.length === 0 && <li className="lc-vide">Aucune conversation.</li>}
              {contenus[p.id]?.map(ligne)}
            </ul>
          )}
        </div>
      ))}
      {erreur && liste === null && (
        <Echec texte={erreur} onReprendre={() => void projets.relire()} />
      )}
    </div>
  );
}

function Pied({ destinations, onAller }: Pick<Props, "destinations" | "onAller">) {
  return (
    <div className="lm-destinations">
      {destinations.map((d) => (
        <button key={d.id} type="button" onClick={() => onAller(d.id)}>
          <Icon name={d.icone} size={21} />
          <span>{d.nom}</span>
        </button>
      ))}
    </div>
  );
}
