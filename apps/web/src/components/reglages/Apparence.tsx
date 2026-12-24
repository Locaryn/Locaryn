import {
  ChoixReglage,
  GroupeReglages,
  Icon,
  LigneReglage,
  type OptionChoix,
  type ThemeMode,
} from "@locaryn/ui-core";
import { useState } from "react";
import { ACCENT_PRESETS, type ReglageTheme, appliquerTheme, lireTheme } from "../../lib/theme";

const MODES: OptionChoix<ThemeMode>[] = [
  { value: "system", label: "Système", icon: "monitor" },
  { value: "light", label: "Clair", icon: "sun" },
  { value: "dark", label: "Sombre", icon: "moon" },
];

/** Le thème et l'accent, gardés dans ce navigateur. */
export function Apparence() {
  const [theme, setTheme] = useState(lireTheme);
  const changer = (suite: Partial<ReglageTheme>) => {
    const suivant = { ...theme, ...suite };
    setTheme(suivant);
    appliquerTheme(suivant, true);
  };
  return (
    <GroupeReglages>
      <LigneReglage nom="Thème" aide="« Système » suit le réglage de cet appareil.">
        <ChoixReglage
          label="Thème"
          valeur={theme.mode}
          options={MODES}
          onChange={(mode) => changer({ mode })}
        />
      </LigneReglage>
      <LigneReglage nom="Couleur d'accentuation" aide="Réservée à l'action principale.">
        <div className="lo-teintes">
          {ACCENT_PRESETS.map(({ hex, name }) => {
            const choisie = theme.hex.toLowerCase() === hex.toLowerCase();
            return (
              <button
                key={hex}
                type="button"
                className="lo-teinte"
                style={{ background: hex }}
                title={name}
                aria-label={`Accent ${name}`}
                aria-pressed={choisie}
                onClick={() => changer({ hex })}
              >
                {choisie && <Icon name="check" size={14} />}
              </button>
            );
          })}
        </div>
      </LigneReglage>
    </GroupeReglages>
  );
}
