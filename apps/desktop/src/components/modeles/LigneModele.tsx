import type { ReactNode } from "react";
import { type ActionMenu, MenuActions } from "../reglages/MenuActions";
import { EtatPoint, LigneReglage } from "../reglages/Reglage";

type Props = {
  nom: string;
  /** L'identifiant complet, au survol du nom. */
  titre?: string;
  /** Ce qui distingue ce modèle : son moteur, sa précision, sa vitesse. */
  faits: ReactNode;
  note?: string;
  etat: "memoire" | "pret" | "actif" | "inutilisable";
  taille?: string | null;
  action?: { label: string; disabled?: boolean; onClick: () => void };
  menu: ActionMenu[];
};

const ETATS = {
  memoire: { ton: "actif", label: "En mémoire" },
  actif: { ton: "actif", label: "Actif" },
  pret: { ton: "repos", label: "Prêt" },
  inutilisable: { ton: "alerte", label: "Non exécutable" },
} as const;

/** Un modèle du disque : une ligne, son état, une action ; le reste au menu,
 *  ouvert aussi d'un clic droit. */
export function LigneModele({ nom, titre, faits, note, etat, taille, action, menu }: Props) {
  return (
    <LigneReglage
      nom={
        <span title={titre} data-no-translate>
          {nom}
        </span>
      }
      aide={
        <>
          <span className="lo-faits">{faits}</span>
          {note && <span className="lo-discret">{note}</span>}
        </>
      }
      onMenu={(ligne) => ligne.querySelector<HTMLButtonElement>("[data-menu-trigger]")?.click()}
    >
      <EtatPoint ton={ETATS[etat].ton}>
        <span>{ETATS[etat].label}</span>
        {taille && <span>{taille}</span>}
      </EtatPoint>
      {action && (
        <button
          type="button"
          className="locaryn-btn-ghost"
          disabled={action.disabled}
          onClick={action.onClick}
        >
          {action.label}
        </button>
      )}
      <MenuActions label={`Autres actions pour ${nom}`} actions={menu} />
    </LigneReglage>
  );
}
