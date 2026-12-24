import { useEffect, useState } from "react";
import { type ReglagesGit, core } from "../lib/core";
import { GroupeReglages, LigneBascule } from "./reglages/Reglage";

/**
 * Le suivi Git du travail de l'agent : un dépôt créé dans un projet qui n'en a
 * pas, et Locaryn nommé co-auteur des commits qu'il fait.
 *
 * Le cœur garde la signature à deux endroits (réglages Git et profil) et ne
 * signe que si les deux l'acceptent. Un seul interrupteur les tient ensemble :
 * il n'est allumé que si les commits sont vraiment signés.
 */
export function GitSettings() {
  const [r, setR] = useState<ReglagesGit | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);

  useEffect(() => {
    let vivant = true;
    Promise.all([core.gitReglages(), core.commitContributeur()])
      .then(([git, profil]) => {
        if (vivant) setR({ ...git, co_auteur: git.co_auteur && profil });
      })
      .catch((e) => {
        if (vivant) setErreur(String(e));
      });
    return () => {
      vivant = false;
    };
  }, []);

  async function appliquer(suivant: ReglagesGit) {
    const avant = r;
    setR(suivant);
    setErreur(null);
    try {
      await core.setGitReglages(suivant);
      if (suivant.co_auteur !== avant?.co_auteur) {
        await core.definirCommitContributeur(suivant.co_auteur);
      }
    } catch (e) {
      setR(avant);
      setErreur(String(e));
    }
  }

  return (
    <GroupeReglages titre="Git" aide="Pour tous les projets.">
      {erreur && <div className="locaryn-vp-error">{erreur}</div>}
      <LigneBascule
        nom="Créer un dépôt Git"
        aide="Dans un projet qui n'en a pas, dès que l'agent écrit : chaque modification se suit et s'annule."
        plus="Jamais à la racine d'un disque ni dans votre dossier personnel."
        actif={r?.init_auto ?? false}
        disabled={r === null}
        onChange={(v) => r && void appliquer({ ...r, init_auto: v })}
      />
      <LigneBascule
        nom="Signer les commits"
        aide="Les commits de l'agent portent « Co-Authored-By: Locaryn ». Les vôtres ne changent pas."
        actif={r?.co_auteur ?? false}
        disabled={r === null}
        onChange={(v) => r && void appliquer({ ...r, co_auteur: v })}
      />
    </GroupeReglages>
  );
}
