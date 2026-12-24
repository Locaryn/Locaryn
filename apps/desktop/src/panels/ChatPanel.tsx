import { CommandesOuvertes } from "@locaryn/ui-chat";
import {
  INTERROMPU,
  Icon,
  allerAuBas,
  nouveauSuivi,
  suiteEnDirect,
  suivreDefilement,
} from "@locaryn/ui-core";
import { listen } from "@tauri-apps/api/event";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { AttentionStrip } from "../components/AttentionStrip";
import { EnvoyerJournauxBouton } from "../components/EnvoyerJournauxBouton";
import { ModalShell } from "../components/ModalShell";
import { MODELE_ANNULE, MODELE_FORCE, MODELE_REFUSE } from "../components/ModeleTropLourd";
import { QuickModelSelector } from "../components/QuickModelSelector";
import { RagPanel } from "../components/RagPanel";
import { SousAgentsEnCours } from "../components/SousAgentsEnCours";
import { formatRate, uneDecimale } from "../components/SpeedBadge";
import { REPONSE_FINIE_EVENT } from "../components/SupportDialog";
import { ToolApprovalModal } from "../components/ToolApprovalModal";
import {
  Attente,
  AttenteReponse,
  type PhaseAttente,
  SqueletteDuFil,
} from "../components/chat/Attente";
import { AutorisationPicker } from "../components/chat/AutorisationPicker";
import { BoutonArret, BoutonEnvoi } from "../components/chat/BoutonEnvoi";
import { ContextDetails, type ContextUsage } from "../components/chat/ContextDetails";
import { ConversationMemory } from "../components/chat/ConversationMemory";
import { FichiersDuTour } from "../components/chat/FichiersDuTour";
import { LigneComptesRendus } from "../components/chat/LigneComptesRendus";
import type { MessageAttachment, MessageSpeed } from "../components/chat/MessageBubble";
import type { MediaForge } from "../components/chat/MessageBubble";
import { type ActionsDuFil, MessageDuFil } from "../components/chat/MessageDuFil";
import { ProjectSuggestion } from "../components/chat/ProjectSuggestion";
import { ReasoningPicker } from "../components/chat/ReasoningPicker";
import { rangerSecrets } from "../components/chat/SecretMasque";
import { type EtatEtape, type Suivi, TaskTracker } from "../components/chat/TaskTracker";
import { type Brouillon, ToolDraft } from "../components/chat/ToolDraft";
import { type ToolEntry, ToolRun } from "../components/chat/ToolRun";
import { VoiceNote } from "../components/chat/VoiceNote";
import { WorkspacePicker, type WorkspaceSelection } from "../components/chat/WorkspacePicker";
import { ExecutionReelle } from "../components/cloud/ExecutionReelle";
import { ExtensionSlot } from "../components/extensions/ExtensionSlot";
import { useContextStatus } from "../hooks/useContextStatus";
import { type FenetreDuFil, useFenetreDuFil } from "../hooks/useFenetreDuFil";
import { SESSION_TRUST_CHANGED } from "../hooks/useSessionTrust";
import { useSuivreLeBas } from "../hooks/useSuivreLeBas";
import {
  type AccordEnAttente,
  type DemandeAccord,
  cleAccord,
  cloreAccords,
  cloteParAutonome,
  demanderAccord,
  suivreReponse,
  useAccords,
} from "../lib/accords";
import { ouvrirExtrait } from "../lib/apercuPage";
import { ATTACH_TEXT_EVENT, type AttachedText } from "../lib/attachText";
import { attentionPourVue } from "../lib/attention";
import { avantDelai } from "../lib/avantDelai";
import { accesCommandes, marquerOuvertes } from "../lib/commandesOuvertes";
import { FREE_CHAT_PATH } from "../lib/constants";
import {
  ACTIVE_MODEL_CHANGED,
  type AttentionItem,
  type ConnectionMode,
  ERREUR_MODELE_TROP_LOURD,
  type InstalledExtension,
  type McpServerInfo,
  type Message,
  type ModelAbilities,
  type ReasoningLevel,
  type RefusDeChargement,
  type Session,
  type SkillInfo,
  type StreamEvent,
  type ToolApprovalDecision,
  type WorkspaceEntry,
  core,
  isTauri,
  reasoningPayload,
} from "../lib/core";
import { confirmer, informer, pickSaveFile } from "../lib/dialog";
import { recordTextGenerationDuration } from "../lib/durationEstimator";
import { t as texteLangue, useI18n } from "../lib/i18n";
import { loadMediaObjectUrl, toMediaUrl } from "../lib/media";
import { echecJournalise, echecVisible } from "../lib/messages";
import { nomCourt } from "../lib/modelName";
import { jouerSon, notifierSysteme } from "../lib/osNotify";
import { pluginBridge } from "../lib/pluginBridge";
import {
  type GraviteNote,
  type NoteReponse,
  echangeDe,
  envoyerNote,
  etatRapports,
  publierDernierEchange,
} from "../lib/rapports";
import { splitReasoning } from "../lib/reasoning";
import { appendRunLine, finishTerminalRun, showWebRun, startTerminalRun } from "../lib/runPanel";
import {
  GABARITS,
  SLASH_COMMANDS,
  type SlashCommand,
  type SlashSuggestion,
  argToSize,
  commandName,
  matchExtensionCommand,
  matchSlash,
  matchSlashInput,
  parseModifiers,
  slashAuCurseur,
} from "../lib/slashCommands";
import {
  SOUS_AGENT_ACCORD,
  SOUS_AGENT_FINI,
  type SousAgentAccord,
  type SousAgentFini,
} from "../lib/sousAgents";
import { ecrireDansLeTerminal } from "../lib/terminaux";
import { useCloudContext } from "../lib/useCloudContext";
import { useWelcome } from "../lib/welcome";
import { estConsigneInterne, runWorkflow } from "../lib/workflow";

type VerificationEnvoi = "memoire" | "choix";

type ChatItem =
  | {
      id: string;
      kind: "msg";
      role: "user" | "assistant";
      text: string;
      /** Envoyé (ou réponse commencée) à ce moment, ISO 8601. */
      at?: string;
      images?: string[];
      imagePaths?: Array<string | undefined>;
      /** Vitesse mesurée par le moteur pour cette réponse, quand il en donne une. */
      speed?: MessageSpeed;
      /** Les fichiers joints qui ne sont pas des images (message de l'utilisateur). */
      attachments?: MessageAttachment[];
      /** Remis par « Envoyer maintenant » et lu par le modèle pendant sa tâche. */
      luEnCours?: boolean;
      /** Affiché avant d'être envoyé : la mémoire est vérifiée (`memoire`) ou
       *  la fenêtre « Modèle trop lourd » attend une décision (`choix`). */
      verification?: VerificationEnvoi;
      /** Un média en cours de création : sa place réservée. */
      forge?: MediaForge;
      /** Ses images viennent d'être créées ici : elles apparaissent animées. */
      forged?: boolean;
    }
  | {
      id: string;
      kind: "audio";
      path: string;
      url: string | null;
      status: "loading" | "ready" | "error";
      error?: string;
    }
  | {
      id: string;
      kind: "tool";
      callId: string;
      tool: string;
      args: unknown;
      status: "running" | "ok" | "error";
      output: string;
      /** La sortie reçue en direct pendant l'exécution. */
      live?: string;
    }
  /** `erreur` : un échec à signaler, avec le bouton « Envoyer les journaux ». */
  | { id: string; kind: "log"; text: string; erreur?: boolean }
  /** Les fichiers qu'une réponse a créés ou modifiés, cliquables. */
  | { id: string; kind: "fichiers"; fichiers: WorkspaceEntry[] }
  /** Un appel d'outil en train de s'écrire ; remplacé par l'appel complet. */
  | { id: string; kind: "brouillon"; brouillon: Brouillon }
  /** Le suivi d'un plan ou d'un objectif : étapes, essais, état. */
  | { id: string; kind: "suivi"; suivi: Suivi };

/**
 * Une piece jointe. Les deux natures ne suivent pas le meme chemin : une image
 * part dans le champ `images` de la requete, un texte entre dans l'invite sous
 * l'enveloppe du coeur, qui le donne au modele comme donnee et non comme
 * consigne.
 */
type Attachment = {
  id: string;
  name: string;
  kind: "image" | "text" | "other" | "audio" | "video";
  /** Image seulement : la miniature et le corps envoye au modele. */
  dataUrl?: string;
  base64?: string;
  /** Texte seulement : le contenu lu. */
  text?: string;
  /** Audio et vidéo : adresse locale pour les lire dans la conversation. */
  objectUrl?: string;
};
/**
 * Un message écrit pendant que le modèle travaille.
 *
 * Il part tout seul, dans l'ordre, à la fin de la réponse — ou tout de suite
 * par « Envoyer maintenant », qui le remet au modèle entre deux étapes de sa
 * tâche (`remis` jusqu'à ce qu'il l'ait lu). Il appartient à sa conversation :
 * changer de conversation ne l'envoie pas ailleurs.
 */
type QueuedMessage = {
  id: string;
  sessionId: string | null;
  text: string;
  attachments: Attachment[];
  remis?: boolean;
  /** Écrit par un sous-agent, pas par la personne : la file les regroupe. */
  compteRendu?: boolean;
};

/**
 * Clore les tuiles d'un appel (`callId`), ou toutes celles encore ouvertes
 * (`null`). Les images arrivées restent ; une place vide disparaît, sauf
 * échec : elle dit alors pourquoi rien n'est venu.
 */
function terminerForge(items: ChatItem[], callId: string | null, echec: string | null): ChatItem[] {
  return items.flatMap((it) => {
    if (it.kind !== "msg" || !it.forge || it.forge.failed) return [it];
    if (callId !== null && it.forge.callId !== callId) return [it];
    const recues = it.images?.length ?? 0;
    if (recues > 0) return [{ ...it, forge: undefined }];
    if (echec && it.forge.kind !== "audio") {
      return [{ ...it, forge: { ...it.forge, failed: echec } }];
    }
    return [];
  });
}

/** Les appels que l'arrêt a coupés : aucun résultat ne viendra plus. Ce qu'ils
 *  avaient écrit reste. */
function cloreLesAppels(items: ChatItem[]): ChatItem[] {
  return items.map((it) =>
    it.kind === "tool" && it.status === "running"
      ? { ...it, status: "error", output: [it.live, INTERROMPU].filter(Boolean).join("\n") }
      : it,
  );
}

/** Identités locales pour les clés React. Rien de ce qui s'affiche dans le fil
 *  n'a d'identifiant propre avant d'être écrit en base — jetons diffusés,
 *  journaux, cartes d'intention — et une entrée peut être retirée du milieu
 *  (reprise du dernier message), donc l'index ne tient pas. */
let idSeq = 0;
function nextId(prefix: string): string {
  idSeq += 1;
  return `${prefix}-${idSeq}`;
}

type Props = {
  sessionId: string | null;
  projectId?: string | null;
  /** Rien de cette conversation ne sera gardé : l'écran doit le dire. */
  ephemeral?: boolean;
  onOpenMarketplace?: () => void;
  /** Home screen: create (and auto-name) a chat from the very first prompt. */
  onCreateSessionForPrompt?: (
    firstPrompt: string,
    targetProjectId?: string | null,
  ) => Promise<Session | null>;
  /** Premier message d'une conversation qui existait déjà (créée vide) :
   *  l'occasion de la nommer. */
  onFirstMessage?: (sessionId: string, text: string) => void;
  /** Slash commands: open the application settings. */
  onOpenSettings?: () => void;
  /** Slash commands: start a fresh conversation. */
  onNewChat?: () => void;
  /** Workspace picker: add a local folder. */
  onAddProject?: () => void;
  /** Workspace picker: register a new SSH connection. */
  onAddSsh?: () => void;
  /** Connection mode from the Rust core. Cloud workspace is only enabled
   *  when the app is connected to a remote Locaryn server (mode === "remote"). */
  connectionMode?: ConnectionMode;
  /** La conversation vient d'être rangée dans un projet, sur proposition du
   *  petit modèle : les listes doivent suivre. */
  onSessionMoved?: (projectId: string) => void;
  /** Nom du noyau alternatif qui pilote cette conversation (OpenClaw,
   *  Hermes…). Absent = noyau Locaryn natif. */
  coreName?: string | null;
  activeCapabilities?: string[];
  /**
   * Signale que cette conversation attend une réponse, ou qu'elle est cassée.
   *
   * L'appelant en fait une pastille dans la liste : sans cela, une conversation
   * en pause depuis dix minutes ne se distingue pas d'une conversation finie —
   * or l'une bloque le travail et l'autre non.
   */
  /** Les questions du modèle et les alertes, tenues par l'application. */
  attention?: readonly AttentionItem[];
  onAttentionAnswer?: (
    id: string,
    answer: { choice?: string | null; text?: string | null },
  ) => void;
  onAttentionDismiss?: (id: string) => void;
  /** Un outil de cette conversation attend un accord, ou ne l'attend plus. */
  onAccordAttendu?: (sessionId: string, attendu: boolean) => void;
  extensions?: InstalledExtension[];
};

/** Écart au bas du fil sous lequel on considère qu'on y est encore. */

/** Ce qu'on peut désigner avec « @ ». */
type MentionItem = {
  name: string;
  label: string;
  hint: string;
  icon: "plugs-connected" | "extensions" | "sparkle" | "globe";
  /** Une distribution WSL : choisie, elle devient `@wsl:<nom>`. */
  distro?: string;
};

/** `@wsl ` (ou `@wsl:Ubu`) juste avant le curseur : la liste
 *  propose alors les distributions installées. */
/** Au-delà, « @ » garde ce qu'il connaît : un connecteur occupé ne bloque plus la liste. */
const DELAI_MENTIONS_MS = 4000;

const MENTION_WSL = /(?:^|\s)@wsl(?::([\w.-]*)|\s)$/i;

/** Durée de l'appui sur la jauge qui déclenche la compression. Assez longue
 *  pour qu'un clic distrait ne compresse rien. */
const APPUI_COMPRESSION_MS = 1200;

/** En « auto », une réponse JSON imposée seulement quand la demande le dit
 *  en toutes lettres (« réponds en JSON », « au format JSON », « as JSON »).
 *  « structure », « schéma » ou le simple mot « json » l'activaient : « la
 *  structure du projet » ou un cahier des charges imposait du JSON, et avec
 *  les outils llama-server refusait la requête (« failed to parse grammar »). */
function wantsJson(prompt: string): boolean {
  return /\b((r[ée]ponds?|r[ée]ponse|uniquement|seulement|sortie|renvoie|rends?|donne)\s+(\w+\s+){0,2}en\s+json|(au|en)\s+format\s+json|json\s+(uniquement|seulement|only|valide)|(as|in)\s+(valid\s+)?json|only\s+json|respond\s+(\w+\s+){0,2}json)\b/i.test(
    prompt,
  );
}

/** Pull inline images and generic artifact markers out of a stored message
 *  so they render as real images (the markdown renderer has no image support).
 *  The marker is deliberately UI-only: it is stripped before the next model
 *  request and never shown as a filesystem path. */
function splitInlineImages(content: string): {
  text: string;
  images?: string[];
  imagePaths?: Array<string | undefined>;
} {
  const sources: string[] = [];
  const paths: Array<string | undefined> = [];
  const withoutMarkers = content.replace(
    /<!--locaryn-image:([\s\S]*?)-->/g,
    (_m, encoded: string) => {
      try {
        const path = JSON.parse(encoded);
        if (typeof path === "string" && path) {
          sources.push(toMediaUrl(path));
          paths.push(path);
        }
      } catch {
        // Ignore malformed UI markers rather than exposing implementation data.
      }
      return "";
    },
  );
  const text = withoutMarkers
    .replace(/!\[[^\]]*\]\(([^)]+)\)/g, (_m, url: string) => {
      sources.push(toMediaUrl(url));
      paths.push(/^(?:data:|blob:|https?:|asset:)/i.test(url) ? undefined : url);
      return "";
    })
    .trim();
  return sources.length ? { text, images: sources, imagePaths: paths } : { text: content };
}

/** Les cartes de suivi d'un plan ou d'un objectif sont conservées comme commentaires HTML
 *  transparents, ce qui permet de les réafficher à l'identique au rechargement de la conversation. */
function splitInlineSuivi(content: string): { text: string; suivi: Suivi | null } {
  let suivi: Suivi | null = null;
  const text = content
    .replace(/<!--locaryn-suivi:([\s\S]*?)-->/g, (_m, encoded: string) => {
      try {
        const parsed = JSON.parse(encoded) as unknown;
        if (parsed && typeof parsed === "object" && "genre" in parsed && "etapes" in parsed) {
          suivi = parsed as Suivi;
        }
      } catch {
        // Ignorer un marqueur corrompu
      }
      return "";
    })
    .trim();
  return { text, suivi };
}

/** Les fichiers joints à un message (hors images), gardés avec lui dans un
 *  marqueur : rouverte, la bulle montre encore ce qui avait été joint. */
function splitInlineJoints(content: string): { text: string; joints: MessageAttachment[] } {
  const joints: MessageAttachment[] = [];
  const natures: MessageAttachment["kind"][] = ["text", "audio", "video", "other"];
  const text = content
    .replace(/<!--locaryn-joints:([\s\S]*?)-->/g, (_m, encoded: string) => {
      try {
        const liste: unknown = JSON.parse(encoded);
        if (!Array.isArray(liste)) return "";
        for (const j of liste as { kind?: unknown; name?: unknown }[]) {
          if (typeof j?.name !== "string" || !j.name) continue;
          const kind = natures.find((n) => n === j.kind) ?? "other";
          joints.push({ kind, name: j.name });
        }
      } catch {
        // Un marqueur abîmé : la bulle s'affiche sans ses pièces, pas avec du JSON.
      }
      return "";
    })
    .trim();
  return { text, joints };
}

/** Audio artifacts are persisted as transparent HTML comments so a session
 *  can restore the playable note without showing a filesystem path to the
 *  model or the user. */
function splitInlineAudio(content: string): { text: string; paths: string[] } {
  const paths: string[] = [];
  const text = content
    .replace(/<!--locaryn-audio:([\s\S]*?)-->/g, (_m, encoded: string) => {
      try {
        const path = JSON.parse(encoded);
        if (typeof path === "string" && path) paths.push(path);
      } catch {
        // Ignore a malformed marker rather than exposing implementation data.
      }
      return "";
    })
    .trim();
  return { text, paths };
}

/** En tête du message qui remplace les échanges compressés (même texte que
 *  `PREFIXE_RESUME` côté Rust). */
const PREFIXE_RESUME = "[Resume des echanges precedents]\n";

function storedMessageItems(m: {
  id: string;
  role: string;
  content: string;
  created_at?: string;
}): ChatItem[] {
  // Les résultats d'outils sont gardés pour le modèle (il sait ce qu'il a
  // fait au message suivant), pas pour la lecture.
  if (m.role === "tool") return [];
  // Les consignes d'étape que l'application s'envoie : le modèle les relit,
  // la personne ne doit pas les voir comme si elle les avait écrites.
  if (m.role === "user" && estConsigneInterne(m.content)) return [];
  // Le résumé qui remplace les vieux échanges : une note dans le fil, pas une
  // bulle signée du modèle.
  if (m.role === "assistant" && m.content.startsWith(PREFIXE_RESUME)) {
    return [
      {
        id: m.id,
        kind: "log",
        text: `Résumé des échanges précédents — ${m.content.slice(PREFIXE_RESUME.length).trim()}`,
      },
    ];
  }
  const avecJoints = splitInlineJoints(m.content);
  const avecSuivi = splitInlineSuivi(avecJoints.text);
  const audio = splitInlineAudio(avecSuivi.text);
  const parsed = splitInlineImages(audio.text);
  const result: ChatItem[] = [];
  if (avecSuivi.suivi) {
    result.push({
      id: `${m.id}:suivi`,
      kind: "suivi",
      suivi: avecSuivi.suivi,
    });
  }
  if (parsed.text || parsed.images?.length || avecJoints.joints.length) {
    result.push({
      id: m.id,
      kind: "msg",
      role: m.role as "user" | "assistant",
      text: parsed.text,
      at: m.created_at,
      images: parsed.images,
      imagePaths: parsed.imagePaths,
      attachments: avecJoints.joints.length ? avecJoints.joints : undefined,
    });
  }
  audio.paths.forEach((path, index) => {
    result.push({
      id: `${m.id}:audio:${index}`,
      kind: "audio",
      path,
      url: null,
      status: "loading",
    });
  });
  return result;
}

/** En tête d'un résultat d'outil enregistré après un échec (posé côté Rust). */
const PREFIXE_ECHEC = "[échec] ";

/**
 * Une conversation rouverte, telle qu'elle était à l'écran : les messages,
 * mais aussi les outils que le modèle a appelés et ce qu'ils ont rendu.
 *
 * Les appels sont gardés avec la réponse et leurs résultats la suivent ; les
 * ignorer faisait disparaître tout le travail du modèle à la réouverture —
 * il ne restait que sa phrase de fin.
 */
function storedConversationItems(msgs: Message[]): ChatItem[] {
  const sorties = new Map<string, string>();
  for (const m of msgs) {
    if (m.role === "tool" && m.tool_call_id) sorties.set(m.tool_call_id, m.content);
  }
  return msgs.flatMap((m) => {
    const appels = m.role === "assistant" ? (m.tool_calls ?? []) : [];
    const outils: ChatItem[] = appels.map((a) => {
      const sortie = sorties.get(a.call_id) ?? "";
      const echec = sortie.startsWith(PREFIXE_ECHEC);
      return {
        id: `${m.id}:outil:${a.call_id}`,
        kind: "tool",
        callId: a.call_id,
        tool: a.tool,
        args: a.args,
        status: echec ? "error" : "ok",
        output: echec ? sortie.slice(PREFIXE_ECHEC.length) : sortie,
      };
    });
    return [...outils, ...storedMessageItems(m)];
  });
}

/**
 * Ce que le bouton « Joindre » annonce au survol.
 *
 * L'utilisateur qui ouvre la fenetre de selection et n'y voit aucune image n'a
 * aucune raison de deviner pourquoi : le filtre vient du modele charge, et rien
 * a l'ecran ne le disait. L'infobulle est donc l'endroit ou on l'explique, et
 * elle nomme le fichier qui manque plutot que de rester vague.
 */
function infobulleJoindre(a: ModelAbilities | null): string {
  if (!a) return "Joindre des fichiers au message";
  if (a.vision) {
    return `Joindre des images ou des fichiers. Le modèle chargé sait analyser les images, grâce au projecteur ${a.projector ?? "multimodal"} qui accompagne ses poids.`;
  }
  return "Joindre uniquement des fichiers. Le modèle chargé ne sait pas analyser d'images — il lui faudrait un fichier « mmproj » à côté de ses poids ; chargez un modèle multimodal pour les joindre aussi.";
}

/** Au-dela, un fichier texte remplirait la fenetre de contexte a lui seul. */
const MAX_TEXTE_OCTETS = 256 * 1024;

/** Un fichier est-il une image, d'apres ce que le systeme en dit. */
function estImage(file: File): boolean {
  return file.type.startsWith("image/");
}

/** Audio ou vidéo, d'après le type que le système donne ou, à défaut, l'extension
 *  (un `.m4a` ou un `.mkv` arrive parfois sans type). */
function natureMedia(file: File): "audio" | "video" | null {
  if (file.type.startsWith("audio/")) return "audio";
  if (file.type.startsWith("video/")) return "video";
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  if (["mp3", "wav", "ogg", "oga", "m4a", "flac", "aac", "opus"].includes(ext)) return "audio";
  if (["mp4", "webm", "mkv", "mov", "avi", "m4v", "ogv"].includes(ext)) return "video";
  return null;
}

/**
 * Le fichier porte-t-il du texte ?
 *
 * Constate au lieu de deviner : plutot qu'une liste d'extensions autorisees —
 * qui ecarte un fichier lisible pour la seule raison qu'il n'y figure pas — on
 * regarde les octets. Un octet nul ou une sequence UTF-8 invalide signe un
 * binaire ; le reste se lit.
 *
 * L'examen porte sur le debut du fichier, assez pour trancher sans le charger
 * en entier.
 */
/** Des octets en base64, par tranches : `btoa` d'un seul tenant déborde la pile sur un gros PDF. */
function enBase64(octets: ArrayBuffer): string {
  const vue = new Uint8Array(octets);
  let binaire = "";
  for (let i = 0; i < vue.length; i += 0x8000) {
    binaire += String.fromCharCode(...vue.subarray(i, i + 0x8000));
  }
  return btoa(binaire);
}

function porteDuTexte(octets: ArrayBuffer): boolean {
  const debut = new Uint8Array(octets, 0, Math.min(octets.byteLength, 8192));
  if (debut.some((o) => o === 0)) return false;
  try {
    new TextDecoder("utf-8", { fatal: true }).decode(debut);
    return true;
  } catch {
    // Un texte legitime coupe au milieu d'un caractere multi-octets echouerait
    // aussi : on retente sans le dernier fragment avant de conclure.
    if (debut.length < 4) return false;
    try {
      new TextDecoder("utf-8", { fatal: true }).decode(debut.subarray(0, debut.length - 3));
      return true;
    } catch {
      return false;
    }
  }
}

/** Ce qu'une lecture a produit : une piece jointe, ou la raison du refus. */
type Lecture = { ok: true; piece: Attachment } | { ok: false; nom: string; raison: string };

/**
 * Lit un fichier joint, quel qu'il soit.
 *
 * Tout se joint : c'est la lecture qui constate ce qu'on peut en faire. Une
 * image part telle quelle vers un modele qui sait la voir ; un fichier qui
 * porte du texte devient un document ; un binaire (PDF, archive…) s'attache
 * quand meme, sous l'etiquette « Autre » — donner ses octets a un modele de
 * texte ne produirait que du charabia, mais l'utilisateur doit pouvoir
 * joindre n'importe quel fichier sans etre bloque par son extension.
 */
async function readFile(file: File, vision: boolean): Promise<Lecture> {
  if (estImage(file)) {
    if (!vision) {
      return {
        ok: false,
        nom: file.name,
        raison: "le modèle chargé ne sait pas analyser d'images",
      };
    }
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as string);
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(file);
    });
    return {
      ok: true,
      piece: {
        id: nextId("att"),
        kind: "image",
        dataUrl,
        base64: dataUrl.replace(/^data:[^;]+;base64,/, ""),
        name: file.name,
      },
    };
  }

  // Audio et vidéo se lisent dans la conversation. Le modèle, lui, ne les reçoit
  // pas directement : ils partent comme les autres binaires, écrits dans le dossier de travail.
  const media = natureMedia(file);
  if (media) {
    const octetsMedia = await file.arrayBuffer();
    return {
      ok: true,
      piece: {
        id: nextId("att"),
        kind: media,
        name: file.name,
        objectUrl: URL.createObjectURL(file),
        base64: enBase64(octetsMedia),
      },
    };
  }

  const octets = await file.arrayBuffer();
  // Un PDF porte du texte que le modèle peut lire, une fois tiré de ses pages.
  if (!porteDuTexte(octets) && /\.pdf$/i.test(file.name)) {
    try {
      const { texte } = await core.extractDocument(file.name, enBase64(octets));
      return {
        ok: true,
        piece: {
          id: nextId("att"),
          kind: "text",
          text: texte,
          base64: enBase64(octets),
          name: file.name,
        },
      };
    } catch (e) {
      return { ok: false, nom: file.name, raison: String(e) };
    }
  }
  if (!porteDuTexte(octets)) {
    // Les binaires (.pcap, archives, binaires, etc.) sont emballés en base64 pour être déposés
    // physiquement dans le dossier de travail de la session par le backend.
    return {
      ok: true,
      piece: {
        id: nextId("att"),
        kind: "other",
        name: file.name,
        base64: enBase64(octets),
      },
    };
  }

  let texte = new TextDecoder("utf-8").decode(octets);
  // Tronquer plutot que refuser : un journal de 40 Mo reste utile par son
  // debut, et un refus sec obligerait l'utilisateur a le decouper lui-meme.
  // La coupure est annoncee dans le texte, pour que le modele ne conclue pas
  // sur un fichier qu'il n'a pas vu en entier.
  if (texte.length > MAX_TEXTE_OCTETS) {
    texte = `${texte.slice(0, MAX_TEXTE_OCTETS)}\n\n[Document tronqué : seuls les ${MAX_TEXTE_OCTETS} premiers caractères ont été joints.]`;
  }
  return {
    ok: true,
    piece: {
      id: nextId("att"),
      kind: "text",
      text: texte,
      base64: enBase64(octets),
      name: file.name,
    },
  };
}

export function ChatPanel({
  sessionId,
  projectId,
  ephemeral,
  onOpenMarketplace,
  onCreateSessionForPrompt,
  onFirstMessage,
  onOpenSettings,
  onNewChat,
  onAddProject,
  onAddSsh,
  connectionMode,
  onSessionMoved,
  coreName,
  activeCapabilities = [],
  attention,
  onAttentionAnswer,
  onAttentionDismiss,
  onAccordAttendu,
  extensions = [],
}: Props) {
  const welcome = useWelcome();
  const { lang } = useI18n();
  const [items, setItems] = useState<ChatItem[]>([]);
  // Lu après coup, quand une réponse finit : sa dernière version rendue.
  const itemsRef = useRef<ChatItem[]>(items);
  itemsRef.current = items;
  const [input, setInput] = useState("");
  // Texte provisoire d'une extension (dictée en cours) : affiché grisé à la
  // place de la saisie, non modifiable, jusqu'à ce qu'elle le valide.
  const [brouillon, setBrouillon] = useState<string | null>(null);
  // Un brouillon appartient à la conversation où il a commencé : en changer
  // ne laisse pas le champ grisé et bloqué.
  // biome-ignore lint/correctness/useExhaustiveDependencies: on réagit au seul changement de conversation
  useEffect(() => {
    setBrouillon(null);
  }, [sessionId]);
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  /** Les pièces jointes de chaque message envoyé, pour les rendre à l'édition. */
  const piecesEnvoyees = useRef(new Map<string, Attachment[]>());
  /** JSON output: "auto" (detect from the prompt), "on" or "off".
   *  No composer chip — it wasted space; `/json` cycles it when needed. */
  const [jsonMode, setJsonMode] = useState<"auto" | "on" | "off">("auto");
  const [reasoning, setReasoning] = useState<ReasoningLevel>("auto");
  const [messageQueue, setMessageQueue] = useState<QueuedMessage[]>([]);
  /** Après un Stop, la file attend : rien ne repart tant que la personne ne
   *  l'a pas relancée (en envoyant, ou par « Reprendre »). */
  const [filePause, setFilePause] = useState(false);
  /** File réduite à son en-tête : cinq messages en attente ne doivent pas
   *  repousser la conversation hors de l'écran. */
  const [fileReduite, setFileReduite] = useState(false);
  /** Le message de la file affiché en entier (les autres tiennent sur une
   *  ligne). */
  const [fileDeplie, setFileDeplie] = useState<string | null>(null);
  const [rapportsOuverts, setRapportsOuverts] = useState(false);
  const [streaming, setStreaming] = useState(false);
  // La barre d'état masque le compte à rebours d'éjection pendant une
  // réponse : elle l'apprend ici, sans attendre son sondage.
  useEffect(() => {
    window.dispatchEvent(new CustomEvent("locaryn:generation", { detail: streaming }));
  }, [streaming]);
  /**
   * La conversation est en train d'être créée pour le premier message.
   *
   * Le bouton restait « Envoyer » pendant cette attente, et un nouvel appui
   * relançait la même création : si elle tardait, rien ne bougeait, et le chat
   * paraissait ne pas répondre du tout.
   */
  const [creating, setCreating] = useState(false);
  const creatingRef = useRef(false);
  const [stopping, setStopping] = useState(false);
  const stopRequestedRef = useRef(false);
  /**
   * Ce qu'on attend avant le premier jeton.
   *
   * `charge` : le modele n'est pas en memoire, il faut l'y mettre — une
   * attente longue, qui merite d'etre annoncee. `attend` : le modele est
   * charge, la reponse arrive — quelques centaines de millisecondes, ou un
   * fil suffit. `null` : le texte coule, il se montre tout seul.
   */
  const [attente, setAttente] = useState<PhaseAttente | null>(null);
  /** L'historique de la conversation qu'on ouvre est en route : sa place est
   *  tenue par un squelette, pas par l'accueil d'une conversation vide. */
  const [ouverture, setOuverture] = useState(false);
  /** La conversation est en cours de compression (résumé par le modèle) :
   *  une onde dans le fil, en attendant que le résumé soit écrit. */
  const [compactage, setCompactage] = useState(false);
  // Une fois le modèle en mémoire, l'attente qui reste est la lecture de la
  // conversation (outils, historique) : la dire, plutôt que d'annoncer un
  // chargement déjà fini. Une attente sans premier mot au-delà de trois
  // secondes est elle aussi une lecture.
  useEffect(() => {
    if (attente === "attend") {
      const t = window.setTimeout(() => setAttente((a) => (a === "attend" ? "lit" : a)), 3000);
      return () => window.clearTimeout(t);
    }
    if (attente !== "charge") return;
    const t = window.setInterval(() => {
      core
        .modelResidency()
        .then((r) => {
          if (r.loaded) setAttente((a) => (a === "charge" ? "lit" : a));
        })
        .catch(echecJournalise("ChatPanel : modelResidency"));
    }, 2000);
    return () => window.clearInterval(t);
  }, [attente]);
  const [activeModel, setActiveModel] = useState<string>("");
  // Le modèle utilisé accompagne les rapports anonymes (erreurs, notes).
  useEffect(() => {
    if (!activeModel) return;
    etatRapports(activeModel).catch((e) =>
      console.warn("[Rapports] modèle non transmis aux rapports :", e),
    );
  }, [activeModel]);
  // Le dernier échange, pour « J'ai un problème » dans la barre du bas.
  useEffect(() => {
    const derniere = [...items]
      .reverse()
      .find((it) => it.kind === "msg" && it.role === "assistant");
    publierDernierEchange(
      derniere ? echangeDe(items, derniere.id, (t) => splitReasoning(t).answer) : null,
    );
  }, [items]);
  useEffect(() => () => publierDernierEchange(null), []);
  const [installedModels, setInstalledModels] = useState<string[]>([]);
  const [quickModelOpen, setQuickModelOpen] = useState(false);
  const [ragOpen, setRagOpen] = useState(false);
  const [isLocalModel, setIsLocalModel] = useState(true);
  /** Where the agent works: a local folder, an SSH server, a remote environment, or standalone. */
  const [workspace, setWorkspace] = useState<WorkspaceSelection>({
    kind: "none",
    id: null,
    label: "Dossier de travail",
  });
  /** Directory the code runner and terminal should use for this session. */
  const [runCwd, setRunCwd] = useState<string | null>(null);
  /** One-click next-step suggestions, asked to the model after each answer. */
  const [followups, setFollowups] = useState<string[]>([]);
  const [followupsLoading, setFollowupsLoading] = useState(false);
  /** Slash-command palette: matches for the current input, and the highlighted row. */
  const [slash, setSlash] = useState<SlashSuggestion | null>(null);
  /** Demande d'approbation en cours. `null` = aucune fenêtre ouverte. */
  const accords = useAccords();
  const accordsIci = accords.filter((a) => a.sessionId === sessionId);
  const approval = accordsIci[0] ?? null;
  // Commandes apportees par les plugins actifs. Rechargees au montage :
  // installer ou desactiver une extension change la palette sans redemarrage.
  const [extCommands, setExtCommands] = useState<SlashCommand[]>([]);
  const [slashIndex, setSlashIndex] = useState(0);
  const paletteRef = useRef<HTMLDivElement>(null);
  /** La palette a été ouverte par un « /mot » en fin de texte : choisir une
   *  entrée l'insère au lieu de l'exécuter (le message garde son texte). */
  const [slashInline, setSlashInline] = useState(false);
  /** Bornes du « /mot » en cours de frappe, pour le remplacer à sa place
   *  même quand du texte le suit. */
  const slashBornesRef = useRef<{ debut: number; fin: number } | null>(null);
  /** Les skills, proposés aussi dans la palette « / » (insérés en « @nom »). */
  const [skillCommands, setSkillCommands] = useState<SlashCommand[]>([]);
  /** « @ » : connecteurs MCP et extensions actives qu'on peut désigner au
   *  modèle pour cette demande. */
  const [mention, setMention] = useState<{ query: string; items: MentionItem[] } | null>(null);
  const [mentionIndex, setMentionIndex] = useState(0);
  const connecteursRef = useRef<McpServerInfo[] | null>(null);
  /** Skills intégrés et d'extension, lus au premier « @ ». */
  const skillsRef = useRef<SkillInfo[] | null>(null);
  /** Cache synchronisé des mentions pour éliminer toute latence lors de la frappe de « @ ». */
  const mentionsCacheRef = useRef<MentionItem[] | null>(null);
  const mentionsFetchingRef = useRef<boolean>(false);
  const mentionsTimestampRef = useRef<number>(0);
  /** Set by /plan: the next message is executed as a step-by-step plan. */
  const [planNext, setPlanNext] = useState(false);
  /**
   * Ce que `/workflow` et `/loop` ont impose au prochain message.
   *
   * Ils ne remplacent pas le message : ils le modifient, et se cumulent. L'etat
   * vit donc a cote de `planNext` plutot que de le remplacer — `/plan` laisse
   * le modele decider, `/workflow` ne le laisse pas.
   */
  const [forceWorkflow, setForceWorkflow] = useState(false);
  /** `/objectif` choisi dans la palette : la prochaine demande devient un objectif. */
  const [goalNext, setGoalNext] = useState(false);
  /** `/equipe` choisi dans la palette : s'applique au prochain envoi. */
  const [equipeNext, setEquipeNext] = useState(false);
  const [loopCount, setLoopCount] = useState<number | null>(null);
  /** Suivi masqué par l'utilisateur (fermeture de la fenêtre au-dessus de la saisie). */
  const [suiviMasque, setSuiviMasque] = useState<string | null>(null);
  /**
   * Le plan qui tourne, tenu à part du fil. Le fil est relu depuis la base
   * (reprise, compression, suivi en direct) et la carte d'un plan en cours n'y
   * est pas encore : elle disparaissait en pleine exécution, sans plus aucun
   * suivi des étapes.
   */
  const [suiviVivant, setSuiviVivant] = useState<{ sid: string; id: string; suivi: Suivi } | null>(
    null,
  );

  const streamRef = useRef<HTMLDivElement>(null);
  /** Le fil suit-il le dernier message ? Faux dès que la personne remonte lire,
   *  même pendant que le modèle écrit. */
  const suivi = useRef(nouveauSuivi());
  const fenetreRef = useRef<FenetreDuFil | null>(null);
  const [detached, setDetached] = useState(false);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  // La visionneuse d'image propose de retoucher : elle prépare la demande ici.
  useEffect(() => {
    const surCompose = (ev: Event) => {
      const texte = (ev as CustomEvent<string>).detail;
      if (typeof texte !== "string") return;
      setInput(texte);
      inputRef.current?.focus();
    };
    window.addEventListener("locaryn:compose", surCompose);
    return () => window.removeEventListener("locaryn:compose", surCompose);
  }, []);

  // Une sélection du terminal jointe au message : une pièce jointe texte,
  // comme un fichier, à côté de laquelle on écrit son commentaire.
  useEffect(() => {
    const surJoindre = (ev: Event) => {
      const d = (ev as CustomEvent<AttachedText>).detail;
      if (!d?.text) return;
      setAttachments((prev) => [
        ...prev,
        { id: nextId("att"), kind: "text", name: d.name, text: d.text },
      ]);
      inputRef.current?.focus();
    };
    window.addEventListener(ATTACH_TEXT_EVENT, surJoindre);
    return () => window.removeEventListener(ATTACH_TEXT_EVENT, surJoindre);
  }, []);
  const fileRef = useRef<HTMLInputElement>(null);
  /**
   * Ce que le modele charge accepte. Recharge quand le modele change : c'est
   * lui qui decide de ce que la fenetre de selection affiche, et de ce que
   * l'infobulle du bouton annonce.
   */
  const [abilities, setAbilities] = useState<ModelAbilities | null>(null);
  const queueRef = useRef<QueuedMessage[]>([]);
  queueRef.current = messageQueue;
  const sessionRef = useRef<string | null>(sessionId);
  sessionRef.current = sessionId;
  /** Le numéro de la réponse que ce fil suit. Changer de conversation le fait
   *  avancer : la réponse précédente continue côté serveur et s'enregistre
   *  dans la sienne, mais ses jetons ne s'affichent plus ici — ils se
   *  déversaient dans la nouvelle conversation. */
  const runRef = useRef(0);
  const runSessionRef = useRef<string | null>(null);
  /** Les conversations où Stop a été demandé : un /plan détaché (on regarde
   *  ailleurs) ne s'arrête que pour le sien, jamais parce qu'on a changé
   *  d'écran. */
  const arretsRef = useRef<Set<string>>(new Set());
  /** Ce que la boucle d'agent a mesuré au dernier tour de cette conversation. */
  const [ctxUsage, setCtxUsage] = useState<ContextUsage | null>(null);
  // Le brouillon appartient à la conversation où il a été écrit : en changer ne
  // l'emporte pas avec soi, et le retrouver à son retour. Sur l'écran d'accueil
  // (aucune conversation), il ne se garde pas.
  const brouillonsRef = useRef<Map<string, { texte: string; pieces: Attachment[] }>>(new Map());
  const champRef = useRef({ input, attachments });
  champRef.current = { input, attachments };
  const champDeRef = useRef<string | null>(sessionId);
  useEffect(() => {
    const avant = champDeRef.current;
    if (avant === sessionId) return;
    if (avant) {
      brouillonsRef.current.set(avant, {
        texte: champRef.current.input,
        pieces: champRef.current.attachments,
      });
    }
    const suivant = sessionId ? brouillonsRef.current.get(sessionId) : undefined;
    setInput(suivant?.texte ?? "");
    setAttachments(suivant?.pieces ?? []);
    champDeRef.current = sessionId;
  }, [sessionId]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: `sessionId` n'est pas lu, il signale le changement de conversation.
  useEffect(() => {
    setCtxUsage(null);
    setCtxDetails(false);
    setSuiviMasque(null);
  }, [sessionId]);

  /** Le dernier suivi (plan ou objectif) attaché à cette conversation. */
  const latestSuivi = useMemo(() => {
    for (let i = items.length - 1; i >= 0; i--) {
      const it = items[i];
      if (it.kind === "suivi") return it;
    }
    return null;
  }, [items]);
  // Le plan en cours d'abord : le fil relu depuis la base ne l'a pas encore.
  const suiviAffiche =
    suiviVivant && suiviVivant.sid === sessionId && suiviVivant.suivi.etat === "cours"
      ? { id: suiviVivant.id, suivi: suiviVivant.suivi }
      : latestSuivi;

  // Une autre conversation à l'écran : la réponse en cours ailleurs est
  // détachée, et celle-ci est libre d'envoyer tout de suite.
  useEffect(() => {
    if (runSessionRef.current && runSessionRef.current !== sessionId) {
      runRef.current += 1;
      runSessionRef.current = null;
      stopRequestedRef.current = false;
      setStreaming(false);
      setAttente(null);
    }
  }, [sessionId]);
  const fileVisible = messageQueue.filter((m) => m.sessionId === sessionId);
  const comptesRendus = fileVisible.filter((m) => m.compteRendu).length;
  /** Au-delà d'un compte rendu, une seule ligne les tient tous. */
  const rapportsGroupes = comptesRendus > 1;

  // Une question du modèle arrive : un son, parce que la bannière ne part pas
  // quand la fenêtre est devant vous — et qu'une question qui attend sans
  // bruit est une question qu'on finit par oublier. La première lecture ne
  // sonne pas : à l'ouverture, ce qui attendait déjà ne doit pas réveiller.
  const questionsVuesRef = useRef<Set<string> | null>(null);
  useEffect(() => {
    const items = attention ?? [];
    if (!questionsVuesRef.current) {
      questionsVuesRef.current = new Set(items.map((a) => a.id));
      return;
    }
    for (const a of items) {
      if (!questionsVuesRef.current.has(a.id) && a.urgency === "question") {
        void jouerSon();
      }
      questionsVuesRef.current.add(a.id);
    }
  }, [attention]);

  // La file se vide d'elle-même, dans l'ordre, dès que le modèle est libre.
  // Un effet plutôt qu'un appel à la fin de `send` : celui-ci relisait un
  // `streaming` figé à `true` et ressortait sans rien envoyer — les messages
  // en file ne partaient jamais.
  useEffect(() => {
    if (streaming || stopping || creating || filePause) return;
    const prochain = messageQueue.find((m) => m.sessionId === sessionId && !m.remis);
    if (!prochain) return;
    setMessageQueue((prev) => prev.filter((m) => m.id !== prochain.id));
    void send(prochain.text, prochain.attachments, true);
  }, [streaming, stopping, creating, filePause, messageQueue, sessionId]);

  // Le modèle a lu un message remis : il entre dans la conversation, à
  // l'endroit où le modèle l'a reçu.
  useEffect(() => {
    if (!isTauri) return;
    let fin: (() => void) | null = null;
    let vivant = true;
    void listen<{ sessionId: string; ids: string[] }>("chat-mail-read", (ev) => {
      const { sessionId: sid, ids } = ev.payload;
      const lus = queueRef.current.filter((m) => ids.includes(m.id));
      setMessageQueue((prev) => prev.filter((m) => !ids.includes(m.id)));
      if (sid !== sessionRef.current || lus.length === 0) return;
      setItems((prev) => [
        ...prev,
        ...lus.map((m) => ({
          id: nextId("msg"),
          kind: "msg" as const,
          role: "user" as const,
          text: m.text,
          luEnCours: true,
        })),
      ]);
    }).then((un) => {
      if (vivant) fin = un;
      else un();
    });
    return () => {
      vivant = false;
      fin?.();
    };
  }, []);
  // Une réponse lancée ailleurs (le téléphone, servi par le service de cette
  // machine) se suit ici en direct : sans ça, elle n'apparaissait qu'une fois
  // finie, après avoir quitté puis rouvert la conversation. On regarde à
  // l'ouverture puis toutes les quelques secondes tant que rien ne tourne ici.
  const streamingRef = useRef(false);
  streamingRef.current = streaming;

  // Éjecter le modèle pendant qu'il répond, c'est arrêter : un plan ne doit
  // pas le recharger aussitôt pour l'étape suivante.
  useEffect(() => {
    const surEjection = () => {
      if (!streamingRef.current) return;
      void stopGeneration();
    };
    window.addEventListener("locaryn:model-ejecting", surEjection);
    return () => window.removeEventListener("locaryn:model-ejecting", surEjection);
  });
  const handleEventRef = useRef<(ev: StreamEvent) => void>(() => {});
  useEffect(() => {
    if (!isTauri || !sessionId) return;
    const sid = sessionId;
    let fini = false;
    let attente: ReturnType<typeof setTimeout> | null = null;
    const relire = async () => {
      try {
        const msgs = await core.listMessages(sid);
        if (sessionRef.current === sid) setItems(storedConversationItems(msgs));
      } catch (e) {
        console.warn("conversation non relue :", e);
      }
    };
    const libre = () => !streamingRef.current && !runSessionRef.current;
    /** Suit une réponse qui tourne sans cet écran. `connue` : on la sait en
     *  cours avant son premier événement (une réponse d'ici, encore en
     *  lecture de la conversation) — l'indicateur s'affiche tout de suite. */
    const suivre = async (
      ecouter: (onEvent: (ev: StreamEvent) => void) => Promise<boolean>,
      connue: boolean,
    ) => {
      runRef.current += 1;
      const run = runRef.current;
      let suivie = false;
      const ouvrir = () => {
        suivie = true;
        runSessionRef.current = sid;
        fullTextRef.current = "";
        setStreaming(true);
      };
      if (connue) {
        ouvrir();
        setAttente("attend");
        await relire();
      }
      const ici = () => runRef.current === run && sessionRef.current === sid;
      // Un à un, dans l'ordre reçu : le début de la réponse, traité après la
      // demande d'accord qui le suit, la refermait.
      let suite: Promise<void> = Promise.resolve();
      try {
        await ecouter((ev) => {
          if (!ici()) return;
          if (!suivie) {
            // La question est déjà enregistrée : elle s'affiche, puis la
            // réponse depuis son début.
            ouvrir();
            suite = relire();
          }
          suite = suite
            .then(() => {
              if (ici()) handleEventRef.current(ev);
            })
            .catch((e: unknown) => console.warn("événement non affiché :", e));
        });
      } catch (e) {
        console.warn("suivi en direct impossible :", e);
      }
      await suite;
      if (suivie && runRef.current === run) {
        runSessionRef.current = null;
        setStreaming(false);
        setAttente(null);
        // Une réponse finie pendant qu'on regardait ailleurs : le son dit
        // qu'elle est là, la relecture met le fil à jour.
        if (fullTextRef.current.trim()) void jouerSon();
        // La version enregistrée remplace ce qui a été reçu au vol.
        await relire();
      }
    };
    // Une réponse lancée ici puis quittée (on a ouvert une autre
    // conversation) d'abord, sinon celle du téléphone.
    const guetter = async () => {
      if (fini) return;
      if (libre()) {
        const ici = await core.localRepliesRunning().catch((e: unknown) => {
          console.warn("réponses en cours illisibles :", e);
          return [] as string[];
        });
        if (!fini && libre()) {
          if (ici.includes(sid)) await suivre((f) => core.followLocalReply(sid, f), true);
          else await suivre((f) => core.watchLiveSession(sid, f), false);
        }
      }
      if (!fini) attente = setTimeout(() => void guetter(), 3000);
    };
    void guetter();
    return () => {
      fini = true;
      if (attente) clearTimeout(attente);
    };
  }, [sessionId]);
  // Un sous-agent a fini : son compte rendu revient à la conversation qui l'a
  // lancé — remis au modèle s'il travaille encore, sinon envoyé comme message
  // (par la file, qui le fait partir dès que cette conversation est libre).
  // Une demande d'accord d'un sous-agent s'affiche comme celles du modèle.
  const recevoirAccordRef = useRef<typeof recevoirAccord>(recevoirAccord);
  const envoyerMaintenantRef = useRef<(qm: QueuedMessage) => Promise<void>>(async () => {});
  useEffect(() => {
    const surFin = (e: Event) => {
      const d = (e as CustomEvent<SousAgentFini>).detail;
      const qm: QueuedMessage = {
        id: nextId("q"),
        sessionId: d.parent,
        text: d.ok
          ? `[Compte rendu du sous-agent « ${d.nom} »]
${d.texte}`
          : `[Le sous-agent « ${d.nom} » n'a pas abouti : ${d.texte}]`,
        attachments: [],
        compteRendu: true,
      };
      setMessageQueue((prev) => [...prev, qm]);
      if (d.parent === sessionRef.current && streamingRef.current) {
        void envoyerMaintenantRef.current(qm);
      }
    };
    const surAccord = (e: Event) => {
      const d = (e as CustomEvent<SousAgentAccord>).detail;
      recevoirAccordRef.current(d.accord, d.parent, d.agent);
    };
    window.addEventListener(SOUS_AGENT_FINI, surFin);
    window.addEventListener(SOUS_AGENT_ACCORD, surAccord);
    return () => {
      window.removeEventListener(SOUS_AGENT_FINI, surFin);
      window.removeEventListener(SOUS_AGENT_ACCORD, surAccord);
    };
  }, []);
  /** Session we just created from the home screen: skip the DB reload once so
   *  the optimistic first message isn't wiped by an empty fetch. */
  const skipLoadRef = useRef<string | null>(null);
  /** La conversation neuve dont la lecture a déjà été sautée : la sauter une
   *  seconde fois l'ouvrait vide quand on y revenait. */
  const lectureSauteeRef = useRef<string | null>(null);
  /** Text of the answer being streamed — used to ask for follow-up suggestions. */
  const fullTextRef = useRef<string>("");

  // Mémorisée sans dépendance : elle ne referme que des setters d'état, donc
  // l'effet de montage peut la citer sans se relancer à chaque rendu.
  const refreshActiveModel = useCallback(async () => {
    try {
      const providers = await core.listProviders();
      const active = providers.find((p) => p.is_active) ?? providers[0];
      // Les modèles de cette machine se lisent chez le moteur local, même quand
      // un catalogue distant est actif : sinon ils disparaissaient
      // du sélecteur, et on ne pouvait plus revenir à un modèle local.
      const local = providers.find((p) => p.kind === "local") ?? active;
      const endpoint = local?.endpoint ?? "http://127.0.0.1:8080";

      let list: string[] = [];
      try {
        list = await core.listModels(endpoint);
        setInstalledModels(list);
      } catch {
        list = local?.model ? [local.model] : [];
        setInstalledModels(list);
      }

      let targetModel = active?.model ?? "";
      // Plus aucun modèle installé : ne pas continuer d'afficher celui qu'on
      // vient de supprimer.
      if (!(active?.kind === "remote") && list.length === 0 && targetModel) {
        targetModel = "";
        if (active) void core.configureProvider(active.endpoint, null);
      }
      // Un modèle distant n'est jamais dans la liste des fichiers installés :
      // le « corriger » vers le premier modèle local annulerait le choix que
      // l'utilisateur vient de faire dans le dossier du fournisseur.
      const isRemote = active?.kind === "remote";
      // Si le modèle enregistré n'existe pas dans les modèles installés, on sélectionne le premier installé
      if (
        !isRemote &&
        (!targetModel || (list.length > 0 && !list.includes(targetModel))) &&
        list.length > 0
      ) {
        targetModel = list[0];
        if (active) {
          void core.configureProvider(active.endpoint, targetModel);
        }
      }

      setActiveModel(targetModel);
      setIsLocalModel(!isRemote);
    } catch {
      // keep fallback
    }
  }, []);

  useEffect(() => {
    refreshActiveModel();
  }, [refreshActiveModel]);

  // Un modèle choisi dans le dossier d'un fournisseur distant — depuis « Mes
  // modèles » ou depuis le panneau du morph — doit se voir tout de suite sous
  // le champ de saisie, sans que l'utilisateur ait à rouvrir la conversation.
  // Un modèle choisi vaut pour la conversation ouverte, pas pour toutes : elle
  // le retient, et les autres gardent le leur.
  useEffect(() => {
    const retenir = () => {
      const sid = sessionRef.current;
      if (!sid || !isTauri) return;
      core.rememberSessionModel(sid).catch((e) => {
        console.warn("[modèle] non retenu pour cette conversation :", e);
      });
    };
    window.addEventListener(ACTIVE_MODEL_CHANGED, retenir);
    window.addEventListener("locaryn:cloud-model-selected", retenir);
    return () => {
      window.removeEventListener(ACTIVE_MODEL_CHANGED, retenir);
      window.removeEventListener("locaryn:cloud-model-selected", retenir);
    };
  }, []);

  // Passer à une autre conversation : son modèle redevient le modèle actif, et
  // le sélecteur le montre.
  useEffect(() => {
    if (!sessionId || !isTauri) return;
    let vivant = true;
    core
      .applySessionModel(sessionId)
      .then((applique) => {
        if (vivant && applique) void refreshActiveModel();
      })
      .catch((e) => {
        console.warn("[modèle] celui de la conversation n'a pas pu être activé :", e);
      });
    return () => {
      vivant = false;
    };
  }, [sessionId, refreshActiveModel]);

  useEffect(() => {
    const onCloudSelected = () => void refreshActiveModel();
    window.addEventListener("locaryn:cloud-model-selected", onCloudSelected);
    window.addEventListener(ACTIVE_MODEL_CHANGED, onCloudSelected);
    return () => {
      window.removeEventListener("locaryn:cloud-model-selected", onCloudSelected);
      window.removeEventListener(ACTIVE_MODEL_CHANGED, onCloudSelected);
    };
  }, [refreshActiveModel]);

  // A chat inside a project works in that folder — reflect it in the picker.
  useEffect(() => {
    if (!projectId) {
      setWorkspace({ kind: "none", id: null, label: "Dossier de travail" });
      return;
    }
    core
      .listProjects()
      .then((ps) => {
        const p = ps.find((x) => x.id === projectId);
        if (!p) return;
        // Le projet caché des conversations libres n'est pas un dossier choisi :
        // la pastille doit dire « aucun », pas afficher son nom interne.
        if (p.path === FREE_CHAT_PATH) {
          setWorkspace({ kind: "none", id: null, label: "Dossier de travail" });
        } else {
          setWorkspace({ kind: "local", id: p.id, label: p.name, path: p.path });
        }
      })
      .catch(echecJournalise("ChatPanel : listProjects"));
  }, [projectId]);

  async function handleWorkspaceChange(next: WorkspaceSelection) {
    setWorkspace(next);
    if (next.kind === "local" && next.id) {
      if (sessionId && projectId !== next.id) {
        try {
          await core.moveSession(sessionId, next.id);
          onSessionMoved?.(next.id);
        } catch (e) {
          console.warn("moveSession failed:", e);
        }
      }
      if (next.path) {
        setRunCwd(next.path);
      } else {
        const ps = await core.listProjects().catch(() => []);
        const found = ps.find((p) => p.id === next.id);
        if (found) setRunCwd(found.path);
      }
    } else if (next.kind === "none") {
      if (sessionId && projectId) {
        try {
          await core.moveSession(sessionId, FREE_CHAT_PATH);
          onSessionMoved?.(FREE_CHAT_PATH);
        } catch (e) {
          console.warn("detach session failed:", e);
        }
      }
      if (sessionId) {
        core
          .sessionWorkspace(sessionId)
          .then(setRunCwd)
          .catch(() => setRunCwd(null));
      }
    }
  }

  // Resolve the real workspace directory for this session (project path or a
  // per-session temp folder for free chats).
  useEffect(() => {
    if (!sessionId) {
      setRunCwd(null);
      return;
    }
    core
      .sessionWorkspace(sessionId)
      .then((p) => setRunCwd(p))
      .catch(() => setRunCwd(null));
  }, [sessionId]);

  /** Ensure the code runner has a cwd before executing. */
  async function resolveRunCwd(): Promise<string | null> {
    if (runCwd) return runCwd;
    if (!sessionId) return null;
    try {
      const p = await core.sessionWorkspace(sessionId);
      setRunCwd(p);
      return p;
    } catch {
      return null;
    }
  }

  // Extensions can add assistant content (for example a generated artifact)
  // through the generic plugin bridge. Persisted content is also inserted in
  // the live stream so the user sees it without changing conversations.
  useEffect(() => {
    const onPluginMessage = (event: Event) => {
      const detail = (event as CustomEvent<{ sessionId?: string; content?: string }>).detail;
      if (!detail?.content || (detail.sessionId && detail.sessionId !== sessionId)) return;
      const parsed = storedMessageItems({
        id: nextId("plugin-msg"),
        role: "assistant",
        content: detail.content,
      });
      if (parsed.length > 0) setItems((prev) => [...prev, ...parsed]);
    };
    window.addEventListener("locaryn:chat-message", onPluginMessage);
    return () => window.removeEventListener("locaryn:chat-message", onPluginMessage);
  }, [sessionId]);

  useEffect(() => {
    setOuverture(false);
    if (!sessionId) {
      setItems([]);
      setFollowups([]);
      return;
    }
    setFollowups([]);
    if (creatingRef.current || skipLoadRef.current === sessionId) {
      skipLoadRef.current = null;
      lectureSauteeRef.current = sessionId;
      return;
    }
    // Une conversation quittée avant d'être lue ne s'affiche pas dans la
    // suivante.
    let quittee = false;
    setOuverture(true);
    (async () => {
      try {
        const msgs = await core.listMessages(sessionId);
        if (quittee) return;
        const restored = storedConversationItems(msgs);
        setItems(restored);
        for (const item of restored) {
          if (item.kind !== "audio") continue;
          void loadMediaObjectUrl(item.path)
            .then((url) => {
              setItems((prev) =>
                prev.map((current) =>
                  current.kind === "audio" && current.id === item.id
                    ? { ...current, url, status: "ready", error: undefined }
                    : current,
                ),
              );
            })
            .catch((error) => {
              setItems((prev) =>
                prev.map((current) =>
                  current.kind === "audio" && current.id === item.id
                    ? {
                        ...current,
                        status: "error",
                        error: error instanceof Error ? error.message : String(error),
                      }
                    : current,
                ),
              );
            });
        }
      } catch (e) {
        if (quittee) return;
        setItems([
          { id: nextId("log"), kind: "log", text: `Conversation illisible : ${e}`, erreur: true },
        ]);
      }
      setOuverture(false);
    })();
    return () => {
      quittee = true;
    };
  }, [sessionId]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: `items` et `streaming` ne sont pas lus, ils datent le rendu — c'est justement leur changement qui doit faire redescendre le fil sur le dernier message.
  useEffect(() => {
    if (items.length > 0) allerAuBas(streamRef.current, suivi.current);
  }, [items, streaming]);

  // Une autre conversation s'ouvre sur son dernier message.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `sessionId` n'est pas lu, il signale le changement de conversation.
  useEffect(() => {
    suivi.current = nouveauSuivi();
    setDetached(false);
  }, [sessionId]);

  /** Remonter lire détache le fil ; revenir en bas le rattache. */
  function onStreamScroll() {
    const el = streamRef.current;
    if (!el) return;
    setDetached(!suivreDefilement(el, suivi.current));
    fenetreRef.current?.surDefilement();
  }

  function backToBottom() {
    suivi.current.colle = true;
    setDetached(false);
    allerAuBas(streamRef.current, suivi.current);
  }

  function autoGrow() {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = "auto";
    const nextH = Math.min(el.scrollHeight, 220);
    el.style.height = `${nextH}px`;
  }

  // Le champ prend la hauteur du texte rendu, d'où qu'il vienne : frappe,
  // correction, extension. Un texte provisoire (dictée en cours) ne change pas
  // sa hauteur : la zone de saisie ne bouge pas pendant qu'on parle, elle
  // défile jusqu'aux derniers mots.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `input` et `brouillon` sont le texte rendu, relu dans le champ
  useLayoutEffect(() => {
    if (brouillon === null) autoGrow();
    else if (inputRef.current) inputRef.current.scrollTop = inputRef.current.scrollHeight;
  }, [input, brouillon]);

  // La ligne choisie aux flèches reste en vue. Le survol se lit au mouvement :
  // la liste qui défile sous une souris immobile ne doit pas voler le choix.
  // biome-ignore lint/correctness/useExhaustiveDependencies: les rangs ne sont pas lus, ils datent la sélection.
  useEffect(() => {
    paletteRef.current
      ?.querySelector('[aria-selected="true"]')
      ?.scrollIntoView({ block: "nearest" });
  }, [slashIndex, mentionIndex]);

  handleEventRef.current = handleEvent;
  function handleEvent(ev: StreamEvent) {
    const sid = runSessionRef.current ?? sessionRef.current;
    if (sid) suivreReponse(ev, sid);
    // Des que quelque chose arrive, l'attente est finie : le contenu prend le
    // relais de l'indicateur.
    if (ev.type === "token" || ev.type === "tool_call" || ev.type === "tool_draft") {
      setAttente(null);
    }
    if (ev.type === "tool_draft") {
      const brouillon: Brouillon = {
        index: ev.index,
        tool: ev.tool,
        path: ev.path,
        chars: ev.chars,
        tail: ev.tail,
      };
      setItems((prev) => {
        const i = prev.findIndex(
          (it) => it.kind === "brouillon" && it.brouillon.index === ev.index,
        );
        if (i < 0) return [...prev, { id: nextId("brouillon"), kind: "brouillon", brouillon }];
        const suivant = [...prev];
        suivant[i] = { ...(prev[i] as Extract<ChatItem, { kind: "brouillon" }>), brouillon };
        return suivant;
      });
      return;
    }
    // L'appel complet (ou la suite du texte) remplace les brouillons.
    // La première vraie réponse ouvre, une fois, la proposition de soutien.
    if (ev.type === "message_end" && fullTextRef.current.trim()) {
      window.dispatchEvent(new CustomEvent(REPONSE_FINIE_EVENT));
    }
    if (ev.type === "tool_call" || ev.type === "message_end") {
      setItems((prev) =>
        prev.some((it) => it.kind === "brouillon")
          ? prev.filter((it) => it.kind !== "brouillon")
          : prev,
      );
    }
    if (ev.type === "token") {
      fullTextRef.current += ev.text;
      setItems((prev) => {
        const last = prev[prev.length - 1];
        if (last && last.kind === "msg" && last.role === "assistant") {
          return [...prev.slice(0, -1), { ...last, text: last.text + ev.text }];
        }
        return [
          ...prev,
          {
            id: nextId("msg"),
            kind: "msg",
            role: "assistant",
            text: ev.text,
            at: new Date().toISOString(),
          },
        ];
      });
    } else if (ev.type === "tool_call") {
      setItems((prev) => [
        ...prev,
        {
          id: nextId("tool"),
          kind: "tool",
          callId: ev.call_id,
          tool: ev.tool,
          args: ev.args,
          status: "running",
          output: "",
        },
      ]);
    } else if (ev.type === "tool_output") {
      // La sortie d'une commande qui tourne : ce qui s'affiche, pas tout ce
      // qui est passé (une barre se redessine cinq fois par seconde).
      setItems((prev) =>
        prev.map((it) =>
          it.kind === "tool" && it.callId === ev.call_id
            ? { ...it, live: suiteEnDirect(it.live ?? "", ev.text) }
            : it,
        ),
      );
    } else if (ev.type === "tool_result") {
      // Le média attendu est arrivé, ou ne viendra pas.
      setItems((prev) =>
        terminerForge(prev, ev.call_id, ev.ok ? null : "La génération n'a pas abouti."),
      );
      setItems((prev) =>
        prev.map((it) => {
          if (it.kind === "tool" && it.callId === ev.call_id) {
            return {
              ...it,
              status: ev.ok ? "ok" : "error",
              output: ev.output,
            };
          }
          return it;
        }),
      );
    } else if (ev.type === "tool_approval") {
      if (sid) recevoirAccord(ev, sid, null);
    } else if (ev.type === "media_pending") {
      // La place du média, avant le média : on voit où il va apparaître, et
      // qu'il se fabrique.
      const forge: MediaForge = {
        callId: ev.call_id,
        kind: ev.kind,
        total: Math.max(1, ev.count),
        width: ev.width,
        height: ev.height,
        etape: null,
        failed: null,
      };
      setItems((prev) => [
        ...prev,
        {
          id: nextId("forge"),
          kind: "msg",
          role: "assistant",
          text: "",
          images: [],
          imagePaths: [],
          forge,
          forged: true,
        },
      ]);
    } else if (ev.type === "task_update") {
      setItems((prev) =>
        prev.map((it) =>
          it.kind === "msg" && it.forge?.callId === ev.task_id
            ? { ...it, forge: { ...it.forge, etape: ev.status } }
            : it,
        ),
      );
    } else if (ev.type === "artifact" && ev.kind === "image_png") {
      // Image generation is owned by an MCP extension. The host only renders
      // the generic artifact it receives; it does not know how it was made.
      setItems((prev) => {
        // Une tuile l'attend : l'image prend sa place.
        for (let i = prev.length - 1; i >= 0; i--) {
          const it = prev[i];
          if (
            it.kind === "msg" &&
            it.forge &&
            it.forge.kind === "image" &&
            (it.images?.length ?? 0) < it.forge.total
          ) {
            const suivant = [...prev];
            suivant[i] = {
              ...it,
              images: [...(it.images ?? []), toMediaUrl(ev.path)],
              imagePaths: [...(it.imagePaths ?? []), ev.path],
            };
            return suivant;
          }
        }
        return [
          ...prev,
          {
            id: nextId("image"),
            kind: "msg",
            role: "assistant",
            text: "",
            images: [toMediaUrl(ev.path)],
            imagePaths: [ev.path],
          },
        ];
      });
    } else if (ev.type === "artifact" && ev.kind === "audio_wav") {
      // La note vocale remplace la place qui l'attendait.
      setItems((prev) => {
        for (let i = prev.length - 1; i >= 0; i--) {
          const it = prev[i];
          if (it.kind === "msg" && it.forge?.kind === "audio") {
            return prev.filter((_, j) => j !== i);
          }
        }
        return prev;
      });
      const audioId = nextId("audio");
      setItems((prev) => [
        ...prev,
        { id: audioId, kind: "audio", path: ev.path, url: null, status: "loading" },
      ]);
      void loadMediaObjectUrl(ev.path)
        .then((url) => {
          setItems((prev) =>
            prev.map((item) =>
              item.kind === "audio" && item.id === audioId
                ? { ...item, url, status: "ready", error: undefined }
                : item,
            ),
          );
        })
        .catch((error) => {
          setItems((prev) =>
            prev.map((item) =>
              item.kind === "audio" && item.id === audioId
                ? {
                    ...item,
                    status: "error",
                    error: error instanceof Error ? error.message : String(error),
                  }
                : item,
            ),
          );
        });
    } else if (ev.type === "context_usage") {
      setCtxUsage({
        window: ev.window,
        parts: ev.parts,
        deferredTokens: ev.deferred_tokens,
        deferredCount: ev.deferred_count,
      });
    } else if (ev.type === "timings") {
      const speed: MessageSpeed = {
        generated: ev.generated_tokens,
        generation: ev.generation_tokens_per_sec,
        prompt: ev.prompt_tokens_per_sec,
      };
      // Rattachée à la dernière réponse écrite : c'est celle que ces chiffres
      // décrivent. Une réponse faite de seuls appels d'outils n'en a pas.
      setItems((prev) => {
        for (let i = prev.length - 1; i >= 0; i--) {
          const it = prev[i];
          if (it.kind === "msg" && it.role === "assistant") {
            return prev.map((x, j) => (j === i ? { ...it, speed } : x));
          }
        }
        return prev;
      });
      // Le pied de page montre la dernière vitesse mesurée.
      window.dispatchEvent(new CustomEvent("locaryn:speed", { detail: speed }));
    } else if (ev.type === "log") {
      // Un avis d'erreur est adresse a la personne, pas au journal : il porte
      // l'explication de ce qui vient d'echouer et ce qu'il faut faire. Le
      // prefixe « [Log: … ] » convenait a une trace de moteur, pas a un
      // paragraphe qu'on doit lire.
      const texte = ev.level === "error" || ev.level === "warn" ? ev.msg : `[Log: ${ev.msg}]`;
      setItems((prev) => [
        ...prev,
        { id: nextId("log"), kind: "log", text: texte, erreur: ev.level === "error" },
      ]);
    } else if (ev.type === "context_compaction") {
      // L'animation pendant l'appel au modèle, puis la trace dans le fil.
      if (ev.phase === "started") {
        setCompactage(true);
      } else {
        setCompactage(false);
        setItems((prev) => [...prev, { id: nextId("log"), kind: "log", text: ev.detail }]);
      }
    }
  }

  async function handleSaveAudio(path: string) {
    const destination = await pickSaveFile("note-vocale.wav", ["wav", "mp3", "ogg", "m4a"]);
    if (!destination) return;
    try {
      await core.saveAudioAs(path, destination);
    } catch (error) {
      setItems((prev) => [
        ...prev,
        {
          id: nextId("log"),
          kind: "log",
          text: `Enregistrement de la note vocale impossible : ${String(error)}`,
        },
      ]);
    }
  }

  /** Transmet la décision, puis referme. Le refus explicite passe par le même
   *  chemin que l'autorisation : c'est la boucle d'agent qui en tire les
   *  conséquences, pas l'interface. */
  async function resolveApproval(demande: AccordEnAttente, decision: ToolApprovalDecision) {
    cloreAccords((a) => cleAccord(a) === cleAccord(demande));
    try {
      await core.approveToolCall(decision);
    } catch (e) {
      // Le délai a pu expirer pendant la lecture du diff : l'appel a alors
      // déjà été refusé côté runtime. On le dit plutôt que de laisser croire
      // que le clic a porté.
      setItems((prev) => [
        ...prev,
        { id: nextId("log"), kind: "log", text: `[Approbation : ${e}]` },
      ]);
    }
  }

  // Une premiere lecture au montage, pour que le bouton soit juste avant tout
  // survol. Le changement de modele est rattrape par le survol du bouton
  // lui-meme : c'est l'instant qui precede le clic, donc celui ou la reponse
  // doit etre a jour.
  useEffect(() => {
    let vivant = true;
    void core
      .modelAbilities()
      .then((a) => {
        if (vivant) setAbilities(a);
      })
      .catch(() => {
        // Capacites inconnues : l'infobulle reste generique, et le filtre
        // retombe sur le texte seul. On ne promet pas ce qu'on n'a pas verifie.
      });
    return () => {
      vivant = false;
    };
  }, []);

  // Une seule question a la fois au-dessus du composeur : en empiler trois
  // remplacerait le champ de saisie par un formulaire.
  const attentionAffichee = attentionPourVue(attention ?? [], sessionId, projectId ?? null);

  // L'attente d'une approbation est la seule pause qui bloque le travail : elle
  // remonte donc, pour que la liste des conversations la montre.
  useEffect(() => {
    if (!sessionId) return;
    onAccordAttendu?.(sessionId, approval !== null);
  }, [sessionId, approval, onAccordAttendu]);

  async function onPickFiles(e: React.ChangeEvent<HTMLInputElement>) {
    if (!e.target.files) return;
    const picked = Array.from(e.target.files);
    e.target.value = "";
    await joindreFichiers(picked);
  }

  /** Des fichiers glissés sur la conversation : joints comme par « Joindre ». */
  const [survolDepot, setSurvolDepot] = useState(false);
  const profondeurDepot = useRef(0);
  function porteDesFichiers(e: React.DragEvent): boolean {
    return Array.from(e.dataTransfer.types).includes("Files");
  }
  function surEntreeDepot(e: React.DragEvent) {
    if (!porteDesFichiers(e) || !canCompose) return;
    e.preventDefault();
    // Entrer dans un enfant déclenche dragenter avant le dragleave du parent :
    // on compte, sinon la zone clignote en survolant les messages.
    profondeurDepot.current += 1;
    setSurvolDepot(true);
  }
  function surSurvolDepot(e: React.DragEvent) {
    if (!porteDesFichiers(e) || !canCompose) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "copy";
  }
  function surSortieDepot(e: React.DragEvent) {
    if (!porteDesFichiers(e)) return;
    profondeurDepot.current = Math.max(0, profondeurDepot.current - 1);
    if (profondeurDepot.current === 0) setSurvolDepot(false);
  }
  function surDepot(e: React.DragEvent) {
    if (!porteDesFichiers(e)) return;
    e.preventDefault();
    profondeurDepot.current = 0;
    setSurvolDepot(false);
    if (!canCompose) return;
    const fichiers = Array.from(e.dataTransfer.files);
    if (fichiers.length) {
      void joindreFichiers(fichiers);
      inputRef.current?.focus();
    }
  }

  /** Coller une capture ou une image copiée : elle se joint comme un fichier
   *  déposé. Un collage qui porte aussi du texte (tableur, traitement de texte
   *  y mettent une image de leur sélection) reste un collage de texte. */
  function surCollage(e: React.ClipboardEvent<HTMLTextAreaElement>) {
    if (!canCompose) return;
    const presse = e.clipboardData;
    if (presse.getData("text/plain").trim()) return;
    const fichiers = Array.from(presse.files);
    if (fichiers.length === 0) return;
    e.preventDefault();
    const horodatage = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
    // Une capture arrive sans nom (« image.png ») : plusieurs collages
    // successifs se confondraient dans la liste des pièces jointes.
    const nommes = fichiers.map((f, i) =>
      /^image\.[a-z]+$/i.test(f.name)
        ? new File(
            [f],
            `capture-${horodatage}${fichiers.length > 1 ? `-${i + 1}` : ""}.${f.name.split(".").pop()}`,
            {
              type: f.type,
            },
          )
        : f,
    );
    void joindreFichiers(nommes);
  }

  async function joindreFichiers(picked: File[]) {
    // Rien n'est ecarte avant lecture : c'est elle qui dit ce qu'on peut faire
    // de chaque fichier. Ce qui ne passe pas est rapporte nommement — un
    // fichier avale en silence, dont le modele ne verra rien, est pire qu'un
    // refus explique.
    const lectures = await Promise.all(
      picked.map((f) =>
        readFile(f, abilities?.vision ?? false).catch((e) => ({
          ok: false as const,
          nom: f.name,
          raison: `lecture impossible (${String(e).replace(/^Error:\s*/, "")})`,
        })),
      ),
    );

    const gardees = lectures.filter((l) => l.ok).map((l) => l.piece);
    const refusees = lectures.filter((l) => !l.ok);

    if (refusees.length) {
      // Une entree par fichier : reunies dans un seul bloc, les raisons se
      // collaient bout a bout et devenaient illisibles des qu'il y en avait
      // deux.
      setItems((prev) => [
        ...prev,
        ...refusees.map((r) => ({
          id: nextId("log"),
          kind: "log" as const,
          text: `« ${r.nom} » non joint : ${r.raison}.`,
        })),
      ]);
    }
    if (gardees.length) setAttachments((prev) => [...prev, ...gardees]);
  }

  // Le message que la fenêtre de refus du modèle retient : sa bulle reste au
  // fil jusqu'à la décision. Il part une fois le modèle chargé « quand même »,
  // ou revient dans le champ si on renonce.
  const retenuRef = useRef<{ texte: string; pieces: Attachment[]; bulle: string } | null>(null);
  const relancerRef = useRef<(charge: boolean) => void>(() => {});
  relancerRef.current = (charge) => {
    const retenu = retenuRef.current;
    retenuRef.current = null;
    if (!retenu) return;
    if (charge) {
      void send(retenu.texte, retenu.pieces, false, retenu.bulle);
      return;
    }
    rendreAuChamp(retenu.bulle, retenu.texte, retenu.pieces);
  };
  useEffect(() => {
    const surCharge = () => relancerRef.current(true);
    const surAnnule = () => relancerRef.current(false);
    window.addEventListener(MODELE_FORCE, surCharge);
    window.addEventListener(MODELE_ANNULE, surAnnule);
    return () => {
      window.removeEventListener(MODELE_FORCE, surCharge);
      window.removeEventListener(MODELE_ANNULE, surAnnule);
    };
  }, []);

  function viderChamp() {
    setInput("");
    setAttachments([]);
  }

  /** La bulle d'un message tapé, posée au fil avant que l'envoi soit décidé. */
  function poserBulle(
    id: string,
    brut: string,
    pieces: Attachment[],
    verification: VerificationEnvoi | undefined,
  ) {
    // Les pièces jointes telles qu'envoyées (contenu compris) : éditer le
    // message les remet dans le champ au lieu de les perdre.
    if (pieces.length > 0) piecesEnvoyees.current.set(id, pieces);
    setItems((prev) => [
      ...prev,
      {
        id,
        kind: "msg",
        role: "user",
        at: new Date().toISOString(),
        // Afficher ce que l'utilisateur a tapé (slash compris) dans la bulle :
        // ce qui part au modèle perd les /goal, /workflow… L'afficher complet
        // évite que « /goal fais X » devienne mystérieusement « fais X ».
        text: brut,
        images: pieces
          .filter((a) => a.kind === "image" && a.dataUrl)
          .map((a) => a.dataUrl as string),
        attachments: pieces
          .filter((a) => a.kind !== "image")
          .map((a) => ({
            kind: a.kind as MessageAttachment["kind"],
            name: a.name,
            url: a.objectUrl,
          })),
        verification,
      },
    ]);
  }

  function marquerBulle(id: string, verification: VerificationEnvoi | undefined) {
    setItems((prev) =>
      prev.map((it) => (it.kind === "msg" && it.id === id ? { ...it, verification } : it)),
    );
  }

  /** Le message ne part pas : sa bulle disparaît, le texte revient au champ. */
  function rendreAuChamp(id: string, texte: string, pieces: Attachment[]) {
    piecesEnvoyees.current.delete(id);
    setItems((prev) => prev.filter((it) => it.id !== id));
    setInput(texte);
    setAttachments(pieces);
  }

  function retenir(texte: string, pieces: Attachment[], bulle: string) {
    retenuRef.current = { texte, pieces: [...pieces], bulle };
    marquerBulle(bulle, "choix");
  }

  /** Le message s'affiche tout de suite, pendant que la prudence vérifie la
   *  mémoire pour le modèle local. Refus : la bulle attend la décision prise
   *  dans la fenêtre de refus. `false` : rien ne part maintenant. */
  async function afficherPuisVerifier(
    verif: Promise<RefusDeChargement | null>,
    envoi: {
      id: string;
      brut: string;
      pieces: Attachment[];
      existante: boolean;
      depuisChamp: boolean;
    },
  ): Promise<boolean> {
    // Un message attend déjà la fenêtre de refus : celui-ci reste dans le champ.
    if (retenuRef.current) return false;
    if (envoi.depuisChamp) viderChamp();
    const etat: VerificationEnvoi | undefined = isLocalModel ? "memoire" : undefined;
    if (envoi.existante) marquerBulle(envoi.id, etat);
    else poserBulle(envoi.id, envoi.brut, envoi.pieces, etat);
    const refus = await verif;
    if (!refus) {
      if (etat) marquerBulle(envoi.id, undefined);
      return true;
    }
    retenir(envoi.brut, envoi.pieces, envoi.id);
    window.dispatchEvent(new CustomEvent(MODELE_REFUSE, { detail: refus }));
    return false;
  }

  async function send(
    textOverride?: string,
    attachOverride?: Attachment[],
    depuisFile = false,
    bulleRetenue?: string,
  ) {
    // Un brouillon d'extension (dictée en cours) n'est pas encore validé :
    // Entrée attend qu'il le soit plutôt que d'envoyer un texte incomplet.
    if (brouillon !== null && textOverride === undefined) return;
    // Envoyer, c'est vouloir lire la réponse : le fil se rattache au bas.
    suivi.current.colle = true;
    setDetached(false);
    // Une commande de plugin tapee en entier doit etre resolue, pas envoyee
    // telle quelle. `textOverride` est ce que la resolution renvoie : le test
    // ne s'applique qu'a la saisie directe, sinon la commande se rappellerait.
    if (textOverride === undefined) {
      const hit = matchExtensionCommand(input.trim(), extCommands);
      if (hit) {
        runSlash(hit);
        return;
      }
    }
    // Les modificateurs poses devant la demande — `/workflow`, `/loop 3` — se
    // detachent avant tout le reste, et se cumulent avec ceux qu'un passage
    // precedent par la palette avait deja armes.
    const brut = (textOverride ?? input).trim();
    const mods = parseModifiers(brut);
    const text = mods.rest;
    const imposeWorkflow = forceWorkflow || mods.force;
    const objectif = goalNext || mods.goal;
    const planifie = planNext || mods.plan;
    const enEquipe = equipeNext || mods.equipe;
    const reprises = mods.loops ?? loopCount;
    const imgs = attachOverride ?? attachments;
    // Un jeton ou un mot de passe collé ici part aussi au coffre (trousseau
    // du système) ; la conversation l'affichera masqué.
    if (text) rangerSecrets(text);

    if (!text && imgs.length === 0) {
      // Des modificateurs sans demande : le dire, sinon la palette parait
      // avoir avale le message.
      if (mods.force || mods.loops !== null || mods.goal || mods.plan || mods.equipe) {
        setItems((prev) => [
          ...prev,
          {
            id: nextId("log"),
            kind: "log",
            text: "Ces commandes modifient une demande : écrivez-la à la suite, par exemple « /plan répare le parseur ».",
          },
        ]);
      }
      return;
    }

    // La sonde mémoire part tout de suite, en parallèle de ce qui précède
    // l'envoi : elle seule prend une à deux secondes. Un modèle distant n'a
    // rien à vérifier.
    const verif: Promise<RefusDeChargement | null> = isLocalModel
      ? core.refusAvantEnvoi().catch((e: unknown) => {
          // Vérification illisible : l'envoi tente sa chance, le moteur vérifie aussi.
          console.warn("[Chat] vérification de la prudence impossible :", e);
          return null;
        })
      : Promise.resolve(null);
    const idMessage = bulleRetenue ?? nextId("msg");
    const envoiAffiche = {
      id: idMessage,
      brut,
      pieces: imgs,
      existante: bulleRetenue !== undefined,
      depuisChamp: textOverride === undefined,
    };

    // Home screen: no chat yet — the first prompt creates one, auto-named after
    // its subject. `skipLoadRef` stops the load effect from wiping what we are
    // about to append optimistically for the brand-new session.
    let sid = sessionId;
    if (!sid) {
      if (!onCreateSessionForPrompt || creatingRef.current) return;
      // Vérifier avant de créer : un refus ne laisse aucune conversation vide.
      if (!(await afficherPuisVerifier(verif, envoiAffiche))) return;
      creatingRef.current = true;
      setCreating(true);
      let created: Awaited<ReturnType<typeof onCreateSessionForPrompt>> = null;
      try {
        // Une création qui ne répond pas ne doit pas laisser l'écran muet : au
        // bout de ce délai, on dit ce qui se passe au lieu d'attendre en silence.
        created = await Promise.race([
          onCreateSessionForPrompt(text, workspace.kind === "local" ? workspace.id : null),
          new Promise<never>((_, reject) =>
            setTimeout(
              () =>
                reject(
                  new Error(
                    "le service n'a pas répondu en 20 secondes — un modèle est peut-être en cours de chargement",
                  ),
                ),
              20_000,
            ),
          ),
        ]);
      } catch (e) {
        const raison = String(e).replace(/^Error:\s*/, "");
        console.warn("[Chat] création de la conversation impossible :", e);
        rendreAuChamp(idMessage, brut, imgs);
        setItems((prev) => [
          ...prev,
          {
            id: nextId("log"),
            kind: "log",
            text: `La conversation n'a pas pu être créée, votre message n'est pas parti : ${raison}. Il est remis dans le champ.`,
            erreur: true,
          },
        ]);
        return;
      } finally {
        creatingRef.current = false;
        setCreating(false);
      }
      if (!created) {
        rendreAuChamp(idMessage, brut, imgs);
        return;
      }
      sid = created.id;
      if (lectureSauteeRef.current !== created.id) skipLoadRef.current = created.id;
    }

    // Le modèle travaille, ou des messages attendent déjà : celui-ci prend
    // sa place derrière eux. Un nouveau message ne double jamais la file —
    // l'envoyer la relance, dans l'ordre où tout a été écrit.
    const enAttente = queueRef.current.some((m) => m.sessionId === sid);
    if (streaming || (!depuisFile && enAttente)) {
      mettreEnFile(sid, brut, imgs);
      if (!textOverride) {
        setInput("");
        setAttachments([]);
      }
      if (!streaming) setFilePause(false);
      return;
    }

    // An extension may claim a composer message (for example an image plugin).
    // It owns the follow-up UI and MCP call; the native agent must not also see it.
    if (!textOverride && imgs.length === 0 && !text.startsWith("/")) {
      try {
        if (await pluginBridge.dispatchSubmit(text)) {
          setInput("");
          return;
        }
      } catch {
        // A broken plugin must never block the ordinary chat path.
      }
    }

    // Le message s'affiche ; si le modèle local doit être chargé et que la
    // prudence le refuse, il attend la décision et rien ne part. Sur l'écran
    // d'accueil, c'est déjà fait avant de créer la conversation.
    if (sessionId && !(await afficherPuisVerifier(verif, envoiAffiche))) return;

    // Cette réponse, et elle seule, écrit dans ce fil — tant que c'est lui
    // qui est à l'écran.
    runRef.current += 1;
    const run = runRef.current;
    runSessionRef.current = sid;
    arretsRef.current.delete(sid);
    const surEvenement = (ev: StreamEvent) => {
      if (runRef.current === run) handleEvent(ev);
      else suivreAccordAilleurs(ev, sid);
    };

    // Show the message and the thinking indicator FIRST. Anything slow (model
    // loading, intent detection) must never leave the user staring at a frozen
    // composer after pressing Enter.
    setStreaming(true);
    // Le modele est-il deja en memoire ? La reponse decide de ce qu'on montre
    // pendant l'attente. La residence est demandee sans etre attendue : une
    // sonde lente ne doit pas retarder l'envoi.
    setAttente("attend");
    setCompactage(false);
    // Un modèle distant (catalogue, API) n'a rien à monter en mémoire ici : la
    // sonde ne parle que du moteur local, qui dirait « pas chargé » à tort.
    if (isLocalModel) {
      void core
        .modelResidency()
        .then((r) => setAttente((prev) => (prev === "attend" && !r.loaded ? "charge" : prev)))
        .catch(() => {
          // Residence inconnue : on garde l'attente courte, qui ne promet rien.
        });
    }
    setFollowups([]);
    fullTextRef.current = "";
    // Une conversation créée vide reçoit sa première demande : elle se nomme
    // maintenant. Celle créée par ce message l'a déjà été à sa création. Sa
    // propre bulle, déjà au fil, ne compte pas.
    if (
      sessionId &&
      !items.some((i) => i.kind === "msg" && i.role === "user" && i.id !== idMessage)
    ) {
      onFirstMessage?.(sid, text);
    }
    const t0 = Date.now();

    // Un plan ou un objectif se suit sur une carte du fil, mise à jour en place.
    const suiviId = nextId("suivi");
    const majSuivi = (f: (s: Suivi) => Suivi) => {
      setItems((prev) =>
        prev.map((it) =>
          it.kind === "suivi" && it.id === suiviId ? { ...it, suivi: f(it.suivi) } : it,
        ),
      );
      setSuiviVivant((v) => (v && v.id === suiviId ? { ...v, suivi: f(v.suivi) } : v));
    };
    const poserEtape = (s: Suivi, i: number, etat: EtatEtape): Suivi => ({
      ...s,
      etapes: s.etapes.map((e, j) => (j === i ? { ...e, etat } : e)),
    });

    // /plan et /goal : décomposer à l'avance et exécuter étape par étape.
    // Quand /goal est activé (seul ou avec /plan), chaque étape bénéficie de
    // la validation autonome avec conditions sans tourner en boucle dans le vide.
    if (planifie || imposeWorkflow || reprises !== null || objectif) {
      setPlanNext(false);
      setForceWorkflow(false);
      setGoalNext(false);
      setLoopCount(null);
      void core.appendChatMessage(sid, "user", brut);
      // Une tâche longue s'arrêtait au premier fichier écrit, sur une demande
      // d'accord que personne ne voyait : on propose l'autonomie au départ,
      // pendant que la personne est encore là.
      if (objectif || planifie) {
        try {
          const confiance = await core.sessionTrust(sid);
          if (
            confiance.effective !== "autonomous" &&
            confiance.effective !== "unrestricted" &&
            (await confirmer(
              "Cette tâche va enchaîner fichiers et commandes pendant longtemps. Passer cette conversation en Autonome, pour qu'elle ne s'arrête pas à chaque outil en attendant votre accord ?\n\n(Installer quelque chose demandera toujours votre accord.)",
            ))
          ) {
            await core.setSessionTrust(sid, "autonomous");
            window.dispatchEvent(new Event(SESSION_TRUST_CHANGED));
          }
        } catch (e) {
          console.warn("permission de la conversation illisible :", e);
        }
      }
      try {
        const ran = await runWorkflow(
          sid,
          text,
          {
            onEvent: surEvenement,
            onPlan: (steps, maxAttempts) => {
              const depart: Suivi = {
                genre: "plan",
                titre: text,
                etapes: steps.map((texte) => ({ texte, etat: "attente" as const })),
                essai: 1,
                maxEssais: maxAttempts,
                etat: "cours",
              };
              setSuiviVivant({ sid, id: suiviId, suivi: depart });
              setItems((prev) => [...prev, { id: suiviId, kind: "suivi", suivi: depart }]);
            },
            onStepStart: (i, _total, _step, attempt) =>
              majSuivi((s) => {
                const base = { ...s, essai: attempt };
                return poserEtape(base, i, "cours");
              }),
            onStepEnd: (i, ok) => majSuivi((s) => poserEtape(s, i, ok ? "fait" : "echec")),
            onPlanUpdated: (newSteps) =>
              majSuivi((s) => ({
                ...s,
                etapes: newSteps.map(
                  (texte, idx) => s.etapes[idx] ?? { texte, etat: "attente" as const },
                ),
              })),
            onDone: (ok) => {
              let enregistre = false;
              majSuivi((s) => {
                const fin = {
                  ...s,
                  etat: (ok
                    ? "fait"
                    : arretsRef.current.has(sid)
                      ? "arrete"
                      : "echec") as Suivi["etat"],
                };
                // `majSuivi` applique la fonction au fil et à la carte vivante :
                // n'enregistrer qu'une fois.
                if (!enregistre) {
                  enregistre = true;
                  void core.appendChatMessage(
                    sid,
                    "assistant",
                    `<!--locaryn-suivi:${JSON.stringify(fin)}-->`,
                  );
                }
                return fin;
              });
            },
            arret: () => arretsRef.current.has(sid),
          },
          { force: imposeWorkflow || planifie || objectif, goalMode: objectif, loops: reprises },
        );
        if (ran) {
          // Fini ailleurs : l'écran appartient à une autre conversation.
          if (runRef.current === run) {
            runSessionRef.current = null;
            setStreaming(false);
            setAttente(null);
          }
          return;
        }
      } catch (e) {
        // Planning failed — fall through to a normal answer.
        console.warn("plan impossible, réponse simple :", e);
      }
    }

    try {
      const images = imgs
        .filter((a) => a.kind === "image" && a.base64)
        .map((a) => a.base64 as string);
      const documents = imgs
        .filter((a) => a.kind !== "image")
        .map((a) => ({
          name: a.name,
          text: a.text ?? "",
          base64: a.base64 ?? null,
        }));
      // `/equipe` : la demande part avec la consigne qui la répartit entre
      // sous-agents ; l'écran garde ce que la personne a tapé.
      if (enEquipe) setEquipeNext(false);
      const envoi = enEquipe ? await core.equipeConsigne(text) : text;
      await core.sendMessage(
        sid,
        envoi,
        surEvenement,
        images.length ? images : undefined,
        jsonMode === "on" || (jsonMode === "auto" && wantsJson(text))
          ? { type: "json_object" }
          : null,
        reasoningPayload(reasoning),
        documents.length ? documents : undefined,
      );
    } catch (e) {
      if (String(e).includes(ERREUR_MODELE_TROP_LOURD)) {
        // Refusé par le moteur entre la vérification et l'envoi : rien n'est
        // parti, la bulle attend la décision prise dans la fenêtre de refus.
        retenir(brut, imgs, idMessage);
      } else if (runRef.current === run) {
        setItems((prev) => [
          ...prev,
          { id: nextId("log"), kind: "log", text: `Message non envoyé : ${e}`, erreur: true },
        ]);
      }
    } finally {
      // Finie, arrêtée ou en échec : plus aucun de ses appels n'attend.
      cloreAccords((a) => a.sessionId === sid && a.agent === null);
      // Une réponse détachée (on a changé de conversation) ne touche plus à
      // l'écran : elle a fini ailleurs.
      const toujoursIci = runRef.current === run;
      if (toujoursIci) runSessionRef.current = null;
      if (toujoursIci) {
        setStreaming(false);
        setAttente(null);
        setItems((prev) =>
          cloreLesAppels(terminerForge(prev, null, `${INTERROMPU}.`)).filter(
            (it) => it.kind !== "brouillon",
          ),
        );
        // `chat.reply` : la réponse finie, pour les extensions (lecture à voix
        // haute, conversation vocale…). Après le rendu, pour lire le texte final.
        window.setTimeout(() => annoncerReponse(sid, itemsRef.current), 0);
        // Les fichiers que cette réponse a touchés, cités sous elle.
        core
          .workspaceRecent(sid, t0)
          .then((fichiers) => {
            if (fichiers.length === 0 || runRef.current !== run) return;
            setItems((prev) => [...prev, { id: nextId("fichiers"), kind: "fichiers", fichiers }]);
          })
          .catch(() => {
            // Pas de dossier de travail lisible : rien à citer.
          });
      }

      // Update the duration estimator so it can learn how fast each model
      // produces answers on this machine.
      const durationMs = Date.now() - t0;
      const lastAnswer = fullTextRef.current.trim();
      if (lastAnswer) {
        recordTextGenerationDuration(
          { model: activeModel, reasoning },
          durationMs,
          lastAnswer.length,
        );
      }

      // Invisible side call: ask the model what to do next, shown as chips.
      if (lastAnswer && toujoursIci) {
        // La réponse est finie : le son le dit à qui était ailleurs.
        void jouerSon();
        setFollowupsLoading(true);
        core
          .suggestFollowups(lastAnswer, text)
          .then((s) => setFollowups(s.slice(0, 3)))
          .catch(() => setFollowups([]))
          .finally(() => setFollowupsLoading(false));
      }

      // Un Stop explicite laisse la main a l'utilisateur : la file
      // attend au lieu de demarrer toute seule. Sinon elle part d'elle-meme
      // (voir l'effet qui la vide).
      if (stopRequestedRef.current) {
        stopRequestedRef.current = false;
        if (queueRef.current.some((m) => m.sessionId === sid)) setFilePause(true);
      }
      void reprendreLesRemis(sid);
    }
  }

  function mettreEnFile(sid: string | null, text: string, pieces: Attachment[]) {
    setMessageQueue((prev) => [
      ...prev,
      { id: nextId("q"), sessionId: sid, text, attachments: [...pieces] },
    ]);
  }

  /** La réponse est finie et certains messages remis n'ont pas été lus (le
   *  modèle n'a plus fait d'étape) : ils redeviennent des messages en file,
   *  qui partent alors normalement. */
  async function reprendreLesRemis(sid: string | null) {
    if (!sid) return;
    const remis = queueRef.current.filter((m) => m.remis && m.sessionId === sid);
    for (const m of remis) {
      const repris = await core.chatMailWithdraw(sid, m.id).catch((e) => {
        console.warn("[Chat] message remis introuvable :", e);
        return true;
      });
      if (repris) {
        setMessageQueue((prev) => prev.map((q) => (q.id === m.id ? { ...q, remis: false } : q)));
      }
    }
  }

  /** « Envoyer maintenant ». Pendant une tâche, le message est remis au
   *  modèle, qui le lit à sa prochaine étape ; sinon il passe en tête de la
   *  file et part tout de suite. */
  envoyerMaintenantRef.current = envoyerMaintenant;
  async function envoyerMaintenant(qm: QueuedMessage) {
    if (!streaming) {
      setMessageQueue((prev) => [qm, ...prev.filter((m) => m.id !== qm.id)]);
      setFilePause(false);
      return;
    }
    if (!qm.sessionId || qm.attachments.length > 0 || !qm.text.trim()) return;
    setMessageQueue((prev) => prev.map((m) => (m.id === qm.id ? { ...m, remis: true } : m)));
    try {
      await core.chatMailDeposit(qm.sessionId, qm.id, qm.text);
    } catch (e) {
      console.warn("[Chat] remise impossible :", e);
      setMessageQueue((prev) => prev.map((m) => (m.id === qm.id ? { ...m, remis: false } : m)));
    }
  }

  async function retirerDeLaFile(qm: QueuedMessage) {
    if (qm.remis && qm.sessionId) {
      const repris = await core.chatMailWithdraw(qm.sessionId, qm.id).catch((e) => {
        console.warn("[Chat] reprise impossible :", e);
        return false;
      });
      // Déjà lu : il est dans la conversation, l'événement de lecture le retire.
      if (!repris) return;
    }
    setMessageQueue((prev) => prev.filter((m) => m.id !== qm.id));
  }

  /** Appui long sur la jauge : compresser à la main avant une longue tâche.
   *  `holding` pendant l'appui, `ctxBulle` dit ce qui se passe. */
  const [holding, setHolding] = useState(false);
  /** Le détail de la fenêtre, ouvert par un clic bref sur la jauge. */
  const [ctxDetails, setCtxDetails] = useState(false);
  const [ctxBulle, setCtxBulle] = useState<string | null>(null);
  const holdTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const bulleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  function direBulle(texte: string, duree = 2600) {
    setCtxBulle(texte);
    if (bulleTimer.current) clearTimeout(bulleTimer.current);
    bulleTimer.current = setTimeout(() => setCtxBulle(null), duree);
  }

  function commencerAppui() {
    if (!sessionId || compressing || holding) return;
    setHolding(true);
    holdTimer.current = setTimeout(async () => {
      holdTimer.current = null;
      setHolding(false);
      setCtxBulle("Compression en cours…");
      const refus = await compressConversation();
      direBulle(refus ?? "Contexte compressé", refus ? 5000 : 2600);
    }, APPUI_COMPRESSION_MS);
  }

  function annulerAppui() {
    if (holdTimer.current) clearTimeout(holdTimer.current);
    holdTimer.current = null;
    setHolding(false);
  }

  /** Relâcher avant la compression : un clic, qui ouvre ou ferme le détail. */
  function relacherAppui() {
    if (holdTimer.current) setCtxDetails((v) => !v);
    annulerAppui();
  }

  /** Compresser à la main : les vieux tours partent dans un résumé écrit par
   *  le modèle — le même travail que la compression automatique de l'envoi.
   *  Rend `null` quand c'est fait, sinon la raison à montrer. */
  async function compressConversation(): Promise<string | null> {
    if (!sessionId || compressing) return "Compression déjà en cours.";
    // Le fil est en train de s'écrire : le recharger sous la réponse la
    // faisait disparaître, le résumé à sa place.
    if (streaming) return "Attendez la fin de la réponse pour compresser.";
    setCompressing(true);
    try {
      const retires = await core.compressChatContext(sessionId);
      const fresh = await core.listMessages(sessionId);
      setItems(storedConversationItems(fresh));
      // La mesure d'avant ne vaut plus : la conversation a rétréci.
      setCtxUsage(null);
      return retires > 0 ? null : "Rien à compresser pour l'instant.";
    } catch (e) {
      // Rien n'a été effacé : la commande ne supprime qu'après un résumé
      // réussi. La raison est dite, pas remplacée par « rien à compresser ».
      console.warn("compression impossible :", e);
      return String(e);
    } finally {
      setCompressing(false);
    }
  }

  /** Une réponse détachée attend un accord : la carte ne s'affiche qu'en
   *  revenant sur sa conversation, la pastille et la bannière y mènent. */
  function suivreAccordAilleurs(ev: StreamEvent, sid: string) {
    suivreReponse(ev, sid);
    if (ev.type === "tool_approval") recevoirAccord(ev, sid, null);
  }

  /** La boucle d'agent est garée en attendant ce verdict : l'appel n'a pas eu
   *  lieu. La demande se garde pour sa conversation, ouverte ou non.
   *
   *  Une bannière du système, parce que c'est le seul cas où ne pas prévenir
   *  **arrête le travail**. Le son part même si la fenêtre est devant vous. */
  function recevoirAccord(ev: DemandeAccord, sid: string, agent: AccordEnAttente["agent"]) {
    if (!demanderAccord(ev, sid, agent)) return;
    const ailleurs = sid !== sessionRef.current;
    if (ailleurs) onAccordAttendu?.(sid, true);
    void notifierSysteme(
      "Locaryn attend votre accord",
      `L'outil « ${ev.tool} » ne s'exécutera pas sans votre réponse${ailleurs ? ", dans une autre conversation" : ""}.`,
      "approvals",
    );
    void jouerSon();
  }
  recevoirAccordRef.current = recevoirAccord;

  /** Stop coupe la generation sans decharger le modele : la reponse
   *  partielle est conservee, la file attend, on peut retaper derriere. */
  async function stopGeneration() {
    if (!sessionId || stopping) return;
    setStopping(true);
    stopRequestedRef.current = true;
    // Un /plan, /goal ou /loop enchaîne les réponses : arrêter seulement
    // celle en cours laissait l'étape suivante repartir aussitôt.
    arretsRef.current.add(sessionId);
    // Arrêté : la file attend, même ce qui allait être lu.
    if (queueRef.current.some((m) => m.sessionId === sessionId)) setFilePause(true);
    try {
      await core.stopGeneration(sessionId);
    } catch {
      // Le flux s'est deja termine tout seul — rien a faire.
    } finally {
      setStopping(false);
    }
  }

  /** « Modifier » : le dernier message et sa réponse partent de la
   *  conversation — en base aussi, sinon il repartait au modèle à côté de sa
   *  version corrigée — et son texte revient dans le composeur. */
  async function editLastUserMessage() {
    for (let i = items.length - 1; i >= 0; i--) {
      const it = items[i];
      if (it.kind === "msg" && it.role === "user") {
        if (sessionId) {
          try {
            await core.rewindLastMessage(sessionId);
          } catch (e) {
            console.warn("message non retiré de la conversation :", e);
            return;
          }
        }
        setInput(it.text);
        setAttachments(piecesEnvoyees.current.get(it.id) ?? []);
        setItems((prev) => prev.slice(0, i));
        setFollowups([]);
        setCtxUsage(null);
        inputRef.current?.focus();
        return;
      }
    }
  }

  /** Run a code block from an answer, after explicit confirmation.
   *
   *  Output goes to the side panel rather than the transcript: a build log or
   *  a stack trace inside the conversation buries the discussion it belongs to.
   *  HTML is not executed at all — it is rendered live in a sandboxed frame. */
  /**
   * La conversation travaille-t-elle dans WSL ? Une mention `@wsl` (ou
   * `@wsl:Distribution`) ou un outil `wsl_*` appelé : les blocs shell de ses
   * réponses s'exécutent alors dans cette distribution, pas sous Windows.
   * `""` : la distribution par défaut.
   */
  const cibleWsl = useMemo<string | null>(() => {
    for (let i = items.length - 1; i >= 0; i--) {
      const it = items[i];
      if (it.kind === "tool" && /(^|__)wsl_/.test(it.tool)) {
        const d = (it.args as { distro?: unknown } | null)?.distro;
        return typeof d === "string" ? d : "";
      }
      if (it.kind === "msg" && it.role === "user") {
        const m = /(?:^|\s)@wsl(?::([\w.-]+))?(?![\w-])/i.exec(it.text);
        if (m) return m[1] ?? "";
      }
    }
    return null;
  }, [items]);

  async function handleRunCode(code: string, lang: string) {
    if (["html", "htm", "svg"].includes(lang)) {
      // Une vraie page dans le navigateur : dans un cadre `srcDoc`, la
      // politique de sécurité de l'application bloquait ses scripts.
      if (!isTauri) {
        showWebRun(code, lang === "svg" ? "Aperçu SVG" : "Aperçu HTML");
        return;
      }
      try {
        await ouvrirExtrait(code, lang === "svg");
      } catch (e) {
        console.warn("aperçu du bloc impossible :", e);
        showWebRun(code, lang === "svg" ? "Aperçu SVG" : "Aperçu HTML");
      }
      return;
    }

    const preview = code.length > 400 ? `${code.slice(0, 400)}…` : code;
    const linux = [
      "bash",
      "sh",
      "shell",
      "zsh",
      "console",
      "",
      "python",
      "py",
      "js",
      "javascript",
      "node",
    ].includes(lang);
    const wsl = linux ? cibleWsl : null;
    const ou =
      wsl === null ? "sur votre machine" : `dans WSL (${wsl || "distribution par défaut"})`;
    if (
      !(await confirmer(
        `${texteLangue(`Exécuter ce code (${lang || "console"}) ${ou} ?`)}

${preview}`,
      ))
    )
      return;

    // Dans le terminal de l'espace de travail, celui que la personne regarde :
    // la sortie s'y voit en direct, avec ses couleurs, et un programme qui
    // pose une question y reçoit la réponse. L'ancien panneau à part
    // n'affichait rien de tout cela — « Exécuter » semblait ne rien faire.
    if (isTauri) {
      try {
        ecrireDansLeTerminal(await core.runSnippetCommand(lang, code, wsl));
      } catch (e) {
        void informer(String(e).replace(/^Error:\s*/, ""), "Exécution impossible");
      }
      return;
    }

    const cwd = await resolveRunCwd();
    // Le code part dans un fichier lu par l'interprète de son langage, côté
    // Rust : plus de ligne PowerShell fabriquée ici, qui envoyait un bloc
    // « cmd » vers Python et cassait sur la première apostrophe.
    const shell = ["bash", "sh", "shell", "zsh", "cmd", "bat", "console", ""].includes(lang);
    startTerminalRun(
      wsl === null ? lang || "console" : `WSL ${wsl || ""}`.trim(),
      shell ? code : `${lang} (extrait)`,
      wsl === null ? (cwd ?? "dossier par défaut") : "~",
    );
    let fini = false;
    try {
      await core.runSnippet(
        lang,
        code,
        cwd,
        (ev) => {
          if (ev.type === "line") appendRunLine(ev.text);
          else if (ev.type === "exit") {
            fini = true;
            finishTerminalRun(ev.code ?? 0);
          }
        },
        wsl,
      );
      if (!fini) finishTerminalRun(0);
    } catch (e) {
      appendRunLine(String(e));
      finishTerminalRun(1);
    }
  }

  useEffect(() => {
    let cancelled = false;
    core
      .listExtensionCommands()
      .then((cmds) => {
        if (cancelled) return;
        setExtCommands(
          cmds.map((c) => ({
            name: c.name,
            aliases: [c.name.split(":").pop() ?? c.name],
            icon: "extensions",
            label: c.description ?? c.name,
            hint: `Commande de ${c.plugin}`,
            action: "extension" as const,
            extension: c.name,
          })),
        );
      })
      .catch(() => setExtCommands([]));
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let annule = false;
    core
      .listSkills()
      .then((skills) => {
        if (annule) return;
        setSkillCommands(
          skills.map((sk) => ({
            name: sk.name,
            aliases: [],
            icon: "sparkle",
            label: sk.name,
            hint: `Skill · ${sk.source}${sk.description ? ` — ${sk.description}` : ""}`,
            action: "skill",
          })),
        );
      })
      .catch((e: unknown) => console.warn("skills illisibles :", e));
    return () => {
      annule = true;
    };
  }, []);

  /** La palette « / » pour ce texte : au début, au milieu ou à la fin d'un message. */
  function calculerSlash(texte: string, cursor: number = texte.length) {
    const pool = [...extCommands, ...skillCommands];

    // 1. Un « /mot » est-il en cours de frappe à l'endroit du curseur ?
    // Fonctionne au tout début (« /p »), après d'autres commandes (« /goal /p »),
    // n'importe où dans un texte (« fais ceci /p »), et aussi quand du texte
    // le suit (« /p| corrige le bug ») tant qu'un espace les sépare.
    const auCurseur = slashAuCurseur(texte, cursor);
    if (auCurseur !== null) {
      // Une commande déjà écrite en entier et suivie de ses arguments
      // (« /image haute ») garde sa complétion d'arguments, plus bas.
      const avecArgs =
        auCurseur.debut === 0 &&
        auCurseur.fin < texte.length &&
        matchSlashInput(texte, pool, activeCapabilities)?.kind === "args";
      if (!avecArgs) {
        slashBornesRef.current = { debut: auCurseur.debut, fin: auCurseur.fin };
        const items =
          matchSlash(
            `/${auCurseur.mot.slice(0, cursor - auCurseur.debut - 1)}`,
            pool,
            activeCapabilities,
          ) ?? [];
        setSlashInline(true);
        setSlash(items.length ? { kind: "commands", items } : null);
        return;
      }
    }
    slashBornesRef.current = null;

    // 2. Sinon, est-ce une complétion d'arguments pour une commande déjà tapée (ex: /loop, /image) ?
    const debut = matchSlashInput(texte, pool, activeCapabilities);
    if (debut && debut.kind === "args") {
      setSlashInline(false);
      setSlash(debut);
      return;
    }

    setSlash(null);
    setSlashInline(false);
  }

  /** Choisir une commande de la palette (clic, Tab ou Entrée).
   *
   * Un skill s'insère en « @nom » ; toute autre commande s'insère en
   * « /nom » dans le champ de saisie à l'endroit du slash en cours de frappe.
   * On remplace le token « /mot » courant sans effacer le reste du message. */
  function choisirSlash(cmd: SlashCommand) {
    const insertion = cmd.action === "skill" ? `@${cmd.name} ` : `/${commandName(cmd, lang)} `;
    // Remplacement du token slash en cours de frappe, à sa place : le texte
    // qui le suit reste intact.
    const bornes = slashBornesRef.current;
    setInput((t) => {
      if (bornes && t.charAt(bornes.debut) === "/") {
        const suite = t.slice(bornes.fin).replace(/^\s+/, "");
        const tete = t.slice(0, bornes.debut) + insertion;
        const curseur = tete.length;
        requestAnimationFrame(() => inputRef.current?.setSelectionRange(curseur, curseur));
        return tete + suite;
      }
      return t.replace(/(^|\s)\/[\w:.-]*$/, `$1${insertion}`);
    });
    slashBornesRef.current = null;
    setSlash(null);
    setSlashInline(false);
    inputRef.current?.focus();
  }

  function runSlash(cmd: SlashCommand, size?: number | null) {
    // Capture avant vidage : une commande de plugin a besoin de ce qui a ete
    // tape apres son nom pour resoudre ses arguments.
    const raw = input.trim();
    setInput("");
    setSlash(null);
    switch (cmd.action) {
      case "documents":
        if (projectId) setRagOpen(true);
        break;
      case "json":
        setJsonMode((v) => (v === "auto" ? "on" : v === "on" ? "off" : "auto"));
        break;
      case "reasoning-off":
        setReasoning("off");
        break;
      case "reasoning-high":
        setReasoning("high");
        break;
      case "model":
        setQuickModelOpen(true);
        break;
      case "settings":
        onOpenSettings?.();
        break;
      case "new-chat":
        onNewChat?.();
        break;
      case "plan":
        setPlanNext(true);
        break;
      case "workflow":
        setForceWorkflow(true);
        break;
      case "equipe": {
        // Écrit d'un trait (« /equipe faire X ») : part tout de suite.
        const apres = raw.replace(/^\/\S+\s*/, "").trim();
        if (apres) send(`/equipe ${apres}`);
        else setEquipeNext(true);
        break;
      }
      case "goal": {
        // Écrit d'un trait (« /objectif faire X ») : part tout de suite.
        const apres = raw.replace(/^\/\S+\s*/, "").trim();
        if (apres) send(`/objectif ${apres}`);
        else setGoalNext(true);
        break;
      }
      case "tester":
      case "revue":
      case "init": {
        const apres = raw.replace(/^\/\S+\s*/, "").trim();
        const gabarit = GABARITS[cmd.action];
        if (gabarit) send(gabarit(apres));
        break;
      }
      case "compresser":
        void compressConversation().then((refus) =>
          setItems((prev) => [
            ...prev,
            { id: nextId("log"), kind: "log", text: refus ?? "Conversation compressée." },
          ]),
        );
        break;
      case "aide":
        setItems((prev) => [
          ...prev,
          {
            id: nextId("log"),
            kind: "log",
            text: SLASH_COMMANDS.map((c) => `/${commandName(c, lang)} — ${c.hint}`).join("\n"),
          },
        ]);
        break;
      case "loop": {
        // Le nombre tape apres la commande, borne comme dans `parseModifiers`.
        const apres = raw.replace(/^\/\S+\s*/, "").trim();
        const n = Number.parseInt(apres, 10);
        setLoopCount(Number.isFinite(n) ? Math.min(5, Math.max(2, n)) : 3);
        break;
      }
      case "clear":
        setItems([]);
        setFollowups([]);
        break;
      case "extension": {
        const name = cmd.extension;
        if (!name) break;
        // Tout ce qui suit le nom de la commande devient ses arguments.
        const typed = raw.startsWith("/") ? raw.slice(1) : raw;
        const space = typed.indexOf(" ");
        const args = space >= 0 ? typed.slice(space + 1).trim() : "";
        core
          .resolveExtensionCommand(name, args)
          .then((prompt) => {
            const body = prompt.trim();
            if (body) {
              send(body);
            } else {
              setItems((prev) => [
                ...prev,
                {
                  id: nextId("log"),
                  kind: "log",
                  text: `La commande /${name} n'a produit aucun texte.`,
                },
              ]);
            }
          })
          .catch((e) => {
            // Une commande cassee doit se voir : echouer en silence laisserait
            // croire que rien n'a ete tape.
            setItems((prev) => [
              ...prev,
              { id: nextId("log"), kind: "log", text: `Commande /${name} : ${String(e)}` },
            ]);
          });
        break;
      }
    }
  }

  /**
   * Ce que « @ » propose, d'après les connecteurs et skills connus.
   *
   * Sans eux (pas encore lus), la liste a déjà le navigateur et les morphs
   * activés : elle s'affiche à la frappe, au lieu d'attendre que chaque
   * connecteur ait répondu — un seul serveur MCP occupé la laissait vide.
   */
  const construireMentions = (mcp: McpServerInfo[], sk: SkillInfo[]): MentionItem[] => {
    // Un morph activé se désigne d'un seul nom : ses connecteurs
    // (`<morph>__<serveur>`) et ses skills passent avec lui, au lieu de
    // trois lignes pour la même chose.
    const morphs = extensions.filter((x) => x.enabled);
    const duMorph = (nom: string) => morphs.find((x) => nom.startsWith(`${x.name}__`));
    const libres = sk.filter((s) => !morphs.some((x) => x.name === s.source));
    return [
      {
        name: "navigateur",
        label: "navigateur",
        hint: "Navigateur intégré de Locaryn, visible dans l'espace de travail",
        icon: "globe" as const,
      },
      ...morphs.map((x) => {
        const outils = mcp
          .filter((c) => duMorph(c.name) === x)
          .reduce((n, c) => n + c.tools.length, 0);
        const skills = sk.filter((s) => s.source === x.name).length;
        const detail = [
          outils ? `${outils} outil${outils > 1 ? "s" : ""}` : "",
          skills ? `${skills} skill${skills > 1 ? "s" : ""}` : "",
        ]
          .filter(Boolean)
          .join(", ");
        return {
          name: x.name,
          label: x.display_name || x.name,
          hint: `Morph${detail ? ` · ${detail}` : ""}${x.description ? ` — ${x.description}` : ""}`,
          icon: "extensions" as const,
        };
      }),
      ...mcp
        .filter((c) => !duMorph(c.name))
        .map((c) => ({
          name: c.name,
          label: c.name,
          hint: !c.running
            ? "Connecteur MCP · arrêté"
            : c.companion && !c.companion.running
              ? `Connecteur MCP · ${c.companion.name} n'est pas ouvert`
              : `Connecteur MCP · ${c.tools.length} outil${c.tools.length > 1 ? "s" : ""}`,
          icon: "plugs-connected" as const,
        })),
      ...libres.map((s) => ({
        name: s.name,
        label: s.name,
        hint: `Skill${s.description ? ` — ${s.description}` : ""}`,
        icon: "sparkle" as const,
      })),
    ];
  };

  /** Rafraîchir en arrière-plan les connecteurs MCP et les skills sans bloquer la saisie. */
  const rafraichirMentions = async () => {
    if (mentionsFetchingRef.current) return;
    mentionsFetchingRef.current = true;
    try {
      const [mcp, sk] = await Promise.all([
        avantDelai(core.listMcpServers(), DELAI_MENTIONS_MS, "connecteurs MCP").catch(
          (e: unknown) => {
            console.warn("[@] connecteurs non lus :", e);
            return connecteursRef.current ?? [];
          },
        ),
        avantDelai(core.listSkills(), DELAI_MENTIONS_MS, "skills").catch((e: unknown) => {
          console.warn("[@] skills non lus :", e);
          return skillsRef.current ?? [];
        }),
      ]);
      connecteursRef.current = mcp;
      skillsRef.current = sk;
      mentionsCacheRef.current = construireMentions(mcp, sk);
      mentionsTimestampRef.current = Date.now();
    } finally {
      mentionsFetchingRef.current = false;
    }
  };

  /** Les distributions WSL, lues une fois puis gardées. */
  const distribsRef = useRef<{ nom: string; defaut: boolean; etat: string }[] | null>(null);

  function proposerDistributions(filtre: string) {
    const afficher = (liste: { nom: string; defaut: boolean; etat: string }[]) => {
      const q = filtre.toLowerCase();
      const items: MentionItem[] = liste
        .filter((d) => !q || d.nom.toLowerCase().includes(q))
        .map((d) => ({
          name: `wsl:${d.nom}`,
          label: `WSL · ${d.nom}`,
          hint: `Distribution${d.defaut ? " par défaut" : ""}${d.etat ? ` · ${d.etat === "Running" ? "en marche" : "arrêtée"}` : ""}`,
          icon: "extensions" as const,
          distro: d.nom,
        }));
      setMention(items.length ? { query: filtre, items } : null);
      setMentionIndex(0);
    };
    if (distribsRef.current) {
      afficher(distribsRef.current);
      return;
    }
    void core
      .wslDistributions()
      .then((liste) => {
        distribsRef.current = liste;
        afficher(liste);
      })
      .catch(() => setMention(null));
  }

  /** Le « @mot » en cours de frappe (au curseur ou en fin de texte), filtré instantanément sans latence. */
  function suivreMention(texte: string, cursor?: number) {
    const pos = cursor ?? inputRef.current?.selectionStart ?? texte.length;
    const avant = texte.slice(0, pos);
    const wsl = MENTION_WSL.exec(avant);
    if (wsl) {
      proposerDistributions(wsl[1] ?? "");
      return;
    }
    const m = /(?:^|\s)@([\w.-]*)$/.exec(avant);
    if (!m) {
      setMention(null);
      return;
    }

    const q = m[1].toLowerCase();
    const filtrerEtAfficher = (pool: MentionItem[]) => {
      const items = pool
        .filter(
          (c) =>
            !q ||
            c.name.toLowerCase().includes(q) ||
            c.label.toLowerCase().includes(q) ||
            c.hint.toLowerCase().includes(q),
        )
        .slice(0, 8);
      setMention(items.length ? { query: m[1], items } : null);
      setMentionIndex(0);
    };

    if (mentionsCacheRef.current && mentionsCacheRef.current.length > 0) {
      filtrerEtAfficher(mentionsCacheRef.current);
      if (Date.now() - mentionsTimestampRef.current > 30000) {
        void rafraichirMentions().then(() => {
          if (mentionsCacheRef.current) filtrerEtAfficher(mentionsCacheRef.current);
        });
      }
    } else {
      filtrerEtAfficher(construireMentions(connecteursRef.current ?? [], skillsRef.current ?? []));
      void rafraichirMentions().then(() => {
        if (mentionsCacheRef.current) filtrerEtAfficher(mentionsCacheRef.current);
      });
    }
  }

  /** Remplacer le « @mot » tapé par la mention choisie, à la position exacte du curseur. */
  function choisirMention(item: MentionItem) {
    const el = inputRef.current;
    const pos = el?.selectionStart ?? input.length;
    const avant = input.slice(0, pos);
    const apres = input.slice(pos);
    const nouveauAvant = item.distro
      ? avant.replace(
          /(^|\s)@wsl(?::[\w.-]*)?\s?$/i,
          (_m, prefix) => `${prefix}@wsl:${item.distro} `,
        )
      : avant.replace(/(^|\s)@[\w.-]*$/, (_m, prefix) => `${prefix}@${item.name} `);
    setInput(nouveauAvant + apres);
    setMention(null);
    setTimeout(() => {
      if (el) {
        el.focus();
        const newPos = nouveauAvant.length;
        el.setSelectionRange(newPos, newPos);
      }
    }, 0);
  }

  function handleComposerKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    // La liste des mentions prend les flèches, Entrée, Tab et Échap.
    if (mention && mention.items.length > 0) {
      const n = mention.items.length;
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        setMentionIndex((i) => (i + (e.key === "ArrowDown" ? 1 : n - 1)) % n);
        return;
      }
      if (e.key === "Enter" || e.key === "Tab") {
        e.preventDefault();
        choisirMention(mention.items[Math.min(mentionIndex, n - 1)]);
        return;
      }
      if (e.key === "Escape") {
        e.preventDefault();
        setMention(null);
        return;
      }
    }
    // Slash palette takes over the arrows / Enter / Escape while it is open.
    if (slash && slash.items.length > 0) {
      const n = slash.items.length;
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setSlashIndex((i) => (i + 1) % n);
        return;
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        setSlashIndex((i) => (i - 1 + n) % n);
        return;
      }
      if (e.key === "Enter" || e.key === "Tab") {
        e.preventDefault();
        const idx = Math.min(slashIndex, n - 1);
        if (slash.kind === "commands") {
          const cmd = slash.items[idx];
          // Tab et Entrée complètent toujours la commande dans le champ, sans effacer le prompt.
          choisirSlash(cmd);
          return;
        }
        runSlash(slash.command, argToSize(slash.items[idx].value));
        return;
      }
      if (e.key === "Escape") {
        e.preventDefault();
        setSlash(null);
        return;
      }
    }
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      send();
      return;
    }
    if (e.key === "ArrowUp" && input.trim() === "" && !streaming) {
      e.preventDefault();
      void editLastUserMessage();
    }
  }

  /** Un pouce sur une réponse : l'échange noté part avec les journaux. */
  async function noterReponse(id: string, note: NoteReponse, gravite: GraviteNote) {
    const echange = echangeDe(items, id, (t) => splitReasoning(t).answer);
    if (!echange) throw new Error("Réponse introuvable dans le fil.");
    await envoyerNote(note, gravite, echange, activeModel);
  }

  /** Ce que les messages appellent : l'objet ne change jamais, ses fonctions
   *  passent par la version courante du panneau. */
  const versionCourante = useRef<ActionsDuFil>({
    noter: noterReponse,
    modifier: () => {},
    executer: () => {},
  });
  versionCourante.current = {
    noter: noterReponse,
    modifier: () => void editLastUserMessage(),
    executer: (code, lang) => void handleRunCode(code, lang),
  };
  const actionsDuFil = useMemo<ActionsDuFil>(
    () => ({
      noter: (id, note, gravite) => versionCourante.current.noter(id, note, gravite),
      modifier: () => versionCourante.current.modifier(),
      executer: (code, lang) => versionCourante.current.executer(code, lang),
    }),
    [],
  );

  const dernierMessageEnvoye = useMemo(() => {
    for (let i = items.length - 1; i >= 0; i--) {
      const it = items[i];
      if (it.kind === "msg" && it.role === "user") return it.id;
    }
    return null;
  }, [items]);

  /**
   * Les appels d'outils consecutifs, replies en un seul bloc.
   *
   * Une carte par appel separait chaque phrase de la reponse de la suivante :
   * une reponse qui lit six fichiers et lance deux commandes devenait huit
   * cartes et deux paragraphes. Les appels qui se suivent forment desormais
   * une ligne — « Exécuté 4 commandes » — que l'on deplie si on veut voir.
   */
  const appelGare = approval?.agent ? null : approval?.call_id;
  const blocs = useMemo(() => {
    const sortie: Array<
      { sorte: "item"; item: ChatItem } | { sorte: "outils"; id: string; entrees: ToolEntry[] }
    > = [];
    for (const it of items) {
      if (it.kind !== "tool") {
        sortie.push({ sorte: "item", item: it });
        continue;
      }
      const entree: ToolEntry = {
        id: it.id,
        tool: it.tool,
        args: it.args,
        status: it.status,
        output: it.output,
        live: it.live,
        accord: it.status === "running" && it.callId === appelGare,
      };
      const dernier = sortie[sortie.length - 1];
      if (dernier && dernier.sorte === "outils") {
        dernier.entrees.push(entree);
      } else {
        sortie.push({ sorte: "outils", id: it.id, entrees: [entree] });
      }
    }
    marquerOuvertes(sortie.flatMap((b) => (b.sorte === "outils" ? b.entrees : [])));
    return sortie;
  }, [items, appelGare]);
  const commandes = useMemo(() => accesCommandes(sessionId), [sessionId]);

  // Seule la fin d'une longue conversation est dessinée ; le reste vient quand
  // on remonte.
  const blocsPeses = useMemo(
    () =>
      blocs.map((b) =>
        b.sorte === "outils"
          ? { id: b.id, poids: 200 * b.entrees.length }
          : { id: b.item.id, poids: b.item.kind === "msg" ? b.item.text.length : 200 },
      ),
    [blocs],
  );
  const fenetre = useFenetreDuFil(blocsPeses, sessionId, streamRef);
  fenetreRef.current = fenetre;

  const squelette = ouverture && !streaming;
  const empty = items.length === 0 && !streaming && !squelette;
  useSuivreLeBas(streamRef, suivi, squelette ? "squelette" : empty ? "accueil" : "fil");
  /** La vitesse de la dernière réponse mesurée, pour la ligne sous le champ. */
  const derniereVitesse = useMemo(() => {
    for (let i = items.length - 1; i >= 0; i--) {
      const it = items[i];
      if (it.kind === "msg" && it.speed && it.speed.generation > 0) return it.speed.generation;
    }
    return null;
  }, [items]);
  // On the home screen there is no session yet — sending creates one.
  const canCompose = !!sessionId || !!onCreateSessionForPrompt;
  const canSend = canCompose && !creating && (!!input.trim() || attachments.length > 0);

  const sendRef = useRef(send);
  sendRef.current = send;
  // Le contexte donné aux extensions garde son identité tant que rien n'y
  // change : le poser à chaque jeton redessinait leurs panneaux sans arrêt.
  const contexteComposeur = useMemo(
    () => ({
      input,
      setInput,
      send: (texte?: string) => sendRef.current(texte),
      canCompose,
    }),
    [input, canCompose],
  );

  useEffect(() => {
    pluginBridge.registerChatContext(
      () => input,
      setInput,
      () => {
        if (canSend) sendRef.current();
      },
      sessionId,
      setBrouillon,
    );
    return () => {
      pluginBridge.unregisterChatContext();
    };
  }, [input, canSend, sessionId]);

  // Context calculations. La mesure de la boucle d'agent (prompt système,
  // outils, messages) quand elle existe ; sinon l'estimation des seuls messages
  // affichés, qui ignorait tout ce que le modèle reçoit d'autre.
  const estimeMessages = items.reduce((acc, it) => {
    if (it.kind === "msg") return acc + Math.ceil(it.text.length / 4);
    if (it.kind === "tool") return acc + Math.ceil((it.output?.length ?? 0) / 4);
    return acc;
  }, 0);
  const usedTokens = ctxUsage
    ? ctxUsage.parts.reduce((acc, p) => acc + p.tokens, 0)
    : estimeMessages;
  const { status: contextStatus } = useContextStatus();
  /**
   * La fenêtre de contexte, ou `null` quand elle est inconnue.
   *
   * Seul un moteur qui tourne dit la vérité sur ce point : la fenêtre dépend du
   * modèle chargé. Le réglage du prochain chargement et la valeur par défaut
   * annonçaient un maximum qui n'existait pas encore — un modèle déchargé
   * depuis trente minutes affichait la fenêtre d'un autre. On écrit donc « X »,
   * et les jetons utilisés restent affichés : la conversation, elle, est
   * toujours là.
   */
  // Un modèle distant a sa propre fenêtre, publiée par son catalogue : celle
  // du moteur local resté chargé est celle d'un autre modèle.
  const distant = useCloudContext(activeModel, !isLocalModel);
  const contexteStatut = useMemo(
    () => ({
      model: activeModel,
      remote: !isLocalModel,
      provider: distant.fournisseur,
      generating: streaming,
      sessionId,
    }),
    [activeModel, isLocalModel, distant.fournisseur, streaming, sessionId],
  );
  const ctxWindow: number | null = isLocalModel
    ? (contextStatus?.running ?? null)
    : distant.fenetre;
  // Une fenêtre plus petite que la conversation — modèle plus court choisi,
  // contexte réglé plus bas — ne demande rien à la personne : au prochain
  // envoi, les vieux échanges sont résumés d'office pour tenir dedans.
  const [compressing, setCompressing] = useState(false);
  const ctxPct = ctxWindow === null ? 0 : Math.min(usedTokens / ctxWindow, 1);
  const ctxWarnLevel =
    ctxWindow === null ? "ok" : ctxPct > 0.85 ? "danger" : ctxPct > 0.6 ? "warn" : "ok";

  function ctxFmt(n: number) {
    return n >= 1000 ? `${uneDecimale(n / 1000)}k` : `${n}`;
  }

  /** Un modèle de cette machine choisi dans le sélecteur. Si un catalogue
   *  distant était actif, le moteur local redevient le fournisseur actif —
   *  avant, le nom du fichier local était inscrit sur le fournisseur distant,
   *  qui ne savait pas quoi en faire. */
  async function handleSwitchModel(tag: string) {
    const providers = await core.listProviders();
    const local = providers.find((p) => p.kind === "local");
    const cible = local ?? providers.find((p) => p.is_active) ?? providers[0];
    if (!cible) return;
    if (!cible.is_active) await core.setActiveProvider(cible.id);
    await core.configureProvider(cible.endpoint, tag);
    window.dispatchEvent(new Event(ACTIVE_MODEL_CHANGED));
    await refreshActiveModel();
  }

  // Le choix du modèle prêté aux panneaux d'extension (`models.list/select`) :
  // le même que le sélecteur du composeur.
  const choixModeleRef = useRef({ activeModel, installedModels, handleSwitchModel });
  choixModeleRef.current = { activeModel, installedModels, handleSwitchModel };
  useEffect(() => {
    pluginBridge.registerModelContext({
      list: () => ({
        active: choixModeleRef.current.activeModel,
        installed: [...choixModeleRef.current.installedModels],
      }),
      select: (tag: string) => choixModeleRef.current.handleSwitchModel(tag),
    });
    return () => pluginBridge.registerModelContext(null);
  }, []);

  return (
    <section
      className={`locaryn-chat${survolDepot ? " is-depot" : ""}`}
      onDragEnter={surEntreeDepot}
      onDragOver={surSurvolDepot}
      onDragLeave={surSortieDepot}
      onDrop={surDepot}
    >
      {survolDepot && (
        <div className="locaryn-depot" aria-hidden>
          <div className="locaryn-depot-carte">
            <Icon name="download-simple" size={28} />
            <strong>Déposez vos fichiers</strong>
            <span>Ils seront joints au message : images, PDF, textes, code…</span>
          </div>
        </div>
      )}
      {/*
        Le mode éphémère se voit, il ne se devine pas : une bande en tête. On doit savoir sans le chercher que ce qui se dit
        ici ne sera pas gardé.
      */}
      {ephemeral && (
        <div className="locaryn-ephemeral-banner">
          Conversation éphémère — rien n'en sera gardé : ni le fil, ni son titre.
        </div>
      )}
      <QuickModelSelector
        isOpen={quickModelOpen}
        onClose={() => setQuickModelOpen(false)}
        activeModel={activeModel}
        installedModels={installedModels}
        onSelectModel={handleSwitchModel}
        onOpenMarketplace={onOpenMarketplace}
      />

      <div className="locaryn-chat-scroll" ref={streamRef} onScroll={onStreamScroll}>
        {squelette ? (
          <SqueletteDuFil />
        ) : empty ? (
          <div className="locaryn-accueil">
            <h1>Que voulez-vous faire ?</h1>
            <div className="locaryn-accueil-idees">
              {welcome.map((s) => (
                <button
                  key={s}
                  type="button"
                  className="locaryn-accueil-idee"
                  disabled={!canCompose}
                  onClick={() => send(s)}
                >
                  <span>{s}</span>
                  <Icon name="arrow-right" size={16} />
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="locaryn-chat-column">
            {fenetre.debut > 0 && (
              <button
                type="button"
                className="locaryn-fil-precedents"
                data-premier-bloc=""
                onClick={fenetre.montrerPlus}
              >
                Afficher les messages précédents
              </button>
            )}
            {blocs.slice(fenetre.debut).map((bloc, decalage) => {
              const i = decalage + fenetre.debut;
              const enCours = streaming && i === blocs.length - 1;
              if (bloc.sorte === "outils") {
                return (
                  <CommandesOuvertes.Provider key={bloc.id} value={commandes}>
                    <ToolRun entries={bloc.entrees} />
                  </CommandesOuvertes.Provider>
                );
              }
              const it = bloc.item;
              if (it.kind === "msg") {
                return (
                  // Une entrée en cascade, comme sur le web et le téléphone :
                  // un historique chargé arrive d'un bloc, chaque message entre
                  // un court instant après le précédent.
                  <MessageDuFil
                    key={it.id}
                    message={it}
                    delai={
                      i < fenetre.debutInitial
                        ? null
                        : Math.min((i - fenetre.debutInitial) * 35, 350)
                    }
                    enCours={it.role === "assistant" && enCours}
                    notable={it.role === "assistant" && !enCours}
                    modifiable={it.id === dernierMessageEnvoye && !streaming && !it.verification}
                    runTarget={
                      it.role === "assistant" && cibleWsl !== null
                        ? `WSL${cibleWsl ? ` · ${cibleWsl}` : ""}`
                        : null
                    }
                    actions={actionsDuFil}
                  />
                );
              }
              if (it.kind === "brouillon") {
                return <ToolDraft key={it.id} brouillon={it.brouillon} />;
              }
              if (it.kind === "fichiers") {
                return <FichiersDuTour key={it.id} fichiers={it.fichiers} />;
              }
              if (it.kind === "audio") {
                return (
                  <VoiceNote
                    key={it.id}
                    url={it.url}
                    status={it.status}
                    error={it.error}
                    onSave={() => handleSaveAudio(it.path)}
                  />
                );
              }
              if (it.kind === "suivi") {
                // Le suivi d'un plan ou d'un objectif s'affiche dans une fenêtre dédiée au-dessus du champ de texte,
                // et non plus directement dans le fil des messages.
                return null;
              }
              // Les appels d'outils sont deja partis dans les blocs groupes ;
              // ce qui reste ici est une ligne de journal.
              if (it.kind !== "log") return null;
              return (
                <div
                  key={it.id}
                  className="locaryn-chat-log"
                  data-erreur={it.erreur ? "true" : undefined}
                >
                  {it.erreur && <Icon name="warning" size={16} />}
                  {it.text}
                  {it.erreur && <EnvoyerJournauxBouton erreur={it.text} modele={activeModel} />}
                </div>
              );
            })}
            {/* Rien pendant que le texte coule : le flux est sa propre preuve
                de vie. Avant le premier mot, un fil et ce qui se passe. */}
            {attente && (
              <AttenteReponse
                phase={attente}
                modele={isLocalModel ? nomCourt(activeModel) : activeModel}
              />
            )}
            {/* La conversation déborde : le modèle écrit un résumé des
                anciens échanges. Quelques secondes de calcul local, rendues
                visibles — un contexte qui s'amincit en silence passe pour un
                modèle qui oublie. */}
            {compactage && <Attente texte="Résumé des anciens échanges" />}

            {sessionId && <SousAgentsEnCours sessionId={sessionId} />}

            {/* Next-step suggestions, asked to the model in the background. */}
            {!streaming && (followupsLoading || followups.length > 0) && (
              <div className="locaryn-followups">
                <span className={`locaryn-followups-label${followupsLoading ? " lo-lum" : ""}`}>
                  {followupsLoading ? "Suggestions" : "Et ensuite ?"}
                </span>
                {followups.map((f) => (
                  <button
                    key={f}
                    type="button"
                    className="locaryn-followup"
                    onClick={() => {
                      // A suggestion may be a slash command (e.g. "/image brouillon"
                      // for a throwaway icon) — run it instead of sending it as text.
                      if (f.startsWith("/")) {
                        const sug = matchSlashInput(f.trim(), extCommands, activeCapabilities);
                        if (sug?.kind === "args") {
                          runSlash(sug.command, argToSize(sug.items[0].value));
                          return;
                        }
                        if (sug?.kind === "commands" && sug.items.length) {
                          runSlash(sug.items[0]);
                          return;
                        }
                      }
                      send(f);
                    }}
                    title={f.startsWith("/") ? "Exécuter cette action" : "Envoyer cette suite"}
                  >
                    {f}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
        {detached && !empty && !squelette && (
          <button type="button" className="locaryn-jump-bottom" onClick={backToBottom}>
            <Icon name="arrow-down" size={15} />
            {streaming ? "Suivre la réponse" : "Dernier message"}
          </button>
        )}
      </div>

      {/* Le suivi du plan ou de l'objectif, au-dessus de la ligne qui sépare la
          conversation de la saisie : il fait partie de ce qui se passe, pas
          du champ où l'on écrit. */}
      {suiviAffiche && suiviMasque !== suiviAffiche.id && (
        <div className="locaryn-todo-dock">
          <TaskTracker
            suivi={suiviAffiche.suivi}
            onArreter={() => void stopGeneration()}
            onFermer={() => setSuiviMasque(suiviAffiche.id)}
          />
        </div>
      )}

      <div className="locaryn-composer">
        {/* « @ » : désigner un connecteur ou une extension au modèle */}
        {mention && mention.items.length > 0 && (
          <div
            className="locaryn-slash"
            role="listbox"
            aria-label="Skills, connecteurs et extensions"
            tabIndex={-1}
          >
            <div className="locaryn-slash-head">
              <Icon name="plugs" size={14} /> Imposer un skill ou un outil pour cette demande
            </div>
            <div className="locaryn-slash-liste" ref={paletteRef}>
              {mention.items.map((m, i) => (
                <button
                  key={`${m.icon}-${m.name}`}
                  type="button"
                  role="option"
                  aria-selected={i === mentionIndex}
                  className={`locaryn-slash-item${i === mentionIndex ? " locaryn-active" : ""}`}
                  onMouseMove={() => setMentionIndex(i)}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => choisirMention(m)}
                >
                  <span className="locaryn-slash-icon">
                    <Icon name={m.icon} size={15} />
                  </span>
                  <span className="locaryn-slash-text">
                    <span className="locaryn-slash-label">{m.label}</span>
                    <span className="locaryn-slash-hint">{m.hint}</span>
                  </span>
                  <code className="locaryn-slash-cmd">@{m.name}</code>
                </button>
              ))}
            </div>
            <div className="locaryn-slash-pied" aria-hidden>
              <span>
                <kbd>↑</kbd> <kbd>↓</kbd> choisir
              </span>
              <span>
                <kbd>Entrée</kbd> valider
              </span>
              <span>
                <kbd>Échap</kbd> fermer
              </span>
            </div>
          </div>
        )}

        {/* Slash-command palette (type "/" in the composer) */}
        {slash && slash.items.length > 0 && (
          // Une palette de commandes n'a pas d'équivalent HTML natif : `select`
          // n'accepte ni la saisie libre qui la filtre, ni le contenu riche de
          // chaque ligne. Le motif listbox/option d'ARIA est la réponse prévue
          // pour ce cas. `tabIndex={-1}` parce que le focus ne quitte jamais le
          // champ de saisie — ce sont ses flèches qui déplacent la sélection,
          // et un arrêt de tabulation ici piégerait l'utilisateur.
          <div className="locaryn-slash" role="listbox" aria-label="Commandes" tabIndex={-1}>
            <div className="locaryn-slash-head">
              {slash.kind === "args" ? (
                <>
                  <Icon name={slash.command.icon} size={14} /> {slash.command.label} — choisissez la
                  qualité
                </>
              ) : (
                <>
                  <Icon name="terminal-window" size={14} /> Commandes
                </>
              )}
            </div>
            <div className="locaryn-slash-liste" ref={paletteRef}>
              {slash.kind === "commands"
                ? slash.items.map((c, i) => (
                    <button
                      key={c.name}
                      type="button"
                      role="option"
                      aria-selected={i === slashIndex}
                      className={`locaryn-slash-item${i === slashIndex ? " locaryn-active" : ""}`}
                      onMouseMove={() => setSlashIndex(i)}
                      onClick={() => choisirSlash(c)}
                    >
                      <span className="locaryn-slash-icon">
                        <Icon name={c.icon} size={15} />
                      </span>
                      <span className="locaryn-slash-text">
                        <span className="locaryn-slash-label">{c.label}</span>
                        <span className="locaryn-slash-hint">{c.hint}</span>
                      </span>
                      <code className="locaryn-slash-cmd">
                        /{commandName(c, lang)}
                        {c.args?.length ? " ..." : ""}
                      </code>
                    </button>
                  ))
                : slash.items.map((a, i) => (
                    <button
                      key={a.value}
                      type="button"
                      role="option"
                      aria-selected={i === slashIndex}
                      className={`locaryn-slash-item${i === slashIndex ? " locaryn-active" : ""}`}
                      onMouseMove={() => setSlashIndex(i)}
                      onClick={() => runSlash(slash.command, argToSize(a.value))}
                    >
                      <span className="locaryn-slash-icon">
                        <Icon name={slash.command.icon} size={15} />
                      </span>
                      <span className="locaryn-slash-text">
                        <span className="locaryn-slash-label">{a.label}</span>
                        <span className="locaryn-slash-hint">{a.hint}</span>
                      </span>
                      <code className="locaryn-slash-cmd">{a.value}</code>
                    </button>
                  ))}
            </div>
            <div className="locaryn-slash-pied" aria-hidden>
              <span>
                <kbd>↑</kbd> <kbd>↓</kbd> choisir
              </span>
              <span>
                <kbd>Entrée</kbd> valider
              </span>
              <span>
                <kbd>Échap</kbd> fermer
              </span>
            </div>
          </div>
        )}

        <ProjectSuggestion
          sessionId={sessionId}
          projectId={projectId}
          messageCount={items.filter((i) => i.kind === "msg").length}
          ephemeral={ephemeral}
          onMoved={onSessionMoved}
        />

        {/* La question du modèle, au-dessus du composeur elle aussi. Elle
            passe derrière la demande d'autorisation : un outil arrêté en plein
            vol attend plus fort qu'un doute. */}
        <AttentionStrip
          key={attentionAffichee?.id ?? "aucune"}
          item={attentionAffichee}
          onAnswer={(id, reponse) => onAttentionAnswer?.(id, reponse)}
          onDismiss={(id) => onAttentionDismiss?.(id)}
        />

        {/* La demande d'autorisation vit ici, au-dessus du composeur, et non
            plus en pop-up par-dessus l'application. Rien ne s'exécute sans
            réponse : la faire attendre est sans risque, et l'on peut changer
            d'écran entre-temps. La pastille orange du chat rappelle qu'elle
            attend. */}
        <ToolApprovalModal
          key={approval ? cleAccord(approval) : "aucune"}
          approval={approval}
          agent={approval?.agent?.nom}
          suivantes={accordsIci.length - 1}
          onRaiseTrust={
            // Une installation ou un appel distant redemande même en Autonome :
            // le bouton ne clôturerait pas la demande, il semblerait mort.
            sessionId && approval && cloteParAutonome(approval)
              ? () =>
                  void core
                    .setSessionTrust(sessionId, "autonomous")
                    .then(() => {
                      // L'appel part aussitôt : ne plus le dire en attente
                      // d'accord pendant toute la commande.
                      cloreAccords((a) => a.sessionId === sessionId && cloteParAutonome(a));
                      window.dispatchEvent(new Event(SESSION_TRUST_CHANGED));
                    })
                    .catch(echecVisible("Changement des autorisations"))
              : undefined
          }
          onResolve={(decision) => approval && void resolveApproval(approval, decision)}
          onCancel={() => {
            if (!approval) return;
            void resolveApproval(approval, {
              call_id: approval.call_id,
              tool: approval.tool,
              risk: approval.risk,
              decision: "deny",
              scope: "once",
              note: null,
            });
          }}
        />

        {/* La file, collée au composeur et à sa largeur : ce qui partira
            ensuite, juste au-dessus de ce qu'on écrit. */}
        {fileVisible.length > 0 && (
          <section className="locaryn-queue" aria-label="Messages en attente">
            <header className="locaryn-queue-head">
              <button
                type="button"
                className="locaryn-queue-fold"
                aria-expanded={!fileReduite}
                aria-controls="locaryn-queue-list"
                onClick={() => setFileReduite((v) => !v)}
                title={fileReduite ? "Afficher les messages en attente" : "Réduire la file"}
              >
                <Icon name="caret-down" size={12} />
                <span>
                  {filePause ? "En pause" : streaming ? "Après cette réponse" : "Envoi…"} ·{" "}
                  {fileVisible.length} message{fileVisible.length > 1 ? "s" : ""}
                </span>
                {fileReduite && (
                  <span
                    className="locaryn-queue-peek"
                    data-no-translate={fileVisible[0].text ? true : undefined}
                  >
                    {fileVisible[0].text || "pièces jointes"}
                  </span>
                )}
              </button>
              {filePause && !streaming && (
                <button
                  type="button"
                  className="locaryn-queue-btn"
                  onClick={() => setFilePause(false)}
                >
                  Reprendre l'envoi
                </button>
              )}
            </header>
            <ol className="locaryn-queue-list" id="locaryn-queue-list" hidden={fileReduite}>
              {rapportsGroupes && (
                <LigneComptesRendus
                  nombre={comptesRendus}
                  ouvert={rapportsOuverts}
                  onBasculer={() => setRapportsOuverts((v) => !v)}
                />
              )}
              {fileVisible.map((qm) => {
                if (qm.compteRendu && rapportsGroupes && !rapportsOuverts) return null;
                const remettable = qm.attachments.length === 0 && qm.text.trim() !== "";
                const deplie = fileDeplie === qm.id;
                const long = qm.text.length > 90 || qm.text.includes("\n");
                return (
                  <li
                    key={qm.id}
                    className={`locaryn-queue-item${qm.remis ? " locaryn-queue-item--remis" : ""}${deplie ? " is-open" : ""}`}
                  >
                    <div className="locaryn-queue-body">
                      {long ? (
                        <button
                          type="button"
                          className="locaryn-queue-text locaryn-queue-text--toggle"
                          aria-expanded={deplie}
                          onClick={() => setFileDeplie(deplie ? null : qm.id)}
                          title={deplie ? "Replier ce message" : "Lire ce message en entier"}
                        >
                          {qm.text}
                        </button>
                      ) : (
                        <span
                          className="locaryn-queue-text"
                          data-no-translate={qm.text ? true : undefined}
                        >
                          {qm.text || `${qm.attachments.length} pièce(s) jointe(s)`}
                        </span>
                      )}
                      {qm.remis && (
                        <span className="locaryn-queue-state">
                          <span className="locaryn-queue-pulse" aria-hidden="true" />
                          Remis — lu à la prochaine étape
                        </span>
                      )}
                    </div>
                    {!qm.remis && (
                      <button
                        type="button"
                        className="locaryn-queue-btn"
                        disabled={streaming && !remettable}
                        onClick={() => void envoyerMaintenant(qm)}
                        title={
                          streaming && !remettable
                            ? "Les pièces jointes partent à la fin de la réponse"
                            : streaming
                              ? "Le modèle le lira à sa prochaine étape, sans attendre la fin"
                              : "Envoyer ce message maintenant"
                        }
                      >
                        <Icon name="arrow-right" size={13} />
                        Envoyer maintenant
                      </button>
                    )}
                    <button
                      type="button"
                      className="locaryn-queue-btn locaryn-queue-btn--icon"
                      onClick={() => void retirerDeLaFile(qm)}
                      title="Retirer de la file"
                      aria-label="Retirer de la file"
                    >
                      <Icon name="x" size={13} />
                    </button>
                  </li>
                );
              })}
            </ol>
          </section>
        )}

        <div className="locaryn-composer-card">
          {attachments.length > 0 && (
            <div className="locaryn-attach-strip">
              {attachments.map((a, i) => (
                <div
                  key={a.id}
                  className={`locaryn-attach-chip${
                    a.kind === "text" ? " locaryn-attach-chip-doc" : ""
                  }`}
                >
                  {a.kind === "image" ? (
                    <img src={a.dataUrl} alt={a.name} />
                  ) : (
                    // Un document n'a pas de miniature : il se nomme. Sans quoi
                    // la bande restait vide et rien ne disait qu'un fichier
                    // partait avec le message. Un fichier « autre » (zip,
                    // PDF…) se nomme pareil, mais porte une étiquette : le
                    // modèle ne le lira pas, autant le dire tout de suite.
                    <span className="locaryn-attach-doc" title={a.name}>
                      <Icon name={a.kind === "text" ? "notebook" : "archive"} size={14} />
                      <span className="locaryn-attach-doc-name">{a.name}</span>
                      {a.kind === "other" && <span className="locaryn-attach-doc-type">Autre</span>}
                      {a.kind === "audio" && <span className="locaryn-attach-doc-type">Audio</span>}
                      {a.kind === "video" && <span className="locaryn-attach-doc-type">Vidéo</span>}
                    </span>
                  )}
                  <button
                    type="button"
                    className="locaryn-attach-remove"
                    aria-label={
                      a.kind === "image"
                        ? "Retirer l'image"
                        : a.kind === "text"
                          ? "Retirer le document"
                          : "Retirer le fichier"
                    }
                    onClick={() => {
                      // Retiré avant l'envoi : plus personne ne lira cette adresse.
                      if (a.objectUrl) URL.revokeObjectURL(a.objectUrl);
                      setAttachments((prev) => prev.filter((_, idx) => idx !== i));
                    }}
                  >
                    <Icon name="close" size={13} />
                  </button>
                </div>
              ))}
            </div>
          )}
          <div className="locaryn-saisie">
            <input
              ref={fileRef}
              type="file"
              // Aucun filtre : tout ce que l'utilisateur veut joindre doit
              // apparaitre dans la fenetre. Ce qu'on peut en faire se constate
              // a la lecture, et se dit alors — une liste blanche d'extensions
              // cachait des fichiers parfaitement lisibles.
              multiple
              hidden
              onChange={onPickFiles}
            />
            <button
              type="button"
              className="locaryn-saisie-joindre"
              title={infobulleJoindre(abilities)}
              aria-label="Joindre"
              disabled={!canCompose}
              // Le survol precede le clic : c'est le moment ou l'infobulle doit
              // etre juste, y compris si le modele a change depuis l'ouverture
              // de la conversation.
              onMouseEnter={() => {
                void core
                  .modelAbilities()
                  .then(setAbilities)
                  .catch(echecJournalise("ChatPanel : modelAbilities"));
              }}
              onClick={() => fileRef.current?.click()}
            >
              <Icon name="plus" size={20} />
            </button>
            <textarea
              ref={inputRef}
              className={
                brouillon === null
                  ? "locaryn-composer-input"
                  : "locaryn-composer-input locaryn-composer-input--brouillon"
              }
              readOnly={brouillon !== null}
              aria-busy={brouillon !== null}
              rows={1}
              placeholder={
                // Sur l'ecran d'accueil, le premier message cree la conversation
                // tout seul. L'ancien texte demandait d'en choisir une d'abord :
                // il decourageait d'ecrire, alors que c'etait la bonne chose a
                // faire. On ne renvoie a une selection que si rien ne peut etre
                // cree.
                sessionId || onCreateSessionForPrompt
                  ? "Posez votre question à Locaryn…"
                  : "Sélectionnez ou créez une conversation"
              }
              value={brouillon ?? input}
              disabled={!canCompose}
              onChange={(e) => {
                const val = e.target.value;
                const cursor = e.target.selectionStart;
                setInput(val);
                calculerSlash(val, cursor ?? val.length);
                setSlashIndex(0);
                suivreMention(val, cursor);
              }}
              onKeyDown={handleComposerKeyDown}
              onPaste={surCollage}
            />
            {/* On tape la suite pendant une réponse : l'arrêt passe à gauche des
                extensions, le rond d'envoi met en file. Rien à droite ne bouge. */}
            {streaming && canSend && (
              <BoutonArret arret={stopping} onArreter={() => void stopGeneration()} />
            )}
            {/* Boutons apportés par les extensions (la dictée, par exemple) */}
            <ExtensionSlot name="composer.before_send" context={contexteComposeur} />
            <BoutonEnvoi
              pret={canSend}
              creation={creating}
              reponse={streaming}
              arret={stopping}
              onEnvoyer={() => void send()}
              onArreter={() => void stopGeneration()}
            />
          </div>
        </div>

        <div className="locaryn-composer-ligne">
          {/* Noyau alternatif : le modèle Locaryn n'a pas la main sur cette
              conversation — son nom prend la place du sélecteur. */}
          {coreName ? (
            <span
              className="locaryn-reglage-bouton is-fixe"
              title="Cette conversation est confiée à un noyau alternatif : sa mémoire, ses skills et son fournisseur lui appartiennent."
            >
              <Icon name="extensions" size={15} />
              <span className="locaryn-reglage-valeur">Noyau : {coreName}</span>
            </span>
          ) : (
            <button
              type="button"
              className="locaryn-reglage-bouton locaryn-reglage-modele"
              onClick={() => {
                refreshActiveModel();
                setQuickModelOpen(true);
              }}
              title={
                activeModel
                  ? `Modèle actif : ${activeModel}`
                  : "Choisir un modèle parmi ceux installés"
              }
            >
              <Icon name={isLocalModel || distant.appareil ? "cpu" : "cloud"} size={15} />
              <span className="locaryn-reglage-valeur">
                {activeModel
                  ? isLocalModel
                    ? nomCourt(activeModel)
                    : activeModel
                  : "Choisir un modèle"}
              </span>
            </button>
          )}
          <ReasoningPicker value={reasoning} onChange={setReasoning} disabled={!canCompose} />
          {sessionId && (
            <div className="locaryn-reglage" data-expert-only>
              <AutorisationPicker sessionId={sessionId} />
            </div>
          )}
          {/* Boutons personnalisés et raccourcis des extensions */}
          <ExtensionSlot name="composer.toolbar" context={contexteComposeur} />
          {/* Le dossier de travail se choisit avant le premier message : une
              fois la conversation commencée, on ne le déplace plus en plein
              cours. Sans dossier choisi, il s'efface à l'envoi. */}
          {!(workspace.kind === "none" && items.some((i) => i.kind === "msg")) && (
            <WorkspacePicker
              value={workspace}
              onChange={handleWorkspaceChange}
              onAddProject={onAddProject}
              cloudConnected={connectionMode === "remote"}
              extensions={extensions}
            />
          )}
          <span className="locaryn-composer-ligne-espace" />

          {/* Mode simplifié : la mémoire de la conversation, dite avec des mots. */}
          <ConversationMemory
            used={usedTokens}
            window={isLocalModel ? ctxUsage?.window || ctxWindow : ctxWindow}
            compressing={compressing}
            onCompress={
              sessionId
                ? () =>
                    void compressConversation().then((refus) =>
                      direBulle(refus ?? "Conversation résumée", refus ? 5000 : 2600),
                    )
                : undefined
            }
            onNewChat={onNewChat}
          />

          {derniereVitesse !== null && (
            <span
              className="locaryn-composer-mesure"
              data-expert-only
              title="Vitesse de la dernière réponse, mesurée par le moteur"
            >
              {`${formatRate(derniereVitesse)} jetons/s`}
            </span>
          )}

          {/* Context gauge — clic : le détail ; maintenir : compresser */}
          <div className="locaryn-ctx-gauge-zone" data-expert-only>
            {ctxDetails && (
              <>
                <button
                  type="button"
                  className="locaryn-ctx-details-voile"
                  aria-label="Fermer le détail du contexte"
                  onClick={() => setCtxDetails(false)}
                />
                <ContextDetails
                  usage={ctxUsage}
                  fenetre={ctxUsage?.window || ctxWindow}
                  estimeMessages={estimeMessages}
                />
              </>
            )}
            <span
              className={`locaryn-ctx-bulle${ctxBulle || holding ? " is-visible" : ""}`}
              role="status"
            >
              {holding
                ? "Continuez… le contexte se compresse au bout"
                : (ctxBulle ?? "Maintenir pour compresser le contexte")}
            </span>
            <div
              className={`locaryn-ctx-gauge-wrap${holding ? " is-holding" : ""}${compressing ? " is-compressing" : ""}${ctxWindow === null ? " is-unknown" : ""}`}
              title={
                ctxWindow === null
                  ? `~${ctxFmt(usedTokens)} jetons utilisés — maximum inconnu tant qu'aucun modèle n'est chargé (maintenir pour compresser)`
                  : `~${ctxFmt(usedTokens)} / ${ctxFmt(ctxWindow)} jetons utilisés — maintenir pour compresser`
              }
              role="button"
              tabIndex={sessionId ? 0 : -1}
              aria-label={
                ctxWindow === null
                  ? `Contexte : ~${ctxFmt(usedTokens)} jetons utilisés, maximum inconnu tant qu'aucun modèle n'est chargé. Maintenir pour compresser la conversation.`
                  : `Contexte : ~${ctxFmt(usedTokens)} sur ${ctxFmt(ctxWindow)} jetons. Maintenir pour compresser la conversation.`
              }
              aria-busy={compressing}
              style={{ "--ctx-pct": ctxPct } as React.CSSProperties}
              onPointerDown={(e) => {
                if (e.button !== 0) return;
                e.currentTarget.setPointerCapture(e.pointerId);
                commencerAppui();
              }}
              onPointerUp={relacherAppui}
              onPointerCancel={annulerAppui}
              onLostPointerCapture={annulerAppui}
              onKeyDown={(e) => {
                if ((e.key === " " || e.key === "Enter") && !e.repeat) {
                  e.preventDefault();
                  commencerAppui();
                }
              }}
              onKeyUp={(e) => {
                if (e.key === " " || e.key === "Enter") relacherAppui();
                if (e.key === "Escape") setCtxDetails(false);
              }}
            >
              <div
                className={`locaryn-ctx-gauge-bar locaryn-ctx-gauge-${ctxWarnLevel}`}
                style={{ width: `${ctxPct * 100}%` }}
              />
              <div className="locaryn-ctx-gauge-hold" aria-hidden="true" />
              <span className="locaryn-ctx-gauge-label">
                <span className={`locaryn-ctx-gauge-used locaryn-ctx-gauge-text-${ctxWarnLevel}`}>
                  ~{ctxFmt(usedTokens)}
                </span>
                {ctxWindow !== null && <span className="locaryn-ctx-gauge-sep">/</span>}
                <span className="locaryn-ctx-gauge-total">
                  {ctxWindow === null ? " jetons" : ctxFmt(ctxWindow)}
                </span>
              </span>
            </div>
          </div>

          {/* Où tourne le modèle, quand son moteur le rapporte. */}
          <ExecutionReelle
            fournisseur={distant.fournisseur}
            modele={activeModel}
            enCours={streaming}
          />

          {/* Mesures apportées par les extensions, au bout de la ligne (un quota d'abonnement, par exemple). L'application ne
                dessine rien ici : elle donne le modèle actif et son fournisseur. */}
          <ExtensionSlot name="composer.status" context={contexteStatut} />
        </div>
      </div>

      {ragOpen && projectId && <RagPanel projectId={projectId} onClose={() => setRagOpen(false)} />}
    </section>
  );
}

/** Dire aux extensions qu'une réponse est finie, avec son texte. Sans réponse
 *  (moteur en panne, arrêt avant le premier mot), `chat.no_reply` : une
 *  extension qui l'attend ne saurait sinon jamais qu'elle ne viendra pas. */
function annoncerReponse(sessionId: string, items: ChatItem[]): void {
  const dernier = [...items].reverse().find((it) => it.kind === "msg");
  const text = dernier?.kind === "msg" && dernier.role === "assistant" ? dernier.text.trim() : "";
  if (text) pluginBridge.emit("chat.reply", { sessionId, text });
  else pluginBridge.emit("chat.no_reply", { sessionId });
}
