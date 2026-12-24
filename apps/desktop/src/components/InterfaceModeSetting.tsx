import { type UiMode, updateProfile, useProfile } from "../lib/profile";
import { ChoixReglage, LigneReglage, type OptionChoix } from "./reglages/Reglage";

const MODES: OptionChoix<UiMode>[] = [
  { value: "simple", label: "Simple" },
  { value: "expert", label: "Experte" },
];

/** Bascule entre l'interface simplifiée et l'interface complète. */
export function InterfaceModeSetting() {
  const { mode } = useProfile();
  return (
    <LigneReglage
      nom="Interface"
      aide={
        mode === "simple"
          ? "L'essentiel seulement. Le reste attend dans « Autres réglages »."
          : "Toute l'application : modèles, extensions, terminal et réglages à portée de main."
      }
    >
      <ChoixReglage
        label="Interface"
        valeur={mode}
        options={MODES}
        onChange={(m) => updateProfile({ mode: m })}
      />
    </LigneReglage>
  );
}
