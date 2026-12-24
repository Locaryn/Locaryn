import { listen } from "@tauri-apps/api/event";
import { useEffect, useState } from "react";
import { type EtatDecisions, core, isTauri } from "../lib/core";
import { echecJournalise } from "../lib/messages";
import { EtatPoint, LigneReglage } from "./reglages/Reglage";

type Progres = { etape: string; detail: string; fini: boolean; erreur: string | null };

/**
 * Le modèle de décision local que partagent les morphs de contrôle (bureau,
 * navigateur) : « quel bouton cliquer », « l'objectif est-il atteint », en
 * une centaine de millisecondes, sans occuper le modèle de conversation.
 * L'application l'installe d'elle-même quand un de ces morphs arrive ; ici on
 * voit où il en est, et on peut l'installer ou le réparer.
 */
export function DecisionSettings() {
  const [etat, setEtat] = useState<EtatDecisions | null>(null);
  const [progres, setProgres] = useState<Progres | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);

  useEffect(() => {
    core
      .decisionsEtat()
      .then(setEtat)
      // Sans état lisible, la ligne propose simplement l'installation.
      .catch(echecJournalise("DecisionSettings : decisionsEtat"));
    if (!isTauri) return;
    const un = listen<Progres>("locaryn://laya-progres", (ev) => {
      setProgres(ev.payload.fini ? null : ev.payload);
      if (ev.payload.fini) {
        setErreur(ev.payload.erreur);
        core
          .decisionsEtat()
          .then(setEtat)
          .catch(echecJournalise("DecisionSettings : decisionsEtat"));
      }
    }).catch(echecJournalise("DecisionSettings : écoute de l'installation"));
    return () => {
      void un.then((f) => f?.());
    };
  }, []);

  async function installer() {
    setErreur(null);
    setProgres({ etape: "debut", detail: "Préparation…", fini: false, erreur: null });
    try {
      setEtat(await core.decisionsInstaller());
    } catch (e) {
      setErreur(e instanceof Error ? e.message : String(e));
    } finally {
      setProgres(null);
    }
  }

  const enCours = progres !== null || etat?.en_cours === true;
  const etatLisible = enCours
    ? (progres?.detail ?? "Installation en cours…")
    : etat?.installe
      ? `Installé, sur ${etat.appareil === "cuda" ? "la carte NVIDIA" : "le processeur"}`
      : "Non installé";
  return (
    <>
      <LigneReglage
        nom="Décisions rapides"
        aide="Un petit modèle local choisit où cliquer quand l'agent pilote le bureau ou le navigateur."
        plus="Il répond en une fraction de seconde, sans occuper le modèle de conversation. Il s'installe tout seul quand une extension en a besoin : environ 1,3 Go, sur le disque de vos modèles."
      >
        <EtatPoint ton={etat?.installe && !enCours ? "actif" : "repos"}>{etatLisible}</EtatPoint>
        <button
          type="button"
          className="locaryn-btn-ghost"
          disabled={enCours}
          onClick={() => void installer()}
        >
          {etat?.installe ? "Réinstaller" : "Installer"}
        </button>
      </LigneReglage>
      {erreur && <div className="locaryn-vp-error">{erreur}</div>}
    </>
  );
}
