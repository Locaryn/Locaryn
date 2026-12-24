import { useEffect, useState } from "react";
import { type MlxEtat, core } from "../lib/core";
import { EtatPoint, GroupeReglages, LigneReglage } from "./reglages/Reglage";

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
      .catch((e: unknown) => console.warn("état de MLX illisible", e));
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
    <GroupeReglages titre="MLX" aide="Le moteur d'Apple, optimisé pour votre Mac.">
      {!etat.installe && (
        <LigneReglage nom="Moteur MLX" aide={etape ?? "Pas encore installé."}>
          <button
            type="button"
            className="locaryn-btn-ghost"
            onClick={() => void installer()}
            disabled={occupe !== null}
          >
            {occupe === "installer" ? "Installation…" : "Installer"}
          </button>
        </LigneReglage>
      )}
      {etat.installe &&
        etat.conseilles.slice(0, 4).map((m, i) => (
          <LigneReglage
            key={m.repo}
            nom={<span data-no-translate>{m.nom}</span>}
            aide={`${m.taille_go.toFixed(1)} Go · ${m.usage}${i === 0 ? " · conseillé" : ""}`}
          >
            {actif === m.repo ? (
              <EtatPoint ton="actif">Actif</EtatPoint>
            ) : (
              <button
                type="button"
                className="locaryn-btn-ghost"
                disabled={occupe !== null}
                onClick={() => void utiliser(m.repo)}
              >
                {occupe === m.repo ? "Téléchargement…" : "Utiliser"}
              </button>
            )}
          </LigneReglage>
        ))}
      {etat.installe && etat.conseilles.length === 0 && (
        <p className="lo-vide">Pas assez de mémoire pour un modèle MLX.</p>
      )}
      {erreur && (
        <div className="locaryn-vp-error" role="alert">
          {erreur}
        </div>
      )}
    </GroupeReglages>
  );
}
