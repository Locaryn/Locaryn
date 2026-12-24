import { LigneReglage } from "../components/reglages/Reglage";
import { DO_NOT_TRANSLATE, LANGUAGES, type Langue, useI18n } from "../lib/i18n";

function estLangue(valeur: string): valeur is Langue {
  return LANGUAGES.some((l) => l.id === valeur);
}

/** Langue de l'interface : une préférence de la personne, à côté du thème. */
export function LanguagePane() {
  const { langue, setLang } = useI18n();
  return (
    <LigneReglage
      nom="Langue"
      pour="reglage-langue"
      plus={
        <>
          Les noms de modèles, de marques et les termes techniques restent inchangés :{" "}
          <span data-no-translate>{DO_NOT_TRANSLATE.join(", ")}</span>.
        </>
      }
    >
      <select
        id="reglage-langue"
        className="locaryn-select"
        value={langue}
        data-no-translate
        onChange={(e) => {
          if (estLangue(e.target.value)) setLang(e.target.value);
        }}
      >
        {LANGUAGES.map((l) => (
          <option key={l.id} value={l.id}>
            {l.label}
          </option>
        ))}
      </select>
    </LigneReglage>
  );
}
