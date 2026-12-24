import { Icon } from "./icons";

/** La recherche d'une longue liste, dans un volet. */
export function ChampRecherche({
  valeur,
  libelle,
  onChange,
}: { valeur: string; libelle: string; onChange: (valeur: string) => void }) {
  return (
    <div className="lo-recherche">
      <Icon name="search" size={16} />
      <input
        type="search"
        value={valeur}
        placeholder={libelle}
        aria-label={libelle}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== "Escape" || !valeur) return;
          e.stopPropagation();
          onChange("");
        }}
      />
    </div>
  );
}
