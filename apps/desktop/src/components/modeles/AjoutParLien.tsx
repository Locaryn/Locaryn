import { useState } from "react";
import { ModalShell } from "../ModalShell";

/** Télécharger un modèle dont on a le nom ou l'adresse. */
export function AjoutParLien({
  onTelecharger,
  onFermer,
}: { onTelecharger: (source: string) => void; onFermer: () => void }) {
  const [source, setSource] = useState("");
  const propre = source.trim();
  return (
    <ModalShell label="Ajouter un modèle par son lien" onClose={onFermer} style={{ width: 520 }}>
      <h3 className="lo-groupe-titre">Ajouter un modèle par son lien</h3>
      <form
        className="lo-formulaire"
        onSubmit={(e) => {
          e.preventDefault();
          if (!propre) return;
          onFermer();
          onTelecharger(propre);
        }}
      >
        <label className="lo-large">
          Nom, dépôt HuggingFace ou lien .gguf
          <input
            className="locaryn-input"
            placeholder="qwen3:8b, hf.co/organisation/modele, https://…"
            value={source}
            onChange={(e) => setSource(e.target.value)}
            autoFocus
          />
        </label>
        <div className="lo-large lo-fin">
          <button type="button" className="locaryn-btn-ghost" onClick={onFermer}>
            Annuler
          </button>
          <button type="submit" className="locaryn-btn-primary" disabled={!propre}>
            Télécharger
          </button>
        </div>
      </form>
    </ModalShell>
  );
}
