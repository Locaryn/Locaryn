import { type InputHTMLAttributes, useId } from "react";

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, "id" | "value" | "onChange"> & {
  nom: string;
  aide?: string;
  value: string;
  onChange: (valeur: string) => void;
  /** Plus d'une ligne : une zone de texte de cette hauteur. */
  lignes?: number;
};

/** Un champ de formulaire : son nom au-dessus, sa précision dessous. */
export function Champ({ nom, aide, value, onChange, lignes, ...champ }: Props) {
  const id = useId();
  const commun = {
    id,
    value,
    className: "locaryn-input",
    "aria-describedby": aide ? `${id}-aide` : undefined,
  };
  return (
    <div className="lm-champ">
      <label htmlFor={id}>{nom}</label>
      {lignes ? (
        <textarea
          {...commun}
          rows={lignes}
          placeholder={champ.placeholder}
          disabled={champ.disabled}
          onChange={(e) => onChange(e.target.value)}
        />
      ) : (
        <input {...champ} {...commun} onChange={(e) => onChange(e.target.value)} />
      )}
      {aide && <p id={`${id}-aide`}>{aide}</p>}
    </div>
  );
}
