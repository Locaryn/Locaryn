import { Icon, LoProgress, afficherMessage, useCoucheRetour } from "@locaryn/ui-core";
import { type ReactNode, useEffect, useState } from "react";
import {
  chercherConversation,
  colonne,
  rechargerColonne,
  trouverConversation,
} from "../lib/conversations";
import { ETROIT, useMedia } from "../lib/etats";
import { destinations, extensions, rechargerExtensions } from "../lib/extensions";
import { attentes } from "../lib/lecture";
import { useMagasin } from "../lib/magasin";
import { type Route, useRoute } from "../lib/route";
import { Archives } from "./Archives";
import { Colonne } from "./Colonne";
import { Conversation } from "./Conversation";
import { Extensions } from "./Extensions";
import { Figures } from "./Figures";
import { Memoire } from "./Memoire";
import { Modeles } from "./Modeles";
import { Reglages } from "./Reglages";
import { Studio } from "./Studio";

type Aller = (r: Route, remplacer?: boolean) => void;

function Ecran({ route, aller }: { route: Route; aller: Aller }) {
  const { projets } = useMagasin(colonne);
  const ouvrir = (id: string) => aller({ ecran: "conversation", id });
  switch (route.ecran) {
    case "conversation":
      return (
        <Conversation
          id={route.id}
          projet={projets.find((p) => p.id === route.projet) ?? null}
          // L'accueil est devenu cette conversation : « retour » ne le rouvre pas.
          onCreee={(id) => aller({ ecran: "conversation", id }, true)}
          onModeles={() => aller({ ecran: "modeles" })}
          onAbsente={() => {
            aller({ ecran: "conversation", id: null }, true);
            afficherMessage("Cette conversation n'existe plus.");
          }}
        />
      );
    case "studio":
      return <Studio />;
    case "figures":
      return <Figures onOuvrir={ouvrir} />;
    case "extensions":
      return <Extensions />;
    case "modeles":
      return <Modeles />;
    case "memoire":
      return <Memoire />;
    case "archives":
      return <Archives onOuvrir={ouvrir} />;
    case "reglages":
      return <Reglages rubrique={route.rubrique} aller={aller} />;
  }
}

/** Hors de portée du clavier et des lecteurs d'écran. React 18 ne connaît pas
 *  encore `inert` : l'attribut se pose tel quel. */
const inerte = (oui: boolean) => (oui ? { inert: "" } : {});

/** Le nom de ce qui est ouvert : l'onglet du navigateur le reprend. */
function useTitre(route: Route): string {
  const { projets } = useMagasin(colonne);
  const actives = useMagasin(extensions);
  const id = route.ecran === "conversation" ? route.id : null;
  // Rangée dans un projet fermé, elle n'est pas encore dans la colonne.
  useEffect(() => {
    if (id && projets.length > 0) void chercherConversation(id);
  }, [id, projets]);
  if (route.ecran === "conversation") {
    return trouverConversation(id)?.title ?? "Nouvelle conversation";
  }
  if (route.ecran === "archives") return "Conversations archivées";
  return destinations(actives).find((d) => d.ecran === route.ecran)?.nom ?? "Locaryn";
}

/** Relit ce que d'autres appareils ont pu changer, à chaque retour sur la page. */
function useFraicheur(): void {
  useEffect(() => {
    const relire = () => {
      if (document.hidden) return;
      void rechargerColonne();
      void rechargerExtensions();
    };
    relire();
    document.addEventListener("visibilitychange", relire);
    return () => document.removeEventListener("visibilitychange", relire);
  }, []);
}

interface PropsBarre {
  route: Route;
  titre: string;
  ouverte: boolean;
  etroit: boolean;
  /** Ouvrir la colonne, commencer une conversation. */
  children: [ReactNode, ReactNode];
}

/** La barre du haut : ce que la colonne, repliée, ne peut plus faire. */
function Barre({ route, titre, ouverte, etroit, children }: PropsBarre) {
  const [ouvrir, nouvelle] = children;
  const conversation = route.ecran === "conversation";
  // Les autres écrans portent leur titre eux-mêmes.
  const nomme = conversation || (etroit && route.ecran === "reglages");
  const repliee = etroit || !ouverte;
  if (!nomme && !repliee) return null;
  return (
    <header className="web-barre">
      {repliee && ouvrir}
      <h1>{nomme && titre}</h1>
      {repliee && conversation && route.id && nouvelle}
    </header>
  );
}

/** Le fil en haut de l'écran, tant qu'il lui manque sa première donnée. */
function Attendre() {
  return useMagasin(attentes) > 0 ? (
    <div className="web-attente">
      <LoProgress value={null} label="Lecture en cours" />
    </div>
  ) : null;
}

/** L'application une fois entré : la colonne, une barre, un écran. */
export function Coque() {
  const [route, allerA] = useRoute();
  const etroit = useMedia(ETROIT);
  const [ouverte, setOuverte] = useState(!etroit);
  const titre = useTitre(route);
  useFraicheur();
  // Tiroir fermé sur un écran étroit, colonne en place sur un large.
  useEffect(() => setOuverte(!etroit), [etroit]);
  useEffect(() => {
    document.title = `${titre} · Locaryn`;
  }, [titre]);
  useCoucheRetour(etroit && ouverte, () => setOuverte(false));
  useEffect(() => {
    if (!etroit || !ouverte) return;
    const surEchap = (e: KeyboardEvent) => e.key === "Escape" && setOuverte(false);
    window.addEventListener("keydown", surEchap);
    return () => window.removeEventListener("keydown", surEchap);
  }, [etroit, ouverte]);

  const aller: Aller = (r, remplacer) => {
    allerA(r, remplacer);
    if (etroit) setOuverte(false);
  };
  return (
    <div className="web-coque" data-colonne={ouverte ? "ouverte" : "fermee"}>
      <div className="web-colonne" {...inerte(!ouverte)}>
        <Colonne route={route} aller={aller} onFermer={() => setOuverte(false)} />
      </div>
      {etroit && ouverte && (
        <button
          type="button"
          className="web-voile"
          aria-label="Fermer la colonne"
          onClick={() => setOuverte(false)}
        />
      )}
      <main className="web-ecran" {...inerte(etroit && ouverte)}>
        <Barre route={route} titre={titre} ouverte={ouverte} etroit={etroit}>
          <button
            type="button"
            className="web-icone"
            aria-label="Ouvrir la colonne"
            title="Ouvrir la colonne"
            onClick={() => setOuverte(true)}
          >
            <Icon name="sidebar-simple" size={18} />
          </button>
          <button
            type="button"
            className="web-icone"
            aria-label="Nouvelle conversation"
            title="Nouvelle conversation"
            onClick={() => aller({ ecran: "conversation", id: null })}
          >
            <Icon name="plus" size={18} />
          </button>
        </Barre>
        <Attendre />
        <Ecran route={route} aller={aller} />
      </main>
    </div>
  );
}
