/**
 * Le fil d'une conversation : ce qu'on voit, et comment chaque événement du
 * service le change. Rien ici ne parle au réseau ni à React.
 */

import type { MediaForge, ToolEntry } from "@locaryn/ui-chat";
import { type PieceJointe, separerFichiers } from "@locaryn/ui-core";
import type { EvenementReponse } from "./evenements";
import type { MessageEnregistre } from "./types";

export type Element =
  | {
      kind: "demande";
      id: string;
      texte: string;
      fichiers: string[];
      images: string[];
      at?: string;
    }
  | { kind: "reponse"; id: string; texte: string; at?: string; vitesse?: Vitesse }
  | { kind: "outil"; id: string; entree: ToolEntry }
  | { kind: "images"; id: string; images: string[]; forge?: MediaForge; neuves: boolean }
  | { kind: "son"; id: string; url: string }
  | { kind: "note"; id: string; texte: string; detail?: string; erreur?: boolean };

export interface Vitesse {
  jetons: number;
  parSeconde: number;
}

/** Une image ou un son enregistré avec la conversation, prêt à s'afficher. */
export interface MediaPret {
  id: string;
  sorte: "image" | "son";
  url: string;
  at: string;
}

/** En tête du résumé qui remplace les vieux échanges (même texte que le service). */
const RESUME = "[Resume des echanges precedents]\n";
/** En tête d'un résultat d'outil enregistré après un échec. */
const ECHEC = "[échec] ";
const INTERROMPU = "Interrompu avant la fin";
/** La sortie gardée en direct : une mise à jour peut écrire des mégaoctets. */
const SORTIE_MAX = 40_000;

let compteur = 0;
export function nouvelId(prefixe: string): string {
  compteur += 1;
  return `${prefixe}-${compteur}`;
}

export function elementDemande(texte: string, pieces: PieceJointe[] = []): Element {
  return {
    kind: "demande",
    id: nouvelId("demande"),
    texte,
    fichiers: pieces.filter((p) => p.genre === "texte").map((p) => p.nom),
    images: pieces.flatMap((p) => (p.apercu ? [p.apercu] : [])),
    at: new Date().toISOString(),
  };
}

export function elementErreur(texte: string): Element {
  return { kind: "note", id: nouvelId("note"), texte, erreur: true };
}

// ── Relire une conversation enregistrée ──

/** Les marqueurs que l'interface du bureau range dans ses messages. */
const sansMarqueurs = (t: string) => t.replace(/<!--locaryn-[a-z]+:[\s\S]*?-->/g, "").trim();

function relireDemande(m: MessageEnregistre): Element[] {
  // Les consignes d'étape que l'application s'envoie : pas les mots de la personne.
  if (m.content.trimStart().startsWith("<!--locaryn-interne-->")) return [];
  const { texte, fichiers } = separerFichiers(sansMarqueurs(m.content));
  const rapport = /^\[Compte rendu du sous-agent « (.+?) »\]/.exec(texte);
  if (rapport) {
    const titre = `Compte rendu du sous-agent « ${rapport[1]} », envoyé au modèle`;
    const detail = texte.slice(rapport[0].length).trim();
    return [{ kind: "note", id: m.id, texte: titre, detail }];
  }
  return [{ kind: "demande", id: m.id, texte, fichiers, images: [], at: m.created_at }];
}

function relireReponse(m: MessageEnregistre, sorties: Map<string, string>): Element[] {
  if (m.content.startsWith(RESUME)) {
    const detail = m.content.slice(RESUME.length).trim();
    return [{ kind: "note", id: m.id, texte: "Résumé des échanges précédents", detail }];
  }
  const outils = (m.tool_calls ?? []).map((a): Element => {
    const sortie = sorties.get(a.call_id) ?? "";
    const rate = sortie.startsWith(ECHEC);
    const output = rate ? sortie.slice(ECHEC.length) : sortie;
    const entree: ToolEntry = {
      id: a.call_id,
      tool: a.tool,
      args: a.args,
      status: rate ? "error" : "ok",
      output,
    };
    return { kind: "outil", id: a.call_id, entree };
  });
  const texte = sansMarqueurs(m.content);
  return texte ? [...outils, { kind: "reponse", id: m.id, texte, at: m.created_at }] : outils;
}

/** Les médias se rangent avant la réponse qui les commente : la première écrite après eux. */
function rangerMedias(fil: Element[], medias: MediaPret[]): Element[] {
  const suite = [...fil];
  for (const m of medias) {
    const rang = suite.findIndex((e) => e.kind === "reponse" && (e.at ?? "") > m.at);
    const element: Element =
      m.sorte === "image"
        ? { kind: "images", id: m.id, images: [m.url], neuves: false }
        : { kind: "son", id: m.id, url: m.url };
    suite.splice(rang < 0 ? suite.length : rang, 0, element);
  }
  return suite;
}

/** Une conversation telle qu'elle était à l'écran : messages, outils et médias. */
export function relire(messages: MessageEnregistre[], medias: MediaPret[]): Element[] {
  const sorties = new Map(
    messages.flatMap((m) => (m.tool_call_id ? [[m.tool_call_id, m.content] as const] : [])),
  );
  const fil = messages.flatMap((m) => {
    if (m.role === "user") return relireDemande(m);
    return m.role === "assistant" ? relireReponse(m, sorties) : [];
  });
  return rangerMedias(fil, medias);
}

// ── Suivre une réponse ──

function dernierRang(fil: Element[], convient: (e: Element) => boolean): number {
  for (let i = fil.length - 1; i >= 0; i--) if (convient(fil[i])) return i;
  return -1;
}

function remplacer(fil: Element[], rang: number, element: Element): Element[] {
  const suite = [...fil];
  suite[rang] = element;
  return suite;
}

function ajouterTexte(fil: Element[], texte: string): Element[] {
  const dernier = fil[fil.length - 1];
  if (dernier?.kind === "reponse") {
    return remplacer(fil, fil.length - 1, { ...dernier, texte: dernier.texte + texte });
  }
  // Un modèle ouvre souvent par des sauts de ligne : ils ne font pas une réponse.
  if (!texte.trim()) return fil;
  const at = new Date().toISOString();
  return [...fil, { kind: "reponse", id: nouvelId("reponse"), texte, at }];
}

function changerOutil(
  fil: Element[],
  appel: string,
  suite: (o: ToolEntry) => ToolEntry,
): Element[] {
  return fil.map((e) =>
    e.kind === "outil" && e.entree.id === appel ? { ...e, entree: suite(e.entree) } : e,
  );
}

/** Clore la place d'un média : les images reçues restent, un échec se dit. */
function clorePlaces(fil: Element[], appel: string | null, echec: string | null): Element[] {
  return fil.flatMap((e): Element[] => {
    if (e.kind !== "images" || !e.forge || e.forge.failed) return [e];
    if (appel !== null && e.forge.callId !== appel) return [e];
    if (e.images.length > 0) return [{ ...e, forge: undefined }];
    return echec ? [{ ...e, forge: { ...e.forge, failed: echec } }] : [];
  });
}

function ouvrirPlace(ev: Extract<EvenementReponse, { type: "media_pending" }>): Element {
  const forge: MediaForge = {
    callId: ev.call_id,
    kind: ev.kind,
    total: Math.max(1, ev.count),
    width: ev.width,
    height: ev.height,
    etape: null,
    failed: null,
  };
  return { kind: "images", id: nouvelId("images"), images: [], forge, neuves: true };
}

/** Un média vient d'être chargé : il prend la place qui l'attendait. */
export function poserMedia(fil: Element[], media: MediaPret): Element[] {
  if (media.sorte === "son") return [...fil, { kind: "son", id: media.id, url: media.url }];
  const rang = dernierRang(
    fil,
    (e) => e.kind === "images" && e.neuves && e.images.length < (e.forge?.total ?? 0),
  );
  const place = fil[rang];
  if (place?.kind === "images") {
    return remplacer(fil, rang, { ...place, images: [...place.images, media.url] });
  }
  return [...fil, { kind: "images", id: media.id, images: [media.url], neuves: true }];
}

function noterVitesse(fil: Element[], vitesse: Vitesse): Element[] {
  const rang = dernierRang(fil, (e) => e.kind === "reponse");
  const reponse = fil[rang];
  return reponse?.kind === "reponse" ? remplacer(fil, rang, { ...reponse, vitesse }) : fil;
}

/** Le fil après un événement de la réponse. */
export function appliquer(fil: Element[], ev: EvenementReponse): Element[] {
  switch (ev.type) {
    case "token":
      return ajouterTexte(fil, ev.text);
    case "tool_call": {
      const { call_id: id, tool, args } = ev;
      const entree: ToolEntry = { id, tool, args, status: "running", output: "", live: "" };
      return [...fil, { kind: "outil", id, entree }];
    }
    case "tool_output":
      return changerOutil(fil, ev.call_id, (o) => ({
        ...o,
        live: ((o.live ?? "") + ev.text).slice(-SORTIE_MAX),
      }));
    case "tool_result": {
      const status = ev.ok ? "ok" : "error";
      const suite = changerOutil(fil, ev.call_id, (o) => ({ ...o, status, output: ev.output }));
      return clorePlaces(suite, ev.call_id, ev.ok ? null : "La création n'a pas abouti");
    }
    case "media_pending":
      return [...fil, ouvrirPlace(ev)];
    case "task_update":
      return fil.map((e) =>
        e.kind === "images" && e.forge?.callId === ev.task_id
          ? { ...e, forge: { ...e.forge, etape: ev.status } }
          : e,
      );
    case "timings":
      return noterVitesse(fil, {
        jetons: ev.generated_tokens,
        parSeconde: ev.generation_tokens_per_sec,
      });
    case "log":
      return ev.level === "error" ? [...fil, elementErreur(ev.msg)] : fil;
    default:
      return fil;
  }
}

/** La réponse est finie : plus rien n'est en cours. */
export function clore(fil: Element[]): Element[] {
  return clorePlaces(fil, null, INTERROMPU).map((e) =>
    e.kind === "outil" && e.entree.status === "running"
      ? { ...e, entree: { ...e.entree, status: "error", output: e.entree.live || INTERROMPU } }
      : e,
  );
}

/** Quelque chose bouge-t-il déjà à l'écran ? Sinon, l'attente se montre. */
export function vivant(fil: Element[]): boolean {
  const dernier = fil[fil.length - 1];
  if (dernier?.kind === "reponse") return true;
  if (dernier?.kind === "outil") return dernier.entree.status === "running";
  return dernier?.kind === "images" && dernier.forge !== undefined && !dernier.forge.failed;
}
