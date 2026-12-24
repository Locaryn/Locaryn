import { Icon, type ThemeMode } from "@locaryn/ui-core";
import { ChoixReglage, LigneReglage, type OptionChoix } from "../components/reglages/Reglage";
import { ACCENT_PRESETS, type UseThemeReturn } from "../hooks/useTheme";

/** Les trois réglages de thème, dans l'ordre où ils se lisent. */
const THEME_MODES: OptionChoix<ThemeMode>[] = [
  { value: "dark", label: "Sombre" },
  { value: "light", label: "Clair" },
  { value: "system", label: "Système" },
];

/** Thème et couleur d'accentuation. */
export function AppearancePane({ theme }: { theme: UseThemeReturn }) {
  const { settings, updateAccent, updateMode, resetTheme } = theme;
  return (
    <>
      <LigneReglage nom="Thème">
        <ChoixReglage
          label="Thème"
          valeur={settings.mode}
          options={THEME_MODES}
          onChange={updateMode}
        />
      </LigneReglage>
      <LigneReglage nom="Couleur d'accentuation" aide="La seule teinte de l'interface.">
        <div className="lo-teintes">
          {ACCENT_PRESETS.map((p) => (
            <button
              key={p.hex}
              type="button"
              className="lo-teinte"
              style={{ background: p.hex }}
              title={p.name}
              aria-label={`Accent ${p.name}`}
              aria-pressed={settings.accentHex === p.hex}
              onClick={() => updateAccent(p.hex)}
            >
              {settings.accentHex === p.hex && <Icon name="check" size={14} />}
            </button>
          ))}
          <input
            type="color"
            value={settings.accentHex}
            onChange={(e) => updateAccent(e.target.value)}
            className="lo-teinte lo-teinte-libre"
            title="Couleur personnalisée"
            aria-label="Couleur personnalisée"
          />
        </div>
      </LigneReglage>
      <LigneReglage nom="Apparence d'origine" aide="Thème sombre et vert Locaryn.">
        <button type="button" className="locaryn-btn-ghost" onClick={resetTheme}>
          Rétablir
        </button>
      </LigneReglage>
    </>
  );
}
