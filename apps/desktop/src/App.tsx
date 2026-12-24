import { listen } from "@tauri-apps/api/event";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { AppDialogs } from "./components/AppDialogs";
import { BatchStudio } from "./components/BatchStudio";
import { ChoixNoyau } from "./components/ChoixNoyau";
import { ConnectScreen } from "./components/ConnectScreen";
import { ConnectorsSettings } from "./components/ConnectorsSettings";
import { DownloadBubble } from "./components/DownloadBubble";
import { ExtensionsSettings } from "./components/ExtensionsSettings";
import { FirstRunPresentation } from "./components/FirstRunPresentation";
import { Messages } from "./components/Messages";
import { ModelBrowser } from "./components/ModelBrowser";
import { ModeleTropLourd } from "./components/ModeleTropLourd";
import { NAVIGABLE_VIEWS, isNativeViewAccessible, titreDeVue } from "./components/NavDrawer";
import { Onboarding } from "./components/Onboarding";
import { ProjectSettingsModal } from "./components/ProjectSettingsModal";
import { SettingsPanel } from "./components/SettingsPanel";
import { SupportDialog } from "./components/SupportDialog";
import { TopBar } from "./components/TopBar";
import { UpdateDialog } from "./components/UpdateDialog";
import { WebPermissionPrompt } from "./components/WebPermissionPrompt";
import { ExtensionScreen } from "./components/extensions/ExtensionScreen";
import { useSignalActivite } from "./hooks/useSignalActivite";
import { useTheme } from "./hooks/useTheme";
import { etatDeSession } from "./lib/attention";
import { FREE_CHAT_PATH } from "./lib/constants";
import {
  type AttentionItem,
  type Health,
  type HfModelSelection,
  type InstalledExtension,
  type Project,
  type Provisioning,
  type Session,
  core,
  coreMode,
  demoInstallEventName,
  getHfToken,
  partagerJetonHf,
} from "./lib/core";
import { parseDeepLink, setPendingInstall } from "./lib/deepLink";
import { confirmer, demanderTexte, informer, pickFolder } from "./lib/dialog";
import {
  type InstallProgressEvent,
  listenInstallProgress,
  reportInstallProgress,
} from "./lib/extensionInstallProgress";
import { echecJournalise, echecVisible } from "./lib/messages";
import type { ModelDownloadSource } from "./lib/modelRegistry";
import { MODEL_INSTALL_EVENT, type PluginModelInstallRequest } from "./lib/pluginBridge";
import { useProfile } from "./lib/profile";
import { setRunReveal } from "./lib/runPanel";
import { suivreSousAgents } from "./lib/sousAgents";
import { keepIfEqual } from "./lib/stableState";
import { taskCenter } from "./lib/taskCenter";
import { extraitPourTitre } from "./lib/titreConversation";
import { useVeilleSysteme } from "./lib/veilleSysteme";
import { VUE_RECHOISIE } from "./lib/vues";
import {
  KINDS,
  type WorkspaceKind,
  forgetWorkspace,
  openTab,
  openTabFor,
  setWorkspaceConversation,
  setWorkspaceOpen,
  setWorkspaceWidth,
  toggleTab,
} from "./lib/workspace";
import { BottomPanel } from "./panels/BottomPanel";
import { ChatPanel } from "./panels/ChatPanel";
import { LeftPanel } from "./panels/LeftPanel";
import { WorkspacePanel, useWorkspace } from "./panels/WorkspacePanel";
import { FiguresView } from "./views/FiguresView";
import { InstalledModelsView } from "./views/InstalledModelsView";
import { ModelStudioView } from "./views/ModelStudioView";
import { SettingsView } from "./views/SettingsView";
import { StudioView } from "./views/StudioView";

// Les sous-agents émettent leur fil dès qu'ils démarrent : l'écoute précède tout écran.
suivreSousAgents();

/** Les trois séparations déplaçables de la fenêtre. */
type PanelKey = "leftW" | "rightW" | "bottomH";

/** Bornes de chaque panneau. Elles existent pour que la fenêtre reste
 *  utilisable : sans minimum, une poignée tirée à fond fait disparaître le
 *  panneau sans moyen de le rattraper ; sans maximum, elle écrase le chat. */
const PANEL_LIMITS: Record<PanelKey, { min: number; max: number }> = {
  leftW: { min: 160, max: 500 },
  // Large : le navigateur intégré y affiche de vraies pages.
  rightW: { min: 280, max: 1100 },
  bottomH: { min: 120, max: 520 },
};

function clampPanel(panel: PanelKey, value: number): number {
  const { min, max } = PANEL_LIMITS[panel];
  return Math.max(min, Math.min(max, Math.round(value)));
}

/** Deux listes de conversations disent-elles la même chose ? (évite de
 *  re-rendre la barre latérale toutes les 10 s pour rien) */
function memesSessions(a: Session[], b: Session[]): boolean {
  return (
    a.length === b.length &&
    a.every(
      (x, i) =>
        x.id === b[i].id && x.title === b[i].title && x.last_message_at === b[i].last_message_at,
    )
  );
}

/** La vue ouverte, retrouvée après un rechargement de la page. */
const VUE_ACTIVE = "locaryn:vue-active";

export function App() {
  useVeilleSysteme();
  useSignalActivite();
  const [projects, setProjects] = useState<Project[]>([]);
  const [activeProject, setActiveProject] = useState<Project | null>(null);
  const [sessions, setSessions] = useState<Session[]>([]);
  /** Toutes les conversations, indexées par projet, pour l'historique groupé. */
  const [sessionsByProject, setSessionsByProject] = useState<Record<string, Session[]>>({});
  const [standaloneSessions, setStandaloneSessions] = useState<Session[]>([]);
  /** Hidden project that owns free (project-less) chats. */
  const [freeProject, setFreeProject] = useState<Project | null>(null);
  const [activeSession, setActiveSession] = useState<Session | null>(null);
  const [health, setHealth] = useState<Health | null>(null);
  const [installedModels, setInstalledModels] = useState<string[]>([]);
  /**
   * Les conversations dont un outil attend un accord.
   *
   * L'état est ici et non dans le chat : une conversation en pause pendant
   * qu'on regarde ailleurs est justement le cas où la pastille sert.
   */
  const [accordsEnAttente, setAccordsEnAttente] = useState<ReadonlySet<string>>(new Set());
  /** Réponses finies pendant qu'on regardait une autre conversation. */
  const [sessionsTerminees, setSessionsTerminees] = useState<ReadonlySet<string>>(new Set());
  /** Conversations dont le modèle travaille en ce moment. */
  const [sessionsEnCours, setSessionsEnCours] = useState<ReadonlySet<string>>(new Set());
  /** Conversations dont le titre se génère en fond : leur ligne montre « Nommage… ». */
  const [sessionsEnNommage, setSessionsEnNommage] = useState<ReadonlySet<string>>(new Set());
  const sessionAfficheeRef = useRef<string | null>(null);

  /**
   * Les questions du modèle et les alertes de l'application.
   *
   * Ici et non dans le chat : une question posée dans un projet doit se voir
   * depuis n'importe quel écran, et c'est de cette liste que sortent les
   * pastilles. La garder dans le panneau de conversation la ferait disparaître
   * dès qu'on ouvre les réglages, alors que le modèle l'attend toujours.
   */
  const [attention, setAttention] = useState<readonly AttentionItem[]>([]);

  const rechargerAttention = useCallback(async () => {
    try {
      setAttention(await core.pendingAttention());
    } catch (e) {
      // Une liste illisible ne doit pas casser l'écran : sans pastille, on
      // perd un rappel, pas l'application.
      console.warn("attention illisible:", e);
    }
  }, []);

  // Un jeton enregistré avant que le serveur sache le lire lui est transmis.
  useEffect(() => {
    if (getHfToken()) partagerJetonHf();
  }, []);

  // L'installation d'une extension se suit dans la bulle, d'où qu'elle parte.
  useEffect(() => {
    if (coreMode === "demo") {
      const onDemo = (e: Event) =>
        reportInstallProgress((e as CustomEvent<InstallProgressEvent>).detail);
      window.addEventListener(demoInstallEventName, onDemo);
      return () => window.removeEventListener(demoInstallEventName, onDemo);
    }
    let off: (() => void) | null = null;
    let closed = false;
    listenInstallProgress()
      .then((un) => {
        if (closed) un();
        else off = un;
      })
      .catch((e) => console.warn("[Installation] progression non suivie :", e));
    return () => {
      closed = true;
      off?.();
    };
  }, []);

  // Une réponse finie ailleurs allume sa conversation ; l'ouvrir l'éteint.
  useEffect(() => {
    sessionAfficheeRef.current = activeSession?.id ?? null;
    const id = activeSession?.id;
    if (!id) return;
    setSessionsTerminees((p) => (p.has(id) ? new Set([...p].filter((s) => s !== id)) : p));
  }, [activeSession?.id]);
  useEffect(() => {
    const sans = (p: ReadonlySet<string>, id: string) =>
      p.has(id) ? new Set([...p].filter((s) => s !== id)) : p;
    const debut = listen<string>("locaryn://reponse-commencee", (ev) => {
      const id = ev.payload;
      setSessionsEnCours((p) => (p.has(id) ? p : new Set([...p, id])));
      // Une nouvelle réponse remplace la pastille de la précédente.
      setSessionsTerminees((p) => sans(p, id));
    }).catch((e: unknown) => {
      console.warn("début des réponses non suivi :", e);
      return null;
    });
    const fin = listen<string>("locaryn://reponse-finie", (ev) => {
      const id = ev.payload;
      setSessionsEnCours((p) => sans(p, id));
      setAccordsEnAttente((p) => sans(p, id));
      if (id === sessionAfficheeRef.current) return;
      setSessionsTerminees((p) => (p.has(id) ? p : new Set([...p, id])));
    }).catch((e: unknown) => {
      console.warn("fin des réponses non suivie :", e);
      return null;
    });
    // Ce qui tournait déjà quand l'écran s'est ouvert.
    void core
      .localRepliesRunning()
      .then((ids) => {
        if (ids.length > 0) setSessionsEnCours((p) => new Set([...p, ...ids]));
      })
      .catch((e: unknown) => console.warn("réponses en cours illisibles :", e));
    return () => {
      void debut.then((f) => f?.());
      void fin.then((f) => f?.());
    };
  }, []);

  useEffect(() => {
    void rechargerAttention();
    // L'événement est le chemin normal ; la relecture au montage rattrape les
    // questions posées avant que l'écran n'existe.
    const un = listen("locaryn://attention", () => void rechargerAttention()).catch(
      echecJournalise("App : listen"),
    );
    return () => {
      void un.then((f) => f?.());
    };
  }, [rechargerAttention]);

  const repondreAttention = useCallback(
    async (id: string, reponse: { choice?: string | null; text?: string | null }) => {
      // On retire tout de suite : attendre l'aller-retour laisserait la bande
      // affichée sous le clic, et le doute sur ce qui a été envoyé.
      setAttention((prev) => prev.filter((a) => a.id !== id));
      try {
        await core.answerAttention(id, reponse);
      } catch (e) {
        echecVisible("Envoi de la réponse")(e);
      } finally {
        void rechargerAttention();
      }
    },
    [rechargerAttention],
  );

  const ecarterAttention = useCallback(
    async (id: string) => {
      setAttention((prev) => prev.filter((a) => a.id !== id));
      try {
        await core.dismissAttention(id);
      } catch (e) {
        echecVisible("Fermeture de la question")(e);
      } finally {
        void rechargerAttention();
      }
    },
    [rechargerAttention],
  );

  const noterAccord = useCallback((id: string, attendu: boolean) => {
    setAccordsEnAttente((prev) => {
      if (attendu === prev.has(id)) return prev;
      const suivant = new Set(prev);
      if (attendu) suivant.add(id);
      else suivant.delete(id);
      return suivant;
    });
  }, []);

  // Une question ou une panne allume la pastille de sa conversation, même
  // quand on regarde ailleurs : c'est précisément le cas où elle sert. Déduites
  // de la liste, les pastilles s'éteignent avec elle.
  const { sessionsEnAttente, sessionsEnErreur } = useMemo(() => {
    const attente = new Set(accordsEnAttente);
    const erreur = new Set<string>();
    for (const { session_id: id } of attention) {
      if (id) (etatDeSession(attention, id) === "erreur" ? erreur : attente).add(id);
    }
    return { sessionsEnAttente: attente, sessionsEnErreur: erreur };
  }, [accordsEnAttente, attention]);
  /**
   * Ce que les extensions actives savent faire.
   *
   * Décide de la présence d'écrans entiers : le Studio de génération n'existe
   * que si une extension apporte `image-gen`, `voice-tts`… et disparaît quand
   * la dernière est retirée ou désactivée. Les badges de capacité du
   * catalogue de modèles suivent la même liste.
   */
  const [activeCapabilities, setActiveCapabilities] = useState<string[]>([]);
  /** Ignore an older extension scan if a newer install/remove event finishes first. */
  const capabilitiesRefreshId = useRef(0);
  /** Noyaux alternatifs installés (extensions avec une section `core`). */
  const [installedCores, setInstalledCores] = useState<InstalledExtension[]>([]);
  /** Les extensions actives : la navigation et le Studio en tirent leurs
   *  contributions (nav_items, studio_tabs) sans jamais les nommer. */
  const [activeExtensions, setActiveExtensions] = useState<InstalledExtension[]>([]);
  /** Projet pour lequel le choix du noyau est ouvert (création de session). */
  const [corePickerFor, setCorePickerFor] = useState<Project | null>(null);

  const theme = useTheme();
  const profile = useProfile();
  /** Accueil et interface simplifiée : le téléchargement se suit dans la bulle
   *  en bas à droite, pas dans la barre du haut. */
  const bulleTelechargement = !profile.onboarded || profile.mode === "simple";

  // Active top-level view: "chat" | "models" | "studio" | "training" | "connectors" | "settings" | "account"
  // Gardée pour la durée de la fenêtre : la mise à jour d'une extension
  // recharge la page (un élément personnalisé ne se redéfinit pas), et l'on
  // retombait sur « Nouvelle conversation » au milieu de la liste des morphs.
  const [activeView, setActiveView] = useState<string>(() => {
    try {
      return sessionStorage.getItem(VUE_ACTIVE) ?? "chat";
    } catch {
      return "chat";
    }
  });
  useEffect(() => {
    try {
      sessionStorage.setItem(VUE_ACTIVE, activeView);
    } catch (e) {
      console.warn("vue active non retenue :", e);
    }
  }, [activeView]);
  /** Recliquer l'écran déjà ouvert ramène à sa page d'accueil (un dossier de
   *  modèles ouvert se referme) : le raccourci « retour » qu'on attend. */
  const choisirVue = (v: typeof activeView) => {
    // Des poids déposés à la main dans le dossier n'apparaissaient qu'au
    // redémarrage : la liste est relue en ouvrant les modèles.
    if (v === "installed") void refreshInstalledModels();
    if (v === activeView) window.dispatchEvent(new CustomEvent(VUE_RECHOISIE, { detail: v }));
    setActiveView(v);
  };

  // Toggleable panels & drawers
  const [leftOpen, setLeftOpen] = useState(true);
  // Le panneau de droite : l'espace de travail et ses onglets (navigateur,
  // fichiers, terminaux, modifications, aperçu, modèle).
  const workspace = useWorkspace();
  // L'espace de travail suit la conversation : chacune a le sien.
  useLayoutEffect(() => {
    setWorkspaceConversation(activeSession?.id ?? null);
  }, [activeSession?.id]);
  // A run opens the pane that displays it, so output is never produced into a
  // panel the user cannot see.
  useEffect(() => {
    setRunReveal(() => openTab("preview"));
    return () => setRunReveal(null);
  }, []);
  // Le modèle ouvre le navigateur : la personne doit voir ce qu'il y fait.
  useEffect(() => {
    const un = listen<{ tab?: string; session?: string }>("locaryn://workspace-open", (ev) => {
      const tab = ev.payload?.tab;
      // Dans l'espace de la conversation dont le modèle s'en sert.
      if (tab && tab in KINDS) openTabFor(ev.payload?.session || null, tab as WorkspaceKind);
    }).catch((e: unknown) => {
      console.warn("ouverture de l'espace de travail non écoutée :", e);
      return null;
    });
    return () => {
      void un.then((f) => f?.());
    };
  }, []);
  const [showBottom, setShowBottom] = useState(false);
  /** Project whose settings dialog is open (from the sidebar menu). */
  const [projectSettings, setProjectSettings] = useState<Project | null>(null);

  /**
   * Whether this installation must sign in before the application is usable.
   *
   * "checking" while we look, so nothing flashes on screen; "connect" only
   * when an administrator prepared this machine for a server and no session
   * exists yet. A personal installation never sees any of it.
   */
  const [gate, setGate] = useState<"checking" | "connect" | "ready">("checking");

  // La fenêtre principale est créée masquée derrière l'écran de lancement. Dès que
  // l'interface a un écran à montrer (l'application, ou l'écran de connexion),
  // on le dit au service, après deux images pour que le premier affichage soit
  // déjà peint : la fenêtre ne doit jamais paraître vide.
  useEffect(() => {
    if (gate === "checking") return;
    let second = 0;
    const first = requestAnimationFrame(() => {
      second = requestAnimationFrame(() => {
        core.appReady().catch((e) => console.warn("app_ready a échoué :", e));
      });
    });
    return () => {
      cancelAnimationFrame(first);
      cancelAnimationFrame(second);
    };
  }, [gate]);
  const [provisioning, setProvisioning] = useState<Provisioning | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [prov, session] = await Promise.all([core.provisioning(), core.currentSession()]);
        if (cancelled) return;
        setProvisioning(prov);
        setGate(prov && !session ? "connect" : "ready");
      } catch {
        // A deployment file that cannot be read must not lock anyone out of
        // their own machine.
        if (!cancelled) setGate("ready");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Tailles des panneaux redimensionnables, en pixels.
  const [leftW, setLeftW] = useState(256);
  // La largeur du panneau de droite appartient à l'espace de la conversation.
  const rightW = workspace.width ?? 384;
  const setRightW = (v: number | ((w: number) => number)) =>
    setWorkspaceWidth(typeof v === "function" ? v(rightW) : v);
  const [bottomH, setBottomH] = useState(220);

  // Resizing state
  const isDragging = useRef<string | null>(null);

  useEffect(() => {
    bootstrap();
  }, []);

  /**
   * Relit ce que les extensions actives apportent.
   *
   * Appelée au démarrage et après chaque installation, activation ou retrait :
   * c'est ce qui fait apparaître le Studio quand on ajoute la génération
   * d'images, et disparaître quand on la retire.
   */
  const refreshCapabilities = useCallback(async () => {
    const refreshId = ++capabilitiesRefreshId.current;
    try {
      const installed = await core.listExtensions();
      if (refreshId !== capabilitiesRefreshId.current) return;
      const caps = new Set<string>();
      for (const ext of installed) {
        if (!ext.enabled) continue;
        for (const c of ext.capabilities ?? []) caps.add(c);
      }
      setActiveCapabilities((prev) => keepIfEqual(prev, [...caps]));
      // Un tunnel est une capacité du plugin Remote, pas du socle local. Si le
      // plugin a été désactivé ou retiré, on coupe aussi un tunnel qui aurait
      // été laissé actif par la session précédente.
      if (!caps.has("travel-tunnel")) {
        void core.setTravelMode(null).catch(echecJournalise("App : setTravelMode"));
      }
      // Les noyaux installés alimentent le choix à la création de session.
      // Relue toutes les vingt secondes : sans changement, l'état garde son
      // identité, sinon tout ce qui en dépend se recharge pour rien.
      setInstalledCores((prev) =>
        keepIfEqual(
          prev,
          installed.filter((e) => e.core != null && e.enabled),
        ),
      );
      setActiveExtensions((prev) =>
        keepIfEqual(
          prev,
          installed.filter((e) => e.enabled),
        ),
      );
    } catch (e) {
      // Une lecture manquée ne dit rien des extensions : garder la dernière
      // liste connue. La vider fermait le Studio et remettait les filtres du
      // catalogue à zéro, le temps de la lecture suivante.
      console.warn("[extensions] liste illisible, la précédente reste affichée :", e);
    }
  }, []);

  useEffect(() => {
    void refreshCapabilities();
    // L'écran des extensions émet cet évènement après chaque changement, pour
    // que la navigation suive sans qu'on ait à redémarrer l'application.
    const onChange = () => void refreshCapabilities();
    window.addEventListener("locaryn:extensions-changed", onChange);
    // Une extension installée ou activée depuis le téléphone (le service
    // partage la base) apparaît ici sans redémarrer : relue au retour sur la
    // fenêtre et toutes les vingt secondes.
    window.addEventListener("focus", onChange);
    const minuterie = window.setInterval(onChange, 20_000);
    return () => {
      window.removeEventListener("locaryn:extensions-changed", onChange);
      window.removeEventListener("focus", onChange);
      window.clearInterval(minuterie);
    };
  }, [refreshCapabilities]);

  // Une extension peut demander l'ouverture d'un écran de l'hôte plutôt que
  // de recopier chez elle ce que l'application sait déjà faire. Le nom de la
  // vue est le seul argument : l'hôte ne fournit rien d'autre, et une vue
  // inconnue ne fait rien.
  useEffect(() => {
    const onNavigate = (event: Event) => {
      const view = (event as CustomEvent<{ view?: unknown }>).detail?.view;
      if (typeof view === "string" && NAVIGABLE_VIEWS.includes(view)) setActiveView(view);
    };
    window.addEventListener("locaryn:action:navigate", onNavigate);
    return () => window.removeEventListener("locaryn:action:navigate", onNavigate);
  }, []);

  // Un panneau d'extension peut proposer ses modèles recommandés : l'hôte les
  // télécharge comme le marketplace, avec la même bulle de progression. Seules
  // des adresses https passent ; le reste de la demande est ignoré.
  const installModelRef = useRef(handleInstallModel);
  installModelRef.current = handleInstallModel;
  useEffect(() => {
    const onInstall = (event: Event) => {
      const req = (event as CustomEvent<PluginModelInstallRequest>).detail;
      const https = (u: unknown) => typeof u === "string" && u.startsWith("https://");
      if (!req || !https(req.tag)) {
        req?.reject?.(new Error("Adresse de modèle refusée : seules les adresses https passent."));
        return;
      }
      const downloads = (req.downloads ?? []).filter(
        (d) => https(d.url) && typeof d.file === "string" && !/[\\/]|\.\./.test(d.file),
      );
      installModelRef
        .current(req.tag, undefined, false, false, undefined, downloads)
        .then(() => req.resolve())
        .catch((e: unknown) => req.reject(e instanceof Error ? e : new Error(String(e))));
    };
    window.addEventListener(MODEL_INSTALL_EVENT, onInstall);
    return () => window.removeEventListener(MODEL_INSTALL_EVENT, onInstall);
  }, []);

  // Retirer l'extension qui portait l'écran ouvert laisserait la personne
  // devant une vue qui n'existe plus. On revient au chat plutôt que d'afficher
  // le vide.
  // Echap ferme l'ecran ouvert par-dessus le chat.
  //
  // Pose sur la fenetre plutot que sur le panneau : le panneau contient des
  // champs et des listes qui prennent le focus, et l'evenement ne remonterait
  // pas jusqu'a lui depuis un menu natif.
  useEffect(() => {
    if (activeView === "chat") return;
    const surTouche = (e: KeyboardEvent) => {
      // Ce qui s'ouvre par-dessus l'ecran (panneau, recherche, champ en cours
      // de saisie) se ferme en premier et le dit par `preventDefault` : sinon
      // Echap emportait l'ecran entier avec lui.
      if (e.key !== "Escape" || e.defaultPrevented) return;
      setActiveView("chat");
    };
    window.addEventListener("keydown", surTouche);
    return () => window.removeEventListener("keydown", surTouche);
  }, [activeView]);

  useEffect(() => {
    if (!isNativeViewAccessible(activeView, activeCapabilities, activeExtensions)) {
      setActiveView("chat");
    }
  }, [activeView, activeCapabilities, activeExtensions]);

  // Deep links (`locaryn://install?src=owner/repo`, `locaryn://connect?…`): a
  // link can open the app from a cold start (URL passed as CLI argument — read
  // via `get_current`) or land while it is already running (forwarded by the
  // plugin as an event, and re-emitted by Rust as `locaryn://deep-link`).
  // Either way: remember the intent. `install` opens the settings panel so the
  // extensions section pre-fills its install dialog; `connect` does nothing
  // else here — ConnectIntentModal, mounted at the root, watches the same
  // store and asks for consent even with the panel closed.
  useEffect(() => {
    const unlisteners: (() => void)[] = [];
    let ferme = false;
    // L'écran peut partir avant que l'écoute soit posée : elle se retire alors
    // en arrivant, au lieu de traiter chaque lien une seconde fois.
    const garder = (un: () => void) => {
      if (ferme) un();
      else unlisteners.push(un);
    };

    const handleUrl = (url: string) => {
      const intent = parseDeepLink(url);
      if (!intent) return;
      setPendingInstall(intent);
      if (intent.action === "install") setActiveView("settings");
    };

    if (coreMode === "tauri") {
      // Lien qui a ouvert l'app (démarrage à froid).
      core
        .pendingDeepLink()
        .then((url) => {
          if (url) handleUrl(url);
        })
        .catch(echecJournalise("App : pendingDeepLink"));
      // Liens reçus pendant que l'app tourne : événement natif du plugin puis
      // re-émission Rust (une seule suffit, les deux ne se gênent pas).
      listen<string[]>("deep-link://new-url", (ev) => {
        ev.payload?.forEach(handleUrl);
      })
        .then(garder)
        .catch(echecJournalise("App : écoute des liens profonds"));
      listen<string>("locaryn://deep-link", (ev) => handleUrl(ev.payload))
        .then(garder)
        .catch(echecJournalise("App : écoute des liens profonds"));
    } else {
      // En démo (navigateur), on simule un lien par ancre : #locaryn://install?src=…
      const fromHash = () => {
        const h = window.location.hash.replace(/^#/, "");
        if (h) handleUrl(h);
      };
      fromHash();
      window.addEventListener("hashchange", fromHash);
      unlisteners.push(() => window.removeEventListener("hashchange", fromHash));
    }

    return () => {
      ferme = true;
      for (const un of unlisteners) un();
    };
  }, []);

  // Le téléphone, le web et les autres postes écrivent dans la même base :
  // une conversation lancée ailleurs doit apparaître ici sans redémarrer. La
  // liste n'était lue qu'au démarrage et après nos propres actions.
  // biome-ignore lint/correctness/useExhaustiveDependencies: relu sur minuterie ; les listes elles-mêmes ne déclenchent pas.
  useEffect(() => {
    const relire = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        if (freeProject) {
          const libres = await core.listSessions(freeProject.id);
          setStandaloneSessions((prev) => (memesSessions(prev, libres) ? prev : libres));
        }
        const groupes = await Promise.all(
          projects.map(
            async (p) =>
              [
                p.id,
                await core.listSessions(p.id).catch(echecJournalise("App : listSessions")),
              ] as const,
          ),
        );
        setSessionsByProject((prev) => {
          let change = false;
          const suite = { ...prev };
          for (const [id, liste] of groupes) {
            if (liste && !memesSessions(prev[id] ?? [], liste)) {
              suite[id] = liste;
              change = true;
            }
          }
          return change ? suite : prev;
        });
        if (activeProject && activeProject.id !== freeProject?.id) {
          const active = groupes.find(([id]) => id === activeProject.id)?.[1];
          if (active) setSessions((prev) => (memesSessions(prev, active) ? prev : active));
        }
      } catch (e) {
        console.warn("liste des conversations non relue :", e);
      }
    };
    const t = window.setInterval(() => void relire(), 10_000);
    window.addEventListener("focus", relire);
    return () => {
      window.clearInterval(t);
      window.removeEventListener("focus", relire);
    };
  }, [freeProject?.id, projects, activeProject?.id]);

  async function bootstrap() {
    try {
      const b = await core.bootstrap();
      // Aucun dossier de travail au démarrage : le dernier projet ouvert ne
      // doit pas devenir celui de la prochaine conversation sans qu'on l'ait
      // choisi. On l'ouvre depuis la barre latérale ou la pastille du chat.
      setActiveProject(null);
      // Start on the home screen rather than inside a chat: the first prompt
      // creates (and auto-names) the conversation.
      setActiveSession(null);
      setHealth(b.health);

      // Free chats live in a hidden internal project so they never show up
      // inside a real one. Keep it out of the sidebar's project list.
      const free = await core.freeChatProject().catch(echecJournalise("App : freeChatProject"));
      setFreeProject(free);

      const projs = await core.listProjects();
      const realProjects = projs.filter((p) => p.id !== free?.id && p.path !== FREE_CHAT_PATH);
      setProjects(realProjects);

      // Charger chaque projet dès le départ : l'historique reste organisé comme
      // un arbre de travail, même quand un autre projet est ouvert au centre.
      const groupedEntries = await Promise.all(
        realProjects.map(
          async (p) => [p.id, await core.listSessions(p.id).catch(() => [])] as const,
        ),
      );
      const groupedSessions = Object.fromEntries(groupedEntries) as Record<string, Session[]>;
      setSessionsByProject(groupedSessions);

      setSessions([]);

      if (free) {
        setStandaloneSessions(await core.listSessions(free.id).catch(() => []));
      }

      await refreshInstalledModels();
    } catch (e) {
      console.warn("Bootstrap fallback:", e);
    }
  }

  async function refreshInstalledModels() {
    try {
      const p = await core.listProviders();
      const active = p.find((pr) => pr.is_active) ?? p[0];
      const chatModels = active ? await core.listModels(active.endpoint).catch(() => []) : [];
      setInstalledModels((prev) => keepIfEqual(prev, chatModels));
    } catch {
      setInstalledModels([]);
    }
  }

  async function refreshHealth() {
    try {
      const h = await core.health();
      setHealth(h);
      await refreshInstalledModels();
    } catch (e) {
      console.warn("Health check failed:", e);
    }
  }

  async function handleSelectProject(proj: Project | null) {
    setActiveProject(proj);
    if (!proj) {
      setSessions([]);
      return;
    }
    try {
      const sList = await core.listSessions(proj.id);
      setSessionsByProject((prev) => ({ ...prev, [proj.id]: sList }));
      setSessions(sList);
      if (sList.length > 0) {
        setActiveSession(sList[0]);
      } else {
        const newS = await core.createSession(proj.id);
        setSessionsByProject((prev) => ({ ...prev, [proj.id]: [newS] }));
        setSessions([newS]);
        setActiveSession(newS);
      }
    } catch (e) {
      echecVisible("Ouverture du projet")(e);
    }
  }

  async function handleSelectSession(session: Session) {
    const project = projects.find((p) => p.id === session.project_id);
    if (project) {
      setActiveProject(project);
      setSessions(sessionsByProject[project.id] ?? []);
    } else if (session.project_id === freeProject?.id) {
      setActiveProject(null);
      setSessions([]);
    }
    setActiveSession(session);
    // Les autres ecrans prennent la place du chat : choisir une conversation
    // depuis le rail doit la montrer, pas la charger derriere les reglages.
    setActiveView("chat");
  }

  async function handleNewSession(proj: Project) {
    // Des noyaux alternatifs sont installés : on demande lequel pilotera la
    // conversation. Le noyau Locaryn reste le défaut, en tête de liste.
    if (installedCores.length > 0) {
      setCorePickerFor(proj);
      return;
    }
    await createSessionWithCore(proj, null);
  }

  /** Créer une session, noyau Locaryn (`coreId = null`) ou alternatif. */
  async function createSessionWithCore(proj: Project, coreId: string | null) {
    try {
      const newS = await core.createSession(proj.id, undefined, coreId);
      setSessionsByProject((prev) => ({
        ...prev,
        [proj.id]: [newS, ...(prev[proj.id] ?? [])],
      }));
      setActiveProject(proj);
      setSessions((prev) => (activeProject?.id === proj.id ? [newS, ...prev] : [newS]));
      setActiveSession(newS);
      setActiveView("chat");
    } catch (e) {
      echecVisible("Nouvelle conversation")(e);
    }
  }

  /**
   * Ranger une conversation aux archives.
   *
   * Elle sort des listes, rien n'est effacé. C'est le geste courant : on
   * range, on ne détruit pas.
   */
  async function handleArchiveSession(s: Session) {
    try {
      await core.archiveSession(s.id, true);
    } catch (e) {
      echecVisible("Archivage")(e);
      return;
    }
    setStandaloneSessions((prev) => prev.filter((x) => x.id !== s.id));
    setSessionsByProject((prev) => ({
      ...prev,
      [s.project_id]: (prev[s.project_id] ?? []).filter((x) => x.id !== s.id),
    }));
    setSessions((prev) => prev.filter((x) => x.id !== s.id));
    if (activeSession?.id === s.id) setActiveSession(null);
    // Son espace de travail et son navigateur partent avec elle.
    forgetWorkspace(s.id);
    void core.browserClose(s.id).catch((e: unknown) => console.warn("navigateur :", e));
  }

  /** Déplacer une conversation dans un projet. */
  async function handleMoveSession(s: Session, projectId: string) {
    try {
      await core.moveSession(s.id, projectId);
    } catch (e) {
      echecVisible("Rangement")(e);
      return;
    }
    const moved = { ...s, project_id: projectId };
    setStandaloneSessions((prev) => prev.filter((x) => x.id !== s.id));
    setSessionsByProject((prev) => ({
      ...prev,
      [s.project_id]: (prev[s.project_id] ?? []).filter((x) => x.id !== s.id),
      [projectId]: [moved, ...(prev[projectId] ?? []).filter((x) => x.id !== s.id)],
    }));
    setSessions((prev) => prev.filter((x) => x.id !== s.id));
    if (activeProject?.id === projectId) {
      setSessions((prev) => [moved, ...prev]);
    }
  }

  /**
   * Verser une conversation dans une autre.
   *
   * Le petit modèle relit les deux fils et en écrit un seul récit, ajouté à
   * la conversation d'accueil. Celle qui a été déposée part aux archives : si
   * le résumé a perdu quelque chose, elle est encore là pour le dire.
   *
   * Le travail prend du temps — un modèle relit deux conversations entières —
   * donc il passe par le centre de notifications plutôt que de laisser la
   * barre latérale figée sans explication.
   */
  async function handleMergeSessions(accueil: Session, sourceId: string) {
    const tache = taskCenter.add({
      type: "workflow",
      label: `Réunion dans « ${accueil.title ?? "cette conversation"} »`,
      detail: "Le petit modèle relit les deux fils",
    });
    try {
      await core.mergeSessions(accueil.id, sourceId);
      taskCenter.done(tache, { detail: "Conversations réunies" });
      setStandaloneSessions((prev) => prev.filter((x) => x.id !== sourceId));
      setSessionsByProject((prev) =>
        Object.fromEntries(
          Object.entries(prev).map(([projectId, list]) => [
            projectId,
            list.filter((x) => x.id !== sourceId),
          ]),
        ),
      );
      setSessions((prev) => prev.filter((x) => x.id !== sourceId));
      // Rouvrir celle d'accueil : le récit vient d'y être écrit.
      if (activeSession?.id === accueil.id) handleSelectSession(accueil);
    } catch (e) {
      taskCenter.fail(tache, String(e));
    }
  }

  /** Renommer à la main : le titre devient définitif. */
  async function handleRenameSession(s: Session, title: string) {
    try {
      await core.renameSession(s.id, title);
    } catch (e) {
      echecVisible("Renommage")(e);
      return;
    }
    const rename = (list: Session[]) => list.map((x) => (x.id === s.id ? { ...x, title } : x));
    setStandaloneSessions(rename);
    setSessionsByProject((prev) =>
      Object.fromEntries(Object.entries(prev).map(([id, list]) => [id, rename(list)])),
    );
    setSessions(rename);
    if (activeSession?.id === s.id) setActiveSession({ ...activeSession, title });
  }

  /** Poser un titre dans toutes les listes où la conversation paraît. */
  function appliquerTitre(sessionId: string, title: string) {
    const maj = (list: Session[]) => list.map((x) => (x.id === sessionId ? { ...x, title } : x));
    setStandaloneSessions(maj);
    setSessionsByProject((prev) =>
      Object.fromEntries(Object.entries(prev).map(([id, list]) => [id, maj(list)])),
    );
    setSessions(maj);
    setActiveSession((current) => (current?.id === sessionId ? { ...current, title } : current));
  }

  /** Le modèle des petites tâches nomme la conversation d'après sa première
   *  demande. Sans modèle choisi, le titre reste la date et l'heure de début. */
  function nommerEnFond(sessionId: string, premiereDemande: string) {
    let enCours = true;
    // « Nommage… » seulement s'il y a un modèle pour nommer : sans lui, la
    // demande de titre attend un moteur qui ne viendra pas, et l'animation
    // tournait pour rien.
    core
      .modelResidency()
      .then((r) => {
        if (enCours && r.model) {
          setSessionsEnNommage((p) => (p.has(sessionId) ? p : new Set([...p, sessionId])));
        }
      })
      .catch((e: unknown) => {
        console.warn("État du modèle illisible, pas d'animation de nommage :", e);
      });
    core
      .generateSessionTitle(sessionId, premiereDemande)
      .then((title) => appliquerTitre(sessionId, title))
      .catch((e: unknown) => {
        console.warn("Titre de la conversation non généré :", e);
      })
      .finally(() => {
        enCours = false;
        setSessionsEnNommage((p) =>
          p.has(sessionId) ? new Set([...p].filter((s) => s !== sessionId)) : p,
        );
      });
  }

  /** Premier message d'une conversation créée vide (bouton « + » d'un projet,
   *  nouvelle conversation) : elle n'a pas encore de titre. */
  function handlePremierMessage(sessionId: string, texte: string) {
    const toutes = [
      ...standaloneSessions,
      ...sessions,
      ...Object.values(sessionsByProject).flat(),
      ...(activeSession ? [activeSession] : []),
    ];
    const s = toutes.find((x) => x.id === sessionId);
    if (s && !s.title && !s.ephemeral) nommerEnFond(sessionId, texte);
  }

  /** Renommer avec le modèle chargé, d'après ce que la conversation contient. */
  async function handleRenameSessionByAi(s: Session) {
    const tache = taskCenter.add({ type: "edit", label: "Renommer avec l'IA" });
    try {
      const extrait = extraitPourTitre(await core.listMessages(s.id));
      if (!extrait) throw new Error("La conversation est encore vide.");
      const titre = await core.generateSessionTitle(s.id, extrait, true);
      await handleRenameSession(s, titre);
      taskCenter.done(tache);
    } catch (e) {
      taskCenter.fail(tache, String(e).replace(/^Error:\s*/, ""));
    }
  }

  /** Une conversation dont rien ne sera gardé. */
  async function handleNewEphemeralChat() {
    try {
      const project = freeProject ?? (await core.freeChatProject());
      if (!freeProject) setFreeProject(project);
      const s = await core.createEphemeralSession(project.id);
      setActiveProject(null);
      setActiveSession(s);
      setActiveView("chat");
    } catch (e) {
      echecVisible("Conversation éphémère")(e);
    }
  }

  function handleNewStandaloneChat() {
    // Open a fresh, unsaved chat view. The session is only created when the
    // user sends the first message, and the LLM picks a title from context.
    setActiveProject(null);
    setActiveSession(null);
    setActiveView("chat");
  }

  /** Home screen → first prompt creates the chat. The LLM chooses the title
   *  from the project context; until then it appears as untitled. */
  async function handleCreateSessionForPrompt(
    firstPrompt: string,
    targetProjectId?: string | null,
  ): Promise<Session | null> {
    try {
      // Chats started from the home screen belong to the target or active project when
      // there is one, otherwise to the hidden free-chat project.
      const chosenProject = targetProjectId
        ? (projects.find((p) => p.id === targetProjectId) ?? null)
        : activeProject;

      let project = chosenProject;
      if (!project) {
        project = freeProject ?? (await core.freeChatProject());
        if (!freeProject) setFreeProject(project);
      }
      const s = await core.createSession(project.id);
      if (!chosenProject) {
        setStandaloneSessions((prev) => [s, ...prev]);
      } else {
        setSessionsByProject((prev) => ({
          ...prev,
          [project.id]: [s, ...(prev[project.id] ?? [])],
        }));
        if (activeProject?.id === project.id) {
          setSessions((prev) => [s, ...prev]);
        }
      }
      setActiveSession(s);

      // Le modèle nomme la conversation en fond.
      nommerEnFond(s.id, firstPrompt);

      return s;
    } catch (e) {
      // Ce chemin est celui du premier message depuis l'écran d'accueil. Quand
      // il échouait, l'envoi retournait sans rien faire : pas de message, pas
      // d'erreur, rien — et le chat paraissait simplement ne pas marcher. La
      // raison doit sortir de la console.
      console.warn("Create session from prompt failed:", e);
      const raison = String(e).replace(/^Error:\s*/, "");
      const id = taskCenter.add({ type: "edit", label: "Nouvelle conversation" });
      taskCenter.fail(id, `Impossible de créer la conversation : ${raison}`);
      void informer(
        `Votre message n'a donc pas été envoyé. ${raison}`,
        "La conversation n'a pas pu être créée",
      );
      return null;
    }
  }

  async function handleAddProject(path: string, name: string) {
    try {
      const newP = await core.createProject(path, name);
      setProjects((prev) => [...prev, newP]);
      await handleSelectProject(newP);
    } catch (e) {
      echecVisible("Ajout du projet")(e);
    }
  }

  async function handleInstallModel(
    tag: string,
    onProgress?: (pct: number) => void,
    heretic?: boolean,
    consent?: boolean,
    selection?: HfModelSelection,
    downloads?: ModelDownloadSource[],
  ) {
    // La tâche existe avant même de savoir si un moteur répond : un échec de
    // core.listProviders() lui-même se retrouvait hors du try/catch plus bas
    // et remontait comme une promesse rejetée que ModelBrowser n'attrape
    // pas non plus (il n'a qu'un `finally`) — le clic ne montrait alors
    // strictement rien, ni tâche, ni erreur, l'utilisateur recliquant sur
    // ce qui semblait n'avoir rien fait.
    const shortName = tag.split("/").pop() || tag;
    const taskId = taskCenter.add({
      type: "download",
      label: `Téléchargement : ${shortName}${heretic ? " (sans limite)" : ""}`,
      progress: 0,
    });

    try {
      const p = await core.listProviders();
      const active = p.find((pr) => pr.is_active) ?? p[0];
      if (!active) {
        taskCenter.fail(
          taskId,
          "Aucun moteur n'est configuré : ouvrez Réglages → Moteur avant d'installer un modèle.",
        );
        return;
      }

      await core.pullModel(
        active.endpoint,
        tag,
        (pct, statusText) => {
          onProgress?.(pct);
          taskCenter.update(taskId, { progress: pct, detail: statusText ?? `${pct}%` });
        },
        heretic,
        consent,
        selection,
        downloads,
      );
      taskCenter.done(taskId);
    } catch (e) {
      console.error("Pull failed", e);
      taskCenter.fail(taskId, String(e).replace(/^Error:\s*/, ""));
    } finally {
      await refreshHealth();
    }
  }

  async function handleCancelDownload() {
    try {
      await core.cancelPullModel();
    } catch (e) {
      echecVisible("Annulation du téléchargement")(e);
    } finally {
      await refreshHealth();
    }
  }

  async function handleDeleteModel(tag: string) {
    // Le fichier se supprime sur le disque, fournisseur actif ou non : sans
    // fournisseur configuré, la suppression ne faisait rien, sans un mot.
    const p = await core.listProviders().catch(() => []);
    const active = p.find((pr) => pr.is_active) ?? p[0];
    try {
      await core.deleteModel(active?.endpoint ?? "", tag);
    } catch (e) {
      const message = String(e).replace(/^Error:\s*/, "");
      console.error("Delete failed", e);
      void informer(message, "Suppression impossible");
      await refreshHealth();
      return;
    }

    if (active && health?.active_provider?.model === tag) {
      const remaining = installedModels.filter((m) => m !== tag);
      await core
        .configureProvider(active.endpoint, remaining[0] ?? null)
        .catch(echecVisible("Choix du modèle"));
    }

    await refreshHealth();
  }

  /** L'archivage retire le projet de toutes les listes ; s'il était ouvert, la
   *  conversation affichée part avec lui. */
  function oublierProjet(p: Project) {
    setProjects((prev) => prev.filter((x) => x.id !== p.id));
    setSessionsByProject((prev) => {
      const next = { ...prev };
      delete next[p.id];
      return next;
    });
    if (activeProject?.id === p.id) {
      setActiveProject(null);
      setSessions([]);
      setActiveSession(null);
    }
  }

  /** Utiliser un modèle installé dans la conversation, puis l'afficher. */
  async function choisirModelePourLeChat(tag: string) {
    try {
      const providers = await core.listProviders();
      const active = providers.find((p) => p.is_active) ?? providers[0];
      if (active) await core.configureProvider(active.endpoint, tag);
      setActiveView("chat");
    } catch (e) {
      echecVisible("Choix du modèle")(e);
    }
    await refreshHealth();
  }

  // Panel Resizing Logic
  function startDrag(panel: string) {
    return (e: React.PointerEvent) => {
      // Sans ceci le texte de la page se sélectionne pendant le geste, et ni
      // le curseur ni la poignée n'indiquent qu'on la tient.
      e.preventDefault();
      isDragging.current = panel;
      document.body.classList.add("locaryn-resizing");
      (e.target as HTMLElement).setPointerCapture(e.pointerId);
    };
  }

  function onPointerMove(e: React.PointerEvent) {
    const panel = isDragging.current;
    if (!panel) return;
    // Les panneaux de droite et du bas se mesurent depuis le bord opposé :
    // c'est la distance au bord, pas la position du curseur, qui donne leur
    // taille.
    if (panel === "leftW") setLeftW(clampPanel("leftW", e.clientX));
    else if (panel === "rightW") setRightW(clampPanel("rightW", window.innerWidth - e.clientX));
    else if (panel === "bottomH") setBottomH(clampPanel("bottomH", window.innerHeight - e.clientY));
  }

  /** Déplacer une séparation au clavier. Une poignée qui n'obéit qu'à la souris
   *  rend la taille du panneau inatteignable sans elle. Maj = pas de 40 px.
   *
   *  Le sens suit le geste : pour le panneau de droite, la flèche gauche
   *  pousse la séparation vers la gauche, donc l'agrandit. */
  function nudgePanel(panel: PanelKey) {
    return (e: React.KeyboardEvent) => {
      const step = e.shiftKey ? 40 : 8;
      const [less, more] =
        panel === "bottomH"
          ? (["ArrowDown", "ArrowUp"] as const)
          : panel === "rightW"
            ? (["ArrowRight", "ArrowLeft"] as const)
            : (["ArrowLeft", "ArrowRight"] as const);
      const delta = e.key === less ? -step : e.key === more ? step : 0;
      if (delta === 0) return;
      e.preventDefault();
      const setter = panel === "leftW" ? setLeftW : panel === "rightW" ? setRightW : setBottomH;
      setter((v) => clampPanel(panel, v + delta));
    };
  }

  function onPointerUp(e: React.PointerEvent) {
    if (isDragging.current) {
      (e.target as HTMLElement).releasePointerCapture(e.pointerId);
      isDragging.current = null;
      document.body.classList.remove("locaryn-resizing");
    }
  }

  if (gate === "checking") {
    return (
      <div className="locaryn-app locaryn-connect-wait">
        <span className="locaryn-eveil">Locaryn</span>
      </div>
    );
  }
  if (gate === "connect" && provisioning) {
    return <ConnectScreen provisioning={provisioning} onConnected={() => setGate("ready")} />;
  }

  return (
    <div
      className="locaryn-app locaryn-app-entree"
      data-ui={profile.mode}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      style={{ display: "flex", flexDirection: "column", height: "100vh", overflow: "hidden" }}
    >
      <AppDialogs />
      {profile.onboarded ? (
        <FirstRunPresentation />
      ) : (
        <Onboarding
          onInstallModel={(tag) => handleInstallModel(tag)}
          onInstallExtension={(source) => {
            setPendingInstall({ action: "install", source });
            setActiveView("settings");
          }}
        />
      )}
      <DownloadBubble visible={bulleTelechargement} onAnnuler={handleCancelDownload} />

      {corePickerFor && (
        <ChoixNoyau
          noyaux={installedCores}
          onChoisir={(noyau) => {
            setCorePickerFor(null);
            void createSessionWithCore(corePickerFor, noyau);
          }}
          onFermer={() => setCorePickerFor(null)}
        />
      )}

      <ProjectSettingsModal
        project={projectSettings}
        isOpen={projectSettings !== null}
        onClose={() => setProjectSettings(null)}
        onSave={async (updated) => {
          // Un refus remonte à la fenêtre, qui reste ouverte et le dit.
          const saved = await core.updateProject(updated.id, updated.name, updated.trust_level);
          setProjects((prev) => prev.map((p) => (p.id === saved.id ? saved : p)));
          if (activeProject?.id === saved.id) setActiveProject(saved);
          setProjectSettings(null);
        }}
      />

      {theme.settingsOpen && (
        <SettingsPanel
          theme={theme}
          onOpenFullSettings={() => setActiveView("settings")}
          activeProject={activeProject}
          activeSession={activeSession}
          onTrustLevelChange={async (level) => {
            if (!activeProject) return;
            try {
              const updated = await core.updateProject(activeProject.id, undefined, level);
              setActiveProject(updated);
              setProjects((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
            } catch (e) {
              echecVisible("Changement des autorisations")(e);
            }
          }}
          onProjectArchived={oublierProjet}
        />
      )}

      <div className="lc-corps">
        {leftOpen && (
          <>
            <div style={{ width: leftW, flex: "none" }}>
              <LeftPanel
                projects={projects}
                sessions={sessions}
                sessionsEnAttente={sessionsEnAttente}
                sessionsEnErreur={sessionsEnErreur}
                sessionsTerminees={sessionsTerminees}
                sessionsEnCours={sessionsEnCours}
                sessionsEnNommage={sessionsEnNommage}
                sessionsByProject={sessionsByProject}
                standaloneSessions={standaloneSessions}
                activeProject={activeProject}
                activeSession={activeSession}
                onSelectProject={handleSelectProject}
                onSelectSession={handleSelectSession}
                onNewSession={handleNewSession}
                onNewStandaloneChat={handleNewStandaloneChat}
                onAddProject={handleAddProject}
                onSessionArchived={handleArchiveSession}
                onSessionMoved={handleMoveSession}
                onSessionRenamed={handleRenameSession}
                onSessionRenamedByAi={handleRenameSessionByAi}
                onSessionsMerged={handleMergeSessions}
                onReplier={() => setLeftOpen(false)}
                activeView={activeView}
                onSelectView={(v) => choisirVue(v as typeof activeView)}
                activeCapabilities={activeCapabilities}
                installedExtensions={activeExtensions}
                onOpenProjectSettings={(p) => setProjectSettings(p)}
                onProjectArchived={oublierProjet}
              />
            </div>
            <div
              className="locaryn-resizer locaryn-resizer-v"
              onPointerDown={startDrag("leftW")}
              onKeyDown={nudgePanel("leftW")}
              role="separator"
              aria-orientation="vertical"
              aria-label="Largeur du panneau latéral"
              aria-valuenow={leftW}
              aria-valuemin={160}
              aria-valuemax={500}
              tabIndex={0}
            />
          </>
        )}

        <div className="lc-centre">
          <TopBar
            chat={activeView === "chat"}
            titre={
              activeView !== "chat"
                ? titreDeVue(activeView, activeExtensions)
                : activeSession?.ephemeral
                  ? "Conversation éphémère"
                  : activeSession?.title?.trim() || "Nouvelle conversation"
            }
            sessionId={activeSession?.id ?? null}
            dansUnProjet={activeProject !== null && activeProject.id !== freeProject?.id}
            mode={health?.mode ?? "local"}
            demo={health?.version.includes("demo") ?? false}
            provider={health?.active_provider ?? null}
            ephemere={activeSession?.ephemeral ?? false}
            replie={!leftOpen}
            espaceOuvert={workspace.open}
            terminalOuvert={showBottom}
            onDeplier={() => setLeftOpen(true)}
            onEspace={() => setWorkspaceOpen(!workspace.open)}
            onTerminal={() => setShowBottom((v) => !v)}
            onParametresModele={() => toggleTab("model")}
            onReglagesDuChat={() => theme.setSettingsOpen(true)}
            onEphemere={activeSession?.ephemeral ? handleNewStandaloneChat : handleNewEphemeralChat}
            onAnnulerTelechargement={handleCancelDownload}
          />
          <div className="lc-centre-corps">
            {/* Le chat reste monte quel que soit l'ecran ouvert : le demonter et le
            remonter a chaque aller-retour vers les reglages perdait la position
            de defilement et relancait le rendu de toute la conversation.
            `display: contents` le laisse occuper la rangee comme avant ; un
            autre ecran le masque sans le demonter. */}
            <div style={{ display: activeView === "chat" ? "contents" : "none" }}>
              <ChatPanel
                sessionId={activeSession?.id ?? null}
                projectId={activeProject?.id ?? null}
                connectionMode={health?.mode}
                coreName={
                  activeSession?.core_id
                    ? (installedCores.find((c) => c.id === activeSession.core_id)?.name ??
                      activeSession.core_id)
                    : null
                }
                onCreateSessionForPrompt={handleCreateSessionForPrompt}
                onFirstMessage={handlePremierMessage}
                attention={attention}
                onAttentionAnswer={(id, reponse) => void repondreAttention(id, reponse)}
                onAttentionDismiss={(id) => void ecarterAttention(id)}
                onAccordAttendu={noterAccord}
                onSessionMoved={(projectId) => {
                  if (activeSession) void handleMoveSession(activeSession, projectId);
                }}
                onOpenSettings={() => setActiveView("settings")}
                ephemeral={activeSession?.ephemeral ?? false}
                onNewChat={handleNewStandaloneChat}
                onAddProject={async () => {
                  const path = await pickFolder();
                  if (!path) return;
                  const dossier =
                    path
                      .replace(/[\\/]+$/, "")
                      .split(/[\\/]/)
                      .pop() ?? "projet";
                  // Annuler n'ajoute rien : `?? "projet"` créait le projet quand même.
                  const saisi = await demanderTexte("Nom du projet", dossier);
                  if (saisi === null) return;
                  handleAddProject(path, saisi.trim() || dossier);
                }}
                onOpenMarketplace={() => setActiveView("models")}
                activeCapabilities={activeCapabilities}
                extensions={activeExtensions}
              />
            </div>

            {/* Tout ecran autre que le chat s'affiche en page, a sa place, le rail a
            gauche : les marketplaces, les reglages, le compte, les studios.
            Une fenetre posee par-dessus le chat, avec sa marge et son voile,
            les faisait passer pour un detour — alors qu'on y reste pour
            comparer, lire, installer, regler. */}
            {activeView !== "chat" && (
              <main className="locaryn-page" aria-label={titreDeVue(activeView, activeExtensions)}>
                {activeView === "models" && (
                  <div className="locaryn-view-container">
                    <header className="lo-page-tete">
                      <h2>Catalogue</h2>
                    </header>
                    <ModelBrowser
                      onInstall={handleInstallModel}
                      onCancelInstall={handleCancelDownload}
                      onDelete={handleDeleteModel}
                      installed={installedModels}
                      activeCapabilities={activeCapabilities}
                      activeExtensions={activeExtensions}
                      onOpenTraining={() => setActiveView("training")}
                      onSelectModelForChat={(tag) => void choisirModelePourLeChat(tag)}
                      onLaunchAirllm={async (repo) => {
                        // Un refus remonte à la fiche du modèle, qui l'affiche.
                        await core.configureAirllmProvider(repo);
                        setActiveView("chat");
                        await refreshHealth();
                      }}
                    />
                  </div>
                )}

                {activeView === "extensions" && (
                  <div className="locaryn-view-container">
                    <div className="lo-page">
                      <header className="lo-page-tete">
                        <h2>Morphs</h2>
                      </header>
                      <ExtensionsSettings />
                    </div>
                  </div>
                )}

                {activeView === "installed" && (
                  <InstalledModelsView
                    installedModels={installedModels}
                    onSelectModelForChat={choisirModelePourLeChat}
                    onDeleteModel={handleDeleteModel}
                    onOpenMarketplace={() => setActiveView("models")}
                    extensions={activeExtensions}
                  />
                )}

                {activeView === "batch" && <BatchStudio />}

                {activeView === "figures" && (
                  <FiguresView
                    onOpenSession={(sess) => {
                      handleSelectSession(sess);
                      setActiveView("chat");
                    }}
                    onNewWithFigure={async (f) => {
                      // Une conversation neuve, confiée à la figure : ses consignes
                      // partent avec le premier message, sans que personne ait à les
                      // recopier.
                      try {
                        const project = freeProject ?? (await core.freeChatProject());
                        if (!freeProject) setFreeProject(project);
                        const sess = await core.createSession(project.id);
                        await core.attachFigure(sess.id, f.id);
                        setStandaloneSessions((prev) => [sess, ...prev]);
                        setActiveProject(null);
                        setActiveSession(sess);
                        setActiveView("chat");
                      } catch (e) {
                        echecVisible("Nouvelle conversation")(e);
                      }
                    }}
                  />
                )}

                {activeView === "studio" && <StudioView extensions={activeExtensions} />}

                {/* Plus dans le menu : on y arrive depuis le catalogue de modèles,
            sur lequel ce studio agit. */}
                {activeView === "training" && (
                  <ModelStudioView
                    onOpenMarketplace={() => setActiveView("models")}
                    onOpenSettings={() => setActiveView("settings")}
                  />
                )}

                {/* Un écran déclaré par une extension : l'application ne connaît pas
            son nom, elle sait seulement qu'une extension le revendique. */}
                <ExtensionScreen view={activeView} extensions={activeExtensions} />

                {activeView === "connectors" && (
                  <div className="locaryn-view-container">
                    <div className="lo-page">
                      <header className="lo-page-tete">
                        <h2>Connecteurs</h2>
                      </header>
                      <ConnectorsSettings />
                    </div>
                  </div>
                )}

                {activeView === "account" && (
                  <SettingsView
                    theme={theme}
                    projects={projects}
                    sessionsByProject={sessionsByProject}
                    standaloneSessions={standaloneSessions}
                    activeCapabilities={activeCapabilities}
                    initialSection="account"
                    onOpenSession={(session) => {
                      void handleSelectSession(session);
                      setActiveView("chat");
                    }}
                    onOpenMarketplace={() => setActiveView("models")}
                    onNavigate={(v) => choisirVue(v as typeof activeView)}
                    onProjectArchived={oublierProjet}
                  />
                )}

                {activeView === "settings" && (
                  <SettingsView
                    theme={theme}
                    projects={projects}
                    sessionsByProject={sessionsByProject}
                    standaloneSessions={standaloneSessions}
                    activeCapabilities={activeCapabilities}
                    onOpenSession={(session) => {
                      void handleSelectSession(session);
                      setActiveView("chat");
                    }}
                    onOpenMarketplace={() => setActiveView("models")}
                    onNavigate={(v) => choisirVue(v as typeof activeView)}
                    onProjectArchived={oublierProjet}
                  />
                )}
              </main>
            )}
          </div>
          {activeView === "chat" && showBottom && (
            <>
              <div
                className="locaryn-resizer locaryn-resizer-h"
                onPointerDown={startDrag("bottomH")}
                onKeyDown={nudgePanel("bottomH")}
                role="separator"
                aria-orientation="horizontal"
                aria-label="Hauteur du panneau du bas"
                aria-valuenow={bottomH}
                aria-valuemin={PANEL_LIMITS.bottomH.min}
                aria-valuemax={PANEL_LIMITS.bottomH.max}
                tabIndex={0}
              />
              <div
                style={{
                  height: bottomH,
                  width: "100%",
                  flex: "none",
                  display: "flex",
                  minHeight: 0,
                }}
              >
                <BottomPanel
                  cwd={activeProject?.path ?? null}
                  sessionId={activeSession?.id ?? null}
                  onFermer={() => setShowBottom(false)}
                />
              </div>
            </>
          )}
        </div>

        {/* La fenetre de mise a jour vit au-dessus de tout : elle ne s'affiche
          que lorsqu'il y a quelque chose a dire, et ce qu'elle dit vaut pour
          l'application entiere. */}
        <UpdateDialog />
        <SupportDialog />
        <Messages />
        {/* Micro, caméra, position… : demandés par l'app, pas par la bulle de Windows. */}
        <WebPermissionPrompt />
        {/* Un chargement refusé par la prudence choisie se dit dans une fenêtre. */}
        <ModeleTropLourd onOpenSettings={() => setActiveView("settings")} />

        {/* Right side panels for Chat view — ils appartiennent au chat, pas aux
            pages qui prennent sa place. */}
        {activeView === "chat" && (
          <>
            {workspace.open && (
              <div
                className="locaryn-resizer locaryn-resizer-v"
                onPointerDown={startDrag("rightW")}
                onKeyDown={nudgePanel("rightW")}
                role="separator"
                aria-orientation="vertical"
                aria-label="Largeur de l'espace de travail"
                aria-valuenow={rightW}
                aria-valuemin={PANEL_LIMITS.rightW.min}
                aria-valuemax={PANEL_LIMITS.rightW.max}
                tabIndex={0}
              />
            )}
            {/* Monté même fermé : une conversation dont le panneau est fermé
                ne coupe pas les terminaux ni le navigateur des autres. */}
            <div
              className="locaryn-right-dock"
              style={workspace.open ? { width: rightW } : { display: "none" }}
            >
              <WorkspacePanel projectPath={activeProject?.path ?? null} />
            </div>
          </>
        )}
      </div>
    </div>
  );
}
