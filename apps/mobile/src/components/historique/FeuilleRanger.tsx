import { LoSpinner, echecVisible } from "@locaryn/ui-core";
import { useState } from "react";
import type { PhoneProject } from "../../lib/core";
import { api } from "../../lib/core";
import { Feuille } from "../Feuille";
import { LigneMenu, SqueletteListe } from "../Lignes";

/** Nommer un projet et le créer. */
export function NouveauProjet({
  action,
  onCree,
}: {
  action: string;
  onCree: (projet: PhoneProject) => Promise<void>;
}) {
  const [nom, setNom] = useState("");
  const [occupe, setOccupe] = useState(false);

  async function creer() {
    setOccupe(true);
    try {
      await onCree(await api.createProject(nom.trim()));
    } catch (e) {
      echecVisible("Projet non créé")(e);
      setOccupe(false);
    }
  }
  return (
    <form
      className="lm-champs"
      onSubmit={(e) => {
        e.preventDefault();
        if (nom.trim() && !occupe) void creer();
      }}
    >
      <input
        className="locaryn-input"
        aria-label="Nom du projet"
        placeholder="Nom du projet"
        value={nom}
        onChange={(e) => setNom(e.target.value)}
      />
      <button type="submit" className="locaryn-btn-primary" disabled={!nom.trim() || occupe}>
        {occupe && <LoSpinner size="sm" />}
        {action}
      </button>
    </form>
  );
}

type Props = {
  titre: string;
  projets: PhoneProject[] | null;
  occupe: boolean;
  onChoisir: (projetId: string) => Promise<void>;
  onRetour?: () => void;
  onFermer: () => void;
};

/** Dans quel projet ranger : ceux qui existent, ou un neuf. */
export function FeuilleRanger(props: Props) {
  const { projets, occupe, onChoisir } = props;
  return (
    <Feuille
      titre="Ranger dans un projet"
      precision={props.titre}
      onRetour={props.onRetour}
      onFermer={props.onFermer}
    >
      {projets === null && <SqueletteListe quoi="Lecture des projets" lignes={3} />}
      {projets?.map((p) => (
        <LigneMenu
          key={p.id}
          icone="project"
          nom={p.name}
          disabled={occupe}
          onClick={() => void onChoisir(p.id)}
        />
      ))}
      {projets?.length === 0 && <p className="lo-vide">Aucun projet pour l'instant.</p>}
      <NouveauProjet action="Créer et y ranger" onCree={(p) => onChoisir(p.id)} />
    </Feuille>
  );
}
