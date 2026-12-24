import { useEffect, useState } from "react";
import { core } from "../lib/core";
import { echecJournalise } from "../lib/messages";
import { ecrirePressePapiers } from "../lib/pressePapiers";
import { LigneBascule, LigneReglage } from "./reglages/Reglage";

/**
 * Les journaux de l'application, à transmettre quand quelque chose ne va pas.
 *
 * « Voir les journaux » rassemble en un bloc la machine, la fin de chaque
 * journal et les plantages — dossier personnel, clés et jetons masqués — à
 * copier dans Discord ou ailleurs. Quand cette version connaît un point de
 * collecte, la personne peut aussi l'envoyer d'un clic, ou cocher l'envoi
 * automatique des rapports d'erreur.
 */
export function JournauxSettings() {
  const [ouvert, setOuvert] = useState(false);
  const [texte, setTexte] = useState<string | null>(null);
  const [rapports, setRapports] = useState<{ disponible: boolean; actif: boolean } | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);

  useEffect(() => {
    core
      .rapportsEtat()
      .then(setRapports)
      // Sans état lisible : pas d'envoi proposé, la copie reste.
      .catch(echecJournalise("JournauxSettings : rapportsEtat"));
  }, []);

  async function afficher() {
    setOuvert(true);
    setErreur(null);
    try {
      setTexte(await core.journauxRassembler());
    } catch (e) {
      setErreur(e instanceof Error ? e.message : String(e));
    }
  }

  async function copier() {
    if (!texte) return;
    try {
      await ecrirePressePapiers(texte);
      setMessage("Journaux copiés : collez-les dans votre message (Discord, e-mail…).");
    } catch (e) {
      setErreur(e instanceof Error ? e.message : String(e));
    }
  }

  async function envoyer() {
    setOccupe(true);
    setErreur(null);
    try {
      await core.rapportsEnvoyer(null);
      setMessage("Journaux envoyés à l'équipe Locaryn. Merci !");
    } catch (e) {
      setErreur(e instanceof Error ? e.message : String(e));
    } finally {
      setOccupe(false);
    }
  }

  return (
    <>
      <LigneReglage
        nom="Journaux"
        aide="Ce qui s'est passé, en cas de problème. Dossier personnel, clés et jetons masqués."
      >
        <button
          type="button"
          className="locaryn-btn-ghost"
          onClick={() =>
            void core
              .journauxDossier()
              .then((d) => core.ouvrirChemin(d, "explorer"))
              .catch((e) => setErreur(String(e)))
          }
        >
          Ouvrir le dossier
        </button>
        <button
          type="button"
          className="locaryn-btn-ghost"
          aria-expanded={ouvert}
          onClick={() => void (ouvert ? setOuvert(false) : afficher())}
        >
          {ouvert ? "Masquer" : "Voir"}
        </button>
      </LigneReglage>

      {ouvert && (
        <div className="lo-formulaire">
          <pre className="lo-bloc" data-select-scope data-no-translate>
            {texte ?? "…"}
          </pre>
          <button type="button" className="locaryn-btn-ghost" onClick={() => void afficher()}>
            Actualiser
          </button>
          {rapports?.disponible && (
            <button
              type="button"
              className="locaryn-btn-ghost"
              disabled={occupe}
              onClick={() => void envoyer()}
            >
              {occupe ? "Envoi…" : "Envoyer à l'équipe"}
            </button>
          )}
          <button
            type="button"
            className="locaryn-btn-ghost"
            disabled={!texte}
            onClick={() => void copier()}
          >
            Copier
          </button>
        </div>
      )}
      {message && !erreur && <p className="lo-regle-aide">{message}</p>}
      {erreur && <div className="locaryn-vp-error">{erreur}</div>}

      {rapports?.disponible && (
        <LigneBascule
          nom="Rapports d'erreur"
          aide="Envoi anonyme et automatique à chaque erreur."
          plus="Partent : les journaux du service et du modèle, la version, les morphs installés et le modèle utilisé. Jamais vos conversations, vos fichiers, votre nom, vos chemins, votre adresse IP ni vos clés. Éteint, le bouton « Envoyer les journaux » reste sous les erreurs ; un pouce sur une réponse envoie seulement l'échange noté."
          actif={rapports.actif}
          onChange={(actif) => {
            void core
              .rapportsRegler(actif)
              .then(setRapports)
              .catch((e) => setErreur(String(e)));
          }}
        />
      )}
    </>
  );
}
