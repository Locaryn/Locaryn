import type { AttentionChoice, AttentionItem } from "@locaryn/ui-chat";
import type { ChatStreamEvent, QuestionModele } from "./core";
import { OUTIL_QUESTION } from "./fil";

/** Les outils qui attendent la personne : une question, un mot de passe. */
const OUTILS_QUI_DEMANDENT: readonly string[] = [OUTIL_QUESTION, "ask_secret"];

export function demandeQuelqueChose(ev: ChatStreamEvent): boolean {
  return ev.type === "tool_call" && OUTILS_QUI_DEMANDENT.includes(ev.tool);
}

/** Ce que rend l'outil quand personne n'a pu lire la question. */
export function resteeSansReponse(sortie: string): boolean {
  return sortie.startsWith("Pas de réponse");
}

function lireChoix(brut: unknown): AttentionChoice[] {
  if (typeof brut === "string") {
    const label = brut.trim();
    return label ? [{ id: label, label, hint: null }] : [];
  }
  if (typeof brut !== "object" || brut === null) return [];
  const { label: nom, hint } = brut as { label?: unknown; hint?: unknown };
  if (typeof nom !== "string" || !nom.trim()) return [];
  const label = nom.trim();
  return [{ id: label, label, hint: typeof hint === "string" ? hint : null }];
}

/** La question que le service garde pour cette conversation, s'il y en a une. */
export function questionGardee(
  liste: AttentionItem[],
  conversation: string,
  reglees: ReadonlySet<string>,
): QuestionModele | null {
  const item = liste.find((q) => q.session_id === conversation && !reglees.has(q.id));
  return item ? { ...item, attendue: true } : null;
}

/** La question portée par un appel d'outil, ou `null` si ce n'en est pas une. */
export function lireQuestion(ev: ChatStreamEvent): QuestionModele | null {
  if (ev.type !== "tool_call" || ev.tool !== OUTIL_QUESTION) return null;
  const args = (ev.args ?? {}) as Record<string, unknown>;
  if (typeof args.question !== "string" || !args.question.trim()) return null;
  const choices = Array.isArray(args.options) ? args.options.flatMap(lireChoix) : [];
  return {
    id: ev.call_id,
    project_id: null,
    session_id: null,
    urgency: "question",
    title: args.question.trim(),
    detail: typeof args.detail === "string" && args.detail.trim() ? args.detail.trim() : null,
    choices,
    // Sans choix, seul le champ libre permet de répondre.
    free_text: args.allow_free_text !== false || choices.length === 0 ? "Autre réponse" : null,
    asked_at: "",
    blocking: true,
    attendue: false,
  };
}

/** Ce qui part au modèle : la question avec, il a pu en poser d'autres depuis. */
export function texteDeReponse(q: QuestionModele, reponse: string): string {
  return `Réponse à « ${q.title} » : ${reponse}`;
}
