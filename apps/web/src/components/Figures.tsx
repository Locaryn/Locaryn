import {
  GroupeReglages,
  LigneBascule,
  LigneReglage,
  echecJournalise,
  echecVisible,
} from "@locaryn/ui-core";
import { type FormEvent, useState } from "react";
import { api } from "../lib/api";
import { useLecture } from "../lib/lecture";
import type { Figure, FigureDraft, FigureSession } from "../lib/types";
import { Confirmation } from "./Fenetre";
import { MenuActions, Page } from "./Page";

const VIERGE: FigureDraft = {
  name: "",
  description: "",
  instructions: "",
  model: null,
  opening: null,
  usesMemory: false,
  tools: "",
};

const enBrouillon = (f: Figure): FigureDraft => ({
  name: f.name,
  description: f.description,
  instructions: f.instructions,
  model: f.model,
  opening: f.opening,
  usesMemory: f.uses_memory,
  tools: (f.tools ?? []).join(", "),
});

type AvecConversations = Figure & { conversations: FigureSession[] };

/** Les figures et leurs conversations ; une figure muette ne bloque pas ses voisines. */
async function lireFigures(): Promise<AvecConversations[]> {
  return Promise.all(
    (await api.listFigures()).map(async (f) => ({
      ...f,
      conversations:
        (await api
          .figureSessions(f.id)
          .catch(echecJournalise(`Conversations de la figure ${f.name}`))) ?? [],
    })),
  );
}

type CleTexte = "name" | "description" | "model" | "opening" | "tools";

const CHAMPS: { cle: CleTexte; nom: string; aide: string }[] = [
  { cle: "name", nom: "Nom", aide: "Ce que vous lisez dans la liste." },
  { cle: "description", nom: "Description", aide: "Une phrase pour la retrouver." },
  { cle: "model", nom: "Modèle", aide: "Vide : celui de l'application." },
  { cle: "opening", nom: "Ouverture", aide: "Une première phrase, envoyée d'office." },
  { cle: "tools", nom: "Outils", aide: "Séparés par des virgules. Vide : tous." },
];

interface PropsFiche {
  depart: FigureDraft;
  onFermer: () => void;
  onEnregistree: () => Promise<void>;
}

function Fiche({ depart, onFermer, onEnregistree }: PropsFiche) {
  const [f, setF] = useState(depart);
  const [occupe, setOccupe] = useState(false);

  async function enregistrer(e: FormEvent) {
    e.preventDefault();
    setOccupe(true);
    const propre = { ...f, model: f.model?.trim() || null, opening: f.opening?.trim() || null };
    await api.saveFigure(propre).then(onEnregistree, echecVisible("Enregistrement de la figure"));
    setOccupe(false);
  }
  return (
    <Page
      titre={depart.name || "Nouvelle figure"}
      aide="Un nom et des consignes suffisent. Le reste est facultatif."
    >
      <form onSubmit={(e) => void enregistrer(e)}>
        <LigneReglage
          nom="Consignes"
          pour="figure-instructions"
          aide="Ce que le modèle reçoit avant chaque conversation."
          large
        >
          <textarea
            id="figure-instructions"
            className="locaryn-input"
            rows={6}
            value={f.instructions}
            onChange={(e) => setF({ ...f, instructions: e.target.value })}
          />
        </LigneReglage>
        {CHAMPS.map(({ cle, nom, aide }) => (
          <LigneReglage key={cle} nom={nom} aide={aide} pour={`figure-${cle}`}>
            <input
              id={`figure-${cle}`}
              className="locaryn-input"
              value={f[cle] ?? ""}
              onChange={(e) => setF({ ...f, [cle]: e.target.value })}
            />
          </LigneReglage>
        ))}
        <LigneBascule
          nom="Mémoire"
          aide="La figure lit ce que le service retient de vous."
          actif={f.usesMemory}
          onChange={(usesMemory) => setF({ ...f, usesMemory })}
        />
        <div className="lo-fin">
          <button type="button" className="locaryn-btn-ghost" onClick={onFermer}>
            Annuler
          </button>
          <button
            type="submit"
            className="locaryn-btn-primary"
            disabled={occupe || !f.name.trim() || !f.instructions.trim()}
          >
            Enregistrer
          </button>
        </div>
      </form>
    </Page>
  );
}

/** Des rôles prêts à l'emploi : des consignes, un modèle, leurs conversations. */
export function Figures({ onOuvrir }: { onOuvrir: (id: string) => void }) {
  const { donnees, erreur, relire } = useLecture(lireFigures);
  const [fiche, setFiche] = useState<FigureDraft | null>(null);
  const [aRetirer, setARetirer] = useState<Figure | null>(null);

  if (fiche) {
    return (
      <Fiche
        depart={fiche}
        onFermer={() => setFiche(null)}
        onEnregistree={async () => {
          await relire();
          setFiche(null);
        }}
      />
    );
  }
  const demarrer = (f: Figure) =>
    api.startFigureChat(f.id).then(onOuvrir, echecVisible("Ouverture de la conversation"));
  return (
    <Page
      titre="Figures"
      aide="Un rôle, ses consignes, ses conversations."
      action={
        <button type="button" className="locaryn-btn-primary" onClick={() => setFiche(VIERGE)}>
          Nouvelle figure
        </button>
      }
    >
      {erreur && <p className="lo-erreur">{erreur}</p>}
      {donnees?.length === 0 && <p className="lo-vide">Aucune figure pour l'instant.</p>}
      <GroupeReglages>
        {donnees?.map((f) => (
          <LigneReglage key={f.id} nom={f.name} aide={f.description}>
            <button type="button" className="locaryn-btn-ghost" onClick={() => void demarrer(f)}>
              Ouvrir
            </button>
            <MenuActions
              label={`Actions sur ${f.name}`}
              actions={[
                ...f.conversations.slice(0, 5).map((c) => ({
                  icon: "chat" as const,
                  label: c.title || "Sans titre",
                  onClick: () => onOuvrir(c.id),
                })),
                { icon: "edit", label: "Modifier", onClick: () => setFiche(enBrouillon(f)) },
                { icon: "trash", label: "Retirer", danger: true, onClick: () => setARetirer(f) },
              ]}
            />
          </LigneReglage>
        ))}
      </GroupeReglages>
      {aRetirer && (
        <Confirmation
          titre="Retirer la figure ?"
          message={`${aRetirer.name} et ses consignes disparaissent du service.`}
          action="Retirer"
          onConfirmer={() =>
            api.deleteFigure(aRetirer.id).then(relire, echecVisible("Retrait de la figure")).then()
          }
          onFermer={() => setARetirer(null)}
        />
      )}
    </Page>
  );
}
