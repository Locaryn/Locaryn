import { type PieceJointe, separerFichiers } from "@locaryn/ui-core";
import type { AppelOutil, ChatStreamEvent, ChatTurn, MediaForge, Message } from "./core";

/** L'outil par lequel le modèle pose une question : il a sa propre feuille. */
export const OUTIL_QUESTION = "ask_user";

/** On garde la fin d'une sortie : une mise à jour peut écrire des mégaoctets. */
const SORTIE_MAX = 40_000;

let compteur = 0;
export function nouvelId(prefixe: string): string {
  compteur += 1;
  return `${prefixe}-${Date.now()}-${compteur}`;
}

/** Le message de la personne, tel qu'il s'affiche avant même que le serveur l'ait. */
export function messageEnvoye(texte: string, pieces: PieceJointe[]): Message {
  return {
    id: nouvelId("u"),
    role: "user",
    content: texte,
    fichiers: pieces.filter((p) => p.genre === "texte").map((p) => p.nom),
    images: pieces
      .filter((p) => p.genre === "image")
      .map((p) => ({
        name: p.nom,
        mime: p.apercu?.slice(5, p.apercu.indexOf(";")) || "image/png",
        data_base64: p.contenu,
      })),
  };
}

/** Un tour relu sur le serveur. */
export function messageRelu(tour: ChatTurn): Message {
  const base = { id: tour.id, images: tour.images };
  if (tour.role !== "user") return { ...base, role: "assistant", content: tour.content };
  const { texte, fichiers } = separerFichiers(tour.content);
  return { ...base, role: "user", content: texte, fichiers };
}

/** Clore les tuiles d'un appel (ou toutes) : les images reçues restent, une
 *  place vide disparaît — sauf échec, qu'elle dit. */
function terminerForge(liste: Message[], callId: string | null, echec: string | null): Message[] {
  return liste.flatMap((m) => {
    if (!m.forge || m.forge.failed) return [m];
    if (callId !== null && m.forge.callId !== callId) return [m];
    if ((m.images?.length ?? 0) > 0) return [{ ...m, forge: undefined }];
    if (echec) return [{ ...m, forge: { ...m.forge, failed: echec } }];
    return [];
  });
}

/** La réponse est finie : plus rien n'est « en cours » dans le fil. */
export function clore(liste: Message[]): Message[] {
  return terminerForge(liste, null, "Interrompu avant la fin")
    .filter((m) => !m.brouillon)
    .map((m) =>
      m.outil?.status === "running"
        ? { ...m, outil: { ...m.outil, status: "error", output: "Interrompu avant la fin" } }
        : m,
    );
}

/** Le rang du dernier message qui convient, ou -1. */
export function dernierRang(liste: Message[], convient: (m: Message) => boolean): number {
  for (let i = liste.length - 1; i >= 0; i--) if (convient(liste[i])) return i;
  return -1;
}

function ajouterTexte(liste: Message[], texte: string): Message[] {
  const d = liste[liste.length - 1];
  const ouvert = d?.role === "assistant" && !d.forge && !d.outil && !d.images?.length;
  if (ouvert) return [...liste.slice(0, -1), { ...d, content: d.content + texte }];
  return [...liste, { id: nouvelId("a"), role: "assistant", content: texte }];
}

function changerOutil(
  liste: Message[],
  callId: string,
  suite: (o: AppelOutil) => AppelOutil,
): Message[] {
  return liste.map((m) => (m.outil?.callId === callId ? { ...m, outil: suite(m.outil) } : m));
}

function vide(ajout: Partial<Message>): Message {
  return { id: nouvelId("o"), role: "assistant", content: "", ...ajout };
}

function ouvrirForge(ev: Extract<ChatStreamEvent, { type: "media_pending" }>): Message {
  const forge: MediaForge = {
    callId: ev.call_id,
    kind: ev.kind,
    total: Math.max(1, ev.count),
    width: ev.width,
    height: ev.height,
    etape: null,
    failed: null,
  };
  return vide({ images: [], forge, forged: true });
}

function poserImage(
  liste: Message[],
  media: Extract<ChatStreamEvent, { type: "image_ready" }>["media"],
): Message[] {
  const i = dernierRang(
    liste,
    (m) => m.forge?.kind === "image" && (m.images?.length ?? 0) < m.forge.total,
  );
  if (i < 0) return [...liste, vide({ images: [media] })];
  const suite = [...liste];
  suite[i] = { ...liste[i], images: [...(liste[i].images ?? []), media] };
  return suite;
}

function noterMesure(liste: Message[], jetons: number, parSeconde: number): Message[] {
  const i = dernierRang(liste, (m) => m.role === "assistant" && m.content !== "");
  if (i < 0) return liste;
  const suite = [...liste];
  suite[i] = { ...liste[i], mesure: { jetons, parSeconde } };
  return suite;
}

const sansBrouillon = (liste: Message[]) => liste.filter((m) => !m.brouillon);

/** Le fil après un événement de la réponse. */
export function appliquer(liste: Message[], ev: ChatStreamEvent): Message[] {
  switch (ev.type) {
    case "token":
      return ajouterTexte(sansBrouillon(liste), ev.text);
    case "tool_draft": {
      const { tool, path, chars, tail } = ev;
      return [...sansBrouillon(liste), vide({ brouillon: { tool, path, chars, tail } })];
    }
    case "tool_call": {
      if (ev.tool === OUTIL_QUESTION) return sansBrouillon(liste);
      const outil: AppelOutil = {
        callId: ev.call_id,
        tool: ev.tool,
        args: ev.args ?? {},
        status: "running",
        output: "",
        live: "",
      };
      return [...sansBrouillon(liste), vide({ outil })];
    }
    case "tool_output":
      return changerOutil(liste, ev.call_id, (o) => ({
        ...o,
        live: (o.live + ev.text).slice(-SORTIE_MAX),
      }));
    case "tool_result": {
      const status = ev.ok ? "ok" : "error";
      const suite = changerOutil(liste, ev.call_id, (o) => ({ ...o, status, output: ev.output }));
      return terminerForge(suite, ev.call_id, ev.ok ? null : "La création n'a pas abouti");
    }
    case "media_pending":
      return [...liste, ouvrirForge(ev)];
    case "task_update":
      return liste.map((m) =>
        m.forge?.callId === ev.task_id ? { ...m, forge: { ...m.forge, etape: ev.status } } : m,
      );
    case "image_ready":
      return poserImage(liste, ev.media);
    case "timings":
      return noterMesure(liste, ev.generated_tokens, ev.generation_tokens_per_sec);
    default:
      return liste;
  }
}

/** Quelque chose bouge-t-il déjà à l'écran ? Sinon, l'attente se montre. */
export function vivant(liste: Message[]): boolean {
  const d = liste[liste.length - 1];
  if (!d || d.role === "user") return false;
  if (d.outil) return d.outil.status === "running";
  return true;
}
