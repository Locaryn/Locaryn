import { type AttentionItem, AttentionStrip } from "@locaryn/ui-chat";
import type { QuestionModele } from "../../lib/core";

type Props = {
  question: QuestionModele | null;
  onRepondre: (q: QuestionModele, reponse: string) => void;
  onPasser: () => void;
};

/** La question du modèle : l'îlot du bureau, à portée de pouce. */
export function Question({ question, onRepondre, onPasser }: Props) {
  if (!question) return null;
  const item: AttentionItem = {
    id: question.id,
    project_id: null,
    session_id: null,
    urgency: "question",
    title: question.question,
    detail: question.detail,
    choices: question.choix.map((c, i) => ({ id: String(i), label: c.label, hint: c.hint })),
    free_text: question.libre ? "Autre réponse" : null,
    asked_at: "",
    blocking: true,
  };
  return (
    <AttentionStrip
      key={question.id}
      item={item}
      onDismiss={onPasser}
      onAnswer={(_, { choice, text }) => {
        const reponse = text ?? question.choix[Number(choice)]?.label;
        if (reponse) onRepondre(question, reponse);
      }}
    />
  );
}
