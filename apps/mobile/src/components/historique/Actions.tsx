import { Icon, LoSpinner, texteErreur } from "@locaryn/ui-core";
import { afficherMessage } from "@locaryn/ui-core";
import { useState } from "react";
import { type Conversation, type PhoneProject, api } from "../../lib/core";
import { Confirmation } from "../Confirmation";
import { Feuille } from "../Feuille";
import { LigneMenu } from "../Lignes";
import { FeuilleRanger, NouveauProjet } from "./FeuilleRanger";

/** Ce que la feuille du bas montre, selon qui l'a ouverte. */
export type Menu =
  | { quoi: "conversation"; conversation: Conversation }
  | { quoi: "ranger"; ids: string[]; titre: string; depuis?: Conversation }
  | { quoi: "effacer"; ids: string[]; depuis?: Conversation }
  | { quoi: "projet" };

function combien(n: number): string {
  return n === 1 ? "1 conversation" : `${n} conversations`;
}

/** Appliquer un geste à plusieurs conversations ; un échec n'arrête pas les autres. */
export function useGestes(apres: () => Promise<void>) {
  const [occupe, setOccupe] = useState(false);
  const pourChacune = async (ids: string[], geste: (id: string) => Promise<void>) => {
    setOccupe(true);
    const echecs: string[] = [];
    for (const id of ids) {
      await geste(id).catch((e) => echecs.push(texteErreur(e)));
    }
    if (echecs.length > 0) {
      afficherMessage(`${combien(echecs.length)} en échec : ${echecs[0]}`, "error");
    }
    await apres();
    setOccupe(false);
  };
  return { occupe, pourChacune };
}

type Props = {
  menu: Menu;
  setMenu: (m: Menu | null) => void;
  projets: PhoneProject[] | null;
  gestes: ReturnType<typeof useGestes>;
  onSelectionner: (id: string) => void;
  onProjetCree: () => Promise<void>;
};

/** Les feuilles de l'historique : agir sur une conversation, ranger, effacer. */
export function FeuillesHistorique(props: Props) {
  const { menu, setMenu, projets, gestes } = props;
  const fermer = () => setMenu(null);
  /** Une feuille ouverte depuis le menu d'une conversation y revient. */
  const versMenu = (depuis?: Conversation) =>
    depuis && (() => setMenu({ quoi: "conversation", conversation: depuis }));
  const archiver = (id: string) =>
    void gestes.pourChacune([id], (x) => api.archiveConversation(x, true)).then(fermer);

  if (menu.quoi === "projet") {
    return (
      <Feuille titre="Nouveau projet" onFermer={fermer}>
        <NouveauProjet action="Créer" onCree={() => props.onProjetCree().then(fermer)} />
      </Feuille>
    );
  }
  if (menu.quoi === "effacer") {
    return (
      <Confirmation
        titre={`Effacer ${combien(menu.ids.length)} ?`}
        texte="Les messages disparaissent aussi de l'ordinateur. Rien ne permet de les retrouver ; archiver les garde."
        action="Effacer"
        onConfirmer={() => gestes.pourChacune(menu.ids, (id) => api.deleteConversation(id))}
        onFermer={fermer}
        onRetour={versMenu(menu.depuis)}
      />
    );
  }
  if (menu.quoi === "ranger") {
    const { ids, titre, depuis } = menu;
    return (
      <FeuilleRanger
        titre={titre}
        projets={projets}
        occupe={gestes.occupe}
        onRetour={versMenu(depuis)}
        onChoisir={(p) => gestes.pourChacune(ids, (id) => api.moveConversation(id, p)).then(fermer)}
        onFermer={fermer}
      />
    );
  }
  const { conversation } = menu;
  const { id, title: titre } = conversation;
  return (
    <Feuille titre={titre} onFermer={fermer}>
      <LigneMenu
        icone="project"
        nom="Ranger dans un projet"
        onClick={() => setMenu({ quoi: "ranger", ids: [id], titre, depuis: conversation })}
      />
      <LigneMenu
        icone="archive"
        nom="Archiver"
        aide="Se retrouve dans Réglages, Archives"
        disabled={gestes.occupe}
        fin={gestes.occupe ? <LoSpinner size="sm" /> : undefined}
        onClick={() => archiver(id)}
      />
      <LigneMenu
        icone="check-circle"
        nom="Sélectionner plusieurs"
        onClick={() => {
          props.onSelectionner(id);
          fermer();
        }}
      />
      <LigneMenu
        icone="trash"
        nom="Effacer"
        ton="danger"
        onClick={() => setMenu({ quoi: "effacer", ids: [id], depuis: conversation })}
      />
    </Feuille>
  );
}

type SelectionProps = {
  ids: string[];
  occupe: boolean;
  onArchiver: () => void;
  onRanger: () => void;
  onEffacer: () => void;
};

/** Les actions d'une sélection, au pied de l'historique. */
export function BarreSelection({ ids, occupe, ...props }: SelectionProps) {
  const inactif = occupe || ids.length === 0;
  return (
    <div className="lm-selection" role="toolbar" aria-label="Actions sur la sélection">
      <button type="button" disabled={inactif} onClick={props.onArchiver}>
        <Icon name="archive" size={20} />
        Archiver
      </button>
      <button type="button" disabled={inactif} onClick={props.onRanger}>
        <Icon name="project" size={20} />
        Ranger
      </button>
      <button type="button" data-ton="danger" disabled={inactif} onClick={props.onEffacer}>
        <Icon name="trash" size={20} />
        Effacer
      </button>
    </div>
  );
}
