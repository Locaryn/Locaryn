// Lire un appel d'outil pour le montrer : ce qu'il fait, sur quoi, et ce qu'il
// rend. Rien ici ne dessine ; `ToolCard` et `ToolRun` s'en servent.

export type EtatOutil = "running" | "ok" | "error";

/** Les quatre outils web intégrés : moteur, page, image. */
const OUTILS_WEB = new Set(["web_search", "web_fetch", "image_search", "image_download"]);
/** Noms qui trahissent une recherche web chez un connecteur MCP :
 *  brave_web_search, tavily_search… La list est volontairement stricte :
 *  « google » tout court attraperait la recherche Google Drive. Le moteur
 *  choisi dans l'outil intégré (`engine: google`) compte déjà pour web. */
const SIGNES_WEB = [
  "web_search",
  "search_web",
  "brave",
  "duckduckgo",
  "yandex",
  "serper",
  "serpapi",
  "tavily",
  "searx",
];

/** Cet outil interroge-t-il le web (intégré, ou connecteur dont le nom le dit) ? */
export function estOutilWeb(tool: string): boolean {
  const court = tool.replace(/^.*__/, "").toLowerCase();
  if (OUTILS_WEB.has(court)) return true;
  // `search` tout court est la recherche de fichiers du projet : pas de web.
  if (court === "search") return false;
  return SIGNES_WEB.some((s) => court.includes(s));
}

/** Les arguments d'un appel, sur une ligne. */
function resumeArgs(args: unknown): string {
  if (args && typeof args === "object") {
    const entries = Object.entries(args as Record<string, unknown>);
    if (entries.length > 0) {
      return entries
        .map(([k, v]) => `${k}: ${typeof v === "string" ? v : JSON.stringify(v)}`)
        .join(" · ");
    }
  }
  return JSON.stringify(args);
}

/** Une recherche web : la requête seule (le moteur seulement s'il est choisi). */
function resumeWeb(args: unknown): string | null {
  const a = args && typeof args === "object" ? (args as Record<string, unknown>) : null;
  if (!a) return null;
  const cible = typeof a.query === "string" ? a.query : typeof a.url === "string" ? a.url : null;
  if (cible === null) return null;
  const moteur = typeof a.engine === "string" && a.engine !== "auto" ? ` · ${a.engine}` : "";
  return `${cible}${moteur}`;
}

/** Les codes de couleur d'un terminal (`\x1b[32m`…) : illisibles hors terminal. */
export function sansAnsi(t: string): string {
  // biome-ignore lint/suspicious/noControlCharactersInRegex: on retire justement les séquences d'échappement.
  return t.replace(/\x1b\[[0-?]*[ -/]*[@-~]|\x1b\][^\x07]*\x07|\r(?!\n)/g, "");
}

/** Le JSON d'une réponse d'outil : nu, emballé par MCP (`content[].text`), ou
 *  doublement encodé (une chaîne qui est elle-même du JSON). On déballe tout. */
function lireJson(brut: string): unknown {
  let v: unknown;
  try {
    v = JSON.parse(brut);
  } catch {
    return null;
  }
  // Enveloppe MCP : { content: [{ type: "text", text: "…" }] }.
  const dansContenu = (x: unknown): string | undefined => {
    const c = (x as { content?: { text?: string }[] } | null)?.content;
    if (Array.isArray(c) && typeof c[0]?.text === "string") return c[0].text;
    if (Array.isArray(x) && typeof (x[0] as { text?: string })?.text === "string") {
      return (x[0] as { text: string }).text;
    }
    return undefined;
  };
  const texte = dansContenu(v);
  if (typeof texte === "string") return lireJson(texte) ?? texte;
  // Doublement encodé : une chaîne dont le contenu est du JSON.
  if (typeof v === "string") {
    const t = v.trim();
    if (t.startsWith("{") || t.startsWith("[")) return lireJson(v) ?? v;
    return v;
  }
  return v;
}

/** Une commande lancée par l'agent, sous la forme où on l'écrirait. */
export type Commande = {
  commande: string;
  /** Un envoi vers une commande déjà ouverte, pas une nouvelle. */
  suite?: "envoi" | "lecture" | "arret";
  /** Où elle tourne : la distribution WSL, le serveur SSH, ou ce poste. */
  lieu: string;
  sorte: "wsl" | "ssh" | "local";
  dossier?: string;
  delai?: number;
  root: boolean;
};

/** Cet outil exécute-t-il une commande (wsl_run, ssh_exec, run_command…) ? */
export function estOutilCommande(tool: string): boolean {
  const court = tool.replace(/^.*__/, "");
  return court === "run_command" || /(^|_)(run|exec|start)$/.test(court);
}

/** Les touches envoyées à un programme, dites comme sur le clavier. */
const TOUCHES: Record<string, string> = {
  up: "↑",
  down: "↓",
  left: "←",
  right: "→",
  enter: "Entrée",
  space: "Espace",
  tab: "Tab",
  esc: "Échap",
};

/** `command_session`, `wsl_send`, `wsl_read` : la suite d'une commande ouverte. */
function lireSuite(tool: string, a: Record<string, unknown>): Commande | null {
  const court = tool.replace(/^.*__/, "");
  const native = court === "command_session";
  if (!native && !/^wsl_(send|read|stop)$/.test(court)) return null;
  const base = { lieu: native ? "ce poste" : "WSL", sorte: native ? "local" : "wsl", root: false };
  const dire = (commande: string, suite: Commande["suite"]) =>
    ({ ...base, commande, suite }) as Commande;
  if (a.stop === true || court === "wsl_stop") return dire("", "arret");
  const texte = typeof a.text === "string" ? a.text : a.input;
  const touches = Array.isArray(a.keys) ? a.keys : a.ctrl_c === true ? ["ctrl+c"] : [];
  if (touches.length > 0) {
    return dire(
      touches.map((t) => TOUCHES[String(t).toLowerCase()] ?? String(t)).join(" "),
      "envoi",
    );
  }
  if (typeof texte === "string") return dire(texte || TOUCHES.enter, "envoi");
  return dire("", "lecture");
}

export function lireCommande(tool: string, args: unknown): Commande | null {
  const a = (args && typeof args === "object" ? args : {}) as Record<string, unknown>;
  const suite = lireSuite(tool, a);
  if (suite) return suite;
  if (typeof a.command !== "string") return null;
  if (!estOutilCommande(tool)) return null;
  const court = tool.replace(/^.*__/, "");
  const sorte = /^wsl_/.test(court) ? "wsl" : /^ssh_/.test(court) ? "ssh" : "local";
  const lieu =
    sorte === "wsl"
      ? typeof a.distro === "string" && a.distro
        ? a.distro
        : "WSL"
      : sorte === "ssh"
        ? String(a.server_id ?? a.server ?? "SSH")
        : "ce poste";
  const dossier =
    typeof a.cwd === "string"
      ? a.cwd
      : typeof a.working_dir === "string"
        ? a.working_dir
        : undefined;
  return {
    commande: a.command,
    lieu,
    sorte,
    dossier,
    delai: typeof a.timeout_s === "number" ? a.timeout_s : undefined,
    root: a.as_root === true,
  };
}

/** Où en était la commande quand l'outil a rendu la main. */
export type EtatCommande = "finie" | "en-cours" | "attend";

/** Le résultat d'une commande, lu dans la réponse de l'outil. */
type Resultat = {
  code: number | null;
  stdout: string;
  stderr: string;
  notes: string[];
  etat: EtatCommande;
  /** La commande native laissée ouverte, à suivre par son nom. */
  session?: string;
};

/** `run_command` et `command_session` : « [exit 0]\nsortie », ou
 *  « [waiting for input, session c1]\nsortie\n--- next ---\nconseils ». Les
 *  conseils et le résumé de progression sont écrits pour le modèle. */
function lireNatif(output: string): Resultat | null {
  const lu =
    /^\[(?:exit (-?\d+)|(waiting for input|running), session (\w+)[^\]]*)\]\n?([\s\S]*)$/.exec(
      output.replace(/^ERROR: /, ""),
    );
  if (!lu) return null;
  const [, code, etat, session, reste] = lu;
  const sortie = `\n${reste}`.split(/\n--- (?:progress|next) ---\n/)[0].slice(1);
  const [stdout, stderr = ""] = sortie.split("\n--- stderr ---\n");
  return {
    code: code === undefined ? null : Number(code),
    stdout,
    stderr,
    notes: [],
    etat: etat === undefined ? "finie" : etat === "running" ? "en-cours" : "attend",
    session,
  };
}

export function lireResultat(output: string): Resultat | null {
  const natif = lireNatif(output);
  if (natif) return natif;
  const v = lireJson(output) as Record<string, unknown> | null;
  if (!v || typeof v !== "object") return null;
  const texte = (k: string) => (typeof v[k] === "string" ? (v[k] as string) : "");
  const deCommande = ["stdout", "stderr", "exit_code", "running"].some((k) => k in v);
  if (!deCommande) return null;
  const code = typeof v.exit_code === "number" ? v.exit_code : null;
  const etat = v.running !== true ? "finie" : v.waiting === true ? "attend" : "en-cours";
  const notes = ["note", "wsl_notice", "reason", "next"].map(texte).filter(Boolean);
  const stdout = texte("stdout") || texte("output");
  return { code, stdout, stderr: texte("stderr"), notes, etat };
}

/** Une réponse JSON rendue lisible : vraies lignes, indentation. */
export function lisible(output: string): string {
  const v = lireJson(output);
  if (typeof v === "string") return v;
  if (v && typeof v === "object") return JSON.stringify(v, null, 2);
  return output;
}

/** Le verbe d'un outil intégré : pendant, puis après. */
const VERBES: Record<string, [string, string]> = {
  read_file: ["Lit", "Lu"],
  write_file: ["Rédige", "Rédigé"],
  edit_file: ["Modifie", "Modifié"],
  search: ["Cherche", "Cherché"],
  list_dir: ["Parcourt", "Parcouru"],
  web_fetch: ["Consulte", "Consulté"],
  image_download: ["Récupère", "Récupéré"],
  ask_user: ["Demande", "Demandé"],
  browser_open: ["Ouvre", "Ouvert"],
  browser_read: ["Relit", "Relu"],
  browser_click: ["Clique", "Cliqué"],
  browser_type: ["Remplit", "Rempli"],
  browser_scroll: ["Défile", "Défilé"],
  browser_back: ["Revient", "Revenu"],
  lancer_sous_agent: ["Confie", "Confié"],
  lancer_sous_agents: ["Confie", "Confié"],
};

/** `generate_image`, `create_song`… : le nom dit déjà ce qui se passe. */
const FABRIQUE = /^(generate|create)_/;

/** Les arguments qui disent sur quoi porte un appel, du plus parlant au moins. */
const CLES_CIBLE = ["path", "query", "question", "pattern", "url", "prompt", "text", "name"];

const VERBES_SUITE = {
  envoi: ["Répond", "Répondu"],
  lecture: ["Attend la suite", "Suite lue"],
  arret: ["Arrête la commande", "Commande arrêtée"],
} as const;

function verbeOutil(tool: string, args: unknown, enCours: boolean): string {
  const suite = lireCommande(tool, args)?.suite;
  if (suite) return VERBES_SUITE[suite][enCours ? 0 : 1];
  const court = tool.replace(/^.*__/, "");
  const connu = VERBES[court];
  if (connu) return connu[enCours ? 0 : 1];
  if (FABRIQUE.test(court)) return enCours ? "Crée" : "Créé";
  if (estOutilWeb(tool)) return enCours ? "Cherche" : "Cherché";
  if (estOutilCommande(tool)) return enCours ? "Exécute" : "Exécuté";
  return enCours ? "Utilise" : "Utilisé";
}

function champTexte(args: unknown, cles: string[]): string | null {
  if (!args || typeof args !== "object") return null;
  const a = args as Record<string, unknown>;
  for (const k of cles) {
    const v = a[k];
    if (typeof v === "string" && v.trim()) return v.trim();
  }
  return null;
}

/** « Lecture, Tests » : à qui le travail est confié. */
function cibleEquipe(args: unknown): string {
  const taches = (args as { taches?: unknown } | null)?.taches;
  if (!Array.isArray(taches)) return "";
  return taches.map((t: unknown) => champTexte(t, ["nom", "tache"]) ?? "").join(", ");
}

/** Dans la page ouverte, un élément n'a qu'un numéro : ce qu'on y tape, ou la
 *  page, dit mieux ce qui se passe. */
function ciblePage(args: unknown): string {
  return champTexte(args, ["text"]) ?? "dans la page";
}

function cibleOutil(tool: string, args: unknown): string {
  const court = tool.replace(/^.*__/, "");
  const commande = lireCommande(tool, args);
  if (commande) return commande.commande;
  if (estOutilWeb(tool)) return resumeWeb(args) ?? resumeArgs(args);
  if (court === "lancer_sous_agents") return cibleEquipe(args);
  if (court === "lancer_sous_agent") return cibleEquipe({ taches: [args] });
  if (court.startsWith("browser_") && court !== "browser_open") return ciblePage(args);
  const objet = champTexte(args, CLES_CIBLE);
  // Un outil dont on n'a pas le verbe se nomme : « Utilisé  mon_outil  … ».
  if (objet && FABRIQUE.test(court)) return objet;
  if (!VERBES[court]) return objet ? `${court} · ${objet}` : court;
  return objet ?? resumeArgs(args);
}

function compterLignes(t: string): number {
  let n = 0;
  for (const ligne of t.split("\n")) if (ligne.trim()) n++;
  return n;
}

function pluriel(n: number, mot: string): string {
  return `${n} ${mot}${n > 1 ? "s" : ""}`;
}

/** La dernière ligne d'un appel que l'arrêt de la réponse a coupé. */
export const INTERROMPU = "Interrompu avant la fin";

/** Le compte rendu, adressé au modèle, d'un appel que la personne a refusé. */
const REFUS = /^Tool '.+' was denied by the user/;

/** Ce qu'un appel a donné, en deux mots ; vide quand il n'y a rien à dire. */
function resultatOutil(tool: string, args: unknown, status: EtatOutil, output: string): string {
  if (status === "running") return "";
  if (status === "error" && output.endsWith(INTERROMPU)) return "interrompu";
  if (status === "error" && REFUS.test(output)) return "refusé";
  const court = tool.replace(/^.*__/, "");
  if (lireCommande(tool, args)) {
    const r = lireResultat(output);
    if (r?.etat === "attend") return "a posé une question";
    if (r?.etat === "en-cours") return "laissée en cours";
    if (r?.code) return `code ${r.code}`;
    if (status === "error") return "échec";
    const n = compterLignes(r ? r.stdout : output);
    return n > 0 ? pluriel(n, "ligne") : "";
  }
  if (status === "error") return "échec";
  if (court === "edit_file") {
    const plus = compterLignes(champTexte(args, ["new_string"]) ?? "");
    const moins = compterLignes(champTexte(args, ["old_string"]) ?? "");
    return `+${plus} -${moins}`;
  }
  if (court === "write_file") {
    return pluriel(compterLignes(champTexte(args, ["content", "contents"]) ?? ""), "ligne");
  }
  if (court === "read_file") return pluriel(compterLignes(output), "ligne");
  if (court === "search" || court === "list_dir") {
    return pluriel(compterLignes(output), "résultat");
  }
  // Une réponse déjà courte (« 2 images ») se suffit.
  const t = output.trim();
  return t.length <= 24 && !/[\n{[]/.test(t) ? t : "";
}

/** Un appel d'outil en une ligne : le verbe, la cible, le résultat. */
export function decrireOutil(
  tool: string,
  args: unknown,
  status: EtatOutil,
  output: string,
): { verbe: string; cible: string; resultat: string } {
  return {
    // Au passé seulement si c'est fait : « Rédigé … refusé » disait l'inverse.
    verbe: verbeOutil(tool, args, status !== "ok"),
    cible: cibleOutil(tool, args),
    resultat: resultatOutil(tool, args, status, output),
  };
}
