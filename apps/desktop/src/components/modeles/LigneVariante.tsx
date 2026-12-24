import type { ReactNode } from "react";
import { type ActionMenu, MenuActions } from "../reglages/MenuActions";
import { EtatPoint, LigneReglage } from "../reglages/Reglage";
import type { TonCompat } from "./LigneFamille";

type Props = {
  taille: string;
  /** Poids sur le disque, en gigaoctets. */
  stockageGo: number;
  compat: { ton: TonCompat; short: string; label: string };
  /** Débit estimé, quand il existe. */
  vitesse?: string | null;
  installe: boolean;
  /** Pourcentage du téléchargement en cours. */
  progression?: number;
  precisions: string[];
  precision: string;
  onPrecision: (precision: string) => void;
  action: { label: string; titre?: string; disabled?: boolean; onClick: () => void };
  menu: ActionMenu[];
  /** Ce qui se dessine par-dessus la ligne pendant sa suppression. */
  depart?: ReactNode;
};

/** Une taille d'un modèle : ce qu'elle pèse, sa précision, une action. */
export function LigneVariante(props: Props) {
  const { taille, stockageGo, compat, vitesse, installe, progression, action, depart } = props;
  return (
    <div className={`lo-variante${depart ? " locaryn-shatter" : ""}`}>
      {depart}
      <LigneReglage
        nom={taille}
        aide={
          <span className="lo-faits" title={compat.label}>
            <span>{`${stockageGo} Go`}</span>
            <EtatPoint ton={compat.ton}>{compat.short}</EtatPoint>
            {vitesse && <span title="Estimation pour ce PC">{vitesse}</span>}
            {installe && <span>Installé</span>}
          </span>
        }
      >
        {props.precisions.length > 1 ? (
          <select
            className="locaryn-select"
            aria-label={`Précision de ${taille}`}
            title="Plus le chiffre est haut, plus il est fidèle et lourd"
            value={props.precision}
            onChange={(e) => props.onPrecision(e.target.value)}
          >
            {props.precisions.map((q) => (
              <option key={q} value={q}>
                {q}
              </option>
            ))}
          </select>
        ) : (
          <span className="lo-valeur">{props.precision}</span>
        )}
        <button
          type="button"
          className="locaryn-btn-ghost"
          disabled={action.disabled}
          title={action.titre}
          onClick={action.onClick}
        >
          {action.label}
        </button>
        <MenuActions label={`Autres actions pour ${taille}`} actions={props.menu} />
      </LigneReglage>
      {progression !== undefined && (
        <div className="lo-jauge" aria-hidden="true">
          <i style={{ width: `${progression}%` }} />
        </div>
      )}
    </div>
  );
}
