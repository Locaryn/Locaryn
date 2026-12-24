import { GroupeReglages, LigneLien, LigneReglage, texteErreur } from "@locaryn/ui-core";
import { useCallback, useEffect, useState } from "react";
import { type UserProfile, api } from "../../lib/core";
import { Echec, SqueletteListe } from "../Lignes";
import { Comptes } from "./Comptes";
import { MotDePasse } from "./MotDePasse";

type Props = { onQuitter?: () => void; onMemoire: () => void };

/** Qui l'on est sur ce serveur, et ce qu'il retient de nous. */
export function Compte({ onQuitter, onMemoire }: Props) {
  const [profil, setProfil] = useState<UserProfile | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [motDePasse, setMotDePasse] = useState(false);

  const lire = useCallback(async () => {
    try {
      setProfil(await api.currentUser());
      setErreur(null);
    } catch (e) {
      setErreur(texteErreur(e));
    }
  }, []);
  useEffect(() => {
    void lire();
  }, [lire]);

  return (
    <>
      <GroupeReglages>
        {erreur && <Echec texte={erreur} onReprendre={() => void lire()} />}
        {!erreur && !profil && <SqueletteListe quoi="Lecture du compte" lignes={2} />}
        {profil && (
          <LigneReglage
            avant={
              <span className="lo-portrait" aria-hidden>
                {profil.username.slice(0, 1).toUpperCase()}
              </span>
            }
            nom={profil.username}
            aide={profil.role === "admin" ? "Administrateur" : "Membre"}
          />
        )}
        <LigneLien nom="Changer de mot de passe" onClick={() => setMotDePasse(true)} />
        <LigneLien nom="Mémoire" aide="Ce que le serveur retient de vous" onClick={onMemoire} />
      </GroupeReglages>
      {profil?.role === "admin" && <Comptes moi={profil.username} />}
      {onQuitter && (
        <button type="button" className="locaryn-btn-ghost lm-quitter" onClick={onQuitter}>
          Se déconnecter
        </button>
      )}
      {motDePasse && <MotDePasse onFermer={() => setMotDePasse(false)} />}
    </>
  );
}
