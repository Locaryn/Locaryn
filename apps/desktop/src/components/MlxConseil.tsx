import { Icon } from "@locaryn/ui-core";
import { useEffect, useState } from "react";
import { type MlxEtat, core } from "../lib/core";

/** Sur un Mac à puce Apple : MLX en un clic, puis les modèles qui tiennent.
 *  Ailleurs, rien. */
export function MlxConseil() {
  const [etat, setEtat] = useState<MlxEtat | null>(null);
  const [etape, setEtape] = useState<string | null>(null);
  const [occupe, setOccupe] = useState<string | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [actif, setActif] = useState<string | null>(null);

  useEffect(() => {
    core
      .mlxEtat()
      .then(setEtat)
      .catch(() => setEtat(null));
  }, []);

  if (!etat?.disponible) return null;

  const installer = async () => {
    setOccupe("installer");
    setErreur(null);
    try {
      await core.mlxInstaller(setEtape);
      setEtat(await core.mlxEtat());
    } catch (e) {
      setErreur(String(e).replace(/^Error:\s*/, ""));
    } finally {
      setOccupe(null);
      setEtape(null);
    }
  };

  const utiliser = async (repo: string) => {
    setOccupe(repo);
    setErreur(null);
    try {
      await core.startInferenceEngine(etat.moteur, repo);
      setActif(repo);
    } catch (e) {
      setErreur(String(e).replace(/^Error:\s*/, ""));
    } finally {
      setOccupe(null);
    }
  };

  return (
    <div className="mlx-conseil">
      <div className="mlx-conseil-tete">
        <Icon name="lightning" size={16} />
        <strong>MLX</strong>
        <span className="mlx-conseil-aide">Optimisé pour votre Mac</span>
        {!etat.installe && (
          <button
            type="button"
            className="locaryn-btn locaryn-btn-primary"
            onClick={() => void installer()}
            disabled={occupe !== null}
          >
            {occupe === "installer" ? (etape ?? "Installation…") : "Installer"}
          </button>
        )}
      </div>
      {etat.installe && (
        <div className="mlx-conseil-liste">
          {etat.conseilles.slice(0, 4).map((m, i) => (
            <button
              type="button"
              key={m.repo}
              className={`mlx-modele${actif === m.repo ? " mlx-modele-actif" : ""}`}
              onClick={() => void utiliser(m.repo)}
              disabled={occupe !== null}
              title={m.repo}
            >
              <span className="mlx-modele-nom">
                {m.nom}
                {i === 0 && <span className="mlx-modele-reco">Conseillé</span>}
              </span>
              <span className="mlx-modele-info">
                {occupe === m.repo
                  ? "Téléchargement…"
                  : actif === m.repo
                    ? "Actif"
                    : `${m.taille_go.toFixed(1)} Go · ${m.usage}`}
              </span>
            </button>
          ))}
          {etat.conseilles.length === 0 && (
            <span className="mlx-conseil-aide">Pas assez de mémoire pour un modèle MLX.</span>
          )}
        </div>
      )}
      {erreur && <div className="mlx-conseil-erreur">{erreur}</div>}
    </div>
  );
}
