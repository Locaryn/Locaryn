// Jusqu'où l'application accepte de remplir la mémoire avant de charger un
// modèle.
//
// Le réglage existe parce que la bonne réponse dépend de la machine et de ce
// qu'on en fait : quelqu'un qui code avec vingt onglets ouverts n'a pas la
// même tolérance que quelqu'un dont le poste ne sert qu'à ça. Le défaut est
// « intermédiaire » — refuser d'emblée ce qui tiendrait serait aussi pénible
// que de laisser la machine s'effondrer.

import { useEffect, useState } from "react";
import { CAUTION_LABELS, type CautionLevel, type CautionReserves, core } from "../lib/core";
import { echecJournalise } from "../lib/messages";
import { ChoixReglage, LigneReglage } from "./reglages/Reglage";

/** « 1 Go », « 0,5 Go » : une décimale au plus. */
function go(n: number): string {
  return `${n.toLocaleString("fr-FR", { maximumFractionDigits: 1 })} Go`;
}

const NIVEAUX = (["prudent", "equilibre", "risque"] as const).map((value) => ({
  value,
  label: CAUTION_LABELS[value].label,
  titre: CAUTION_LABELS[value].hint,
}));

/** Ce que le niveau garde de libre, mesuré sur cette machine. */
function reserveDe(level: CautionLevel, reserves: CautionReserves | null): string {
  const r = reserves?.levels.find((l) => l.level === level);
  if (!r || !reserves) return CAUTION_LABELS[level].hint;
  return reserves.total_vram_gb > 0 && !reserves.unified_memory
    ? `Garde libres ${go(r.vram_gb)} de mémoire vidéo et ${go(r.ram_gb)} de mémoire vive.`
    : `Garde libres ${go(r.ram_gb)} de mémoire.`;
}

export function CautionSettings() {
  const [level, setLevel] = useState<CautionLevel | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reserves, setReserves] = useState<CautionReserves | null>(null);

  useEffect(() => {
    core
      .cautionReserves()
      .then(setReserves)
      .catch(echecJournalise("CautionSettings : cautionReserves"));
    void (async () => {
      try {
        setLevel(await core.cautionLevel());
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      }
    })();
  }, []);

  async function choose(next: CautionLevel) {
    const previous = level;
    setLevel(next); // optimiste : le réglage est local et instantané
    setSaving(true);
    setError(null);
    try {
      await core.setCautionLevel(next);
    } catch (e) {
      setLevel(previous); // un réglage qui n'a pas été enregistré ne doit pas
      setError(e instanceof Error ? e.message : String(e)); // paraître appliqué
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <LigneReglage
        nom="Prudence au chargement"
        aide={level ? reserveDe(level, reserves) : "…"}
        plus="Au moment du chargement, Locaryn regarde la mémoire vidéo libre à cet instant, pas celle de la carte entière. Le modèle doit y tenir en laissant cette réserve ; sinon il n'est pas chargé, et une fenêtre explique pourquoi. Le contexte s'ajuste ensuite à la mémoire qui reste."
      >
        <ChoixReglage
          label="Prudence au chargement"
          valeur={level}
          options={NIVEAUX}
          disabled={saving || level === null}
          onChange={(n) => void choose(n)}
        />
      </LigneReglage>
      {level === "risque" && (
        <p className="lo-alerte">
          Si une autre application réclame de la mémoire vidéo pendant que le modèle tourne, Windows
          en déplace une partie en mémoire système : les réponses ralentissent fortement.
        </p>
      )}
      {error && <div className="locaryn-vp-error">{error}</div>}
    </>
  );
}
