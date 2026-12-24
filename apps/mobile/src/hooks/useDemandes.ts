import { afficherMessage, echecJournalise } from "@locaryn/ui-core";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  type ChatStreamEvent,
  type QuestionModele,
  type ToolApprovalDecision,
  type ToolApprovalRequest,
  api,
} from "../lib/core";
import {
  OUTIL_EQUIPE,
  accordTranche,
  accordsDe,
  finirEquipe,
  oublierEquipe,
  reprendreEquipe,
  suivreEquipe,
  useEquipe,
} from "../lib/equipe";
import { notifyQuestion, notifyToolApprovalRequired } from "../lib/notifications";
import {
  demandeQuelqueChose,
  lireQuestion,
  questionGardee,
  resteeSansReponse,
} from "../lib/question";

/** Entre deux regards au service, tant qu'un outil attend la personne. */
const PAS_MS = 700;

type Reponse = { choice?: string | null; text?: string | null };
/** Un appel qui attend : la question lue dans l'appel, et si le service l'a gardée. */
type Appel = { lue: QuestionModele | null; gardee: boolean };

/** Une question gardée par le service tombe avec son appel ; l'autre reste. */
const sansCelleDuService = (q: QuestionModele | null) => (q?.attendue ? null : q);

function useQuestions() {
  const [question, setQuestion] = useState<QuestionModele | null>(null);
  const appels = useRef(new Map<string, Appel>());
  /** Déjà répondu : une relecture partie avant ne repose pas la question. */
  const reglees = useRef(new Set<string>());

  /** Rend vrai quand le service garde une question pour cette conversation. */
  const regarder = useCallback(async (conversation: string, actuelle: () => boolean) => {
    const liste = await api.attention().catch(echecJournalise("Lecture des questions"));
    if (!liste || !actuelle()) return false;
    const gardee = questionGardee(liste, conversation, reglees.current);
    setQuestion((q) => (gardee?.id === q?.id ? q : gardee));
    return gardee !== null;
  }, []);

  const guetter = useCallback(
    async (id: string, conversation: string) => {
      const appel = appels.current.get(id);
      while (appel && appels.current.get(id) === appel) {
        const vue = await regarder(conversation, () => appels.current.get(id) === appel);
        if (vue && !appel.gardee) {
          appel.gardee = true;
          if (document.hidden)
            notifyQuestion(appel.lue?.title ?? "Le modèle attend votre réponse.");
        }
        await new Promise((fin) => setTimeout(fin, PAS_MS));
      }
    },
    [regarder],
  );

  const lire = useCallback(
    (ev: ChatStreamEvent, conversation: string | null) => {
      if (ev.type === "tool_call" && demandeQuelqueChose(ev) && conversation) {
        appels.current.set(ev.call_id, { lue: lireQuestion(ev), gardee: false });
        void guetter(ev.call_id, conversation);
      }
      const appel = ev.type === "tool_result" && appels.current.get(ev.call_id);
      if (!appel || ev.type !== "tool_result") return;
      appels.current.delete(ev.call_id);
      // Un service plus ancien ne garde pas la question : la réponse partira
      // comme un message.
      if (!appel.gardee && appel.lue && resteeSansReponse(ev.output)) setQuestion(appel.lue);
      else setQuestion(sansCelleDuService);
    },
    [guetter],
  );

  const repondre = useCallback(async (id: string, reponse: Reponse | null) => {
    await api.answerAttention(id, reponse);
    reglees.current.add(id);
    setQuestion((q) => (q?.id === id ? null : q));
  }, []);

  /** Une conversation rouverte peut avoir une question restée en attente. */
  const reprendre = useCallback(
    (conversation: string, actuelle: () => boolean) => void regarder(conversation, actuelle),
    [regarder],
  );

  const oublier = useCallback(() => {
    appels.current.clear();
    setQuestion(null);
  }, []);
  /** La réponse est finie : seule une question posée en message reste. */
  const finir = useCallback(() => {
    appels.current.clear();
    setQuestion(sansCelleDuService);
  }, []);

  return { question, setQuestion, lire, repondre, reprendre, oublier, finir };
}

/** Les accords attendus : ceux de la conversation, puis ceux de son équipe. */
function useAccords() {
  const [siens, setAccords] = useState<ToolApprovalRequest[]>([]);
  const equipe = useEquipe();
  const accords = useMemo(() => [...siens, ...accordsDe(equipe)], [siens, equipe]);
  useEffect(() => oublierEquipe, []);

  const lire = useCallback((ev: ChatStreamEvent, conversation: string | null) => {
    if (ev.type === "tool_approval") {
      setAccords((l) => [...l.filter((a) => a.call_id !== ev.call_id), ev]);
      notifyToolApprovalRequired(ev.tool, ev.risk);
    }
    if (ev.type === "tool_call" && ev.tool === OUTIL_EQUIPE && conversation) {
      suivreEquipe(conversation, ev.call_id);
    }
    // Il écrit, ou il a fini : la demande a été close, ici, ailleurs ou par le
    // délai. La même liste rendue telle quelle : les sorties arrivent en rafale.
    if (ev.type === "tool_output" || ev.type === "tool_result") {
      setAccords((l) =>
        l.some((a) => a.call_id === ev.call_id) ? l.filter((a) => a.call_id !== ev.call_id) : l,
      );
    }
    if (ev.type === "tool_result") finirEquipe(ev.call_id);
  }, []);

  const trancher = useCallback(async ({ agent, ...decision }: ToolApprovalDecision) => {
    const attendue = await api.approveToolCall(decision);
    if (!attendue) afficherMessage("Cette demande n'attendait plus de réponse.");
    if (agent) accordTranche(agent, decision.call_id);
    else setAccords((l) => l.filter((a) => a.call_id !== decision.call_id));
  }, []);

  const oublier = useCallback(() => {
    setAccords([]);
    oublierEquipe();
  }, []);

  return { accords, lire, trancher, oublier };
}

/** Les demandes du modèle pendant une réponse : un accord, une question. */
export function useDemandes() {
  const { accords, lire: lireAccords, trancher, oublier: oublierAccords } = useAccords();
  const questions = useQuestions();
  const { lire: lireQuestions, oublier: oublierQuestions, finir: finirQuestions } = questions;
  const { question, setQuestion, repondre, reprendre: reprendreQuestions } = questions;

  const lire = useCallback(
    (ev: ChatStreamEvent, conversation: string | null) => {
      lireAccords(ev, conversation);
      lireQuestions(ev, conversation);
    },
    [lireAccords, lireQuestions],
  );

  /** Une conversation rouverte peut avoir une question, ou une équipe au travail. */
  const reprendre = useCallback(
    (conversation: string, actuelle: () => boolean) => {
      reprendreQuestions(conversation, actuelle);
      reprendreEquipe(conversation);
    },
    [reprendreQuestions],
  );

  const oublier = useCallback(() => {
    oublierAccords();
    oublierQuestions();
  }, [oublierAccords, oublierQuestions]);
  const finir = useCallback(() => {
    oublierAccords();
    finirQuestions();
  }, [oublierAccords, finirQuestions]);

  return { accords, question, setQuestion, repondre, reprendre, lire, trancher, oublier, finir };
}
