import { type ActionMenu, Icon, echecVisible } from "@locaryn/ui-core";
import { type ReactNode, useEffect, useState } from "react";
import { api } from "../lib/api";
import { type EtatConversation, activites } from "../lib/conversation";
import { chargerProjet, colonne, rechargerColonne } from "../lib/conversations";
import { destinations, extensions } from "../lib/extensions";
import { useMagasin } from "../lib/magasin";
import type { Route } from "../lib/route";
import type { Conversation, Projet } from "../lib/types";
import { Confirmation } from "./Fenetre";
import { MenuActions } from "./Page";

const ETATS: Record<EtatConversation, string> = {
  attente: "Attend votre réponse",
  en_cours: "Le modèle travaille",
};

/** Sans accents ni majuscules : « ecole » trouve « École ». */
const aplati = (texte: string) =>
  texte
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();

interface Commune {
  route: Route;
  aller: (r: Route) => void;
}

interface PropsLigne extends Commune {
  conversation: Conversation;
}

/** Une conversation : son titre, son état, et ses actions en bout de ligne. */
function LigneConversation({ conversation, route, aller }: PropsLigne) {
  const { id, title } = conversation;
  const etat = useMagasin(activites)[id];
  const [mode, setMode] = useState<"lecture" | "nom" | "suppression">("lecture");
  const active = route.ecran === "conversation" && route.id === id;

  const agir = async (quoi: string, action: () => Promise<void>, partir: boolean) => {
    await action().catch(echecVisible(quoi));
    if (partir && active) aller({ ecran: "conversation", id: null });
    await rechargerColonne();
  };
  const actions: ActionMenu[] = [
    { icon: "edit", label: "Renommer", onClick: () => setMode("nom") },
    {
      icon: "archive",
      label: "Archiver",
      onClick: () => void agir("Archivage", () => api.archiveConversation(id, true), true),
    },
    { icon: "trash", label: "Supprimer", danger: true, onClick: () => setMode("suppression") },
  ];

  if (mode === "nom") {
    const renommer = (nom: string) => {
      setMode("lecture");
      if (nom && nom !== title) {
        void agir("Changement de nom", () => api.renameConversation(id, nom), false);
      }
    };
    return (
      <li className="lc-session">
        <ChampNom valeur={title} onFini={renommer} />
      </li>
    );
  }
  return (
    <li className="lc-session">
      <button
        type="button"
        className={`lc-ligne${active ? " is-actif" : ""}`}
        aria-current={active ? "page" : undefined}
        title={title}
        onClick={() => aller({ ecran: "conversation", id })}
      >
        <span className="lc-ligne-nom">{title}</span>
        {etat && (
          <span className="lc-etat" data-etat={etat} title={ETATS[etat]}>
            <span className="la-sr">{ETATS[etat]}</span>
          </span>
        )}
      </button>
      <MenuActions className="lc-ligne-plus" label={`Actions sur « ${title} »`} actions={actions} />
      {mode === "suppression" && (
        <Confirmation
          titre="Supprimer la conversation ?"
          message={`« ${title} » et tout ce qu'elle contient disparaissent du service. Archiver la garde de côté.`}
          action="Supprimer"
          onConfirmer={() => agir("Suppression", () => api.deleteConversation(id), true)}
          onFermer={() => setMode("lecture")}
        />
      )}
    </li>
  );
}

/** Entrée ou un clic ailleurs garde le nom, Échap le laisse comme il était. */
function ChampNom({ valeur, onFini }: { valeur: string; onFini: (nom: string) => void }) {
  const [nom, setNom] = useState(valeur);
  return (
    <input
      className="lc-ligne web-renommer"
      aria-label="Nom de la conversation"
      autoFocus
      value={nom}
      onFocus={(e) => e.currentTarget.select()}
      onChange={(e) => setNom(e.target.value)}
      onBlur={() => onFini(nom.trim())}
      onKeyDown={(e) => {
        if (e.key === "Enter") onFini(nom.trim());
        if (e.key === "Escape") {
          e.stopPropagation();
          onFini(valeur);
        }
      }}
    />
  );
}

/** Un projet : ses conversations se lisent quand on l'ouvre. */
function LigneProjet({ projet, route, aller }: Commune & { projet: Projet }) {
  const conversations = useMagasin(colonne).parProjet[projet.id];
  const [ouvert, setOuvert] = useState(false);
  const accueil = route.ecran === "conversation" && route.id === null && route.projet === projet.id;
  const basculer = () => {
    setOuvert(!ouvert);
    if (!ouvert) void chargerProjet(projet.id).catch(echecVisible("Lecture du projet"));
  };
  return (
    <li>
      <button type="button" className="lc-ligne" aria-expanded={ouvert} onClick={basculer}>
        <span className="lc-ligne-nom">{projet.name}</span>
        <span className="lc-chevron">
          <Icon name="caret-right" size={14} />
        </span>
      </button>
      {ouvert && (
        <ul className="lc-liste lc-retrait">
          {conversations?.map((c) => (
            <LigneConversation key={c.id} conversation={c} route={route} aller={aller} />
          ))}
          <li>
            <button
              type="button"
              className={`lc-ligne lc-discrete${accueil ? " is-actif" : ""}`}
              onClick={() => aller({ ecran: "conversation", id: null, projet: projet.id })}
            >
              <Icon name="plus" size={16} />
              <span className="lc-ligne-nom">Nouvelle ici</span>
            </button>
          </li>
        </ul>
      )}
    </li>
  );
}

function Projets({ projets, ...commune }: Commune & { projets: Projet[] }) {
  const [ouverts, setOuverts] = useState(false);
  if (projets.length === 0) return null;
  return (
    <section className="lc-projets">
      <button
        type="button"
        className="lc-ligne"
        aria-expanded={ouverts}
        onClick={() => setOuverts(!ouverts)}
      >
        <Icon name="folder-simple" size={18} />
        <span className="lc-ligne-nom">Projets</span>
        <span className="lc-chevron">
          <Icon name="caret-right" size={14} />
        </span>
      </button>
      {ouverts && (
        <ul className="lc-liste lc-retrait">
          {projets.map((p) => (
            <LigneProjet key={p.id} projet={p} {...commune} />
          ))}
        </ul>
      )}
    </section>
  );
}

interface PropsTete {
  recherche: string | null;
  onRecherche: (r: string | null) => void;
  onAccueil: () => void;
  onFermer: () => void;
}

function Tete({ recherche, onRecherche, onAccueil, onFermer }: PropsTete) {
  if (recherche !== null) {
    return (
      <header className="lc-tete">
        <div className="lc-recherche">
          <Icon name="search" size={16} />
          <input
            type="search"
            placeholder="Chercher une conversation"
            aria-label="Chercher une conversation"
            autoFocus
            value={recherche}
            onChange={(e) => onRecherche(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== "Escape") return;
              e.stopPropagation();
              onRecherche(null);
            }}
          />
          <button
            type="button"
            className="web-icone"
            aria-label="Fermer la recherche"
            onClick={() => onRecherche(null)}
          >
            <Icon name="close" size={15} />
          </button>
        </div>
      </header>
    );
  }
  return (
    <header className="lc-tete">
      <button type="button" className="lc-marque" onClick={onAccueil}>
        Locaryn
      </button>
      <button
        type="button"
        className="web-icone lc-replier"
        aria-label="Replier la colonne"
        title="Replier la colonne"
        onClick={onFermer}
      >
        <Icon name="sidebar-simple" size={18} />
      </button>
      <button
        type="button"
        className="web-icone"
        aria-label="Chercher une conversation"
        title="Chercher une conversation"
        onClick={() => onRecherche("")}
      >
        <Icon name="search" size={18} />
      </button>
    </header>
  );
}

/** Ce que la recherche trouve, ou toute la liste. */
function Conversations({ recherche, ...commune }: Commune & { recherche: string }) {
  const { libres, projets, parProjet, erreur } = useMagasin(colonne);
  // Chercher, c'est chercher partout : les projets fermés se lisent alors.
  const cherche = recherche.trim() !== "";
  useEffect(() => {
    if (!cherche) return;
    for (const p of colonne.lire().projets) {
      if (!colonne.lire().parProjet[p.id]) {
        void chargerProjet(p.id).catch(echecVisible("Recherche dans les projets"));
      }
    }
  }, [cherche]);
  const mot = aplati(recherche.trim());
  const toutes = cherche ? [...(libres ?? []), ...Object.values(parProjet).flat()] : (libres ?? []);
  const trouvees = toutes.filter((c) => aplati(c.title).includes(mot));

  let vide: ReactNode = null;
  if (erreur) vide = <p className="lc-vide">{erreur}</p>;
  else if (libres && trouvees.length === 0) {
    vide = (
      <p className="lc-vide">{cherche ? "Aucun titre ne correspond." : "Aucune conversation"}</p>
    );
  }
  return (
    <div className="lc-defile">
      {!cherche && <Projets projets={projets} {...commune} />}
      <ul className="lc-liste" aria-label="Conversations">
        {trouvees.map((c) => (
          <LigneConversation key={c.id} conversation={c} {...commune} />
        ))}
      </ul>
      {vide}
    </div>
  );
}

/** La colonne : les conversations, les projets, et les autres écrans. */
export function Colonne({ route, aller, onFermer }: Commune & { onFermer: () => void }) {
  const [recherche, setRecherche] = useState<string | null>(null);
  const actives = useMagasin(extensions);
  const accueil = () => aller({ ecran: "conversation", id: null });
  return (
    <aside className="lc-rail">
      <Tete
        recherche={recherche}
        onRecherche={setRecherche}
        onAccueil={accueil}
        onFermer={onFermer}
      />
      <button type="button" className="lc-ligne lc-nouvelle" onClick={accueil}>
        <Icon name="plus" size={18} />
        <span className="lc-ligne-nom">Nouvelle conversation</span>
      </button>
      <Conversations recherche={recherche ?? ""} route={route} aller={aller} />
      <nav className="lc-destinations" aria-label="Autres écrans">
        {destinations(actives).map((d) => (
          <button
            key={d.ecran}
            type="button"
            className={`lc-ligne${route.ecran === d.ecran ? " is-actif" : ""}`}
            aria-current={route.ecran === d.ecran ? "page" : undefined}
            onClick={() => aller({ ecran: d.ecran })}
          >
            <Icon name={d.icone} size={18} />
            <span className="lc-ligne-nom">{d.nom}</span>
          </button>
        ))}
      </nav>
    </aside>
  );
}
