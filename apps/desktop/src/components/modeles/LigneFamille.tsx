import type { ReactNode } from "react";
import { EtatPoint, LigneReglage } from "../reglages/Reglage";

export type TonCompat = "actif" | "repos" | "alerte" | "erreur";

type Props = {
  nom: string;
  description: string;
  /** Marque, tailles, capacités : des mots, jamais des pastilles. */
  faits: ReactNode;
  /** Ce que ce PC en fera. */
  compat: { ton: TonCompat; short: string; label: string };
  onOuvrir: () => void;
};

/** Une famille du catalogue : sa ligne ouvre la fiche où l'on choisit la taille. */
export function LigneFamille({ nom, description, faits, compat, onOuvrir }: Props) {
  return (
    <LigneReglage
      nom={
        <button type="button" className="lo-nom-lien" data-no-translate onClick={onOuvrir}>
          {nom}
        </button>
      }
      aide={
        <>
          <span className="lo-une-ligne">{description}</span>
          <span className="lo-faits lo-discret">{faits}</span>
        </>
      }
    >
      <span title={compat.label}>
        <EtatPoint ton={compat.ton}>{compat.short}</EtatPoint>
      </span>
      <button type="button" className="locaryn-btn-ghost" onClick={onOuvrir}>
        Choisir
      </button>
    </LigneReglage>
  );
}
