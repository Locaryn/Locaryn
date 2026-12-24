import { useEffect, useState } from "react";
import { type CloudModel, core } from "../../lib/core";
import { decrireExecution } from "../../lib/etiquettesMateriel";

/** Relecture pendant une réponse : le moteur peut changer de variante en route. */
const RELECTURE_MS = 15_000;

/**
 * Où tourne vraiment le modèle de la conversation, d'après son moteur.
 *
 * Seuls les moteurs de la machine qui publient l'appareil de leurs modèles
 * (`device`, `runtime` dans `/v1/models`) font apparaître la pastille : un
 * service distant ou un moteur muet n'affiche rien plutôt que de deviner.
 * Quand le moteur rapporte un autre appareil que celui annoncé (un repli sur
 * le CPU), la pastille le dit.
 */
export function ExecutionReelle({
  fournisseur,
  modele,
  enCours,
}: {
  fournisseur: string | null;
  modele: string;
  enCours: boolean;
}) {
  const [fiche, setFiche] = useState<CloudModel | null>(null);

  useEffect(() => {
    setFiche(null);
    if (!fournisseur || !modele) return;
    let vivant = true;
    const lire = () => {
      core
        .cloudProviderModels(fournisseur, true)
        .then((liste) => {
          if (vivant) setFiche(liste.find((m) => m.id === modele) ?? null);
        })
        .catch((e: unknown) => {
          console.warn(`[Modèle] état d'exécution de ${modele} illisible :`, e);
        });
    };
    lire();
    // Pendant une réponse, puis une dernière fois quand elle s'arrête (l'effet
    // se relance sur `enCours`) : c'est là que le moteur a servi la variante.
    const minuterie = enCours ? setInterval(lire, RELECTURE_MS) : undefined;
    return () => {
      vivant = false;
      if (minuterie !== undefined) clearInterval(minuterie);
    };
  }, [fournisseur, modele, enCours]);

  if (!fiche?.device && !fiche?.runtime) return null;
  if (!fiche.runtime) {
    const prevu = (fiche.device ?? "").toUpperCase();
    return (
      <span
        className="locaryn-execution"
        title={`Variante ${prevu} choisie ; le moteur ne l'a pas encore servie. Envoyez un message pour la charger.`}
      >
        {prevu} prévu{fiche.engine ? ` · ${fiche.engine}` : ""}
      </span>
    );
  }
  const { label, title } = decrireExecution(fiche.runtime);
  const annonce = fiche.device?.toLowerCase();
  const repli = !!annonce && annonce !== fiche.runtime.device.toLowerCase();
  return (
    <span
      className={`locaryn-execution${repli ? " locaryn-execution-repli" : ""}`}
      title={repli ? `${title} Annoncé ${annonce.toUpperCase()} : le moteur s'est replié.` : title}
      role="status"
    >
      <span className="locaryn-execution-point" aria-hidden="true" />
      {label}
      {repli ? ` (pas ${annonce.toUpperCase()})` : ""}
    </span>
  );
}
