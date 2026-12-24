import {
  GroupeReglages,
  LigneBascule,
  LigneLien,
  LigneReglage,
  echecJournalise,
  echecVisible,
  texteErreur,
} from "@locaryn/ui-core";
import { useCallback, useEffect, useId, useState } from "react";
import { type SettingsField, type SettingsSection, api } from "../../lib/core";
import { Echec, SqueletteListe } from "../Lignes";

/** Une section, et l'extension qui l'apporte. */
type Apportee = { section: SettingsSection; extension: string };

/** Les anciens mots du manifeste restent acceptés. */
const ANCIENS: Record<string, string> = { toggle: "boolean", choice: "select", text: "string" };

type ChampProps = {
  champ: SettingsField;
  valeur: string;
  modeles: string[];
  /** Montrer la frappe ; `ecrire` l'enregistre sur le serveur. */
  montrer: (v: string) => void;
  ecrire: (v: string) => void;
};

/** Un réglage décrit par un manifeste, dessiné selon son genre. */
function ChampExtension({ champ, valeur, modeles, montrer, ecrire }: ChampProps) {
  const id = useId();
  const genre = ANCIENS[champ.kind] ?? champ.kind;
  const nom = champ.label || champ.key;
  const aide = champ.hint ?? undefined;

  if (genre === "boolean") {
    return (
      <LigneBascule
        nom={nom}
        aide={aide}
        actif={valeur === "true"}
        onChange={(v) => ecrire(String(v))}
      />
    );
  }
  if (genre === "select" || genre === "model") {
    const choix = genre === "model" ? modeles : (champ.options ?? []);
    return (
      <LigneReglage nom={nom} aide={aide} pour={id}>
        <select
          id={id}
          className="locaryn-select"
          value={valeur}
          onChange={(e) => ecrire(e.target.value)}
        >
          <option value="">Aucun</option>
          {choix.map((o) => (
            <option key={o} value={o}>
              {o}
            </option>
          ))}
        </select>
      </LigneReglage>
    );
  }
  const commun = {
    id,
    className: "locaryn-input",
    value: valeur,
    onChange: (e: { target: { value: string } }) => montrer(e.target.value),
    onBlur: (e: { target: { value: string } }) => ecrire(e.target.value),
  };
  return (
    <LigneReglage nom={nom} aide={aide} pour={id} large>
      {genre === "prompt" ? (
        <textarea rows={4} {...commun} />
      ) : (
        <input type={genre === "number" ? "number" : "text"} {...commun} />
      )}
    </LigneReglage>
  );
}

async function lireApports() {
  const extensions = await api.listExtensions();
  const sections: Apportee[] = extensions.flatMap((e) =>
    (e.ui?.settings_sections ?? []).map((section) => ({ section, extension: e.name })),
  );
  if (sections.length === 0) return { sections, valeurs: {}, modeles: [] };
  const [valeurs, modeles] = await Promise.all([
    api.extensionConfig(),
    api.listModels().catch(echecJournalise("modèles illisibles")),
  ]);
  return { sections, valeurs, modeles: modeles ?? [] };
}
type Apports = Awaited<ReturnType<typeof lireApports>>;

/**
 * Les réglages que les extensions ajoutent. Le manifeste décrit les champs,
 * l'application les dessine ; les valeurs vivent sur le serveur, sans copie
 * ici, pour que deux appareils ne divergent jamais.
 */
export function ReglagesExtensions({ onExtensions }: { onExtensions: () => void }) {
  const [apports, setApports] = useState<Apports | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);

  const lire = useCallback(async () => {
    setErreur(null);
    await lireApports()
      .then(setApports)
      .catch((e) => setErreur(texteErreur(e)));
  }, []);
  useEffect(() => {
    void lire();
  }, [lire]);

  const montrer = (cle: string, v: string) =>
    setApports((a) => a && { ...a, valeurs: { ...a.valeurs, [cle]: v } });
  const ecrire = (extension: string, champ: string, v: string) => {
    montrer(`${extension}.${champ}`, v);
    api.setExtensionConfig(extension, champ, v).catch(echecVisible("Réglage non enregistré"));
  };

  return (
    <>
      <LigneLien
        nom="Extensions installées"
        aide="En ajouter, les activer, voir leurs permissions"
        onClick={onExtensions}
      />
      {erreur && <Echec texte={erreur} onReprendre={() => void lire()} />}
      {!erreur && !apports && <SqueletteListe quoi="Lecture des réglages" />}
      {apports?.sections.length === 0 && (
        <p className="lo-vide">Aucune extension active n'a de réglage.</p>
      )}
      {apports?.sections.map(({ section, extension }) => (
        <GroupeReglages
          key={`${extension}.${section.id}`}
          titre={section.title}
          aide={section.description}
        >
          {section.fields.map((f) => (
            <ChampExtension
              key={f.key}
              champ={f}
              valeur={apports.valeurs[`${extension}.${f.key}`] ?? f.default ?? ""}
              modeles={apports.modeles}
              montrer={(v) => montrer(`${extension}.${f.key}`, v)}
              ecrire={(v) => ecrire(extension, f.key, v)}
            />
          ))}
        </GroupeReglages>
      ))}
    </>
  );
}
