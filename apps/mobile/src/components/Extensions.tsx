import { ChoixReglage, Icon, LigneLien, echecVisible, texteErreur } from "@locaryn/ui-core";
import { useCallback, useEffect, useState } from "react";
import { type PhoneExtension, api } from "../lib/core";
import { ECOSYSTEMES } from "../lib/ecosystemes";
import { FormulaireSource } from "./FormulaireSource";
import { Echec, Recherche, SqueletteListe } from "./Lignes";
import { Screen } from "./Screen";
import { CatalogueExtensions } from "./extensions/CatalogueExtensions";
import { FeuilleExtension } from "./extensions/FeuilleExtension";

type Onglet = "installees" | "catalogue";
const ONGLETS = [
  { value: "installees", label: "Installées" },
  { value: "catalogue", label: "Catalogue" },
] as const;

const GENRES = [
  { value: "all", label: "Toutes", convient: () => true },
  {
    value: "extensions",
    label: "Extensions",
    convient: (e: PhoneExtension) => e.kind !== "core" && e.kind !== "plugin",
  },
  {
    value: "plugins",
    label: "Plugins compatibles",
    convient: (e: PhoneExtension) => e.kind === "plugin" || e.ecosystem !== "locaryn",
  },
  { value: "cores", label: "Noyaux", convient: (e: PhoneExtension) => e.kind === "core" },
];
const ORIGINES = [{ value: "all", label: "Toutes les origines" }, ...ECOSYSTEMES];

/** Les extensions du serveur, et les gestes qui les changent. */
function useInstallees(onChanged: () => void) {
  const [liste, setListe] = useState<PhoneExtension[] | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  /** Ce qui change en ce moment : le nom d'une extension, ou une source. */
  const [occupe, setOccupe] = useState<string | null>(null);

  const lire = useCallback(async () => {
    try {
      setListe(await api.listExtensions());
      setErreur(null);
    } catch (e) {
      setErreur(texteErreur(e));
    }
  }, []);
  useEffect(() => {
    void lire();
  }, [lire]);

  const agir = async <T,>(quoi: string, action: string, geste: () => Promise<T>) => {
    setOccupe(quoi);
    try {
      const rendu = await geste();
      await lire();
      onChanged();
      return rendu;
    } catch (e) {
      return echecVisible(action)(e);
    } finally {
      setOccupe(null);
    }
  };
  return { liste, erreur, occupe, lire, agir };
}

function Installees({
  liste,
  cherche,
  genre,
  onOuvrir,
}: {
  liste: PhoneExtension[];
  cherche: string;
  genre: string;
  onOuvrir: (nom: string) => void;
}) {
  const convient = GENRES.find((g) => g.value === genre)?.convient ?? (() => true);
  const mot = cherche.trim().toLowerCase();
  const montrees = liste.filter(
    (e) =>
      convient(e) &&
      `${e.name} ${e.display_name} ${e.description ?? ""}`.toLowerCase().includes(mot),
  );
  if (montrees.length === 0) {
    return (
      <p className="lo-vide">
        {liste.length === 0
          ? "Aucune extension. Le catalogue en propose."
          : "Aucune extension ne correspond."}
      </p>
    );
  }
  return montrees.map((e) => (
    <LigneLien
      key={e.name}
      nom={e.display_name || e.name}
      aide={e.description}
      valeur={e.enabled ? "Active" : "Éteinte"}
      onClick={() => onOuvrir(e.name)}
    />
  ));
}

type Props = { onBack: () => void; onChanged: () => void };

/** Les extensions : celles du serveur, et celles qu'il peut installer. */
export function Extensions({ onBack, onChanged }: Props) {
  const { liste, erreur, occupe, lire, agir } = useInstallees(onChanged);
  const [onglet, setOnglet] = useState<Onglet>("installees");
  const [cherche, setCherche] = useState("");
  const [genre, setGenre] = useState("all");
  const [origine, setOrigine] = useState("all");
  const [source, setSource] = useState(false);
  const [ouverte, setOuverte] = useState<string | null>(null);
  const extension = liste?.find((e) => e.name === ouverte);
  const installees = onglet === "installees";

  /** Tout juste installée, elle est éteinte : ses permissions se montrent, et
   *  l'activer se propose aussitôt. */
  const installer = async (quoi: string) => {
    const neuve = await agir(quoi, "Installation", () => api.installExtension(quoi));
    if (neuve && !neuve.enabled) setOuverte(neuve.name);
  };

  return (
    <Screen
      title="Extensions"
      onBack={onBack}
      action={
        <button
          type="button"
          className="lo-icone"
          aria-label="Installer depuis une adresse"
          onClick={() => setSource(true)}
        >
          <Icon name="plus" size={22} />
        </button>
      }
    >
      <div className="lm-onglets">
        <ChoixReglage label="Liste" valeur={onglet} options={ONGLETS} onChange={setOnglet} />
      </div>
      <div className="lm-filtres">
        <Recherche valeur={cherche} onChange={setCherche} invite="Chercher une extension" />
        <select
          className="locaryn-select"
          aria-label={installees ? "Genre" : "Origine"}
          value={installees ? genre : origine}
          onChange={(e) => (installees ? setGenre : setOrigine)(e.target.value)}
        >
          {(installees ? GENRES : ORIGINES).map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </div>
      {!installees && (
        <CatalogueExtensions
          cherche={cherche}
          origine={origine}
          occupe={occupe}
          onInstaller={installer}
        />
      )}
      {installees && erreur && <Echec texte={erreur} onReprendre={() => void lire()} />}
      {installees && !erreur && !liste && <SqueletteListe quoi="Lecture des extensions" />}
      {installees && liste && (
        <Installees liste={liste} cherche={cherche} genre={genre} onOuvrir={setOuverte} />
      )}
      {extension && (
        <FeuilleExtension
          extension={extension}
          occupe={occupe !== null}
          onAgir={async (geste) => {
            await agir(extension.name, "Changement", geste);
          }}
          onFermer={() => setOuverte(null)}
        />
      )}
      {source && (
        <FormulaireSource
          titre="Installer une extension"
          texte="Un dépôt GitHub, ou l'adresse d'un paquet d'extension."
          nom="Source"
          exemple="organisation/depot"
          action="Installer"
          onValider={(s) => void installer(s)}
          onFermer={() => setSource(false)}
        />
      )}
    </Screen>
  );
}
