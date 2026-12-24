import { useCallback, useEffect, useMemo, useState } from "react";
import { SpeedBadge, findMetric } from "../components/SpeedBadge";
import {
  BadgeEnLigne,
  CloudProviderScreen,
  type ModeleEnLigne,
  etiquettesDeCarte,
  useCloudProviders,
  useModelesEnLigne,
} from "../components/cloud/CloudProviderFolder";
import { PasserellesBloquees } from "../components/cloud/PasserellesBloquees";
import { ExtensionSlot } from "../components/extensions/ExtensionSlot";
import { LigneModele } from "../components/modeles/LigneModele";
import { useModeleEnMemoire } from "../components/modeles/useModeleEnMemoire";
import { ChampRecherche } from "../components/reglages/ChampRecherche";
import { type ActionMenu, MenuActions } from "../components/reglages/MenuActions";
import { EtatPoint, LigneReglage } from "../components/reglages/Reglage";
import {
  type CloudProvider,
  type InstalledExtension,
  type ModelMetric,
  type StoredWeight,
  core,
} from "../lib/core";
import { etiquetteDuModele } from "../lib/etiquettesMateriel";
import { claimantOf, loadExtensionMarketplaces } from "../lib/extensionMarketplace";
import { type NomDeModele, decrireModele } from "../lib/modelName";
import { classifyModel, nsfwReason } from "../lib/modelSafety";
import { VUE_RECHOISIE } from "../lib/vues";

import { confirmer, informer } from "../lib/dialog";
import { echecJournalise, echecVisible } from "../lib/messages";
type Props = {
  installedModels: string[];
  onSelectModelForChat: (modelTag: string) => Promise<void>;
  onDeleteModel?: (modelTag: string) => Promise<void> | void;
  onOpenMarketplace?: () => void;
  /** Extensions actives : chacune revendique ses propres poids par catalogue. */
  extensions?: InstalledExtension[];
};

/** Une taille lisible, pour un écran dont le sujet est la place occupée. */
function humanSize(bytes: number): string {
  if (bytes <= 0) return "";
  const gb = bytes / 1024 ** 3;
  if (gb >= 1) return `${gb.toFixed(gb >= 10 ? 0 : 1)} Go`;
  return `${Math.max(1, Math.round(bytes / 1024 ** 2))} Mo`;
}

/** Au-delà, les variantes d'un nom se résument en « +N ». */
const VARIANTES_MAX = 5;

/** Les étiquettes d'une carte : quantification, variantes du nom, format. */
function etiquettesDuNom(nom: NomDeModele): string[] {
  const visibles = nom.variantes.slice(0, VARIANTES_MAX);
  const reste = nom.variantes.length - visibles.length;
  // « MODEL » : un dossier sans extension de fichier — rien à dire du format.
  const format = nom.format === "MODEL" ? null : nom.format;
  return [nom.quantification, ...visibles, reste > 0 ? `+${reste}` : null, format].filter(
    (t): t is string => !!t,
  );
}

/**
 * Ce qu'affiche la carte d'un modèle qu'un moteur de la machine a téléchargé :
 * la même présentation que celle d'un fichier du dossier de modèles (genre et
 * moteur, nom lisible, étiquettes, taille), pas l'identifiant brut du moteur.
 */
function carteDuMoteur(m: ModeleEnLigne): { title: string; tags: string[]; taille: string | null } {
  const nom = decrireModele(m.model.name || m.model.id);
  const genre = m.model.kind && m.model.kind !== "chat" ? m.model.kind : "Conversation";
  const moteur = m.model.engine?.trim() || m.provider.label;
  return {
    title: nom.titre,
    tags: [genre, moteur, ...etiquettesDuNom(nom)],
    taille: m.model.size_bytes ? humanSize(m.model.size_bytes) : null,
  };
}

const RISQUES = [
  { value: "all", label: "Tous les contenus" },
  { value: "safe", label: "Tout public" },
  { value: "uncensored", label: "Sans limite" },
  { value: "nsfw", label: "NSFW" },
] as const;
type Risque = (typeof RISQUES)[number]["value"];

/** Un fournisseur distant : un dossier parmi les modèles, rien à télécharger. */
function LigneDossier({
  provider: p,
  onOuvrir,
}: { provider: CloudProvider; onOuvrir: () => void }) {
  const nombre = p.usable_count ?? p.model_count;
  const pret = !p.key_required || p.has_key;
  return (
    <LigneReglage
      nom={
        <button type="button" className="lo-nom-lien" data-no-translate onClick={onOuvrir}>
          {p.label}
        </button>
      }
      aide={
        p.active_model
          ? `Modèle actif : ${p.active_model}`
          : pret
            ? "Ouvrez pour choisir un modèle."
            : "Collez votre clé pour utiliser vos modèles payants ici."
      }
    >
      {/* Ce que l'extension du fournisseur veut montrer sur sa ligne. */}
      <ExtensionSlot
        name="models.folder.tile"
        context={{ providerId: p.id }}
        filter={(c) => c.extensionId === p.extension_id || c.value === p.id}
        style={{ display: "flex" }}
      />
      <EtatPoint ton={p.active_model ? "actif" : pret ? "repos" : "alerte"}>
        <span>{pret ? "En ligne" : "Sans clé"}</span>
        {nombre > 0 && <span>{`${nombre} modèles`}</span>}
      </EtatPoint>
      <button type="button" className="locaryn-btn-ghost" onClick={onOuvrir}>
        Ouvrir
      </button>
    </LigneReglage>
  );
}

function checkIsModelDebrided(entry: StoredEntry, debridedList: string[]): boolean {
  if (!debridedList || debridedList.length === 0) return false;
  const tagLow = entry.tag.toLowerCase().trim();
  const titleLow = entry.title.toLowerCase().trim();
  const pathLow = (entry.path || "").toLowerCase().trim();
  const fileLow = (entry.path || entry.tag).split(/[/\\]/).pop()?.toLowerCase().trim() ?? "";

  return debridedList.some((raw) => {
    const d = raw.toLowerCase().trim();
    if (!d) return false;
    const dFile = d.split(/[/\\]/).pop()?.toLowerCase().trim() ?? d;
    return (
      tagLow === d ||
      tagLow.includes(d) ||
      d.includes(tagLow) ||
      titleLow === d ||
      titleLow.includes(d) ||
      d.includes(titleLow) ||
      pathLow === d ||
      pathLow.includes(d) ||
      d.includes(pathLow) ||
      (fileLow.length > 0 &&
        dFile.length > 0 &&
        (fileLow === dFile || fileLow.includes(dFile) || dFile.includes(fileLow)))
    );
  });
}

/** D'où vient un modèle stocké, et ce qu'on peut en faire.
 *
 *  `chat` : le moteur de conversation le charge. `extension` : une extension
 *  s'en sert — l'hôte ne sait pas à quoi. `incompatible` : un dépôt que rien
 *  n'exécute ici, gardé visible pour pouvoir libérer la place. */
type EntryKind = "chat" | "extension" | "incompatible";

type StoredEntry = {
  /** L'identifiant que les commandes de suppression et d'ouverture attendent. */
  tag: string;
  kind: EntryKind;
  title: string;
  /** Ligne d'en-tête : qui charge ce modèle. */
  brand: string;
  /** Le nom sous lequel ce modèle se filtre. Une puce par valeur présente :
   *  la liste se remplit d'elle-même quand une extension arrive, sans que le
   *  socle ait à connaître les catégories qui existent. */
  group: string;
  tags: string[];
  taille: string | null;
  path: string;
  hint?: string;
};

export function InstalledModelsView({
  installedModels,
  onSelectModelForChat,
  onDeleteModel,
  onOpenMarketplace,
  extensions = [],
}: Props) {
  const [query, setQuery] = useState("");
  const [riskFilter, setRiskFilter] = useState<Risque>("all");
  const memoire = useModeleEnMemoire();
  /* Les catalogues distants apportés par les morphs : un dossier chacun, à la
     place d'une carte de modèle. Ouvert, il remplace cet écran — c'est bien
     une page, pas un panneau qui se glisse à côté. */
  const { providers: cloudProviders, reload: reloadCloudProviders } = useCloudProviders();
  const [relecture, setRelecture] = useState(0);
  const enLigne = useModelesEnLigne(cloudProviders, true, relecture);
  // Ceux qu'un moteur de la machine a déjà téléchargés : ils occupent le
  // disque comme les autres, et se suppriment d'ici.
  const telecharges = enLigne.filter((m) => m.model.installed === true);
  const [occupe, setOccupe] = useState<string | null>(null);

  async function utiliserEnLigne(m: ModeleEnLigne) {
    setOccupe(m.model.id);
    try {
      await core.cloudProviderSelect(m.provider.id, m.model.id);
      reloadCloudProviders();
    } catch (e) {
      void informer(String(e).replace(/^Error:\s*/, ""), "Sélection impossible");
    } finally {
      setOccupe(null);
    }
  }

  async function supprimerEnLigne(m: ModeleEnLigne) {
    const oui = await confirmer(
      `${m.model.name} sera retiré du disque. Vous pourrez le télécharger à nouveau.`,
      "Supprimer ce modèle ?",
    );
    if (!oui) return;
    setOccupe(m.model.id);
    try {
      await core.cloudProviderDeleteModel(m.provider.id, m.model.id);
      setRelecture((n) => n + 1);
    } catch (e) {
      void informer(String(e).replace(/^Error:\s*/, ""), "Suppression impossible");
    } finally {
      setOccupe(null);
    }
  }
  const [openFolder, setOpenFolder] = useState<string | null>(null);
  // Recliquer « Modèles » dans la barre latérale referme le dossier ouvert.
  useEffect(() => {
    const surRechoix = (e: Event) => {
      if ((e as CustomEvent<string>).detail === "installed") setOpenFolder(null);
    };
    window.addEventListener(VUE_RECHOISIE, surRechoix);
    return () => window.removeEventListener(VUE_RECHOISIE, surRechoix);
  }, []);
  const [groupFilter, setGroupFilter] = useState<string | null>(null);
  const [activatingModel, setActivatingModel] = useState<string | null>(null);
  const [modelsDir, setModelsDir] = useState("");
  const [metrics, setMetrics] = useState<ModelMetric[]>([]);
  const [incompatibleModels, setIncompatibleModels] = useState<string[]>([]);
  // Les poids que la conversation ne charge pas. Ils étaient simplement
  // absents de cet écran : installés, occupant des gigaoctets, invisibles.
  const [otherWeights, setOtherWeights] = useState<StoredWeight[]>([]);
  const [tailles, setTailles] = useState<Record<string, number>>({});
  const [weightOwners, setWeightOwners] = useState<Record<string, string>>({});
  // The backend already groups shards, but deliberately keeps separate
  // quantisations/variants. Do not collapse by directory here or Q4 and Q8
  // from the same HuggingFace repository would appear as one model again.
  const dedupedModels = useMemo(
    () => Array.from(new Set(installedModels)).sort((a, b) => a.localeCompare(b)),
    [installedModels],
  );

  const [noticeMessage, setNoticeMessage] = useState<string | null>(null);
  const [debridedModels, setDebridedModels] = useState<string[]>([]);

  /** Ce qui occupe le disque, relu après une suppression : elle peut échouer,
   *  et retirer la ligne d'avance faisait croire la place rendue. */
  const relireLeDisque = useCallback(() => {
    void core
      .listIncompatibleModels()
      .then(setIncompatibleModels)
      .catch((e) => console.warn("[modèles] dépôts non exécutables illisibles :", e));
    void core
      .listNonChatModels()
      .then(setOtherWeights)
      .catch((e) => console.warn("[modèles] poids des extensions illisibles :", e));
    void core
      .modelSizes()
      .then(setTailles)
      .catch((e) => console.warn("[modèles] tailles illisibles :", e));
  }, []);

  useEffect(() => {
    relireLeDisque();
    core
      .appInfo()
      .then((info) => setModelsDir(info.models_dir || `${info.data_dir}/models`))
      .catch(echecJournalise("InstalledModelsView : appInfo"));
    void core
      .listModelMetrics()
      .then(setMetrics)
      .catch((e) => console.warn("[modèles] vitesses illisibles :", e));
    void core
      .listDebridedModels()
      .then(setDebridedModels)
      .catch((e) => console.warn("[modèles] débridages illisibles :", e));
  }, [relireLeDisque]);

  // Qui revendique quoi. Le socle ignore à quoi sert un poids ; seule
  // l'extension qui le gère sait le reconnaître, par son catalogue.
  useEffect(() => {
    let cancelled = false;
    if (otherWeights.length === 0) {
      setWeightOwners({});
      return;
    }
    loadExtensionMarketplaces(extensions, core.refreshExtensionAsset)
      .then((catalogue) => {
        if (cancelled) return;
        const names = new Map(
          extensions.map((ext) => [ext.id, ext.display_name || ext.name] as const),
        );
        const owners: Record<string, string> = {};
        for (const weight of otherWeights) {
          const owner = claimantOf(weight.name, catalogue.claims);
          if (owner) owners[weight.name] = names.get(owner) ?? owner;
        }
        setWeightOwners(owners);
      })
      .catch(echecJournalise("InstalledModelsView : catalogues des extensions"));
    return () => {
      cancelled = true;
    };
  }, [extensions, otherWeights]);

  // Une seule liste. Séparer « modèles de conversation » et « poids
  // d'extension » en deux blocs demandait de chercher deux fois pour une
  // question qui n'en fait qu'une : qu'est-ce qui est installé, et où.
  const entries = useMemo<StoredEntry[]>(() => {
    const chat: StoredEntry[] = dedupedModels.map((rawTag) => {
      const cleanName = rawTag.replace(/^http.*[/\\]/, "").replace(/:latest$/, "");
      const nom = decrireModele(rawTag);
      return {
        tag: rawTag,
        kind: "chat",
        title: nom.titre,
        brand: "llama.cpp",
        group: "Conversation",
        tags: etiquettesDuNom(nom),
        taille: tailles[rawTag] ? humanSize(tailles[rawTag]) : null,
        path: `${modelsDir}\\${cleanName}`,
      };
    });

    const owned: StoredEntry[] = otherWeights.map((weight) => {
      const nom = decrireModele(weight.name);
      const owner = weightOwners[weight.name];
      return {
        tag: weight.name,
        kind: "extension",
        title: nom.titre,
        brand: owner ?? "Sans usage connu",
        group: owner ?? "Non revendiqué",
        tags: etiquettesDuNom(nom),
        taille: humanSize(weight.size_bytes),
        path: `${modelsDir}\\${weight.name}`,
        hint: owner
          ? undefined
          : "Aucune extension ne s'en sert : il occupe de la place pour rien.",
      };
    });

    const broken: StoredEntry[] = incompatibleModels.map((name) => ({
      tag: name,
      kind: "incompatible",
      title: decrireModele(name).titre,
      brand: "Transformers",
      group: "Non exécutable",
      tags: ["SAFETENSORS"],
      taille: null,
      path: `${modelsDir}\\${name}`,
      hint: "Le moteur local ne sait pas le charger. Supprimez-le pour rendre la place.",
    }));

    return [...chat, ...owned, ...broken].sort((a, b) =>
      a.title.localeCompare(b.title, "fr", { sensitivity: "base" }),
    );
  }, [dedupedModels, otherWeights, weightOwners, incompatibleModels, modelsDir, tailles]);

  // Ce que la ligne de chiffres annonce. La taille ne couvre que les poids
  // dont on connaît le compte d'octets : mieux vaut ne rien dire qu'annoncer
  // un total qui oublie la moitié du dossier.
  const diskTotal = useMemo(() => {
    const autres = otherWeights.reduce((sum, w) => sum + (w.size_bytes || 0), 0);
    // Les modèles de conversation aussi : ce sont eux qui pèsent le plus, et
    // le total les oubliait (deux modèles de 27B annoncés à 500 Mo).
    const chat = dedupedModels.reduce((sum, tag) => sum + (tailles[tag] ?? 0), 0);
    return humanSize(autres + chat);
  }, [otherWeights, dedupedModels, tailles]);

  const unclaimed = useMemo(
    () => entries.filter((e) => e.group === "Non revendiqué").length,
    [entries],
  );

  // Une puce par famille réellement présente, dans l'ordre où elles arrivent.
  const groups = useMemo(() => {
    const seen: string[] = [];
    for (const entry of entries) {
      if (!seen.includes(entry.group)) seen.push(entry.group);
    }
    return seen;
  }, [entries]);

  // Une famille qui disparaît — dernière extension retirée — ne doit pas
  // laisser un filtre actif sur du vide.
  useEffect(() => {
    if (groupFilter && !groups.includes(groupFilter)) setGroupFilter(null);
  }, [groups, groupFilter]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return entries.filter((entry) => {
      if (groupFilter && entry.group !== groupFilter) return false;
      if (riskFilter !== "all" && classifyModel(entry.tag).risk !== riskFilter) return false;
      if (!q) return true;
      return (
        entry.title.toLowerCase().includes(q) ||
        entry.tag.toLowerCase().includes(q) ||
        entry.brand.toLowerCase().includes(q)
      );
    });
  }, [entries, query, riskFilter, groupFilter]);

  async function handleUseForChat(model: string) {
    setActivatingModel(model);
    await onSelectModelForChat(model);
    setActivatingModel(null);
  }

  async function handleOpenFolder(filePath?: string) {
    try {
      await core.openModelsFolder(filePath);
    } catch (error) {
      echecVisible("Ouvrir le dossier")(error);
    }
  }

  async function handleToggleDebridage(entry: StoredEntry, active: boolean) {
    try {
      const updated = await core.toggleModelDebridage(entry.tag, active);
      setDebridedModels(updated);
      if (active) {
        setNoticeMessage(
          `Débridage activé pour « ${entry.title} » : il répondra sans restriction.`,
        );
      } else {
        setNoticeMessage(`Débridage retiré pour « ${entry.title} ».`);
      }
      setTimeout(() => setNoticeMessage(null), 4500);
    } catch (error) {
      echecVisible("Débridage")(error);
    }
  }

  async function handleDelete(entry: StoredEntry) {
    if (!onDeleteModel) return;
    const detail =
      entry.kind === "incompatible"
        ? "Ce dépôt Transformers complet sera supprimé définitivement, y compris tous ses shards Safetensors."
        : entry.kind === "extension"
          ? "Ces poids seront supprimés définitivement. L'extension qui les utilise ne les retrouvera pas."
          : "Tous les shards de cette variante seront supprimés définitivement.";
    if (!(await confirmer(`Supprimer « ${entry.tag} » ?\n\n${detail}`))) return;
    await onDeleteModel(entry.tag);
    relireLeDisque();
  }

  const openedProvider = cloudProviders.find((p) => p.id === openFolder) ?? null;
  if (openedProvider) {
    return (
      <div className="locaryn-view-container">
        <CloudProviderScreen
          provider={openedProvider}
          extensions={extensions}
          onBack={() => setOpenFolder(null)}
          onChanged={reloadCloudProviders}
        />
      </div>
    );
  }

  const etiquettes = (entry: StoredEntry) =>
    etiquettesDeCarte(enLigne, cloudProviders, {
      textes: [entry.tag, entry.title, entry.path],
      format: decrireModele(entry.path || entry.tag).format,
    });

  function menuDe(entry: StoredEntry, debride: boolean): ActionMenu[] {
    const actions: ActionMenu[] = [
      debride
        ? {
            icon: "shield",
            label: "Retirer le débridage",
            onClick: () => void handleToggleDebridage(entry, false),
          }
        : {
            icon: "sparkle",
            label: "Débrider",
            onClick: () => void handleToggleDebridage(entry, true),
          },
      {
        icon: "folder-open",
        label: "Ouvrir l'emplacement",
        onClick: () => void handleOpenFolder(entry.path),
      },
    ];
    if (onDeleteModel) {
      actions.push({
        icon: "trash",
        label: "Supprimer",
        danger: true,
        onClick: () => void handleDelete(entry),
      });
    }
    return actions;
  }

  function actionDe(entry: StoredEntry) {
    if (entry.kind === "chat" && memoire.estCharge(entry.tag)) {
      return {
        label: "Libérer",
        disabled: memoire.liberation,
        onClick: () => void memoire.liberer(),
      };
    }
    if (entry.kind === "chat") {
      return {
        label: activatingModel === entry.tag ? "Sélection…" : "Utiliser",
        disabled: activatingModel === entry.tag,
        onClick: () => void handleUseForChat(entry.tag),
      };
    }
    if (entry.kind === "incompatible" && onOpenMarketplace) {
      return { label: "Chercher un GGUF", onClick: onOpenMarketplace };
    }
    return undefined;
  }

  function ligneStockee(entry: StoredEntry) {
    const classement = classifyModel(entry.tag);
    const debride = checkIsModelDebrided(entry, debridedModels);
    const charge = entry.kind === "chat" && memoire.estCharge(entry.tag);
    return (
      <LigneModele
        key={`${entry.kind}:${entry.tag}`}
        nom={entry.title}
        titre={entry.tag}
        note={entry.hint}
        etat={entry.kind === "incompatible" ? "inutilisable" : charge ? "memoire" : "pret"}
        taille={entry.taille}
        action={actionDe(entry)}
        menu={menuDe(entry, debride)}
        faits={
          <>
            {[entry.brand, ...entry.tags].map((fait) => (
              <span key={fait}>{fait}</span>
            ))}
            {entry.kind === "chat" && (
              <SpeedBadge metric={findMetric(metrics, entry.tag, "chat")} />
            )}
            {etiquettes(entry).map((e) => (
              <BadgeEnLigne key={e.label} etiquette={e} />
            ))}
            {debride && <span title="Il répond sans filtre ni censure">Débridé</span>}
            {classement.risk !== "safe" && (
              <span title={nsfwReason(entry.tag) ?? classement.label}>{classement.label}</span>
            )}
          </>
        }
      />
    );
  }

  function ligneDuMoteur(m: ModeleEnLigne) {
    const carte = carteDuMoteur(m);
    const actif = m.provider.active_model === m.model.id;
    return (
      <LigneModele
        key={`direct:${m.provider.id}:${m.model.id}`}
        nom={carte.title}
        titre={m.model.id}
        etat={actif ? "actif" : "pret"}
        taille={carte.taille}
        action={{
          label: "Utiliser",
          disabled: actif || occupe === m.model.id,
          onClick: () => void utiliserEnLigne(m),
        }}
        menu={[
          {
            icon: "trash",
            label: "Supprimer",
            danger: true,
            disabled: occupe === m.model.id,
            onClick: () => void supprimerEnLigne(m),
          },
        ]}
        faits={
          <>
            {carte.tags.map((fait) => (
              <span key={fait}>{fait}</span>
            ))}
            <BadgeEnLigne etiquette={etiquetteDuModele(m)} />
          </>
        }
      />
    );
  }

  const dossiers = cloudProviders.filter((p) => !p.inline_models);
  const resume = [
    `${entries.length} modèle${entries.length > 1 ? "s" : ""}`,
    diskTotal ? `${diskTotal} sur le disque` : "",
    unclaimed > 0 ? `${unclaimed} sans usage connu` : "",
  ].filter(Boolean);

  return (
    <div className="locaryn-view-container">
      <div className="lo-page">
        <header className="lo-page-tete">
          <div className="lo-regle-texte">
            <h2>Modèles</h2>
            <p className="lo-regle-aide">{resume.join(" · ")}</p>
          </div>
          {onOpenMarketplace && (
            <button type="button" className="locaryn-btn-primary" onClick={onOpenMarketplace}>
              Ajouter un modèle
            </button>
          )}
          <MenuActions
            label="Autres actions"
            actions={[
              {
                icon: "folder-open",
                label: "Ouvrir le dossier",
                onClick: () => void handleOpenFolder(modelsDir),
              },
            ]}
          />
        </header>

        {(entries.length > 5 || query || groupFilter || riskFilter !== "all") && (
          <div className="lo-barre">
            <ChampRecherche valeur={query} libelle="Chercher un modèle" onChange={setQuery} />
            {groups.length > 1 && (
              <select
                className="locaryn-select"
                aria-label="Usage"
                value={groupFilter ?? ""}
                onChange={(e) => setGroupFilter(e.target.value || null)}
              >
                <option value="">Tous les usages</option>
                {groups.map((g) => (
                  <option key={g} value={g}>
                    {`${g} (${entries.filter((entry) => entry.group === g).length})`}
                  </option>
                ))}
              </select>
            )}
            <select
              className="locaryn-select"
              aria-label="Contenus"
              value={riskFilter}
              onChange={(e) =>
                setRiskFilter(RISQUES.find((r) => r.value === e.target.value)?.value ?? "all")
              }
            >
              {RISQUES.map((r) => (
                <option key={r.value} value={r.value}>
                  {r.label}
                </option>
              ))}
            </select>
          </div>
        )}

        {noticeMessage && (
          <p className="lo-note" role="status">
            {noticeMessage}
          </p>
        )}
        <PasserellesBloquees providers={cloudProviders} />

        {/* Les dossiers d'abord : ce qui n'a rien à télécharger se trouve avant
            ce qui occupe le disque. */}
        {dossiers.map((p) => (
          <LigneDossier key={p.id} provider={p} onOuvrir={() => setOpenFolder(p.id)} />
        ))}
        {telecharges.map(ligneDuMoteur)}
        {filtered.map(ligneStockee)}
        {filtered.length === 0 && (
          <p className="lo-vide">
            {entries.length === 0
              ? "Aucun modèle sur cet ordinateur."
              : "Aucun modèle ne correspond à votre recherche."}
          </p>
        )}
      </div>
    </div>
  );
}
