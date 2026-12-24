import { useCallback, useEffect, useState } from "react";
import { type SecretInfo, core } from "../lib/core";
import { confirmer } from "../lib/dialog";
import { GroupeReglages, LigneReglage } from "./reglages/Reglage";

/**
 * Le coffre : les mots de passe et jetons que le modèle utilise sans jamais
 * les voir. Ils vivent dans le trousseau du système ; on n'affiche ici que
 * leurs noms. Le modèle les demande lui-même (champ masqué dans la
 * conversation) ; on peut aussi les ranger ou les effacer d'ici.
 */
export function SecretsSettings() {
  const [liste, setListe] = useState<SecretInfo[] | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [nom, setNom] = useState("");
  const [libelle, setLibelle] = useState("");
  const [valeur, setValeur] = useState("");

  const charger = useCallback(() => {
    core
      .secretsLister()
      .then(setListe)
      .catch((e) => setErreur(String(e)));
  }, []);
  useEffect(charger, []);

  async function ajouter() {
    setErreur(null);
    try {
      await core.secretDefinir(nom.trim(), libelle.trim() || nom.trim(), valeur);
      setNom("");
      setLibelle("");
      setValeur("");
      charger();
    } catch (e) {
      setErreur(String(e));
    }
  }

  async function effacer(n: string) {
    if (!(await confirmer(`Effacer le secret « ${n} » ?`))) return;
    setErreur(null);
    try {
      await core.secretEffacer(n);
      charger();
    } catch (e) {
      setErreur(String(e));
    }
  }

  return (
    <GroupeReglages
      repere="Secrets"
      aide={
        <>
          Mots de passe et jetons gardés dans le trousseau du système. Le modèle s'en sert par leur
          nom, <code>{"{{secret:nom}}"}</code>, sans jamais en lire la valeur.
        </>
      }
    >
      {liste?.length === 0 && <p className="lo-vide">Aucun secret enregistré.</p>}
      {liste?.map((s) => (
        <LigneReglage
          key={s.nom}
          nom={<span data-no-translate>{s.libelle || s.nom}</span>}
          aide={<code data-no-translate>{s.nom}</code>}
        >
          <button type="button" className="locaryn-btn-ghost" onClick={() => void effacer(s.nom)}>
            Effacer
          </button>
        </LigneReglage>
      ))}
      <form
        className="lo-formulaire"
        onSubmit={(e) => {
          e.preventDefault();
          void ajouter();
        }}
      >
        <input
          className="locaryn-input"
          placeholder="Nom (ex. wsl-sudo-Ubuntu)"
          aria-label="Nom du secret"
          value={nom}
          onChange={(e) => setNom(e.target.value)}
        />
        <input
          className="locaryn-input"
          placeholder="Libellé"
          aria-label="Libellé"
          value={libelle}
          onChange={(e) => setLibelle(e.target.value)}
        />
        <input
          className="locaryn-input"
          type="password"
          autoComplete="off"
          placeholder="Valeur"
          aria-label="Valeur"
          value={valeur}
          onChange={(e) => setValeur(e.target.value)}
        />
        <button type="submit" className="locaryn-btn-primary" disabled={!nom.trim() || !valeur}>
          Ranger
        </button>
      </form>
      {erreur && (
        <div className="locaryn-vp-error" role="alert">
          {erreur}
        </div>
      )}
    </GroupeReglages>
  );
}
