import type { ReasoningLevel } from "../../lib/core";
import { type ChoixDeLigne, MenuDeLigne } from "./MenuDeLigne";

const LEVELS: ChoixDeLigne<ReasoningLevel>[] = [
  { id: "auto", label: "Auto", hint: "Laisse le modèle décider" },
  { id: "off", label: "Aucun", hint: "Réponse directe, le plus rapide" },
  { id: "low", label: "Bas", hint: "Réflexion courte" },
  { id: "medium", label: "Moyen", hint: "Équilibre vitesse / qualité" },
  { id: "high", label: "Élevé", hint: "Réfléchit longuement" },
  { id: "extreme", label: "Extrême", hint: "Réflexion illimitée, très lent" },
];

type Props = {
  value: ReasoningLevel;
  onChange: (v: ReasoningLevel) => void;
  disabled?: boolean;
};

/** Combien le modèle réfléchit avant de répondre. */
export function ReasoningPicker({ value, onChange, disabled }: Props) {
  return (
    <MenuDeLigne
      icone="memory"
      titre="Réflexion"
      valeur={value}
      choix={LEVELS}
      onChange={onChange}
      disabled={disabled}
    />
  );
}
