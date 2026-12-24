import type { InstalledExtension } from "../lib/core";
import { ModalShell } from "./ModalShell";
import { LigneLien } from "./reglages/Reglage";

type Props = {
  noyaux: InstalledExtension[];
  /** `null` : le noyau de l'application. */
  onChoisir: (noyau: string | null) => void;
  onFermer: () => void;
};

/** Quel noyau pilotera la conversation qui s'ouvre. Celui de l'application
 *  reste le premier choix ; un autre tient sa mémoire, ses skills et son
 *  fournisseur. */
export function ChoixNoyau({ noyaux, onChoisir, onFermer }: Props) {
  return (
    <ModalShell label="Noyau de la conversation" onClose={onFermer} style={{ width: 480 }}>
      <h3 className="lo-groupe-titre">Noyau de la conversation</h3>
      <p className="lo-regle-aide">
        Il décide de la mémoire, des skills et du fournisseur de cette conversation seulement.
      </p>
      <LigneLien
        nom="Noyau Locaryn"
        aide="Celui de l'application : vos modèles, vos règles, vos outils."
        onClick={() => onChoisir(null)}
      />
      {noyaux.map((n) => (
        <LigneLien
          key={n.id}
          nom={n.display_name || n.name}
          aide={n.description ?? "Noyau alternatif installé."}
          onClick={() => onChoisir(n.id)}
        />
      ))}
      <div className="lo-fin">
        <button type="button" className="locaryn-btn-ghost" onClick={onFermer}>
          Annuler
        </button>
      </div>
    </ModalShell>
  );
}
