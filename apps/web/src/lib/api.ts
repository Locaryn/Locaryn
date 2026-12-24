/**
 * Ce que le navigateur demande au service : une fonction par action. Le
 * transport est dans `http.ts`, les formes de données dans `types.ts`.
 *
 * Les interfaces d'extensions reçoivent cet objet : ses noms sont un contrat.
 */

import type { AttentionItem, EtatCommandeOuverte } from "@locaryn/ui-chat";
import { type TrustLevel, echecJournalise } from "@locaryn/ui-core";
import type { EvenementReponse, EvenementTelechargement } from "./evenements";
import {
  http,
  ErreurService,
  demander,
  garderSession,
  lireFlux,
  lireSession,
  oublierSession,
} from "./http";
import type {
  Artefact,
  CatalogueEntry,
  CatalogueMarketplace,
  Conversation,
  DemandeAccord,
  DevicesReport,
  ExtensionInstallee,
  Figure,
  FigureDraft,
  FigureSession,
  GroupeMemoire,
  InfoService,
  MarketplaceDownload,
  MediaModel,
  MediaResult,
  MessageEnregistre,
  MesureContexte,
  ModelPullProgress,
  MonCompte,
  PorteeAccord,
  Projet,
  SessionTrust,
  SousAgent,
  Souvenir,
  TokenInfo,
} from "./types";

/** Le chemin interne du projet qui range les conversations libres. */
const PROJET_LIBRE = "__locaryn_free_chats__";

interface LigneProjet {
  id: string;
  path?: string;
  name?: string;
}

interface LigneSession {
  id: string;
  project_id: string;
  title: string | null;
  last_message_at: string | null;
  created_at: string;
}

const enc = encodeURIComponent;
const cheminCommande = (id: string, commande: string) =>
  `/v1/sessions/${enc(id)}/commands/${enc(commande)}`;
const poster = <T>(chemin: string, body?: unknown) => http<T>(chemin, { method: "POST", body });
const effacer = (chemin: string) => http<void>(chemin, { method: "DELETE" });

/** La plus récente en tête ; sans message, sa création fait foi. */
function parRecence(sessions: LigneSession[]): Conversation[] {
  const quand = (s: LigneSession) => s.last_message_at ?? s.created_at;
  return [...sessions]
    .sort((a, b) => quand(b).localeCompare(quand(a)))
    .map((s) => ({
      id: s.id,
      title: s.title?.trim() || "Nouvelle conversation",
      project_id: s.project_id,
      last_message_at: s.last_message_at,
    }));
}

const listerProjets = () => http<LigneProjet[]>("/v1/projects");

async function projetLibre(): Promise<string> {
  const existant = (await listerProjets()).find((p) => p.path === PROJET_LIBRE);
  if (existant) return existant.id;
  const cree = await poster<{ id: string }>("/v1/projects", {
    path: PROJET_LIBRE,
    name: "Conversations libres",
    trust_level: "sandbox",
  });
  return cree.id;
}

async function revoquerIci(): Promise<void> {
  const { devices } = await api.listDevices();
  const ici = devices.find((d) => d.current);
  if (ici) await api.revokeToken(ici.token_id);
}

/** Le résultat d'un outil d'extension : du JSON s'il en rend, sinon son texte. */
function lireRetourOutil(retour: { text?: string }): unknown {
  if (typeof retour.text !== "string") return retour;
  try {
    return JSON.parse(retour.text);
  } catch {
    // Du texte ordinaire : c'est une réponse valable.
    return retour.text;
  }
}

export const api = {
  // ── Le service et le compte ──
  info: () => http<InfoService>("/v1/info"),

  async signIn(username: string, password: string): Promise<void> {
    const r = await poster<{ token: string; user?: { username?: string; role?: string } }>(
      "/v1/auth/login",
      { username, password, label: "navigateur" },
    );
    garderSession({
      token: r.token,
      username: r.user?.username ?? username,
      role: r.user?.role ?? "member",
    });
  },

  /** Ferme la session côté service aussi : un jeton oublié ici y restait valable. */
  async signOut(): Promise<void> {
    if (lireSession()) await revoquerIci().catch(echecJournalise("Fin de session côté service"));
    oublierSession();
  },

  me: () => http<MonCompte>("/v1/auth/me"),
  changePassword: (current: string, nouveau: string) =>
    poster<void>("/v1/auth/password", { current, nouveau }),

  // ── Clés d'API et appareils ──
  providerApi: () =>
    http<{ enabled: boolean; local_url: string; network_url: string | null }>("/v1/provider-api"),
  listTokens: () => http<TokenInfo[]>("/v1/auth/tokens"),
  listDevices: () => http<DevicesReport>("/v1/auth/devices"),
  /** La clé en clair n'existe que dans cette réponse. */
  createToken: (label: string, expiresInDays: number | null) =>
    poster<{ id: string; token: string; expires_at: string | null }>("/v1/auth/tokens", {
      label,
      expires_in_days: expiresInDays ?? 0,
    }),
  revokeToken: (id: string) => effacer(`/v1/auth/tokens/${enc(id)}`),

  // ── Autorisations ──
  sessionTrust: (id: string) => http<SessionTrust>(`/v1/sessions/${enc(id)}/trust`),
  setSessionTrust: (id: string, trust: TrustLevel | null) =>
    poster<{ effective: TrustLevel }>(`/v1/sessions/${enc(id)}/trust`, { trust }),
  async defaultTrust(): Promise<TrustLevel> {
    return (await http<{ default_trust: TrustLevel }>("/v1/assistance/default-trust"))
      .default_trust;
  },
  async setDefaultTrust(trust: TrustLevel): Promise<TrustLevel> {
    const r = await poster<{ default_trust: TrustLevel }>("/v1/assistance/default-trust", {
      default_trust: trust,
    });
    return r.default_trust;
  },

  // ── Conversations ──
  async listConversations(): Promise<Conversation[]> {
    const libre = (await listerProjets()).find((p) => p.path === PROJET_LIBRE);
    return libre ? api.listProjectConversations(libre.id) : [];
  },
  async listProjects(): Promise<Projet[]> {
    return (await listerProjets())
      .filter((p) => p.path !== PROJET_LIBRE)
      .map((p) => ({ id: p.id, name: p.name ?? "Projet" }));
  },
  async listProjectConversations(projet: string): Promise<Conversation[]> {
    return parRecence(await http<LigneSession[]>(`/v1/projects/${enc(projet)}/sessions`));
  },
  /** Ce qui a été rangé, tous projets confondus. */
  async listArchived(): Promise<Conversation[]> {
    const listes = await Promise.all(
      (await listerProjets()).map((p) =>
        http<LigneSession[]>(`/v1/projects/${enc(p.id)}/archived`),
      ),
    );
    return parRecence(listes.flat());
  },
  async newConversation(projet?: string): Promise<{ id: string }> {
    return poster(`/v1/projects/${enc(projet ?? (await projetLibre()))}/sessions`, {
      ephemeral: false,
    });
  },
  renameConversation: (id: string, title: string) =>
    poster<void>(`/v1/sessions/${enc(id)}/title`, { title }),
  archiveConversation: (id: string, archived: boolean) =>
    poster<void>(`/v1/sessions/${enc(id)}/archive`, { archived }),
  deleteConversation: (id: string) => effacer(`/v1/sessions/${enc(id)}`),

  messages: (id: string) => http<MessageEnregistre[]>(`/v1/sessions/${enc(id)}/messages`),
  artifacts: (id: string) => http<Artefact[]>(`/v1/sessions/${enc(id)}/artifacts`),
  /** L'adresse locale d'un artefact : la balise `<img>` ne sait pas s'authentifier. */
  async artifactUrl(id: string): Promise<string> {
    return URL.createObjectURL(await (await demander(`/v1/artifacts/${enc(id)}/raw`)).blob());
  },

  // ── Une réponse ──
  async *send(
    id: string,
    message: { content: string; images?: string[] },
    signal: AbortSignal,
  ): AsyncGenerator<EvenementReponse> {
    // `questions` : cette page sait poser les questions du modèle.
    // `must_exist` : elle préfère un refus à une réponse que rien ne garderait.
    const body = { ...message, questions: true, must_exist: true };
    yield* lireFlux<EvenementReponse>(
      await demander(`/v1/sessions/${enc(id)}/messages`, { method: "POST", body, signal }),
    );
  },
  /** La réponse qu'un autre écran a demandée, depuis son début ; `null` si rien ne tourne. */
  async follow(id: string, signal: AbortSignal): Promise<AsyncGenerator<EvenementReponse> | null> {
    const r = await demander(`/v1/sessions/${enc(id)}/live`, { signal });
    return r.status === 204 ? null : lireFlux<EvenementReponse>(r);
  },
  cancel: (id: string) => poster<void>(`/v1/sessions/${enc(id)}/cancel`),
  /** Remettre un message au modèle qui travaille : il le lit à sa prochaine étape. */
  deposit: (id: string, courrier: { id: string; text: string }) =>
    poster<void>(`/v1/sessions/${enc(id)}/mailbox`, courrier),
  /** Le reprendre ; faux s'il est déjà lu. */
  async withdraw(id: string, courrier: string): Promise<boolean> {
    const r = await http<{ withdrawn: boolean }>(
      `/v1/sessions/${enc(id)}/mailbox/${enc(courrier)}`,
      { method: "DELETE" },
    );
    return r.withdrawn;
  },
  answerApproval: (demande: DemandeAccord, allow: boolean, scope: PorteeAccord) =>
    poster<void>("/v1/approvals", {
      call_id: demande.call_id,
      tool: demande.tool,
      decision: allow ? "allow" : "deny",
      scope,
    }),

  /** L'équipe de sous-agents au travail ; vide quand il n'y en a pas. */
  subAgents: (id: string) => http<SousAgent[]>(`/v1/sessions/${enc(id)}/agents`),

  // ── Les commandes laissées ouvertes ──
  /** Où en est la commande ; `null` quand elle est finie. */
  async openCommand(id: string, commande: string): Promise<EtatCommandeOuverte | null> {
    try {
      return await http<EtatCommandeOuverte>(cheminCommande(id, commande));
    } catch (e) {
      if (e instanceof ErreurService && e.statut === 404) return null;
      throw e;
    }
  },
  answerCommand: (id: string, commande: string, reponse: { text?: string; keys?: string[] }) =>
    poster<void>(cheminCommande(id, commande), reponse),
  stopCommand: (id: string, commande: string) => effacer(cheminCommande(id, commande)),

  // ── Les questions du modèle ──
  attention: () => http<AttentionItem[]>("/v1/attention"),
  answerAttention: (id: string, reponse: { choice?: string | null; text?: string | null }) =>
    poster<void>(`/v1/attention/${enc(id)}`, reponse),
  dismissAttention: (id: string) => effacer(`/v1/attention/${enc(id)}`),

  /** Retire le dernier échange ; rend ce que la personne avait écrit. */
  async rewind(id: string): Promise<string | null> {
    return (await poster<{ content: string | null }>(`/v1/sessions/${enc(id)}/rewind`)).content;
  },
  context: (id: string) => http<MesureContexte>(`/v1/sessions/${enc(id)}/context`),
  compress: (id: string) => poster<{ removed: number }>(`/v1/sessions/${enc(id)}/compress`),
  suggestions: (answer: string, question: string) =>
    poster<string[]>("/v1/suggestions", { answer, question }),
  /** Le texte d'un document (PDF compris), tiré par le service. */
  async documentText(nom: string, donnees: string): Promise<string> {
    return (await poster<{ texte: string }>("/v1/documents/text", { nom, donnees })).texte;
  },

  // ── Extensions ──
  listExtensions: () => http<ExtensionInstallee[]>("/v1/extensions"),
  async extensionCatalog(query = ""): Promise<CatalogueEntry[]> {
    const q = query.trim() ? `?q=${enc(query.trim())}` : "";
    return (await http<{ entries: CatalogueEntry[] }>(`/v1/extensions/catalog${q}`)).entries;
  },
  installExtension: (source: string) =>
    poster<ExtensionInstallee>("/v1/extensions/install", { source }),
  /** Lire un fichier texte déclaré par une extension, son interface par exemple. */
  readExtensionAsset: (extension: string, assetPath: string) =>
    poster<string>("/v1/extensions/asset", { extension_id: extension, asset_path: assetPath }),
  async invokeExtensionTool(tool: string, args: Record<string, unknown>): Promise<unknown> {
    return lireRetourOutil(await poster<{ text?: string }>(`/v1/tools/${enc(tool)}`, args));
  },
  setExtensionEnabled: (name: string, enabled: boolean) =>
    poster<void>(`/v1/extensions/${enc(name)}/${enabled ? "enable" : "disable"}`),
  removeExtension: (name: string) => effacer(`/v1/extensions/${enc(name)}`),

  // ── Modèles ──
  /** Le modèle de conversation en service ; `null` s'il n'y en a pas. */
  async activeModel(): Promise<string | null> {
    const liste = await http<{ is_active: boolean; model: string | null }[]>("/v1/providers");
    return liste.find((p) => p.is_active)?.model ?? null;
  },
  async listModels(): Promise<string[]> {
    return ((await http<{ data?: { id: string }[] }>("/v1/models")).data ?? []).map((m) => m.id);
  },
  async listMediaModels(kind: "audio"): Promise<MediaModel[]> {
    const r = await http<{ details?: MediaModel[]; models?: string[] }>(
      `/v1/media/models?kind=${enc(kind)}`,
    );
    return r.details ?? (r.models ?? []).map((name) => ({ name, ready: true, missing: [] }));
  },
  marketplace: () => http<CatalogueMarketplace>("/v1/marketplace"),
  /** Télécharge un modèle, et les fichiers sans lesquels il ne se charge pas. */
  async pullModel(
    url: string,
    onProgress: (p: ModelPullProgress) => void,
    companions?: MarketplaceDownload[],
  ): Promise<{ name: string; size: number }> {
    const body = { url, companions: companions ?? [] };
    const flux = lireFlux<EvenementTelechargement>(
      await demander("/v1/models/pull", { method: "POST", body }),
    );
    for await (const ev of flux) {
      if (ev.error) throw new Error(ev.error);
      if (ev.done) return { name: ev.name ?? "", size: ev.size ?? 0 };
      onProgress({
        downloaded: ev.downloaded ?? 0,
        total: ev.total ?? null,
        percentage: ev.percentage ?? null,
        message: ev.message ?? null,
      });
    }
    throw new Error("Le service n'a pas confirmé la fin du téléchargement.");
  },
  removeModel: (name: string) => effacer(`/v1/models/${enc(name)}`),
  generateAudio: (args: { model: string; text: string; speed?: number; language?: string }) =>
    poster<MediaResult>("/v1/media/audio", args),

  // ── Mémoire ──
  listMemory: () => http<Souvenir[]>("/v1/memory"),
  remember: (group: GroupeMemoire, title: string, detail = "") =>
    poster<Souvenir>("/v1/memory", { group, title, detail }),
  renameMemory: (id: string, title: string) =>
    http<void>(`/v1/memory/${enc(id)}/title`, { method: "PUT", body: { title } }),
  forget: (id: string) => effacer(`/v1/memory/${enc(id)}`),

  // ── Figures ──
  listFigures: () => http<Figure[]>("/v1/figures"),
  saveFigure: ({ usesMemory, tools, ...f }: FigureDraft) =>
    poster<Figure>("/v1/figures", {
      ...f,
      uses_memory: usesMemory,
      tools: tools
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean),
    }),
  deleteFigure: (id: string) => effacer(`/v1/figures/${enc(id)}`),
  figureSessions: (id: string) => http<FigureSession[]>(`/v1/figures/${enc(id)}/sessions`),
  /** Ouvre une conversation neuve tenue par la figure. */
  async startFigureChat(figure: string): Promise<string> {
    const { id } = await api.newConversation();
    await poster<void>(`/v1/sessions/${enc(id)}/figure`, { figure_id: figure });
    return id;
  },
};
