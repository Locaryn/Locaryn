import type { ChatStreamEvent, QuestionModele } from "./core";
import { OUTIL_QUESTION } from "./fil";

function lireChoix(brut: unknown): QuestionModele["choix"][number][] {
  if (typeof brut === "string") return brut.trim() ? [{ label: brut.trim(), hint: null }] : [];
  if (typeof brut !== "object" || brut === null) return [];
  const { label, hint } = brut as { label?: unknown; hint?: unknown };
  if (typeof label !== "string" || !label.trim()) return [];
  return [{ label: label.trim(), hint: typeof hint === "string" ? hint : null }];
}

/** La question portée par un appel d'outil, ou `null` si ce n'en est pas une. */
export function lireQuestion(ev: ChatStreamEvent): QuestionModele | null {
  if (ev.type !== "tool_call" || ev.tool !== OUTIL_QUESTION) return null;
  const args = (ev.args ?? {}) as Record<string, unknown>;
  if (typeof args.question !== "string" || !args.question.trim()) return null;
  const choix = Array.isArray(args.options) ? args.options.flatMap(lireChoix) : [];
  return {
    id: ev.call_id,
    question: args.question.trim(),
    detail: typeof args.detail === "string" && args.detail.trim() ? args.detail.trim() : null,
    choix,
    // Sans choix, seul le champ libre permet de répondre.
    libre: args.allow_free_text !== false || choix.length === 0,
  };
}

/** Ce qui part au modèle : la question avec, il a pu en poser d'autres depuis. */
export function texteDeReponse(q: QuestionModele, reponse: string): string {
  return `Réponse à « ${q.question} » : ${reponse}`;
}
