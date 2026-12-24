import type {
  CatalogueExtensions,
  CatalogueMarketplace,
  Coeur,
  FigureDraft,
  MobileStatus,
  ServeurConnu,
} from "./core";
import {
  type Arret,
  jouerScenario,
  lireEquipe,
  attendre as sleep,
  trancherEquipe,
} from "./demoScenarios";

/** Les serveurs simulés. `?depart=neuf` n'en connaît aucun, `?depart=deconnecte`
 *  en connaît deux sans session : les écrans d'avant la conversation se
 *  travaillent ainsi dans un navigateur. */
const depart = new URLSearchParams(window.location.search).get("depart");
const demoServeurs: ServeurConnu[] =
  depart === "neuf"
    ? []
    : [
        { key_id: "atelier", name: "Atelier Vasseur", address: "192.168.1.50:7474", active: true },
        { key_id: "maison", name: "Maison", address: "192.168.1.20:7474", active: false },
      ];
let demoSession = depart === null;

function demoStatut(): MobileStatus {
  const actif = demoServeurs.find((s) => s.active);
  return {
    server_key: actif?.key_id ?? null,
    server_name: actif?.name ?? null,
    travelling: false,
    signed_in: demoSession,
    servers: demoServeurs.length,
  };
}

function demoChoisir(cle: string): MobileStatus {
  for (const s of demoServeurs) s.active = s.key_id === cle;
  return demoStatut();
}

/** Ajouter un serveur, ou reprendre celui qui porte déjà ce nom. */
function demoAjouter(nom: string, address: string): MobileStatus {
  const connu = demoServeurs.find((s) => s.name === nom);
  if (!connu) demoServeurs.push({ key_id: nom, name: nom, address, active: true });
  return demoChoisir(connu?.key_id ?? nom);
}

function demoOuvrir(ouverte: boolean): MobileStatus {
  demoSession = ouverte;
  return demoStatut();
}

/** Le Stop du mode démo coupe la réponse simulée comme le vrai serveur. */
const demoArret: Arret = { current: false };

/**
 * Browser stand-in, so the layout can be worked on without a device.
 *
 * Deliberately not a second implementation of anything that matters: the
 * pairing decision lives in Rust and is tested there.
 */
export const demoCore: Coeur = {
  status: async () => demoStatut(),
  knownServers: async () => demoServeurs.map((s) => ({ ...s })),
  selectServer: async (cle) => demoChoisir(cle),
  // Sans serveur enregistré, le navigateur montre le Studio : c'est
  // l'interface qu'on met au point, pas une machine réelle.
  serverCapabilities: async () => ["image-gen", "figures"],
  // Il n'y a pas de vrai APK à remplacer dans un navigateur, mais une mise à
  // jour disponible et simulée : sans elle, tout l'écran — bouton, barre de
  // progression, tailles — resterait du code mort, invérifiable autrement
  // qu'avec un téléphone et une release plus récente déjà publiée.
  checkUpdate: async () => ({
    current: "0.0.0-dev",
    latest: "0.0.0-dev+1",
    available: true,
    download_url: "https://example.invalid/demo.apk",
    notes: "Aperçu de démonstration : rien n'est réellement téléchargé ni installé.",
    size: 42 * 1024 * 1024,
    downloaded: false,
    error: null,
  }),
  installUpdate: async (_url, _size, onProgress) => {
    const total = 42 * 1024 * 1024;
    for (const pct of [8, 27, 51, 74, 92, 100]) {
      await sleep(180);
      onProgress({ downloaded: Math.round((pct / 100) * total), total, percentage: pct });
    }
    return "/tmp/demo.apk";
  },
  resumeInstall: async () => {},
  registerServer: async () => {
    demoSession = false;
    return demoAjouter("Bureau", "10.0.0.4:7474");
  },
  reconnectActiveServer: async (_address: string): Promise<MobileStatus> => ({
    server_key: "demo",
    server_name: "démo",
    travelling: false,
    signed_in: true,
    servers: 1,
  }),
  registerAddress: async (address: string) => demoAjouter(address, address),
  discoverServers: async () => [
    {
      name: "Atelier Vasseur (Démo)",
      url: "http://192.168.1.50:7474",
      ip: "192.168.1.50",
      port: 7474,
      version: "0.3.11",
    },
  ],
  signIn: async () => demoOuvrir(true),
  signOut: async () => demoOuvrir(false),
  announcePairing: async () => true,
  confirmPairing: async () => ({
    server_name: "",
    travelling: false,
    message: "Appairé (simulation).",
  }),
  redeemLoginCode: async () => ({
    server_name: demoOuvrir(true).server_name ?? "",
    travelling: false,
    message: "Connecté (simulation).",
  }),
  readConnectLink: async () => null,
  applyPairingLink: async () => ({
    server_name: "Atelier Vasseur",
    travelling: true,
    message: "Connecté à Atelier Vasseur depuis l'extérieur.",
  }),
  send: async (t) => ({
    text: `Réponse de démonstration à « ${t} ».`,
    images: [],
    conversation_id: "demo",
  }),
  sendStream: async (texte, _id, _ephemere, onEvent) => {
    demoArret.current = false;
    await jouerScenario(texte, onEvent, demoArret);
    return "demo";
  },
  contextStatus: async () => ({
    used: 5400,
    window: 8192,
    messages: 14,
    compressible: true,
    parts: [
      { key: "messages", tokens: 1700 },
      { key: "system", tokens: 640 },
      { key: "tools", tokens: 1850 },
      { key: "mcp_tools", tokens: 1210 },
    ],
    deferred_tokens: 9400,
    deferred_count: 41,
  }),
  sessionTrust: async () => ({
    effective: "untrusted",
    override_value: null,
    project: "untrusted",
  }),
  setSessionTrust: async (_id, trust) => ({
    effective: trust ?? "untrusted",
    override_value: trust,
    project: "untrusted",
  }),
  compressContext: async () => {
    await sleep(1200);
    return 8;
  },
  suggestFollowups: async () => ["Montre un exemple", "Résume en trois points"],
  rewindLastMessage: async () => {},
  extractDocument: async (nom) => {
    await sleep(600);
    return { texte: `Texte de démonstration tiré de « ${nom} ».`, tronque: false };
  },
  cancelMessage: async () => {
    demoArret.current = true;
  },
  depositMessage: async () => {},
  withdrawMessage: async () => true,
  listConversations: async () => [
    { id: "demo", title: "Conversation de démonstration", last_message_at: null },
    { id: "demo-2", title: "Préparer la terrasse", last_message_at: null },
  ],
  listProjects: async () => [{ id: "p1", name: "Atelier" }],
  listProjectConversations: async () => [],
  archiveConversation: async () => {},
  deleteConversation: async () => {},
  moveConversation: async () => {},
  createProject: async (name) => ({
    id: `p-${Date.now()}`,
    name,
  }),
  archivedConversations: async () => [
    { id: "demo-old", title: "Ancienne discussion", archived_at: null, project: "Atelier" },
    { id: "demo-old-2", title: "Recherche de matériaux", archived_at: null, project: "Jardin" },
  ],
  loadConversation: async () => [],
  listMediaModels: async () => [
    { name: "voix-francaise-1.7b", ready: true, missing: [] },
    { name: "voix-legere-0.6b", ready: false, missing: ["le décodeur"] },
  ],
  saveImage: async (img) => `/sdcard/Pictures/${img.name}`,
  listFigures: async () => [
    {
      id: "relecteur",
      name: "Relecteur",
      description: "Corrige sans changer le ton.",
      instructions: "Tu relis et corriges, sans réécrire.",
      model: "",
      opening: "Montrez-moi votre texte.",
      uses_memory: false,
      tools: [],
    },
  ],
  saveFigure: async (f: FigureDraft) => ({
    id: "demo",
    name: f.name,
    description: f.description,
    instructions: f.instructions,
    model: f.model,
    opening: f.opening,
    uses_memory: f.usesMemory,
    tools: f.tools
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean),
  }),
  deleteFigure: async () => {},
  startFigureChat: async (figureId: string) => `demo-${figureId}`,
  figureSessions: async () => [],
  listExtensions: async () => [
    {
      name: "morph-exemple",
      display_name: "Morph d'exemple",
      version: "2.0.0",
      description: "Un morph fictif qui apporte un studio d'images.",
      enabled: true,
      capabilities: ["image-gen", "image-editor"],
    },
  ],
  listCapabilities: async () => [],
  extensionCatalog: async (): Promise<CatalogueExtensions> => ({
    entries: [
      {
        id: "demo:exemple",
        name: "exemple",
        display_name: "Morph d'exemple",
        description: "Un morph fictif, pour l'aperçu.",
        ecosystem: "locaryn",
        install_source: "Exemple/extension",
        installed: false,
      },
    ],
    fetched_at: null,
    stale: true,
  }),
  installExtension: async (source) => ({
    name: source.split("/").pop() ?? source,
    display_name: source,
    version: "0.1.0",
    description: null,
    enabled: true,
    capabilities: [],
  }),
  setExtensionEnabled: async () => {},
  activateExtension: async () => {},
  removeExtension: async () => {},
  marketplace: async (): Promise<CatalogueMarketplace> => ({
    categories: [
      { id: "chat", label: "Conversation", icon: "chat", matches: ["chat"] },
      { id: "code", label: "Code", icon: "code", matches: ["code"] },
    ],
    families: [
      {
        id: "demo-chat",
        name: "Modèle de démonstration",
        brand: "Exemple",
        description: "Un modèle de conversation fictif, pour l'aperçu.",
        marketplaceCapabilities: ["chat"],
        variants: [{ size: "4B", tag: "demo:4b", storageGb: 2.6 }],
      },
    ],
  }),
  pullModel: async (_url, onProgress) => {
    const total = 250 * 1024 * 1024;
    for (const pct of [3, 12, 27, 46, 68, 87, 100]) {
      await sleep(160);
      onProgress({
        downloaded: Math.round((pct / 100) * total),
        total,
        percentage: pct,
        message: null,
      });
    }
    return { name: _url.split("/").pop() ?? _url, size: total };
  },
  removeModel: async () => {},
  runComposerTool: async (_tool: string, text: string) => text,
  readExtensionAsset: async () => "",
  invokeExtensionTool: async () => "{}",
  extensionConfig: async () => ({}) as Record<string, string>,
  setExtensionConfig: async () => {},
  listModels: async () => ["qwen2.5:3b"],
  listMemory: async () => [
    {
      id: "1",
      group: "vous",
      title: "Préférences",
      summary: "Préfère les réponses courtes.",
      details: ["Préfère les réponses courtes."],
    },
  ],
  remember: async () => {},
  removeMemoryDetail: async () => {},
  forget: async () => {},
  generateAudio: async () => ({
    name: "demo.wav",
    mime: "audio/wav",
    data_base64: "",
  }),
  currentUser: async () => ({
    id: "usr-demo",
    username: "Marie",
    role: "admin",
    server_url: "https://192.168.1.50:7474",
  }),
  changePassword: async () => {},
  listServerUsers: async () => [
    { id: "usr-1", username: "Marie", role: "admin", disabled: false },
    { id: "usr-2", username: "Lucas", role: "member", disabled: false },
  ],
  createServerUser: async () => {},
  deleteServerUser: async () => {},
  approveToolCall: async (decision) => trancherEquipe(decision),
  subAgents: async () => lireEquipe(),
  attention: async () => [],
  answerAttention: async () => {},
};
