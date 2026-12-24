import { ChoixReglage, LigneReglage, LoProgress, LoSpinner, texteErreur } from "@locaryn/ui-core";
import { useEffect, useId, useState } from "react";
import { type MediaModel, type MediaResult, api } from "../../lib/core";
import { notifyMediaComplete } from "../../lib/notifications";
import { adresseMedia } from "../../lib/presse-papiers";
import { Champ } from "../Champ";
import { Echec } from "../Lignes";

const VITESSES = [
  { value: 0.8, label: "Lente" },
  { value: 1, label: "Normale" },
  { value: 1.2, label: "Rapide" },
];

/** Faire lire un texte par une voix de synthèse du serveur. */
export function Voix() {
  const [modeles, setModeles] = useState<MediaModel[] | null>(null);
  const [modele, setModele] = useState("");
  const [texte, setTexte] = useState("");
  const [vitesse, setVitesse] = useState(1);
  const [occupe, setOccupe] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [resultat, setResultat] = useState<MediaResult | null>(null);
  const idModele = useId();

  useEffect(() => {
    api
      .listMediaModels("audio")
      .then((l) => {
        setModeles(l);
        setModele((l.find((m) => m.ready) ?? l[0])?.name ?? "");
      })
      .catch((e) => setErreur(texteErreur(e)));
  }, []);

  async function creer() {
    setOccupe(true);
    setErreur(null);
    setResultat(null);
    try {
      const cree = await api.generateAudio({ model: modele, text: texte.trim(), speed: vitesse });
      setResultat(cree);
      notifyMediaComplete("audio", cree.name);
    } catch (e) {
      setErreur(texteErreur(e));
    } finally {
      setOccupe(false);
    }
  }

  if (modeles?.length === 0) {
    return <p className="lo-vide">Aucune voix sur le serveur. Le catalogue en propose.</p>;
  }
  return (
    <div className="lm-champs">
      <Champ
        nom="Texte à lire"
        placeholder="Bonjour, ceci est un essai."
        lignes={5}
        value={texte}
        onChange={setTexte}
      />
      <LigneReglage nom="Voix" pour={idModele}>
        <select
          id={idModele}
          className="locaryn-select"
          value={modele}
          disabled={occupe || modeles === null}
          onChange={(e) => setModele(e.target.value)}
        >
          {modeles?.map((m) => (
            <option key={m.name} value={m.name} disabled={!m.ready}>
              {m.ready ? m.name : `${m.name} (fichiers manquants)`}
            </option>
          ))}
        </select>
      </LigneReglage>
      <LigneReglage nom="Vitesse">
        <ChoixReglage
          label="Vitesse"
          valeur={vitesse}
          options={VITESSES}
          onChange={setVitesse}
          disabled={occupe}
        />
      </LigneReglage>
      <button
        type="button"
        className="locaryn-btn-primary"
        disabled={occupe || !texte.trim() || !modele}
        onClick={() => void creer()}
      >
        {occupe && <LoSpinner size="sm" />}
        Créer la voix
      </button>
      {occupe && <LoProgress value={null} label="Synthèse en cours" />}
      {erreur && <Echec texte={erreur} />}
      {resultat && (
        <audio className="lm-audio" controls src={adresseMedia(resultat)}>
          <track kind="captions" />
        </audio>
      )}
    </div>
  );
}
