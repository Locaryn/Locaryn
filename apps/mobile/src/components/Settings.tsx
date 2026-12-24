import { Icon, type IconName } from "@locaryn/ui-core";
import { type ReactNode, useState } from "react";
import type { MobileStatus } from "../lib/core";
import { useCoucheRetour } from "../lib/navigation";
import { LigneMenu } from "./Lignes";
import { Screen } from "./Screen";
import { Apparence } from "./reglages/Apparence";
import { Compte } from "./reglages/Compte";
import { Conversations } from "./reglages/Conversations";
import { Ordinateur } from "./reglages/Ordinateur";
import { Projets } from "./reglages/Projets";
import { ReglagesExtensions } from "./reglages/ReglagesExtensions";
import { Serveur } from "./reglages/Serveur";
import { Version } from "./reglages/Version";

export type Rubrique =
  | "account"
  | "conversations"
  | "projects"
  | "extensions"
  | "appearance"
  | "server"
  | "computer"
  | "about";

type Entree = { id: Rubrique; icone: IconName; nom: string; aide: string; connecte?: boolean };

const RUBRIQUES: Entree[] = [
  {
    id: "account",
    icone: "user-circle",
    nom: "Compte",
    aide: "Profil, mot de passe, mémoire",
    connecte: true,
  },
  {
    id: "conversations",
    icone: "chat",
    nom: "Conversations",
    aide: "Tout l'historique, les archives",
    connecte: true,
  },
  {
    id: "projects",
    icone: "project",
    nom: "Projets",
    aide: "Les projets du serveur",
    connecte: true,
  },
  {
    id: "extensions",
    icone: "extensions",
    nom: "Extensions",
    aide: "Les réglages qu'elles apportent",
    connecte: true,
  },
  { id: "appearance", icone: "palette", nom: "Apparence", aide: "Thème, teinte, langue" },
  { id: "server", icone: "server", nom: "Serveur", aide: "Connexion, notifications" },
  {
    id: "computer",
    icone: "monitor",
    nom: "Sur l'ordinateur",
    aide: "Moteur, stockage, connecteurs",
  },
  { id: "about", icone: "info", nom: "À propos", aide: "Version et mise à jour" },
];

/** La rubrique à ouvrir d'emblée. `directe` : le retour quitte les réglages, au
 *  lieu de montrer la liste d'où l'on n'est pas venu. */
export type Depart = { id: Rubrique; directe: boolean };

type Props = {
  /** Absent tant que personne n'est connecté : l'écran reste utilisable. */
  status: MobileStatus | null;
  onBack: () => void;
  depart?: Depart | null;
  onQuitter?: () => void;
  /** Ouvrir un autre écran ; la rubrique ouverte se retrouve au retour. */
  onAller?: (ecran: string, depuis: Rubrique) => void;
  onOpenChat?: (conversation: string) => void;
};

/** Les réglages : une liste de rubriques, puis des lignes. */
export function Settings(props: Props) {
  const { status, onBack, depart = null, onQuitter, onOpenChat } = props;
  const [ouverte, setOuverte] = useState<Rubrique | null>(depart?.id ?? null);
  const connecte = status?.signed_in ?? false;
  const fermer = () => setOuverte(null);
  const directe = depart?.directe === true && ouverte === depart.id;
  const versEcran = (ecran: string) => () => ouverte && props.onAller?.(ecran, ouverte);
  useCoucheRetour(ouverte !== null && !directe, fermer);
  const entree = RUBRIQUES.find((r) => r.id === ouverte);

  function volet(): ReactNode {
    switch (ouverte) {
      case "account":
        return <Compte onQuitter={onQuitter} onMemoire={versEcran("memory")} />;
      case "conversations":
        return (
          <Conversations onOuvrir={(id) => onOpenChat?.(id)} onArchives={versEcran("archives")} />
        );
      case "projects":
        return <Projets />;
      case "extensions":
        return <ReglagesExtensions onExtensions={versEcran("extensions")} />;
      case "appearance":
        return <Apparence />;
      case "server":
        return <Serveur status={status} />;
      case "computer":
        return <Ordinateur />;
      case "about":
        return <Version />;
      default:
        return RUBRIQUES.filter((r) => connecte || !r.connecte).map((r) => (
          <LigneMenu
            key={r.id}
            icone={r.icone}
            nom={r.nom}
            aide={r.aide}
            fin={<Icon name="forward" size={16} />}
            onClick={() => setOuverte(r.id)}
          />
        ));
    }
  }

  return (
    <Screen
      key={ouverte ?? "liste"}
      title={entree?.nom ?? "Réglages"}
      onBack={ouverte && !directe ? fermer : onBack}
    >
      {volet()}
    </Screen>
  );
}
