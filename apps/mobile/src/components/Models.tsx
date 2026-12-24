import { ChoixReglage, Icon, LoProgress, echecJournalise, texteErreur } from "@locaryn/ui-core";
import { useCallback, useEffect, useMemo, useState } from "react";
import { type EnDescente, useTelechargement } from "../hooks/useTelechargement";
import { type MediaModel, api } from "../lib/core";
import { FormulaireSource } from "./FormulaireSource";
import { Echec, SqueletteListe } from "./Lignes";
import { Screen } from "./Screen";
import { Catalogue } from "./modeles/Catalogue";
import { Installes } from "./modeles/Installes";

type Onglet = "installes" | "catalogue";
const ONGLETS = [
  { value: "installes", label: "Installés" },
  { value: "catalogue", label: "Catalogue" },
] as const;

function Descente({ encours }: { encours: EnDescente }) {
  const { nom, avancement } = encours;
  const part = avancement?.percentage ?? null;
  return (
    <div className="lm-descente" role="status">
      <p>
        <span className="lo-une-ligne">{nom}</span>
        {part !== null && <span>{part} %</span>}
      </p>
      <LoProgress value={part === null ? null : part / 100} label={`Téléchargement de ${nom}`} />
      {avancement?.message && <p className="lm-texte">{avancement.message}</p>}
    </div>
  );
}

/** Les modèles du serveur : ceux qui y sont, et ceux qu'il peut télécharger. */
export function Models({ onBack }: { onBack: () => void }) {
  const [onglet, setOnglet] = useState<Onglet>("installes");
  const [presents, setPresents] = useState<{ textes: string[]; sons: MediaModel[] } | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [source, setSource] = useState(false);

  const lire = useCallback(async () => {
    try {
      const [textes, sons] = await Promise.all([
        api.listModels(),
        api.listMediaModels("audio").catch(echecJournalise("modèles audio illisibles")),
      ]);
      setPresents({ textes, sons: sons ?? [] });
      setErreur(null);
    } catch (e) {
      setErreur(texteErreur(e));
    }
  }, []);
  useEffect(() => {
    void lire();
  }, [lire]);
  const telechargement = useTelechargement(lire);
  const { encours, telecharger } = telechargement;
  const noms = useMemo(
    () => new Set([...(presents?.textes ?? []), ...(presents?.sons ?? []).map((m) => m.name)]),
    [presents],
  );

  return (
    <Screen
      title="Modèles"
      onBack={onBack}
      action={
        <button
          type="button"
          className="lo-icone"
          aria-label="Télécharger depuis une adresse"
          onClick={() => setSource(true)}
        >
          <Icon name="plus" size={22} />
        </button>
      }
    >
      <div className="lm-onglets">
        <ChoixReglage label="Liste" valeur={onglet} options={ONGLETS} onChange={setOnglet} />
      </div>
      {encours && <Descente encours={encours} />}
      {onglet === "catalogue" && <Catalogue installes={noms} telechargement={telechargement} />}
      {onglet === "installes" && erreur && <Echec texte={erreur} onReprendre={() => void lire()} />}
      {onglet === "installes" && !erreur && !presents && (
        <SqueletteListe quoi="Lecture des modèles" />
      )}
      {onglet === "installes" && presents && (
        <Installes conversation={presents.textes} audio={presents.sons} onRetire={lire} />
      )}
      {source && (
        <FormulaireSource
          titre="Télécharger un modèle"
          texte="Un nom de modèle, un dépôt Hugging Face, ou le lien direct d'un fichier GGUF."
          nom="Nom ou adresse"
          exemple="qwen2.5:7b"
          action="Télécharger"
          onValider={(s) => void telecharger(s, s.split("/").pop() || s)}
          onFermer={() => setSource(false)}
        />
      )}
    </Screen>
  );
}
