import { useState } from "react";

type Props = {
  id?: string;
  /** Ce que lit un lecteur d'écran, quand aucun `label` ne désigne le champ. */
  libelle?: string;
  valeur: number;
  min: number;
  max: number;
  pas?: number;
  className?: string;
  onChange: (valeur: number) => void;
};

/**
 * Un nombre borné, qui se laisse taper.
 *
 * Ramener chaque frappe entre les bornes rendait « 512 » impossible à écrire
 * quand le minimum est 32 : le « 5 » devenait « 32 ». La saisie reste donc
 * telle quelle ; seule une valeur permise s'applique, et les bornes jouent en
 * quittant le champ.
 */
export function ChampNombre({ id, libelle, valeur, min, max, pas, className, onChange }: Props) {
  const [saisie, setSaisie] = useState<string | null>(null);

  function taper(texte: string) {
    setSaisie(texte);
    const n = Number(texte);
    if (texte.trim() !== "" && n >= min && n <= max) onChange(n);
  }

  function quitter() {
    const n = Number(saisie);
    if (saisie?.trim() && Number.isFinite(n)) {
      const borne = Math.min(max, Math.max(min, n));
      if (borne !== valeur) onChange(borne);
    }
    setSaisie(null);
  }

  return (
    <input
      id={id}
      type="number"
      className={`locaryn-input${className ? ` ${className}` : ""}`}
      aria-label={libelle}
      min={min}
      max={max}
      step={pas}
      value={saisie ?? valeur}
      onChange={(e) => taper(e.target.value)}
      onBlur={quitter}
    />
  );
}
