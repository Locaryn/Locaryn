import {
  ChoixReglage,
  GroupeReglages,
  LigneReglage,
  LoProgress,
  type OptionChoix,
  echecVisible,
} from "@locaryn/ui-core";
import { useState } from "react";
import { api } from "../lib/api";
import { contributions, extensions } from "../lib/extensions";
import { useLecture } from "../lib/lecture";
import { useMagasin } from "../lib/magasin";
import type { MediaResult } from "../lib/types";
import { Page } from "./Page";
import { PluginWidget } from "./PluginWidget";

const VOIX = "voix";

const DEBITS: OptionChoix<number>[] = [
  { value: 0.8, label: "Lent" },
  { value: 1, label: "Normal" },
  { value: 1.2, label: "Rapide" },
];

/** Créer : la voix, et ce que chaque extension active apporte. */
export function Studio() {
  const apports = contributions(useMagasin(extensions), "studio.tabs");
  const [choisi, setChoisi] = useState<string | null>(null);
  const onglets: OptionChoix<string>[] = [
    ...apports.map((c) => ({ value: c.id, label: c.label ?? c.id })),
    { value: VOIX, label: "Voix" },
  ];
  const onglet = onglets.some((o) => o.value === choisi) ? choisi : onglets[0].value;
  const apport = apports.find((c) => c.id === onglet);
  return (
    <Page titre="Studio" aide="Ce que vous créez ici est fabriqué par l'ordinateur.">
      {onglets.length > 1 && (
        <ChoixReglage label="Outil" valeur={onglet} options={onglets} onChange={setChoisi} />
      )}
      {apport ? <PluginWidget contribution={apport} /> : <Voix />}
    </Page>
  );
}

function Voix() {
  const { donnees: modeles, erreur } = useLecture(() => api.listMediaModels("audio"));
  const [choisi, setChoisi] = useState("");
  const [texte, setTexte] = useState("");
  const [debit, setDebit] = useState(1);
  const [occupe, setOccupe] = useState(false);
  const [son, setSon] = useState<MediaResult | null>(null);
  const modele = choisi || modeles?.[0]?.name;

  async function generer() {
    if (!modele) return;
    setOccupe(true);
    setSon(null);
    setSon(
      await api
        .generateAudio({ model: modele, text: texte.trim(), speed: debit })
        .catch(echecVisible("Création de la voix")),
    );
    setOccupe(false);
  }
  if (erreur) return <p className="lo-erreur">{erreur}</p>;
  if (modeles?.length === 0) {
    return <p className="lo-vide">Aucun modèle de voix sur l'ordinateur.</p>;
  }
  return (
    <GroupeReglages>
      <LigneReglage nom="Voix" pour="voix-modele">
        <select
          id="voix-modele"
          className="locaryn-select"
          value={modele}
          onChange={(e) => setChoisi(e.target.value)}
        >
          {modeles?.map((m) => (
            <option key={m.name} value={m.name}>
              {m.name}
            </option>
          ))}
        </select>
      </LigneReglage>
      <LigneReglage nom="Débit">
        <ChoixReglage label="Débit" valeur={debit} options={DEBITS} onChange={setDebit} />
      </LigneReglage>
      <LigneReglage nom="Texte à dire" pour="voix-texte" large>
        <textarea
          id="voix-texte"
          className="locaryn-input"
          rows={5}
          value={texte}
          onChange={(e) => setTexte(e.target.value)}
        />
      </LigneReglage>
      <div className="lo-fin">
        <button
          type="button"
          className="locaryn-btn-primary"
          disabled={occupe || !texte.trim() || !modele}
          onClick={() => void generer()}
        >
          Créer la voix
        </button>
      </div>
      {occupe && <LoProgress value={null} label="Création de la voix" />}
      {son && (
        <audio className="web-son" controls src={`data:${son.mime};base64,${son.data_base64}`}>
          <track kind="captions" />
        </audio>
      )}
    </GroupeReglages>
  );
}
