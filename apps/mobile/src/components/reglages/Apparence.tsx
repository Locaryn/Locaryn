import { ChoixReglage, Icon, LigneReglage, type OptionChoix } from "@locaryn/ui-core";
import { useState } from "react";
import {
  ACCENT_PRESETS,
  type ReglageTheme,
  type ThemeMode,
  appliquerTheme,
  lireTheme,
} from "../../lib/theme";

const MODES: OptionChoix<ThemeMode>[] = [
  { value: "dark", label: "Sombre", icon: "moon" },
  { value: "light", label: "Clair", icon: "sun" },
  { value: "system", label: "Système", icon: "monitor" },
];

/** Le thème et la teinte, gardés sur ce téléphone. */
export function Apparence() {
  const [theme, setTheme] = useState<ReglageTheme>(lireTheme);
  const poser = (reglage: ReglageTheme) => {
    setTheme(reglage);
    appliquerTheme(reglage, true);
  };
  const defaut = ACCENT_PRESETS[0].hex;
  const teinte = theme.hex.toLowerCase();

  return (
    <>
      <LigneReglage nom="Thème">
        <ChoixReglage
          label="Thème"
          valeur={theme.mode}
          options={MODES}
          onChange={(mode) => poser({ ...theme, mode })}
        />
      </LigneReglage>
      <LigneReglage nom="Teinte" aide="Elle s'assombrit d'elle-même en thème clair." large>
        <div className="lo-teintes">
          {ACCENT_PRESETS.map((p) => (
            <button
              key={p.hex}
              type="button"
              className="lo-teinte"
              style={{ background: p.hex }}
              aria-label={p.name}
              aria-pressed={teinte === p.hex.toLowerCase()}
              onClick={() => poser({ ...theme, hex: p.hex })}
            >
              {teinte === p.hex.toLowerCase() && <Icon name="check" size={16} />}
            </button>
          ))}
          <input
            type="color"
            className="lo-teinte lo-teinte-libre"
            aria-label="Autre teinte"
            value={theme.hex}
            onChange={(e) => poser({ ...theme, hex: e.target.value })}
          />
        </div>
      </LigneReglage>
      <LigneReglage nom="Langue" aide="L'application du téléphone est en français." />
      <button
        type="button"
        className="lm-lien"
        disabled={theme.mode === "dark" && teinte === defaut.toLowerCase()}
        onClick={() => poser({ mode: "dark", hex: defaut })}
      >
        Revenir à l'apparence d'origine
      </button>
    </>
  );
}
