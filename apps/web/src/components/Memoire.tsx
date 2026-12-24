import { GroupeReglages, LigneReglage, echecVisible } from "@locaryn/ui-core";
import { type FormEvent, useState } from "react";
import { api } from "../lib/api";
import { useLecture } from "../lib/lecture";
import { jour } from "../lib/temps";
import type { GroupeMemoire, Souvenir } from "../lib/types";
import { MenuActions, Page } from "./Page";

const GROUPES: { id: GroupeMemoire; nom: string }[] = [
  { id: "vous", nom: "Vous" },
  { id: "sujets", nom: "Sujets" },
  { id: "zones", nom: "Zones" },
  { id: "personnes", nom: "Personnes" },
];

function Ajout({ onAjoute }: { onAjoute: () => Promise<void> }) {
  const [groupe, setGroupe] = useState<GroupeMemoire>("vous");
  const [texte, setTexte] = useState("");
  const [occupe, setOccupe] = useState(false);

  async function retenir(e: FormEvent) {
    e.preventDefault();
    setOccupe(true);
    await api.remember(groupe, texte.trim()).then(async () => {
      setTexte("");
      await onAjoute();
    }, echecVisible("Ajout à la mémoire"));
    setOccupe(false);
  }
  return (
    <form className="lo-formulaire" onSubmit={(e) => void retenir(e)}>
      <input
        className="locaryn-input"
        aria-label="À retenir"
        placeholder="Je préfère les réponses courtes"
        value={texte}
        onChange={(e) => setTexte(e.target.value)}
      />
      <select
        className="locaryn-select"
        aria-label="Rubrique"
        value={groupe}
        onChange={(e) => setGroupe(e.target.value as GroupeMemoire)}
      >
        {GROUPES.map((g) => (
          <option key={g.id} value={g.id}>
            {g.nom}
          </option>
        ))}
      </select>
      <button type="submit" className="locaryn-btn-primary" disabled={occupe || !texte.trim()}>
        Retenir
      </button>
    </form>
  );
}

interface PropsLigne {
  souvenir: Souvenir;
  relire: () => Promise<void>;
}

function LigneSouvenir({ souvenir, relire }: PropsLigne) {
  const { id, title, summary, details, created_at } = souvenir;
  const [edition, setEdition] = useState<string | null>(null);
  const agir = (quoi: string, action: Promise<void>) =>
    action.then(relire, echecVisible(quoi)).then(() => setEdition(null));

  if (edition !== null) {
    return (
      <form
        className="lo-formulaire"
        onSubmit={(e) => {
          e.preventDefault();
          void agir("Modification du souvenir", api.renameMemory(id, edition.trim()));
        }}
      >
        <input
          className="locaryn-input"
          aria-label="Souvenir"
          autoFocus
          value={edition}
          onChange={(e) => setEdition(e.target.value)}
          onKeyDown={(e) => e.key === "Escape" && setEdition(null)}
        />
        <button type="button" className="locaryn-btn-ghost" onClick={() => setEdition(null)}>
          Annuler
        </button>
        <button type="submit" className="locaryn-btn-ghost" disabled={!edition.trim()}>
          Enregistrer
        </button>
      </form>
    );
  }
  return (
    <LigneReglage
      nom={title}
      aide={
        <>
          {summary && summary !== title && <div>{summary}</div>}
          Retenu le {jour(created_at)}
        </>
      }
      plus={
        details.length > 0 && (
          <ul>
            {details.map((d) => (
              <li key={d}>{d}</li>
            ))}
          </ul>
        )
      }
    >
      <MenuActions
        label={`Actions sur « ${title} »`}
        actions={[
          { icon: "edit", label: "Modifier", onClick: () => setEdition(title) },
          {
            icon: "trash",
            label: "Oublier",
            danger: true,
            onClick: () => void agir("Oubli du souvenir", api.forget(id)),
          },
        ]}
      />
    </LigneReglage>
  );
}

/** Ce que le service retient, et que le modèle emporte avec chaque message. */
export function Memoire() {
  const { donnees, erreur, relire } = useLecture(api.listMemory);
  return (
    <Page
      titre="Mémoire"
      aide="Ce que le modèle sait de vous dans chaque conversation. Vous pouvez tout corriger."
    >
      <Ajout onAjoute={relire} />
      {erreur && <p className="lo-erreur">{erreur}</p>}
      {donnees?.length === 0 && <p className="lo-vide">Rien de retenu pour l'instant.</p>}
      {GROUPES.map((g) => {
        const siens = donnees?.filter((s) => s.group === g.id) ?? [];
        return (
          siens.length > 0 && (
            <GroupeReglages key={g.id} titre={g.nom}>
              {siens.map((s) => (
                <LigneSouvenir key={s.id} souvenir={s} relire={relire} />
              ))}
            </GroupeReglages>
          )
        );
      })}
    </Page>
  );
}
