import { AttentionStrip } from "@locaryn/ui-chat";
import type { QuestionModele } from "../../lib/core";

type Props = {
  question: QuestionModele | null;
  onRepondre: (
    q: QuestionModele,
    reponse: { choice?: string | null; text?: string | null },
  ) => void;
  onPasser: (q: QuestionModele) => void;
};

/** La question du modèle : l'îlot du bureau, à portée de pouce. */
export function Question({ question, onRepondre, onPasser }: Props) {
  if (!question) return null;
  return (
    <AttentionStrip
      key={question.id}
      item={question}
      onDismiss={() => onPasser(question)}
      onAnswer={(_, reponse) => onRepondre(question, reponse)}
    />
  );
}
