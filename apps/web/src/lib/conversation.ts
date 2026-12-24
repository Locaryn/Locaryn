/**
 * Les conversations ouvertes : leur fil, leur réponse en cours, leur file.
 *
 * Tout vit hors de l'écran : passer aux réglages ou à une autre conversation
 * ne coupe pas la réponse qui s'écrit.
 */

import type { AccesCommandes, AttentionItem } from "@locaryn/ui-chat";
import {
  type PieceJointe,
  afficherMessage,
  composerMessage,
  echecJournalise,
  echecVisible,
  separerFichiers,
  texteErreur,
} from "@locaryn/ui-core";
import { api } from "./api";
import { rechargerColonne } from "./conversations";
import type { EvenementReponse } from "./evenements";
import {
  type Element,
  type MediaPret,
  appliquer,
  clore,
  elementDemande,
  elementErreur,
  nouvelId,
  poserMedia,
  relire,
} from "./fil";
import { ErreurService } from "./http";
import { type Magasin, creerMagasin } from "./magasin";
import type { Artefact, DemandeAccord, MesureContexte, PorteeAccord, SousAgent } from "./types";

/** Un message écrit pendant une réponse. */
export interface EnAttente {
  id: string;
  texte: string;
  pieces: PieceJointe[];
  /** Déjà remis au modèle : il le lira à sa prochaine étape. */
  remis: boolean;
}

export interface EtatFil {
  elements: Element[];
  chargement: "aucun" | "encours" | "fait";
  /** Ce qui a empêché de lire la conversation. */
  erreur: string | null;
  reponse: "repos" | "encours" | "arret";
  /** Ce que le modèle prépare, quand rien d'autre ne le montre. */
  prepare: string | null;
  accords: DemandeAccord[];
  question: AttentionItem | null;
  file: EnAttente[];
  contexte: MesureContexte | null;
  suites: string[];
  /** Les sous-agents au travail pour cette réponse. */
  equipe: SousAgent[];
}

const VIDE: EtatFil = {
  elements: [],
  chargement: "aucun",
  erreur: null,
  reponse: "repos",
  prepare: null,
  accords: [],
  question: null,
  file: [],
  contexte: null,
  suites: [],
  equipe: [],
};

/** Les outils qui attendent la personne : une question, un mot de passe. */
const OUTILS_QUI_DEMANDENT: readonly string[] = ["ask_user", "ask_secret"];
/** L'outil par lequel il confie du travail à des sous-agents. */
const OUTIL_EQUIPE = "lancer_sous_agents";
const PAS_MS = 700;
/** Au-delà, une réponse qui ne s'arrête pas d'elle-même est coupée d'ici. */
const ARRET_MAX_MS = 4000;
/** Le vrai titre arrive un peu après la réponse, écrit par le modèle. */
const TITRE_MS = 4000;

const fils = new Map<string, Magasin<EtatFil>>();
/** De quoi couper la réponse qu'on écoute, par conversation. */
const ecoutes = new Map<string, AbortController>();

/** Le fil d'une conversation ; toujours le même objet pour le même identifiant. */
export function filDe(id: string): Magasin<EtatFil> {
  const connu = fils.get(id);
  if (connu) return connu;
  const neuf = creerMagasin(VIDE);
  neuf.abonner(() => noterEtat(id));
  fils.set(id, neuf);
  return neuf;
}

/** Le fil de l'écran d'accueil, avant le premier message. */
export const FIL_VIDE = creerMagasin(VIDE);

// ── L'état montré dans la colonne ──

export type EtatConversation = "attente" | "en_cours";
export const activites = creerMagasin<Record<string, EtatConversation>>({});

function noterEtat(id: string): void {
  const { reponse, question, accords, equipe } = filDe(id).lire();
  const attend = question !== null || accords.length > 0 || equipe.some((a) => a.accord);
  const etat = attend ? "attente" : reponse === "repos" ? undefined : "en_cours";
  activites.changer((avant) => {
    if (avant[id] === etat) return avant;
    const { [id]: _, ...reste } = avant;
    return etat ? { ...reste, [id]: etat } : reste;
  });
}

// ── Ouvrir ──

async function chargerMedia({ id, kind, created_at: at }: Artefact): Promise<MediaPret | null> {
  if (kind !== "image_png" && kind !== "audio_wav") return null;
  const url = await api.artifactUrl(id);
  return { id, sorte: kind === "image_png" ? "image" : "son", url, at };
}

async function lireFil(id: string): Promise<Element[]> {
  const [messages, artefacts] = await Promise.all([api.messages(id), api.artifacts(id)]);
  const medias = await Promise.all(
    artefacts.map((a) => chargerMedia(a).catch(echecJournalise(`Lecture de l'artefact ${a.id}`))),
  );
  return relire(
    messages,
    medias.filter((m) => m !== null),
  );
}

/** Lit la conversation, puis suit la réponse qu'un autre écran aurait demandée. */
export async function ouvrir(id: string): Promise<void> {
  const fil = filDe(id);
  if (fil.lire().reponse !== "repos" || fil.lire().chargement === "encours") return;
  fil.changer((f) => ({ ...f, chargement: f.chargement === "fait" ? "fait" : "encours" }));
  try {
    const elements = await lireFil(id);
    // Un message parti pendant la lecture l'emporte : il est déjà à l'écran.
    if (fil.lire().reponse !== "repos") return;
    fil.changer((f) => ({ ...f, elements, erreur: null }));
  } catch (e) {
    fil.changer((f) => ({ ...f, erreur: texteErreur(e) }));
    return;
  } finally {
    fil.changer((f) => ({ ...f, chargement: "fait" }));
  }
  void mesurer(id);
  await suivre(id);
}

export async function mesurer(id: string): Promise<void> {
  const contexte = await api.context(id).catch(echecJournalise("Mesure du contexte"));
  if (contexte) filDe(id).changer((f) => ({ ...f, contexte }));
}

async function suivre(id: string): Promise<void> {
  const ecoute = new AbortController();
  try {
    const flux = await api.follow(id, ecoute.signal);
    if (!flux || filDe(id).lire().reponse !== "repos") return ecoute.abort();
    ecoutes.set(id, ecoute);
    filDe(id).changer((f) => ({ ...f, reponse: "encours", suites: [] }));
    for await (const ev of flux) recevoir(id, ev);
  } catch (e) {
    if (!ecoute.signal.aborted) echecJournalise("Suivi de la réponse")(e);
  }
  if (ecoutes.get(id) !== ecoute) return;
  terminer(id);
  // Le texte enregistré fait foi : un suivi peut avoir manqué des jetons.
  if (!ecoute.signal.aborted) {
    await lireFil(id).then(
      (elements) => filDe(id).changer((f) => ({ ...f, elements })),
      echecJournalise("Relecture de la conversation"),
    );
  }
}

/** L'écran quitte la conversation : on n'écoute plus une réponse d'ailleurs. */
export function quitter(id: string): void {
  if (!envois.has(id)) ecoutes.get(id)?.abort();
}

// ── Recevoir ──

function recevoir(id: string, ev: EvenementReponse): void {
  const fil = filDe(id);
  fil.changer((f) => ({ ...f, elements: appliquer(f.elements, ev), ...etatApres(f, ev) }));
  if (ev.type === "tool_call" && OUTILS_QUI_DEMANDENT.includes(ev.tool))
    void guetterQuestion(id, ev.call_id);
  if (ev.type === "tool_call" && ev.tool === OUTIL_EQUIPE) void guetterEquipe(id, ev.call_id);
  if (ev.type === "artifact") void recevoirMedia(id, ev);
  if (ev.type === "mail_read") courrierLu(id, ev.ids);
}

function etatApres(f: EtatFil, ev: EvenementReponse): Partial<EtatFil> {
  switch (ev.type) {
    case "token":
    case "tool_call":
      return { prepare: null };
    case "tool_draft": {
      const quoi = ev.path?.split(/[\\/]/).pop() ?? "le prochain outil";
      return { prepare: `Écrit ${quoi}, ${ev.chars.toLocaleString("fr-FR")} caractères` };
    }
    case "context_compaction":
      return { prepare: ev.phase === "started" ? "Résumé des anciens échanges" : null };
    case "tool_approval": {
      const { type: _, ...demande } = ev;
      return { accords: [...f.accords, demande] };
    }
    // Il écrit, ou il a fini : la demande a été close, ici ou ailleurs.
    case "tool_output":
    case "tool_result":
      return { accords: f.accords.filter((a) => a.call_id !== ev.call_id) };
    case "context_usage": {
      const { window, parts, deferred_tokens, deferred_count } = ev;
      const used = parts.reduce((somme, p) => somme + p.tokens, 0);
      const compressible = f.contexte?.compressible ?? false;
      return { contexte: { used, window, compressible, parts, deferred_tokens, deferred_count } };
    }
    default:
      return {};
  }
}

async function recevoirMedia(
  id: string,
  ev: Extract<EvenementReponse, { type: "artifact" }>,
): Promise<void> {
  const artefact = { id: ev.artifact_id, kind: ev.kind, title: null, created_at: "" };
  const media = await chargerMedia(artefact).catch(echecVisible("Lecture du média"));
  if (media) filDe(id).changer((f) => ({ ...f, elements: poserMedia(f.elements, media) }));
}

function outilEnCours(id: string, appel: string): boolean {
  const { elements, reponse } = filDe(id).lire();
  return (
    reponse !== "repos" &&
    elements.some(
      (e) => e.kind === "outil" && e.entree.id === appel && e.entree.status === "running",
    )
  );
}

/** Ce à quoi la personne a répondu : une relecture partie avant ne le repose pas. */
const tranches = new Set<string>();
/** L'appel tranché de chaque sous-agent, tant que le service l'annonce encore.
 *  Par agent : des modèles numérotent leurs appels depuis zéro. */
const appelsTranches = new Map<string, string>();

function sansAccordTranche(a: SousAgent): SousAgent {
  if (a.accord && appelsTranches.get(a.id) === a.accord.call_id) return { ...a, accord: null };
  appelsTranches.delete(a.id);
  return a;
}

/** Relit quelque chose auprès du service tant que cet outil travaille. */
async function guetter(id: string, appel: string, lire: () => Promise<void>): Promise<void> {
  while (outilEnCours(id, appel)) {
    await lire();
    await new Promise((fin) => setTimeout(fin, PAS_MS));
  }
}

/** La question attend auprès du service, qui la garde. */
async function guetterQuestion(id: string, appel: string): Promise<void> {
  await guetter(id, appel, async () => {
    const toutes = await api.attention().catch(echecJournalise("Lecture de la question"));
    const question = toutes?.find((q) => q.session_id === id && !tranches.has(q.id)) ?? null;
    if (toutes && question?.id !== filDe(id).lire().question?.id) {
      filDe(id).changer((f) => ({ ...f, question }));
    }
  });
  filDe(id).changer((f) => ({ ...f, question: null }));
}

async function guetterEquipe(id: string, appel: string): Promise<void> {
  await guetter(id, appel, async () => {
    const lue = await api.subAgents(id).catch(echecJournalise("Lecture des sous-agents"));
    const equipe = lue?.map(sansAccordTranche);
    if (equipe) filDe(id).changer((f) => ({ ...f, equipe }));
  });
  filDe(id).changer((f) => ({ ...f, equipe: [] }));
}

// ── Envoyer ──

/** Les conversations dont la réponse est demandée d'ici, et pas seulement suivie. */
const envois = new Set<string>();

/** Envoie le message, ou le met en file si une réponse est en cours. */
export function envoyer(id: string, texte: string, pieces: PieceJointe[] = []): void {
  if (filDe(id).lire().reponse === "repos") void repondre(id, texte, pieces);
  else void mettreEnFile(id, texte, pieces);
}

async function repondre(id: string, texte: string, pieces: PieceJointe[]): Promise<void> {
  const fil = filDe(id);
  const ecoute = new AbortController();
  ecoutes.set(id, ecoute);
  envois.add(id);
  fil.changer((f) => ({
    ...f,
    elements: [...f.elements, elementDemande(texte, pieces)],
    chargement: "fait",
    reponse: "encours",
    suites: [],
  }));
  const images = pieces.filter((p) => p.genre === "image").map((p) => p.contenu);
  const message = { content: composerMessage(texte, pieces), images };
  setTimeout(() => void rechargerColonne(), 400);
  try {
    for await (const ev of api.send(id, message, ecoute.signal)) recevoir(id, ev);
  } catch (e) {
    if (!ecoute.signal.aborted) {
      fil.changer((f) => ({ ...f, elements: [...f.elements, elementErreur(texteErreur(e))] }));
    }
  }
  envois.delete(id);
  const arretee = fil.lire().reponse === "arret";
  terminer(id);
  setTimeout(() => void rechargerColonne(), TITRE_MS);
  if (!(arretee || (await viderFile(id)))) await proposerSuites(id, texte);
}

function terminer(id: string): void {
  ecoutes.delete(id);
  filDe(id).changer((f) => ({
    ...f,
    elements: clore(f.elements),
    reponse: "repos",
    prepare: null,
    accords: [],
    question: null,
    equipe: [],
  }));
  void mesurer(id);
  void rechargerColonne();
}

async function proposerSuites(id: string, question: string): Promise<void> {
  const fil = filDe(id);
  const dernier = fil.lire().elements.at(-1);
  if (dernier?.kind !== "reponse") return;
  const suites = await api
    .suggestions(dernier.texte, question)
    .catch(echecJournalise("Suggestions de suite"));
  // La conversation a repris entre-temps : ces suites ne la concernent plus.
  if (suites && fil.lire().elements.at(-1)?.id === dernier.id) {
    fil.changer((f) => ({ ...f, suites }));
  }
}

// ── La file ──

async function mettreEnFile(id: string, texte: string, pieces: PieceJointe[]): Promise<void> {
  const attente: EnAttente = { id: nouvelId(`attente-${Date.now()}`), texte, pieces, remis: false };
  filDe(id).changer((f) => ({ ...f, file: [...f.file, attente] }));
  // Une pièce jointe ne se remet pas en cours de route : elle part ensuite.
  if (pieces.length > 0) return;
  try {
    await api.deposit(id, { id: attente.id, text: texte });
    marquerRemis(id, attente.id, true);
  } catch (e) {
    echecJournalise("Remise du message au modèle")(e);
  }
}

function marquerRemis(id: string, message: string, remis: boolean): void {
  filDe(id).changer((f) => ({
    ...f,
    file: f.file.map((m) => (m.id === message ? { ...m, remis } : m)),
  }));
}

function courrierLu(id: string, lus: string[]): void {
  filDe(id).changer((f) => ({
    ...f,
    elements: [
      ...f.elements,
      ...f.file.filter((m) => lus.includes(m.id)).map((m) => elementDemande(m.texte)),
    ],
    file: f.file.filter((m) => !lus.includes(m.id)),
  }));
}

/** Reprend un message de la file ; faux si le modèle l'a déjà lu. */
async function reprendre(id: string, m: EnAttente): Promise<boolean> {
  return !m.remis || (await api.withdraw(id, m.id));
}

export async function retirerDeLaFile(id: string, m: EnAttente): Promise<void> {
  const repris = await reprendre(id, m).catch(echecVisible("Retrait du message"));
  if (repris !== null) {
    filDe(id).changer((f) => ({ ...f, file: f.file.filter((x) => x.id !== m.id) }));
  }
}

/** Envoie d'un bloc ce qui attendait. Vrai si une nouvelle réponse a commencé. */
export async function viderFile(id: string): Promise<boolean> {
  const { file } = filDe(id).lire();
  if (file.length === 0) return false;
  const repris = await Promise.all(
    file.map((m) => reprendre(id, m).catch(echecJournalise("Reprise du message en attente"))),
  );
  const restants = file.filter((_, i) => repris[i] !== false);
  filDe(id).changer((f) => ({ ...f, file: [] }));
  if (restants.length === 0) return false;
  const texte = restants.map((m) => m.texte).join("\n\n");
  void repondre(
    id,
    texte,
    restants.flatMap((m) => m.pieces),
  );
  return true;
}

// ── Arrêter, répondre, revenir ──

/** Arrête la réponse. Ce qui attend un accord est d'abord refusé : le service
 *  ne s'arrête pas tant que l'outil attend. */
export async function arreter(id: string): Promise<void> {
  const fil = filDe(id);
  const { accords, reponse } = fil.lire();
  if (reponse !== "encours") return;
  fil.changer((f) => ({ ...f, reponse: "arret" }));
  const ecoute = ecoutes.get(id);
  setTimeout(() => {
    if (ecoutes.get(id) === ecoute) ecoute?.abort();
  }, ARRET_MAX_MS);
  await Promise.all(accords.map((a) => accorder(id, a, false, "once")));
  await api.cancel(id).catch(echecVisible("Arrêt de la réponse"));
}

export async function accorder(
  id: string,
  demande: DemandeAccord,
  oui: boolean,
  portee: PorteeAccord,
  /** Le sous-agent qui le demande, si ce n'est pas la conversation. */
  agent?: string,
): Promise<void> {
  const reponse = api.answerApproval(demande, oui, portee).catch((e) => {
    if (!(e instanceof ErreurService && e.statut === 404)) throw e;
    afficherMessage("Cette demande n'attendait plus de réponse.");
  });
  await reponse.then(() => {
    if (agent) appelsTranches.set(agent, demande.call_id);
    filDe(id).changer((f) =>
      agent
        ? { ...f, equipe: f.equipe.map((a) => (a.id === agent ? { ...a, accord: null } : a)) }
        : { ...f, accords: f.accords.filter((a) => a.call_id !== demande.call_id) },
    );
  }, echecVisible("Réponse à la demande"));
}

/** Répond à la question du modèle ; `null` la passe. */
export async function repondreQuestion(
  id: string,
  question: string,
  reponse: { choice?: string | null; text?: string | null } | null,
): Promise<void> {
  const envoi = reponse ? api.answerAttention(question, reponse) : api.dismissAttention(question);
  await envoi.then(() => {
    tranches.add(question);
    filDe(id).changer((f) => ({ ...f, question: null }));
  }, echecVisible("Envoi de la réponse"));
}

/** Les commandes laissées ouvertes par un fil, pour ses cartes d'outils. */
export function accesCommandes(id: string): AccesCommandes {
  return {
    voir: (commande) => api.openCommand(id, commande),
    repondre: (commande, reponse) => api.answerCommand(id, commande, reponse),
    arreter: (commande) => api.stopCommand(id, commande),
  };
}

/** Retire le dernier échange et rend ce que la personne avait écrit. */
export async function revenir(id: string): Promise<string | null> {
  const texte = await api.rewind(id).catch(echecVisible("Modification du message"));
  if (texte === null) return null;
  filDe(id).changer((f) => ({ ...f, suites: [] }));
  await ouvrir(id);
  return separerFichiers(texte).texte;
}

export async function compresser(id: string): Promise<void> {
  const fil = filDe(id);
  fil.changer((f) => ({ ...f, prepare: "Résumé des anciens échanges" }));
  await api.compress(id).then(() => ouvrir(id), echecVisible("Résumé de la conversation"));
  fil.changer((f) => ({ ...f, prepare: null }));
}

/** Crée une conversation, prête à recevoir son premier message. */
export async function creer(projet?: string): Promise<string> {
  const { id } = await api.newConversation(projet);
  filDe(id).changer((f) => ({ ...f, chargement: "fait" }));
  return id;
}
