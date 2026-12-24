import {
  GroupeReglages,
  LigneReglage,
  RepliReglages,
  afficherMessage,
  texteErreur,
} from "@locaryn/ui-core";
import { type FormEvent, useState } from "react";
import { api } from "../../lib/api";
import type { MonCompte } from "../../lib/types";

/** Le minimum que le service accepte. */
const LONGUEUR_MIN = 8;

const CHAMPS = [
  { cle: "actuel", nom: "Mot de passe actuel", complete: "current-password" },
  { cle: "nouveau", nom: "Nouveau mot de passe", complete: "new-password" },
  { cle: "confirme", nom: "Nouveau mot de passe, encore", complete: "new-password" },
] as const;

const VIDE = { actuel: "", nouveau: "", confirme: "" };

function refus({ nouveau, confirme }: typeof VIDE): string | null {
  if (nouveau.length < LONGUEUR_MIN) return `Au moins ${LONGUEUR_MIN} caractères.`;
  return nouveau === confirme ? null : "Les deux nouveaux mots de passe diffèrent.";
}

function MotDePasse() {
  const [saisie, setSaisie] = useState(VIDE);
  const [erreur, setErreur] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);

  async function changer(e: FormEvent) {
    e.preventDefault();
    const non = refus(saisie);
    setErreur(non);
    if (non) return;
    setOccupe(true);
    try {
      await api.changePassword(saisie.actuel, saisie.nouveau);
      setSaisie(VIDE);
      afficherMessage("Mot de passe changé.", "success");
    } catch (cause) {
      setErreur(texteErreur(cause));
    } finally {
      setOccupe(false);
    }
  }
  return (
    <form className="lo-formulaire" onSubmit={(e) => void changer(e)}>
      {CHAMPS.map(({ cle, nom, complete }) => (
        <label key={cle}>
          {nom}
          <input
            type="password"
            className="locaryn-input"
            autoComplete={complete}
            value={saisie[cle]}
            onChange={(e) => setSaisie({ ...saisie, [cle]: e.target.value })}
          />
        </label>
      ))}
      {erreur && (
        <p className="lo-erreur lo-large" role="alert">
          {erreur}
        </p>
      )}
      <button
        type="submit"
        className="locaryn-btn-primary"
        disabled={occupe || Object.values(saisie).includes("")}
      >
        Changer
      </button>
    </form>
  );
}

function nature({ local, role }: MonCompte): string {
  if (local) return "Le compte de l'ordinateur lui-même.";
  return role === "admin" ? "Administrateur" : "Membre";
}

interface Props {
  compte: MonCompte | null;
  /** Une session est ouverte : son compte va arriver. */
  attendu: boolean;
}

export function Compte({ compte, attendu }: Props) {
  if (!compte) {
    if (attendu) return null;
    return <p className="lo-vide">Ce service s'ouvre sans compte sur cette adresse.</p>;
  }
  return (
    <GroupeReglages>
      <LigneReglage nom={compte.username} aide={nature(compte)}>
        {!compte.local && (
          <button
            type="button"
            className="locaryn-btn-ghost"
            // La page repart de zéro : rien de ce compte ne reste en mémoire.
            onClick={() => void api.signOut().then(() => window.location.reload())}
          >
            Se déconnecter
          </button>
        )}
      </LigneReglage>
      {!compte.local && (
        <RepliReglages titre="Mot de passe" aide="Le changer demande l'actuel.">
          <MotDePasse />
        </RepliReglages>
      )}
    </GroupeReglages>
  );
}
