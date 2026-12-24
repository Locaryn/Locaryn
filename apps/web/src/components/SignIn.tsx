import { texteErreur } from "@locaryn/ui-core";
import { type FormEvent, useState } from "react";
import { api } from "../lib/api";

interface Props {
  /** Le nom de l'ordinateur d'en face. */
  machine?: string;
  onEntre: () => void;
}

/** Deux champs : l'adresse est celle de cette page, il n'y a rien d'autre à dire. */
export function SignIn({ machine, onEntre }: Props) {
  const [identifiant, setIdentifiant] = useState("");
  const [motDePasse, setMotDePasse] = useState("");
  const [occupe, setOccupe] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);

  async function entrer(e: FormEvent) {
    e.preventDefault();
    if (!identifiant.trim() || !motDePasse) {
      setErreur("Renseignez votre identifiant et votre mot de passe.");
      return;
    }
    setOccupe(true);
    setErreur(null);
    try {
      await api.signIn(identifiant.trim(), motDePasse);
      onEntre();
    } catch (cause) {
      setErreur(texteErreur(cause));
      setOccupe(false);
    }
  }
  return (
    <main className="web-connexion">
      <form onSubmit={(e) => void entrer(e)} noValidate>
        <h1>Connexion à {machine ?? "Locaryn"}</h1>
        <p>Avec le compte créé sur cet ordinateur.</p>
        <label>
          Identifiant
          <input
            className="locaryn-input"
            name="username"
            autoCapitalize="none"
            autoCorrect="off"
            autoComplete="username"
            value={identifiant}
            onChange={(e) => setIdentifiant(e.target.value)}
          />
        </label>
        <label>
          Mot de passe
          <input
            className="locaryn-input"
            name="password"
            type="password"
            autoComplete="current-password"
            value={motDePasse}
            onChange={(e) => setMotDePasse(e.target.value)}
          />
        </label>
        {erreur && (
          <p className="lo-erreur" role="alert">
            {erreur}
          </p>
        )}
        <button type="submit" className="locaryn-btn-primary" disabled={occupe}>
          {occupe ? "Connexion" : "Se connecter"}
        </button>
      </form>
    </main>
  );
}
