import { Icon } from "@locaryn/ui-core";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { type CloudModel, type CloudProvider, core as coreApi } from "../lib/core";
import { etiquetteDuModele } from "../lib/etiquettesMateriel";
import { echecJournalise } from "../lib/messages";
import {
  type ModelFamily,
  SEED_CATALOG,
  classifyModel,
  fetchFullRegistry,
  isChatModel,
} from "../lib/modelRegistry";
import { ModalShell } from "./ModalShell";
import {
  BadgeEnLigne,
  formatContext,
  formatPrice,
  useCloudProviders,
  useModelesEnLigne,
} from "./cloud/CloudProviderFolder";
import { ChoixReglage, EtatPoint, LigneLien } from "./reglages/Reglage";

type Categorie = "all" | ModelOptionItem["category"];

const CATEGORIES: readonly { value: Categorie; label: string }[] = [
  { value: "all", label: "Tous" },
  { value: "text", label: "Texte" },
  { value: "code", label: "Code" },
  { value: "reasoning", label: "Raisonnement" },
  { value: "vision", label: "Vision" },
];

type Props = {
  isOpen: boolean;
  onClose: () => void;
  activeModel: string;
  installedModels?: string[];
  onSelectModel: (tag: string) => Promise<void> | void;
  onOpenMarketplace?: () => void;
};

export interface ModelOptionItem {
  tag: string;
  name: string;
  brand: string;
  isLocal: boolean;
  size: string;
  category: "text" | "code" | "reasoning" | "vision";
  categoryLabel: string;
}

export function QuickModelSelector({
  isOpen,
  onClose,
  activeModel,
  installedModels = [],
  onSelectModel,
  onOpenMarketplace,
}: Props) {
  const [query, setQuery] = useState("");
  const champ = useRef<HTMLInputElement>(null);
  const [activeTab, setActiveTab] = useState<Categorie>("all");
  const [registry, setRegistry] = useState<ModelFamily[]>(SEED_CATALOG);
  /* Les catalogues distants apportés par les morphs. Ils apparaissent comme un
     dossier au milieu des modèles installés : on clique, et on est dans la
     liste du fournisseur — sans quitter le sélecteur. */
  const { providers: cloudProviders } = useCloudProviders();
  const [openFolder, setOpenFolder] = useState<string | null>(null);
  const [cloudModels, setCloudModels] = useState<CloudModel[]>([]);
  const [cloudBusy, setCloudBusy] = useState(false);
  const [cloudError, setCloudError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    champ.current?.focus();
    fetchFullRegistry()
      .then((res) => setRegistry(res.families))
      .catch(echecJournalise("QuickModelSelector : fetchFullRegistry"));
  }, [isOpen]);

  /**
   * Ce que la machine a vraiment sur son disque, et rien d'autre.
   *
   * Le repli precedent affichait le modele du fournisseur actif quand la liste
   * installee etait vide, et lui posait l'etiquette LOCAL. Or ce nom peut
   * designer un fichier absent — un telechargement interrompu laisse le
   * fournisseur pointer sur des poids qui ne sont jamais arrives. Le selecteur
   * annoncait alors un modele installe et actif que la bibliotheque ne
   * connaissait pas, et l'envoi echouait sur « aucun modele local n'a repondu ».
   *
   * Mieux vaut une liste vide, qui dit la verite, qu'une entree inventee.
   */
  const dedupedModels = useMemo(
    () => Array.from(new Set(installedModels)).sort((a, b) => a.localeCompare(b)),
    [installedModels],
  );

  // Les dépendances suivent ce que le mémo lit réellement : `dedupedModels`.
  // Déclarer ses deux sources à la place le faisait recalculer sans raison, et
  // manquait le cas où la déduplication change sans qu'elles bougent.
  const options = useMemo<ModelOptionItem[]>(() => {
    const tagsToList = dedupedModels;

    return (
      tagsToList
        .map((tag) => {
          let match: { name: string; brand: string; size: string; family: ModelFamily } | null =
            null;

          for (const family of registry) {
            for (const variant of family.variants) {
              if (
                variant.tag === tag ||
                `${variant.tag}:latest` === tag ||
                variant.tag === `${tag}:latest`
              ) {
                match = {
                  name: `${family.name} (${variant.size})`,
                  brand: family.brand,
                  size: variant.size,
                  family,
                };
                break;
              }
            }
            if (match) break;
          }

          // Use the canonical classifier (centralised in modelRegistry)
          const { kind } = classifyModel(tag);

          let category: ModelOptionItem["category"] = "text";
          let categoryLabel = "Texte";

          if (kind === "code") {
            category = "code";
            categoryLabel = "Code";
          } else if (kind === "reasoning") {
            category = "reasoning";
            categoryLabel = "Raisonnement";
          } else if (kind === "vision") {
            category = "vision";
            categoryLabel = "Vision";
          }

          // La liste vient du moteur local : un modèle y est local, que le
          // fournisseur actif soit lui aussi local ou un catalogue distant.
          const isRemoteTag =
            tag.includes("openrouter") || tag.includes("openai") || tag.includes("cloud");
          const isLocal = !isRemoteTag;

          return {
            tag,
            name: match ? match.name : tag,
            brand: match ? match.brand : "Modèle Local",
            isLocal,
            size: match ? match.size : "",
            category,
            categoryLabel,
          };
        })
        // Only offer models suitable for chat (LLM / vision / code / reasoning) and strictly 100% local.
        // Specialized media models are owned by their extensions.
        .filter((o) => isChatModel(o.tag) && o.isLocal)
    );
  }, [dedupedModels, registry]);

  // Le dossier ouvert lit sa liste chez le fournisseur — une fois, et gardée
  // ensuite par l'hôte : rouvrir le dossier ne relance pas d'appel réseau.
  useEffect(() => {
    if (!openFolder) return;
    let active = true;
    setCloudBusy(true);
    setCloudError(null);
    // La liste du dossier d'avant proposait ses modèles sous ce fournisseur-ci.
    setCloudModels([]);
    coreApi
      .cloudProviderModels(openFolder)
      .then((list) => {
        if (active) setCloudModels(list);
      })
      .catch((e: unknown) => {
        if (active) setCloudError(e instanceof Error ? e.message : String(e));
      })
      .finally(() => {
        if (active) setCloudBusy(false);
      });
    return () => {
      active = false;
    };
  }, [openFolder]);

  // Refermer le sélecteur doit le rendre à son état d'entrée : rouvrir sur la
  // liste d'un fournisseur qu'on avait quitté serait déroutant.
  useEffect(() => {
    if (!isOpen) {
      setCloudError(null);
      setOpenFolder(null);
      setQuery("");
    }
  }, [isOpen]);

  const openedProvider = cloudProviders.find((p) => p.id === openFolder) ?? null;

  const enLigne = useModelesEnLigne(cloudProviders, isOpen);
  const enLigneFiltres = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return enLigne;
    return enLigne.filter(({ provider, model }) =>
      `${model.id} ${model.name} ${provider.label}`.toLowerCase().includes(q),
    );
  }, [enLigne, query]);

  /* L'hôte ne renvoie que les modèles que le compte sert (Locaryn/Locaryn#122).
     La conversation ne prend que ceux qui conversent : un modèle d'image,
     présent parce qu'une extension d'image est installée, n'y répondrait pas. */
  const modelesDuChat = useMemo(
    () => cloudModels.filter((m) => (m.kind ?? "chat") === "chat" && m.available !== false),
    [cloudModels],
  );
  const filteredCloud = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return modelesDuChat;
    return modelesDuChat.filter((m) =>
      `${m.id} ${m.name} ${m.description}`.toLowerCase().includes(q),
    );
  }, [modelesDuChat, query]);

  async function selectCloudModel(providerId: string, model: string) {
    setCloudError(null);
    try {
      // Surtout pas `onSelectModel` : ce chemin-là reconfigure le fournisseur
      // *local* avec le nom du modèle. Il écraserait le fournisseur distant
      // qu'on vient d'activer, et la conversation repartirait vers
      // llama-server avec un identifiant qu'il ne sait pas charger.
      await coreApi.cloudProviderSelect(providerId, model);
      window.dispatchEvent(
        new CustomEvent("locaryn:cloud-model-selected", {
          detail: { provider: providerId, model },
        }),
      );
      onClose();
    } catch (e) {
      setCloudError(e instanceof Error ? e.message : String(e));
    }
  }

  async function choisirInstalle(tag: string) {
    setCloudError(null);
    try {
      await onSelectModel(tag);
      onClose();
    } catch (e) {
      setCloudError(e instanceof Error ? e.message : String(e));
    }
  }

  function ouvrirCatalogue() {
    onClose();
    onOpenMarketplace?.();
  }

  const filtered = useMemo(() => {
    let result = options;

    if (activeTab !== "all") {
      result = result.filter((o) => o.category === activeTab);
    }

    const q = query.trim().toLowerCase();
    if (q) {
      result = result.filter(
        (o) =>
          o.tag.toLowerCase().includes(q) ||
          o.name.toLowerCase().includes(q) ||
          o.brand.toLowerCase().includes(q) ||
          o.categoryLabel.toLowerCase().includes(q),
      );
    }

    return result;
  }, [options, activeTab, query]);

  if (!isOpen) return null;

  return (
    <ModalShell
      label="Changer de modèle"
      onClose={onClose}
      className="locaryn-card locaryn-choix-modele"
    >
      <header className="locaryn-choix-modele-tete">
        {openedProvider && (
          <button
            type="button"
            className="lo-icone"
            onClick={() => setOpenFolder(null)}
            aria-label="Revenir aux modèles installés"
            title="Revenir aux modèles installés"
          >
            <Icon name="back" size={18} />
          </button>
        )}
        <h3 className="lo-groupe-titre">{openedProvider?.label ?? "Changer de modèle"}</h3>
        <button type="button" className="lo-icone" onClick={onClose} aria-label="Fermer">
          <Icon name="close" size={18} />
        </button>
      </header>
      <input
        ref={champ}
        className="locaryn-input"
        aria-label="Rechercher un modèle"
        placeholder={
          openedProvider
            ? `Rechercher parmi ${modelesDuChat.length} modèles ${openedProvider.label}…`
            : "Rechercher parmi vos modèles installés…"
        }
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      {!openedProvider && (
        <FiltreCategories options={options} valeur={activeTab} onChange={setActiveTab} />
      )}
      {cloudError && (
        <p className="locaryn-cloud-error" role="alert">
          {cloudError}
        </p>
      )}
      <div className="locaryn-choix-modele-liste">
        {openedProvider ? (
          <ListeDuFournisseur
            provider={openedProvider}
            modeles={filteredCloud}
            actif={activeModel}
            lecture={cloudBusy}
            onChoisir={(id) => void selectCloudModel(openedProvider.id, id)}
          />
        ) : (
          <>
            {enLigneFiltres.map(({ provider, model }) => (
              <LigneChoix
                key={`direct:${provider.id}:${model.id}`}
                nom={model.name}
                precision={model.id}
                faits={<BadgeEnLigne etiquette={etiquetteDuModele({ provider, model })} />}
                actif={provider.active_model === model.id}
                onClick={() => void selectCloudModel(provider.id, model.id)}
              />
            ))}
            {cloudProviders
              .filter((p) => !p.inline_models)
              .map((provider) => (
                <LigneLien
                  key={`cloud:${provider.id}`}
                  nom={provider.label}
                  aide={resumeDuFournisseur(provider)}
                  onClick={() => setOpenFolder(provider.id)}
                />
              ))}
            {filtered.map((item) => (
              <LigneChoix
                key={item.tag}
                nom={item.name}
                precision={item.name === item.tag ? null : item.tag}
                faits={<span>{item.categoryLabel}</span>}
                actif={activeModel === item.tag}
                onClick={() => void choisirInstalle(item.tag)}
              />
            ))}
            {filtered.length === 0 && (
              <AucunModele onCatalogue={onOpenMarketplace && ouvrirCatalogue} />
            )}
          </>
        )}
      </div>
    </ModalShell>
  );
}

/** Les catégories présentes sur le disque ; une seule ne se filtre pas. */
function FiltreCategories({
  options,
  valeur,
  onChange,
}: {
  options: ModelOptionItem[];
  valeur: Categorie;
  onChange: (valeur: Categorie) => void;
}) {
  const choix = CATEGORIES.map((c) => ({
    ...c,
    nombre: options.filter((o) => c.value === "all" || o.category === c.value).length,
  })).filter((c) => c.nombre > 0);
  if (choix.length < 3) return null;
  return (
    <ChoixReglage
      label="Type de modèle"
      valeur={valeur}
      options={choix.map((c) => ({ value: c.value, label: `${c.label} (${c.nombre})` }))}
      onChange={onChange}
    />
  );
}

function resumeDuFournisseur(provider: CloudProvider): string {
  if (provider.active_model) return provider.active_model;
  return typeof provider.usable_count === "number"
    ? `${provider.usable_count} modèles utilisables`
    : `${provider.model_count} modèles distants`;
}

/** Un modèle à choisir : son nom, ce qui le distingue, et l'actif marqué. */
function LigneChoix({
  nom,
  precision,
  faits,
  actif,
  onClick,
}: {
  nom: string;
  precision: string | null;
  faits: ReactNode;
  actif: boolean;
  onClick: () => void;
}) {
  return (
    <button type="button" className="lo-regle lo-lien" aria-current={actif} onClick={onClick}>
      <span className="lo-regle-texte" data-no-translate>
        <span className="lo-regle-nom" title={nom}>
          {nom}
        </span>
        {precision && (
          <span className="lo-regle-aide" title={precision}>
            {precision}
          </span>
        )}
      </span>
      <span className="lo-regle-aide lo-faits">{faits}</span>
      {actif && <EtatPoint ton="actif">Actif</EtatPoint>}
    </button>
  );
}

function ListeDuFournisseur({
  provider,
  modeles,
  actif,
  lecture,
  onChoisir,
}: {
  provider: CloudProvider;
  modeles: CloudModel[];
  actif: string;
  lecture: boolean;
  onChoisir: (id: string) => void;
}) {
  return (
    <>
      {provider.key_required && !provider.has_key && (
        <p className="locaryn-cloud-notice">
          Aucune clé enregistrée pour {provider.label}. Ouvrez son dossier dans « Mes modèles » pour
          la coller — sans elle, le choix sera refusé.
        </p>
      )}
      {modeles.map((model) => (
        <LigneChoix
          key={model.id}
          nom={model.name}
          precision={model.id}
          faits={
            <>
              <span>{formatContext(model.context_length)}</span>
              <span>
                {model.prompt_price_per_m === 0
                  ? "gratuit"
                  : `${formatPrice(model.prompt_price_per_m)}/M`}
              </span>
            </>
          }
          actif={actif === model.id}
          onClick={() => onChoisir(model.id)}
        />
      ))}
      {modeles.length === 0 && (
        <p className="locaryn-cloud-empty">
          {lecture ? "Lecture du catalogue…" : "Aucun modèle ne correspond."}
        </p>
      )}
    </>
  );
}

function AucunModele({ onCatalogue }: { onCatalogue?: () => void }) {
  return (
    <div className="locaryn-cloud-empty">
      <p>Aucun modèle installé ne correspond.</p>
      {onCatalogue && (
        <button type="button" className="locaryn-btn-ghost" onClick={onCatalogue}>
          Ouvrir le catalogue
        </button>
      )}
    </div>
  );
}
