import { convertFileSrc } from "@tauri-apps/api/core";
import {
  type CloudModel,
  type CloudProvider,
  type CloudProviderStatus,
  type CloudUsage,
  type ConnectionInfo,
  type TachesDistantes,
  core,
} from "./core";
import { pickAnyFile } from "./dialog";
import { type GenreMessage, afficherMessage } from "./messages";
import { getProfile } from "./profile";

/**
 * Interface d'interaction exposée à tous les scripts et Web Components de plugins.
 * Disponible sur `window.locaryn` ou injectée dans les contextes de slots.
 */
export interface LocarynPluginAPI {
  version: string;
  /** Où ce panneau tourne : `desktop`, `mobile` ou `web`.
   *
   *  Une extension peut déclarer une contribution par plateforme, avec son
   *  propre fichier et sa propre balise. Mais un panneau unique qui s'adapte
   *  reste souvent plus simple à tenir que trois panneaux qui divergent — et
   *  pour ça il lui faut savoir où il est. */
  surface: "desktop" | "mobile" | "web";
  chat: {
    getText: () => string;
    setText: (text: string) => void;
    /** Texte provisoire affiché grisé dans le champ, non modifiable, tant
     *  qu'il n'est pas validé : une dictée en cours, par exemple. `null` le
     *  retire et rend la main ; l'extension pose alors le texte définitif
     *  avec `setText`. */
    setDraft: (text: string | null) => void;
    insertText: (text: string) => void;
    submit: () => void;
    getSessionId: () => string | null;
    appendMessage: (role: "user" | "assistant", content: string) => Promise<void>;
    appendAssistantMessage: (content: string) => Promise<void>;
    /** Let an extension consume a composer message before the native agent. */
    onSubmit: (handler: (text: string) => boolean | Promise<boolean>) => () => void;
  };
  files: {
    /** Convert a host-owned path to a URL usable by an extension web component. */
    assetUrl: (path: string) => string;
    /** Faire choisir un fichier par la fenêtre du système : son chemin, ou
     *  `null` si la personne renonce. Un panneau ne lit pas le disque lui-même ;
     *  il passe ce chemin à l'outil de son morph. Absent d'une application plus
     *  ancienne : tester `typeof app.files.pick`. */
    pick: (options: { label: string; extensions: string[] }) => Promise<string | null>;
  };
  audio: {
    isRecordingSupported: () => boolean;
  };
  tools: {
    invoke: (toolName: string, input: string | Record<string, unknown>) => Promise<unknown>;
  };
  /** Alias à plat de `tools.invoke`, pour les panneaux qui appellent
   *  `api.invokeExtensionTool(...)` directement plutôt que `api.tools.invoke(...)`.
   *
   *  Une dizaine de morphs publiés — 3d-gen, model-training, music-gen,
   *  rag-qa, ssh, text-analysis, translation, video-gen, vision-ocr,
   *  voice-tts — appellent cette forme, probablement issue d'un même gabarit
   *  de génération de panneau qui n'a jamais suivi le pont vers sa forme
   *  imbriquée actuelle. Son absence faisait échouer leur garde d'entrée
   *  (`if (!api.invokeExtensionTool) throw ...`) avant même toute tentative
   *  d'appel réel, quel que soit l'outil visé (Locaryn/Locaryn#10). Republier
   *  ces dix paquets fixerait la cause, mais casserait tout de suite tous les
   *  bundles déjà installés d'ici là ; cet alias les fait marcher sans
   *  attendre une nouvelle release de chacun. */
  invokeExtensionTool: (toolName: string, input: Record<string, unknown>) => Promise<unknown>;
  /** Le serveur Locaryn auquel ce poste est connecté.
   *
   *  Un panneau qui doit parler à son double sur le serveur passe par ici :
   *  la demande part avec le compte de la personne, et le serveur sait qui
   *  demande. Le panneau n'ouvre jamais de connexion lui-même. */
  server: {
    /** `client`, `server` ou `local`, et l'adresse du serveur s'il y en a un. */
    connection: () => Promise<ConnectionInfo>;
    /** Un outil d'extension exécuté sur le serveur. Sans serveur, localement. */
    invokeTool: (toolName: string, input: Record<string, unknown>) => Promise<unknown>;
  };
  /** Le catalogue distant qu'apporte cette extension.
   *
   *  Un panneau d'extension ne touche jamais à la clé : il demande à l'hôte
   *  de l'écrire dans le trousseau du système, et apprend seulement qu'elle
   *  existe. Sans cette asymétrie, installer une extension reviendrait à lui
   *  confier de quoi dépenser l'argent de son utilisateur. */
  providers: {
    /** Tous les catalogues distants actifs, celui de cette extension compris. */
    list: () => Promise<CloudProvider[]>;
    /** Écrire la clé. Elle ne ressort jamais du trousseau. */
    setKey: (provider: string, key: string) => Promise<void>;
    clearKey: (provider: string) => Promise<void>;
    /** La liste des modèles, relue chez le fournisseur quand elle a vieilli. */
    models: (provider: string, refresh?: boolean) => Promise<CloudModel[]>;
    /** Activer un modèle pour la conversation. */
    select: (provider: string, model: string) => Promise<void>;
    /** La passerelle locale répond-elle ? */
    status: (provider: string) => Promise<CloudProviderStatus>;
    /** La démarrer avec la commande déclarée par le manifeste — et aucune
     *  autre : le panneau ne choisit pas ce qui s'exécute. */
    start: (provider: string) => Promise<CloudProviderStatus>;
    /** L'installer avec la commande déclarée par le manifeste. */
    install: (provider: string) => Promise<string>;
    /** L'arrêter avec la commande déclarée par le manifeste. */
    stop: (provider: string) => Promise<CloudProviderStatus>;
    /** Ouvrir son tableau de bord dans le navigateur du système. */
    openDashboard: (provider: string) => Promise<string>;
    /** Le compte de la passerelle locale : `status`, `login`, `logout`, ou
     *  `code` (le code de la page de connexion, passé en troisième argument).
     *  L'hôte relaie vers `{api_url}/auth/{action}` sur la boucle locale. */
    account: (
      provider: string,
      action: "status" | "login" | "logout" | "code",
      code?: string,
    ) => Promise<Record<string, unknown>>;
    /** Les limites d'utilisation que le manifeste publie (`usage_url` ou
     *  `usage_command`), `null` s'il n'en publie pas. */
    usage: (provider: string) => Promise<CloudUsage | null>;
    /** Les tâches de fond de l'application (tri de la mémoire, nommage) que ce
     *  fournisseur a le droit de faire. Coupées par défaut. */
    backgroundTasks: (provider: string) => Promise<TachesDistantes>;
    setBackgroundTasks: (provider: string, reglages: TachesDistantes) => Promise<void>;
  };
  ui: {
    showToast: (message: string, type?: "info" | "success" | "warning" | "error") => void;
    dispatchAction: (actionId: string, payload?: unknown) => void;
    /** L'interface que la personne a choisie : `simple` pour qui débute,
     *  `expert` sinon. Un panneau s'en sert pour taire ses réglages fins. */
    mode: () => "simple" | "expert";
  };
  models: {
    /** Télécharger un modèle de catalogue, comme le bouton du marketplace :
     *  `tag` est l'adresse du fichier principal, `downloads` ses compagnons.
     *  La progression s'affiche dans la bulle et le centre de tâches ; la
     *  promesse se résout à la fin. */
    install: (spec: {
      tag: string;
      downloads?: { url: string; file: string; label?: string }[];
    }) => Promise<void>;
    /** Le modèle de la conversation et ceux qu'on peut lui donner, comme le
     *  sélecteur du composeur. Échoue tant qu'aucune conversation n'est
     *  affichée. */
    list: () => Promise<ChatModels>;
    /** Changer le modèle de la conversation, comme le sélecteur du composeur. */
    select: (tag: string) => Promise<void>;
  };
  events: {
    on: (eventName: string, handler: (data: unknown) => void) => () => void;
    emit: (eventName: string, data?: unknown) => void;
  };
  /** Les réglages que la personne a posés dans « Régler » (les champs de
   *  `ui_contributions.settings_sections`). Un morph d'interface seule n'a
   *  pas de serveur pour les lire dans son dossier : il les demande ici,
   *  par le nom de son manifeste. */
  settings: {
    get: (extension: string) => Promise<Record<string, unknown>>;
  };
}

/** Le modèle actif de la conversation et les modèles installés. */
export interface ChatModels {
  active: string;
  installed: string[];
}

/** Ce que le composeur affiché prête aux panneaux pour le choix du modèle. */
interface ModelContext {
  list: () => ChatModels;
  select: (tag: string) => Promise<void>;
}

/** L'hôte installe le modèle demandé par un panneau, avec son centre de tâches. */
export const MODEL_INSTALL_EVENT = "locaryn:plugin-install-model";

export interface PluginModelInstallRequest {
  tag: string;
  downloads?: { url: string; file: string; label?: string }[];
  resolve: () => void;
  reject: (e: Error) => void;
}

class PluginBridgeManager {
  private currentInputGetter: (() => string) | null = null;
  private currentInputSetter: ((text: string) => void) | null = null;
  private currentSubmitter: (() => void) | null = null;
  private currentSessionId: string | null = null;
  private currentDraftSetter: ((text: string | null) => void) | null = null;
  private submitHandlers = new Set<(text: string) => boolean | Promise<boolean>>();
  private modelContext: ModelContext | null = null;
  private eventListeners: Map<string, Set<(data: unknown) => void>> = new Map();

  constructor() {
    this.setupGlobalAPI();
  }

  public registerChatContext(
    getText: () => string,
    setText: (text: string) => void,
    submit: () => void,
    sessionId: string | null = null,
    setDraft: ((text: string | null) => void) | null = null,
  ) {
    this.currentInputGetter = getText;
    this.currentInputSetter = setText;
    this.currentSubmitter = submit;
    this.currentSessionId = sessionId;
    this.currentDraftSetter = setDraft;
  }

  /** Le composeur affiché prête son choix de modèle ; `null` le retire. */
  public registerModelContext(context: ModelContext | null) {
    this.modelContext = context;
  }

  public unregisterChatContext() {
    this.currentInputGetter = null;
    this.currentInputSetter = null;
    this.currentSubmitter = null;
    this.currentSessionId = null;
    this.currentDraftSetter = null;
  }

  /** Prévenir les extensions d'un événement de l'application (`chat.reply`…). */
  public emit(eventName: string, data?: unknown): void {
    for (const fn of this.eventListeners.get(eventName) ?? []) {
      try {
        fn(data);
      } catch (err) {
        console.error(`[Locaryn Plugin Bridge] Error in listener for ${eventName}:`, err);
      }
    }
  }

  public async dispatchSubmit(text: string): Promise<boolean> {
    for (const handler of [...this.submitHandlers]) {
      try {
        if (await handler(text)) return true;
      } catch (error) {
        console.error("[Locaryn Plugin Bridge] submit handler failed:", error);
      }
    }
    return false;
  }

  private setupGlobalAPI() {
    const api: LocarynPluginAPI = {
      version: "1.0.0",
      surface: "desktop",
      chat: {
        getText: () => this.currentInputGetter?.() ?? "",
        setText: (text: string) => {
          this.currentInputSetter?.(text);
        },
        setDraft: (text: string | null) => {
          // Sans composeur capable d'afficher un brouillon, le texte arrive
          // quand même, en clair.
          if (this.currentDraftSetter) this.currentDraftSetter(text);
          else if (text !== null) this.currentInputSetter?.(text);
        },
        insertText: (text: string) => {
          if (!this.currentInputSetter) return;
          const current = this.currentInputGetter?.() ?? "";
          if (!current) {
            this.currentInputSetter(text);
          } else {
            this.currentInputSetter(`${current} ${text}`);
          }
        },
        submit: () => {
          this.currentSubmitter?.();
        },
        getSessionId: () => this.currentSessionId,
        appendMessage: async (role: "user" | "assistant", content: string) => {
          const sessionId = this.currentSessionId;
          if (!sessionId) throw new Error("Aucune conversation active.");
          await core.appendChatMessage(sessionId, role, content);
          window.dispatchEvent(
            new CustomEvent("locaryn:chat-message", {
              detail: { sessionId, role, content },
            }),
          );
        },
        appendAssistantMessage: async (content: string) => {
          const sessionId = this.currentSessionId;
          if (!sessionId) throw new Error("Aucune conversation active.");
          await core.appendAssistantMessage(sessionId, content);
          window.dispatchEvent(
            new CustomEvent("locaryn:chat-message", {
              detail: { sessionId, role: "assistant", content },
            }),
          );
        },
        onSubmit: (handler: (text: string) => boolean | Promise<boolean>) => {
          this.submitHandlers.add(handler);
          return () => this.submitHandlers.delete(handler);
        },
      },
      files: {
        assetUrl: (path: string) => {
          if (path.startsWith("data:") || /^[a-z][a-z0-9+.-]*:\/\//i.test(path)) return path;
          return convertFileSrc(path.replace(/\\/g, "/"));
        },
        pick: ({ label, extensions }) => pickAnyFile(label, extensions),
      },
      audio: {
        isRecordingSupported: () => {
          return (
            typeof window !== "undefined" &&
            !!(
              navigator.mediaDevices?.getUserMedia ||
              (window as unknown as { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition
            )
          );
        },
      },
      tools: {
        invoke: async (toolName: string, input: string | Record<string, unknown>) => {
          const args =
            typeof input === "string"
              ? (() => {
                  try {
                    return JSON.parse(input) as Record<string, unknown>;
                  } catch {
                    return { text: input };
                  }
                })()
              : input;
          return core.invokeExtensionTool(toolName, args);
        },
      },
      invokeExtensionTool: (toolName: string, input: Record<string, unknown>) =>
        core.invokeExtensionTool(toolName, input),
      server: {
        connection: () => core.connectionInfo(),
        invokeTool: (toolName: string, input: Record<string, unknown>) =>
          core.invokeServerTool(toolName, input),
      },
      providers: {
        list: () => core.cloudProviders(),
        setKey: (provider: string, key: string) => core.cloudProviderSetKey(provider, key),
        clearKey: (provider: string) => core.cloudProviderClearKey(provider),
        models: (provider: string, refresh?: boolean) =>
          core.cloudProviderModels(provider, refresh),
        status: (provider: string) => core.cloudProviderStatus(provider),
        start: (provider: string) => core.cloudProviderStart(provider),
        install: (provider: string) => core.cloudProviderInstall(provider),
        stop: (provider: string) => core.cloudProviderStop(provider),
        openDashboard: (provider: string) => core.cloudProviderOpenDashboard(provider),
        account: (
          provider: string,
          action: "status" | "login" | "logout" | "code",
          code?: string,
        ) => core.cloudProviderAccount(provider, action, code),
        usage: (provider: string) => core.cloudUsageOf(provider),
        backgroundTasks: (provider: string) => core.tachesDistantes(provider),
        setBackgroundTasks: (provider: string, reglages: TachesDistantes) =>
          core.tachesDistantesEcrire(provider, reglages),
        select: async (provider: string, model: string) => {
          await core.cloudProviderSelect(provider, model);
          // Le sélecteur de modèle du chat écoute : sans ce signal, le nom
          // affiché sous le champ de saisie resterait celui d'avant.
          window.dispatchEvent(
            new CustomEvent("locaryn:cloud-model-selected", { detail: { provider, model } }),
          );
        },
      },
      ui: {
        showToast: (message: string, type: GenreMessage = "info") => afficherMessage(message, type),
        dispatchAction: (actionId: string, payload?: unknown) => {
          window.dispatchEvent(
            new CustomEvent(`locaryn:action:${actionId}`, {
              detail: payload,
            }),
          );
        },
        mode: () => getProfile().mode,
      },
      models: {
        install: (spec) =>
          new Promise<void>((resolve, reject) => {
            window.dispatchEvent(
              new CustomEvent(MODEL_INSTALL_EVENT, {
                detail: { ...spec, resolve, reject },
              }),
            );
          }),
        list: async () => {
          if (!this.modelContext) throw new Error("Aucune conversation affichée.");
          return this.modelContext.list();
        },
        select: async (tag: string) => {
          if (!this.modelContext) throw new Error("Aucune conversation affichée.");
          await this.modelContext.select(tag);
        },
      },
      settings: {
        get: async (extension: string) => {
          const installees = await core.listExtensions();
          const cible = installees.find((e) => e.name === extension);
          if (!cible) throw new Error(`Extension « ${extension} » non installée.`);
          return (await core.getExtensionConfig(cible.id)).values;
        },
      },
      events: {
        on: (eventName: string, handler: (data: unknown) => void) => {
          if (!this.eventListeners.has(eventName)) {
            this.eventListeners.set(eventName, new Set());
          }
          this.eventListeners.get(eventName)?.add(handler);
          return () => {
            this.eventListeners.get(eventName)?.delete(handler);
          };
        },
        emit: (eventName: string, data?: unknown) => {
          const listeners = this.eventListeners.get(eventName);
          if (listeners) {
            for (const fn of listeners) {
              try {
                fn(data);
              } catch (err) {
                console.error(`[Locaryn Plugin Bridge] Error in listener for ${eventName}:`, err);
              }
            }
          }
        },
      },
    };

    if (typeof window !== "undefined") {
      (window as unknown as { locaryn?: LocarynPluginAPI }).locaryn = api;
      (window as unknown as { LocarynPluginAPI?: LocarynPluginAPI }).LocarynPluginAPI = api;
    }
  }
}

export const pluginBridge = new PluginBridgeManager();
