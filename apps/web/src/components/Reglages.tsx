import { Icon } from "@locaryn/ui-core";
import type { ReactNode } from "react";
import { api } from "../lib/api";
import { lireSession } from "../lib/http";
import { useLecture } from "../lib/lecture";
import type { Route } from "../lib/route";
import type { MonCompte } from "../lib/types";
import { Appareils } from "./reglages/Appareils";
import { Apparence } from "./reglages/Apparence";
import { Cles } from "./reglages/Cles";
import { Compte } from "./reglages/Compte";
import { ReglagesConversations } from "./reglages/ReglagesConversations";
import { Service } from "./reglages/Service";

interface Props {
  rubrique?: string;
  aller: (r: Route, remplacer?: boolean) => void;
}

interface Rubrique {
  id: string;
  nom: string;
  volet: ReactNode;
}

function rubriques(compte: MonCompte | null, aller: Props["aller"]): Rubrique[] {
  // Le compte se relit à chaque ouverture ; d'ici là, la session dit l'essentiel.
  const session = lireSession();
  const enLigne = compte ? !compte.local : session !== null;
  const role = compte?.role ?? session?.role;
  const toutes: (Rubrique & { visible?: boolean })[] = [
    { id: "apparence", nom: "Apparence", volet: <Apparence /> },
    {
      id: "conversations",
      nom: "Conversations",
      volet: <ReglagesConversations onArchives={() => aller({ ecran: "archives" })} />,
    },
    { id: "compte", nom: "Compte", volet: <Compte compte={compte} attendu={session !== null} /> },
    { id: "appareils", nom: "Appareils", volet: <Appareils />, visible: enLigne },
    {
      id: "cles",
      nom: "Clés d'API",
      volet: <Cles />,
      visible: enLigne && role === "admin",
    },
    { id: "service", nom: "Service", volet: <Service /> },
  ];
  return toutes.filter((r) => r.visible !== false);
}

/** Les réglages : les rubriques à gauche, leurs lignes à droite. */
export function Reglages({ rubrique, aller }: Props) {
  const { donnees: compte } = useLecture(api.me);
  const liste = rubriques(compte, aller);
  // Sur un téléphone, « Réglages » s'ouvre sur la liste ; ailleurs, la première
  // rubrique est déjà là.
  const actuelle = liste.find((r) => r.id === rubrique) ?? liste[0];
  return (
    <div className="lo-reglages" data-volet={rubrique ? "ouvert" : "ferme"}>
      <nav className="lo-rail" aria-label="Rubriques des réglages">
        <div className="lo-rail-liste">
          {liste.map((r) => (
            <button
              key={r.id}
              type="button"
              className="lo-rail-entree"
              aria-current={r === actuelle ? "page" : undefined}
              onClick={() => aller({ ecran: "reglages", rubrique: r.id }, rubrique !== undefined)}
            >
              {r.nom}
            </button>
          ))}
        </div>
      </nav>
      <div className="lo-volet">
        <div className="lo-volet-contenu" key={actuelle.id}>
          <button
            type="button"
            className="lo-volet-retour"
            onClick={() => aller({ ecran: "reglages" }, true)}
          >
            <Icon name="back" size={16} /> Réglages
          </button>
          <h2 className="lo-volet-titre">{actuelle.nom}</h2>
          {actuelle.volet}
        </div>
      </div>
    </div>
  );
}
