import { Icon } from "@locaryn/ui-core";
import { open as ouvrirLien } from "@tauri-apps/plugin-shell";
import { useCallback, useEffect, useRef, useState } from "react";
import { type CloudModel, type CloudProvider, type InstalledExtension, core } from "../../lib/core";
import {
  type EtiquetteMateriel,
  type ModeleDeCarte,
  etiquettesDeFamille,
  etiquettesMateriel,
} from "../../lib/etiquettesMateriel";
import { echecJournalise, echecVisible } from "../../lib/messages";
import { keepIfEqual } from "../../lib/stableState";
import { DynamicPluginWidget } from "../extensions/DynamicPluginWidget";
import { ExtensionSlot } from "../extensions/ExtensionSlot";
import { getSlotContributions } from "../extensions/SlotRegistry";
import type { ResolvedSlotContribution } from "../extensions/SlotRegistry";
import { CloudGatewayCard } from "./CloudGatewayCard";

/**
 * Les dossiers de fournisseurs distants.
 *
 * Un morph qui déclare un `cloud_provider` fait apparaître un dossier là où
 * l'utilisateur cherche ses modèles : dans « Mes modèles », à la place d'une
 * carte de modèle, et dans le sélecteur du chat. C'est le même geste que pour
 * un modèle installé — on clique, et on choisit — sauf que derrière il n'y a
 * rien à télécharger.
 *
 * Ce fichier tient les trois morceaux : la tuile, la page qui s'ouvre derrière,
 * et le tableau de bord de secours quand l'extension n'apporte pas le sien.
 */

/** Une contribution apportée par l'extension de ce fournisseur, ou qui le vise. */
function duFournisseur(c: ResolvedSlotContribution, provider: CloudProvider): boolean {
  return c.extensionId === provider.extension_id || c.value === provider.id;
}

/** Les fournisseurs distants actifs, relus à la demande. */
export function useCloudProviders(): {
  providers: CloudProvider[];
  reload: () => void;
} {
  const [providers, setProviders] = useState<CloudProvider[]>([]);
  /* Monté ou non : une réponse qui arrive après la fermeture de l'écran ne
     doit pas écrire dans un composant démonté. */
  const mounted = useRef(true);

  const reload = useCallback(() => {
    core
      .cloudProviders()
      .then((list) => {
        if (mounted.current) setProviders(list);
      })
      // Sans eux, l'écran montre les modèles locaux.
      .catch(echecJournalise("Fournisseurs distants illisibles"));
  }, []);

  useEffect(() => {
    mounted.current = true;
    reload();
    return () => {
      mounted.current = false;
    };
  }, [reload]);

  return { providers, reload };
}

/** Un modèle servi par un fournisseur « sans dossier ». */
export type ModeleEnLigne = { provider: CloudProvider; model: CloudModel };

/**
 * Les modèles des fournisseurs « sans dossier » (`inline_models`) : un moteur
 * de la machine dont les modèles se montrent dans les listes, repérés par un
 * badge au nom du fournisseur plutôt que rangés dans un dossier.
 */
export function useModelesEnLigne(
  providers: CloudProvider[],
  actif = true,
  /** Changer cette valeur relit les listes (après une suppression). */
  relecture = 0,
): ModeleEnLigne[] {
  const [modeles, setModeles] = useState<ModeleEnLigne[]>([]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `relecture` ne sert qu'à relancer la lecture
  useEffect(() => {
    if (!actif) return;
    const directs = providers.filter((p) => p.inline_models);
    if (directs.length === 0) {
      setModeles([]);
      return;
    }
    let vivant = true;
    let minuterie: ReturnType<typeof setTimeout> | undefined;
    const lire = (essai: number) => {
      void lireModelesEnLigne(directs).then(({ modeles: lus, injoignables }) => {
        if (!vivant) return;
        setModeles((prev) => keepIfEqual(prev, lus));
        // Juste après le lancement, la passerelle installe son moteur et lit
        // son catalogue pendant plusieurs minutes : lue une seule fois, la
        // liste restait vide et aucun badge n'apparaissait jamais.
        if (injoignables > 0 && essai < RELECTURES_MAX) {
          minuterie = setTimeout(() => lire(essai + 1), RELECTURE_MS);
        }
      });
    };
    lire(0);
    return () => {
      vivant = false;
      if (minuterie !== undefined) clearTimeout(minuterie);
    };
  }, [providers, actif, relecture]);
  return modeles;
}

/** Délai entre deux lectures d'une passerelle qui ne répond pas encore. */
const RELECTURE_MS = 15_000;
/** Dix minutes : le temps qu'une passerelle se donne pour démarrer. */
const RELECTURES_MAX = 40;

/** Les modèles de chat proposés par ces fournisseurs, et combien n'ont pas répondu. */
async function lireModelesEnLigne(
  directs: CloudProvider[],
): Promise<{ modeles: ModeleEnLigne[]; injoignables: number }> {
  let injoignables = 0;
  const listes = await Promise.all(
    directs.map((provider) =>
      core
        // Relue chez le moteur : ce qui est téléchargé change d'une minute à l'autre.
        .cloudProviderModels(provider.id, true)
        .then((liste) =>
          liste
            .filter((m) => (m.kind ?? "chat") === "chat" && m.available !== false)
            .map((model) => ({ provider, model })),
        )
        .catch((e: unknown) => {
          injoignables += 1;
          console.warn(`[modèles] ${provider.label} ne répond pas encore :`, e);
          return [] as ModeleEnLigne[];
        }),
    ),
  );
  return { modeles: listes.flat(), injoignables };
}

/**
 * Les étiquettes d'appareil d'une carte de modèle (« NPU », « NPU
 * partiel »), d'après ce que publient les moteurs de la machine : leur
 * catalogue, et les fichiers qu'ils déclarent savoir accélérer.
 */
export function etiquettesDeCarte(
  modeles: ModeleEnLigne[],
  fournisseurs: CloudProvider[],
  carte: ModeleDeCarte | ModeleDeCarte[],
): EtiquetteMateriel[] {
  return Array.isArray(carte)
    ? etiquettesDeFamille(modeles, fournisseurs, carte)
    : etiquettesMateriel(modeles, fournisseurs, carte);
}

/** Une étiquette d'appareil sur une carte de modèle. */
export function BadgeEnLigne({ etiquette }: { etiquette: EtiquetteMateriel }) {
  return (
    <span
      className={`locaryn-tag locaryn-tag-moteur${etiquette.niveau === "partiel" ? " locaryn-tag-partiel" : ""}`}
      title={etiquette.title}
    >
      {etiquette.label}
    </span>
  );
}

/** Une taille lisible pour une fenêtre de contexte. */
export function formatContext(tokens: number): string {
  if (tokens <= 0) return "—";
  if (tokens >= 1_000_000) return `${(tokens / 1_000_000).toFixed(tokens % 1_000_000 ? 1 : 0)} M`;
  if (tokens >= 1000) return `${Math.round(tokens / 1000)} k`;
  return String(tokens);
}

/** Le prix d'un million de jetons, ou « gratuit ». */
export function formatPrice(perMillion: number | null): string {
  if (perMillion === null) return "—";
  if (perMillion === 0) return "gratuit";
  return perMillion < 1
    ? `${perMillion.toFixed(2)} $`
    : `${perMillion.toFixed(perMillion < 10 ? 2 : 0)} $`;
}

// ============================================================================
// La page
// ============================================================================

/**
 * La page ouverte derrière le dossier.
 *
 * Si l'extension apporte son propre écran (slot `models.folder`), c'est le
 * sien qui s'affiche — un fournisseur sait mieux que l'application ce qu'il a
 * à montrer. Sinon l'application dessine le tableau de bord ci-dessous, pour
 * qu'un manifeste minimal reste utilisable.
 */
export function CloudProviderScreen({
  provider,
  extensions,
  onBack,
  onChanged,
}: {
  provider: CloudProvider;
  extensions: InstalledExtension[];
  onBack: () => void;
  onChanged?: () => void;
}) {
  const contribution = getSlotContributions(extensions, "models.folder").find(
    (c) => c.extensionId === provider.extension_id || c.value === provider.id,
  );
  return (
    <section className="locaryn-cloud-screen">
      <div className="locaryn-cloud-screen-head">
        <button
          type="button"
          data-echap
          className="locaryn-icon-btn"
          onClick={onBack}
          title="Revenir"
        >
          <Icon name="back" size={16} />
        </button>
        <div>
          <h2 style={{ margin: 0, fontSize: 16 }}>{provider.label}</h2>
          <p className="locaryn-view-desc" style={{ margin: "2px 0 0" }}>
            Apporté par {provider.extension_name} · {provider.api_url}
          </p>
        </div>
      </div>

      {/* D'abord l'état de la passerelle : rien d'autre ne sert tant qu'elle ne
          répond pas. Le démarrage et le mot de passe du tableau de bord sont à
          l'hôte, pas au panneau du morph — qui ne doit jamais voir ce mot de
          passe. */}
      {contribution && (
        <CloudGatewayCard provider={provider} onEtat={(running) => running && onChanged?.()} />
      )}

      {/* En tête du dossier : ce que l'extension du fournisseur y ajoute
          (quota, réglages…), au-dessus de son catalogue. */}
      <ExtensionSlot
        name="models.folder.header"
        context={{ providerId: provider.id }}
        filter={(c) => duFournisseur(c, provider)}
        style={{ display: "block" }}
      />

      {contribution ? (
        <DynamicPluginWidget
          contribution={contribution}
          context={{ providerId: provider.id }}
          className="locaryn-cloud-screen-body"
        />
      ) : (
        <CloudProviderDashboard provider={provider} onChanged={onChanged} />
      )}
    </section>
  );
}

// ============================================================================
// Le compte (Claude Code, Codex, Freebuff…)
// ============================================================================

type EtatCompte = {
  installed?: boolean;
  logged_in?: boolean;
  account?: string | null;
  detail?: string;
};

/* Se souvenir qu'un fournisseur a un compte à gérer : la carte réserve alors
   sa place dès l'ouverture du dossier, au lieu d'apparaître d'un coup quand
   le pont a répondu (Locaryn/Locaryn#91). Une simple commodité : sans
   stockage, la carte attend la réponse, comme avant. */
const CLE_COMPTE_CONNU = "locaryn.compte-connu.";

function compteConnu(id: string): boolean {
  try {
    return window.localStorage.getItem(CLE_COMPTE_CONNU + id) === "1";
  } catch (e) {
    console.debug("stockage local indisponible", e);
    return false;
  }
}

function retenirCompte(id: string, aUnCompte: boolean) {
  try {
    if (aUnCompte) window.localStorage.setItem(CLE_COMPTE_CONNU + id, "1");
    else window.localStorage.removeItem(CLE_COMPTE_CONNU + id);
  } catch (e) {
    console.debug("stockage local indisponible", e);
  }
}

/**
 * Se connecter au compte du fournisseur depuis Locaryn, sans terminal.
 *
 * « Se connecter » ouvre la page de connexion officielle dans le navigateur ;
 * quand elle affiche un code (Claude), on le colle ici. Le CLI officiel garde
 * la connexion : Locaryn ne voit jamais d'identifiant.
 */
function CloudAccountCard({ provider }: { provider: CloudProvider }) {
  const [etat, setEtat] = useState<EtatCompte | null>(null);
  const [lien, setLien] = useState<string | null>(null);
  const [attendCode, setAttendCode] = useState(false);
  const [code, setCode] = useState("");
  const [occupe, setOccupe] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);

  const [attendu] = useState(() => compteConnu(provider.id));
  const [lu, setLu] = useState(false);

  const lire = useCallback(async () => {
    try {
      const suivant = (await core.cloudProviderAccount(provider.id, "status")) as EtatCompte;
      setEtat((prev) => keepIfEqual(prev, suivant));
      retenirCompte(provider.id, suivant?.installed !== undefined);
    } catch {
      // Pas de compte à gérer, ou passerelle éteinte : la carte se retire.
      setEtat(null);
    } finally {
      setLu(true);
    }
  }, [provider.id]);

  useEffect(() => {
    void lire();
    // Codex termine sa connexion seul, dans le navigateur : la carte le voit.
    const t = window.setInterval(() => void lire(), 6000);
    return () => window.clearInterval(t);
  }, [lire]);

  async function seConnecter() {
    setOccupe(true);
    setErreur(null);
    setMessage(null);
    try {
      const r = (await core.cloudProviderAccount(provider.id, "login")) as {
        ok?: boolean;
        url?: string | null;
        needs_code?: boolean;
        detail?: string;
      };
      if (r.ok === false) throw new Error(r.detail ?? "La connexion n'a pas démarré.");
      setLien(r.url ?? null);
      setAttendCode(r.needs_code === true);
      setMessage(r.detail ?? null);
    } catch (e) {
      setErreur(e instanceof Error ? e.message : String(e));
    } finally {
      setOccupe(false);
    }
  }

  async function validerCode() {
    if (!code.trim()) return;
    setOccupe(true);
    setErreur(null);
    try {
      const r = (await core.cloudProviderAccount(provider.id, "code", code.trim())) as {
        ok?: boolean;
        detail?: string;
      };
      if (r.ok === false) throw new Error(r.detail ?? "Code refusé.");
      setAttendCode(false);
      setLien(null);
      setCode("");
      setMessage("Connecté.");
      await lire();
    } catch (e) {
      setErreur(e instanceof Error ? e.message : String(e));
    } finally {
      setOccupe(false);
    }
  }

  async function seDeconnecter() {
    setOccupe(true);
    setErreur(null);
    try {
      await core.cloudProviderAccount(provider.id, "logout");
      setMessage(null);
      await lire();
    } catch (e) {
      setErreur(e instanceof Error ? e.message : String(e));
    } finally {
      setOccupe(false);
    }
  }

  // La première lecture d'un compte déjà vu : la place est gardée.
  if (!lu && attendu) {
    return (
      <div className="locaryn-card locaryn-cloud-account" aria-busy="true">
        <div className="locaryn-field-head" style={{ marginBottom: 8 }}>
          <h3 style={{ margin: 0, fontSize: 13 }}>Votre compte {provider.label}</h3>
          <span className="locaryn-tag">Vérification…</span>
        </div>
        <p className="locaryn-cloud-help">Lecture de l'état de votre compte…</p>
      </div>
    );
  }
  // Une passerelle sans compte à gérer (ou éteinte) : rien à montrer.
  if (!etat || etat.installed === undefined) return null;
  const connecte = etat.logged_in === true;
  return (
    <div className="locaryn-card locaryn-cloud-account">
      <div className="locaryn-field-head" style={{ marginBottom: 8 }}>
        <h3 style={{ margin: 0, fontSize: 13 }}>Votre compte {provider.label}</h3>
        <span className={`locaryn-tag${connecte ? "" : " locaryn-tag-installed"}`}>
          {connecte ? "Connecté" : "Non connecté"}
        </span>
      </div>
      <p className="locaryn-cloud-help">
        {connecte
          ? `Connecté${etat.account ? ` en tant que ${etat.account}` : ""} : vos modèles utilisent votre abonnement.`
          : "Connectez votre abonnement pour utiliser ses modèles. La page de connexion officielle s'ouvre dans votre navigateur."}
      </p>
      <div className="locaryn-cloud-key-row">
        {!connecte && (
          <button
            type="button"
            className="locaryn-btn-primary"
            disabled={occupe}
            onClick={() => void seConnecter()}
          >
            {occupe && !attendCode ? "Ouverture…" : "Se connecter"}
          </button>
        )}
        {!connecte && lien && (
          <button
            type="button"
            className="locaryn-chip"
            onClick={() => void ouvrirLien(lien).catch(echecVisible("Ouverture du lien"))}
            title="Si la page ne s'est pas ouverte"
          >
            Ouvrir la page de connexion
          </button>
        )}
        {connecte && (
          <button
            type="button"
            className="locaryn-chip"
            disabled={occupe}
            onClick={() => void seDeconnecter()}
          >
            Se déconnecter
          </button>
        )}
      </div>
      {attendCode && !connecte && (
        <form
          className="locaryn-cloud-key-row"
          style={{ marginTop: 10 }}
          onSubmit={(e) => {
            e.preventDefault();
            void validerCode();
          }}
        >
          <input
            className="locaryn-input"
            placeholder="Collez le code affiché après la connexion"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            autoComplete="off"
            spellCheck={false}
          />
          <button type="submit" className="locaryn-btn-primary" disabled={occupe || !code.trim()}>
            {occupe ? "Vérification…" : "Valider"}
          </button>
        </form>
      )}
      {message && !erreur && <p className="locaryn-cloud-help">{message}</p>}
      {erreur && (
        <div className="locaryn-cloud-error" style={{ marginTop: 10 }}>
          {erreur}
        </div>
      )}
    </div>
  );
}

// ============================================================================
// Le tableau de bord de secours
// ============================================================================

/**
 * Ce que l'application montre quand l'extension n'apporte pas d'écran.
 *
 * Volontairement complet : un manifeste de dix lignes doit suffire à rendre un
 * fournisseur utilisable. Une extension qui veut mieux le remplace.
 */
function CloudProviderDashboard({
  provider,
  onChanged,
}: {
  provider: CloudProvider;
  onChanged?: () => void;
}) {
  const [models, setModels] = useState<CloudModel[]>([]);
  const [query, setQuery] = useState("");
  const [keyInput, setKeyInput] = useState("");
  const [hasKey, setHasKey] = useState(provider.has_key);
  /* La clé peut arriver sans que cet écran l'ait posée : l'application
     l'obtient elle-même auprès de la passerelle au démarrage. Sans cette
     synchronisation, l'étiquette restait « Absente » jusqu'à ce qu'on
     rouvre le dossier. */
  useEffect(() => {
    setHasKey(provider.has_key);
  }, [provider.has_key]);
  const [activeModel, setActiveModel] = useState<string | null>(provider.active_model);
  const [busy, setBusy] = useState<null | "models" | "key" | "select">(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  /* Les modèles refusés par le compte ou vus en échec restent consultables :
     une sonde peut se tromper, et la personne doit pouvoir le constater. */
  const [showHidden, setShowHidden] = useState(false);

  const loadModels = useCallback(
    async (refresh: boolean) => {
      setBusy("models");
      setError(null);
      try {
        setModels(await core.cloudProviderModels(provider.id, refresh, showHidden));
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      } finally {
        setBusy(null);
      }
    },
    [provider.id, showHidden],
  );

  /* Une passerelle éteinte n'a pas de liste à lire : la carte dit pourquoi,
     une erreur de réseau par-dessus n'apprenait rien. */
  const [ouverte, setOuverte] = useState(!provider.is_local);
  useEffect(() => {
    if (ouverte) void loadModels(false);
  }, [ouverte, loadModels]);

  async function saveKey() {
    setBusy("key");
    setError(null);
    try {
      await core.cloudProviderSetKey(provider.id, keyInput);
      setHasKey(true);
      setKeyInput("");
      setNotice("Clé enregistrée dans le trousseau du système.");
      onChanged?.();
      // Une clé change ce que le catalogue renvoie : modèles réservés,
      // tarifs négociés. Le relire tout de suite évite un écran périmé.
      await loadModels(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  }

  async function clearKey() {
    setError(null);
    try {
      await core.cloudProviderClearKey(provider.id);
      setHasKey(false);
      setActiveModel(null);
      setNotice("Clé effacée.");
      onChanged?.();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  async function select(model: string) {
    setBusy("select");
    setError(null);
    try {
      await core.cloudProviderSelect(provider.id, model);
      setActiveModel(model);
      setNotice(`${model} est maintenant le modèle de la conversation.`);
      onChanged?.();
      window.dispatchEvent(
        new CustomEvent("locaryn:cloud-model-selected", {
          detail: { provider: provider.id, model },
        }),
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  }

  const filtered = models.filter((m) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return `${m.id} ${m.name} ${m.description}`.toLowerCase().includes(q);
  });

  return (
    <div className="locaryn-cloud-dashboard">
      {/* Une passerelle locale d'abord : éteinte, le reste de l'écran ne peut
          rien faire. */}
      <CloudGatewayCard
        provider={provider}
        onEtat={(running) => {
          setOuverte(running);
          if (!running) return;
          onChanged?.();
          void loadModels(false);
        }}
      />

      {/* Le compte : se connecter à son abonnement, sans terminal. */}
      <CloudAccountCard provider={provider} />

      {/* La clé ensuite : sans elle, le choix d'un modèle est refusé. Celle
          qu'une passerelle donne à Locaryn n'est pas à saisir : la carte
          ci-dessus dit où elle en est. */}
      {!(provider.is_local && provider.key_provisioned) && (
        <div className="locaryn-card locaryn-cloud-key">
          <div className="locaryn-field-head" style={{ marginBottom: 8 }}>
            <h3 style={{ margin: 0, fontSize: 13 }}>
              Votre clé {provider.label}
              {!provider.key_required && " (facultative)"}
            </h3>
            <span className={`locaryn-tag${hasKey ? "" : " locaryn-tag-installed"}`}>
              {hasKey ? "Enregistrée" : "Absente"}
            </span>
          </div>
          <p className="locaryn-cloud-help">
            {`Elle est gardée dans le trousseau du système et n'en ressort jamais — ni vers cette extension, ni vers un fichier de configuration. Vous payez vos jetons directement chez ${provider.label}.`}
          </p>
          <div className="locaryn-cloud-key-row">
            <input
              className="locaryn-input"
              type="password"
              autoComplete="off"
              placeholder={provider.key_hint ?? "Collez votre clé"}
              value={keyInput}
              onChange={(e) => setKeyInput(e.target.value)}
            />
            <button
              type="button"
              className="locaryn-btn-primary"
              onClick={() => void saveKey()}
              disabled={busy !== null || keyInput.trim().length === 0}
            >
              {busy === "key" ? "…" : "Enregistrer"}
            </button>
            {hasKey && (
              <button type="button" className="locaryn-chip" onClick={() => void clearKey()}>
                Effacer
              </button>
            )}
          </div>
          <div className="locaryn-cloud-links">
            {provider.keys_url && (
              <a href={provider.keys_url} target="_blank" rel="noreferrer">
                Créer une clé
              </a>
            )}
            {provider.docs_url && (
              <a href={provider.docs_url} target="_blank" rel="noreferrer">
                Documentation
              </a>
            )}
          </div>
        </div>
      )}

      {error && <div className="locaryn-cloud-error">{error}</div>}
      {notice && !error && <div className="locaryn-cloud-notice">{notice}</div>}

      {ouverte && (
        <>
          <div className="locaryn-cloud-toolbar">
            <input
              className="locaryn-input"
              placeholder={`Rechercher parmi ${models.length} modèles…`}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <button
              type="button"
              className="locaryn-chip"
              onClick={() => void loadModels(true)}
              disabled={busy === "models"}
              title="Relire la liste chez le fournisseur"
            >
              <Icon name="refresh" size={14} /> {busy === "models" ? "…" : "Actualiser"}
            </button>
            <button
              type="button"
              className={showHidden ? "locaryn-chip locaryn-chip-on" : "locaryn-chip"}
              onClick={() => setShowHidden((v) => !v)}
              aria-pressed={showHidden}
              title="Les modèles que le compte refuse ou qui n'ont pas répondu à la vérification"
            >
              {showHidden ? "Masquer les modèles en échec" : "Afficher les modèles masqués"}
            </button>
          </div>

          <div className="locaryn-cloud-models">
            {busy === "models" && models.length === 0 && (
              <div className="locaryn-cloud-empty">Lecture du catalogue…</div>
            )}
            {busy !== "models" && filtered.length === 0 && (
              <div className="locaryn-cloud-empty">Aucun modèle ne correspond.</div>
            )}
            {filtered.map((model) => (
              <div
                key={model.id}
                className={`locaryn-cloud-model${activeModel === model.id ? " locaryn-active" : ""}`}
              >
                <div style={{ minWidth: 0 }}>
                  <div className="locaryn-cloud-model-name">{model.name}</div>
                  <div className="locaryn-cloud-model-id">{model.id}</div>
                  <div className="locaryn-cloud-model-facts">
                    <span>{formatContext(model.context_length)} jetons</span>
                    <span>
                      {model.prompt_price_per_m === 0 && model.completion_price_per_m === 0
                        ? "gratuit"
                        : `${formatPrice(model.prompt_price_per_m)} / ${formatPrice(model.completion_price_per_m)} par M`}
                    </span>
                    {model.supports_tools && <span>outils</span>}
                    {model.modality.includes("image") && <span>vision</span>}
                    {(model.unavailable_reason || model.available === false) && (
                      <span title={model.unavailable_reason}>
                        {model.unavailable_reason ? "ne répond pas" : "non servi par le compte"}
                      </span>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  className={
                    activeModel === model.id ? "locaryn-chip locaryn-chip-on" : "locaryn-chip"
                  }
                  onClick={() => void select(model.id)}
                  disabled={busy !== null}
                >
                  {activeModel === model.id ? "Actif" : "Utiliser"}
                </button>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
