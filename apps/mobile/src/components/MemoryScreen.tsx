import {
  ChoixReglage,
  GroupeReglages,
  Icon,
  LigneLien,
  LoSpinner,
  echecVisible,
  texteErreur,
} from "@locaryn/ui-core";
import { useCallback, useEffect, useState } from "react";
import { type MemoryEntry, type MemoryGroup, api } from "../lib/core";
import { Champ } from "./Champ";
import { Confirmation } from "./Confirmation";
import { Feuille } from "./Feuille";
import { Echec, SqueletteListe } from "./Lignes";
import { Screen } from "./Screen";

const GROUPES: { value: MemoryGroup; label: string }[] = [
  { value: "vous", label: "Vous" },
  { value: "sujets", label: "Sujets" },
  { value: "zones", label: "Zones" },
  { value: "personnes", label: "Personnes" },
];

/** Une fiche d'un groupe inconnu se range avec les sujets. */
const groupeDe = (e: MemoryEntry): MemoryGroup =>
  GROUPES.some((g) => g.value === e.group) ? e.group : "sujets";

type FicheProps = {
  fiche: MemoryEntry;
  onChange: () => Promise<void>;
  onFermer: () => void;
};

/** Une fiche ouverte : ce qu'elle retient, et de quoi l'oublier. */
function Fiche({ fiche, onChange, onFermer }: FicheProps) {
  const [oublier, setOublier] = useState(false);
  if (oublier) {
    return (
      <Confirmation
        titre={`Oublier « ${fiche.title} » ?`}
        texte="La fiche et tout ce qu'elle contient disparaissent du serveur."
        action="Oublier"
        onConfirmer={() => api.forget(fiche.id).then(onChange)}
        onFermer={onFermer}
        onRetour={() => setOublier(false)}
      />
    );
  }
  const retirer = (detail: string) =>
    void api
      .removeMemoryDetail(fiche.id, detail)
      .then(onChange)
      .catch(echecVisible("Suppression impossible"));
  return (
    <Feuille
      titre={fiche.title}
      precision={fiche.summary}
      onFermer={onFermer}
      pied={
        <button type="button" className="locaryn-btn-danger" onClick={() => setOublier(true)}>
          Oublier la fiche
        </button>
      }
    >
      <ul className="lm-details">
        {fiche.details.map((d) => (
          <li key={d}>
            <span>{d}</span>
            <button
              type="button"
              className="lo-icone"
              aria-label={`Retirer : ${d}`}
              onClick={() => retirer(d)}
            >
              <Icon name="close" size={17} />
            </button>
          </li>
        ))}
        {fiche.details.length === 0 && <li className="lo-vide">Aucun détail pour l'instant.</li>}
      </ul>
    </Feuille>
  );
}

function Ajouter({ onChange, onFermer }: Omit<FicheProps, "fiche">) {
  const [groupe, setGroupe] = useState<MemoryGroup>("sujets");
  const [titre, setTitre] = useState("");
  const [detail, setDetail] = useState("");
  const [occupe, setOccupe] = useState(false);
  const pret = titre.trim() !== "" && detail.trim() !== "";

  async function retenir() {
    setOccupe(true);
    try {
      await api.remember(groupe, titre.trim(), detail.trim());
      await onChange();
      onFermer();
    } catch (e) {
      echecVisible("Souvenir non retenu")(e);
      setOccupe(false);
    }
  }
  return (
    <Feuille
      titre="À retenir"
      onFermer={onFermer}
      pied={
        <button
          type="button"
          className="locaryn-btn-primary"
          disabled={occupe || !pret}
          onClick={() => void retenir()}
        >
          {occupe && <LoSpinner size="sm" />}
          Retenir
        </button>
      }
    >
      <ChoixReglage label="Groupe" valeur={groupe} options={GROUPES} onChange={setGroupe} />
      <Champ nom="Sujet" placeholder="Mes réponses" value={titre} onChange={setTitre} />
      <Champ
        nom="Ce qu'il faut savoir"
        placeholder="Je préfère les réponses courtes."
        lignes={3}
        value={detail}
        onChange={setDetail}
      />
    </Feuille>
  );
}

/**
 * Ce que le serveur retient de vous : une fiche par sujet, groupée. Une ligne
 * au repos ; la toucher montre ses détails et propose de l'oublier.
 */
export function MemoryScreen({ onBack }: { onBack: () => void }) {
  const [fiches, setFiches] = useState<MemoryEntry[] | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [ouverte, setOuverte] = useState<string | null>(null);
  const [ajout, setAjout] = useState(false);

  const lire = useCallback(async () => {
    try {
      setFiches(await api.listMemory());
      setErreur(null);
    } catch (e) {
      setErreur(texteErreur(e));
    }
  }, []);
  useEffect(() => {
    void lire();
  }, [lire]);
  const fiche = fiches?.find((f) => f.id === ouverte);

  return (
    <Screen
      title="Mémoire"
      onBack={onBack}
      action={
        <button
          type="button"
          className="lo-icone"
          aria-label="Ajouter un souvenir"
          onClick={() => setAjout(true)}
        >
          <Icon name="plus" size={22} />
        </button>
      }
    >
      <p className="lm-texte">Ce que le modèle sait de vous, de vos projets et de vos proches.</p>
      {erreur && <Echec texte={erreur} onReprendre={() => void lire()} />}
      {!erreur && fiches === null && <SqueletteListe quoi="Lecture de la mémoire" />}
      {fiches?.length === 0 && <p className="lo-vide">Rien pour l'instant.</p>}
      {GROUPES.map((g) => {
        const siennes = fiches?.filter((f) => groupeDe(f) === g.value) ?? [];
        if (siennes.length === 0) return null;
        return (
          <GroupeReglages key={g.value} titre={g.label}>
            {siennes.map((f) => (
              <LigneLien
                key={f.id}
                nom={f.title}
                aide={f.summary}
                onClick={() => setOuverte(f.id)}
              />
            ))}
          </GroupeReglages>
        );
      })}
      {fiche && <Fiche fiche={fiche} onChange={lire} onFermer={() => setOuverte(null)} />}
      {ajout && <Ajouter onChange={lire} onFermer={() => setAjout(false)} />}
    </Screen>
  );
}
