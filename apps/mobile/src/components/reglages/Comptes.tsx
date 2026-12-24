import {
  GroupeReglages,
  Icon,
  LigneBascule,
  LigneReglage,
  LoSpinner,
  afficherMessage,
  texteErreur,
} from "@locaryn/ui-core";
import { useCallback, useEffect, useState } from "react";
import { type PhoneUserSummary, api } from "../../lib/core";
import { Champ } from "../Champ";
import { Confirmation } from "../Confirmation";
import { Feuille } from "../Feuille";
import { Echec, SqueletteListe } from "../Lignes";

const roleDe = (role: string) => (role === "admin" ? "Administrateur" : "Membre");

function NouveauCompte({
  onCree,
  onFermer,
}: {
  onCree: () => Promise<void>;
  onFermer: () => void;
}) {
  const [nom, setNom] = useState("");
  const [secret, setSecret] = useState("");
  const [admin, setAdmin] = useState(false);
  const [occupe, setOccupe] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);

  async function creer() {
    setOccupe(true);
    setErreur(null);
    try {
      await api.createServerUser(nom.trim(), secret, admin);
      afficherMessage(`Compte « ${nom.trim()} » créé`, "success");
      onFermer();
      await onCree();
    } catch (e) {
      setErreur(texteErreur(e));
      setOccupe(false);
    }
  }

  return (
    <Feuille
      titre="Nouveau compte"
      onFermer={onFermer}
      pied={
        <button
          type="submit"
          form="nouveau-compte"
          className="locaryn-btn-primary"
          disabled={occupe || !nom.trim() || !secret}
        >
          {occupe && <LoSpinner size="sm" />}
          Créer le compte
        </button>
      }
    >
      <form
        id="nouveau-compte"
        className="lm-champs"
        onSubmit={(e) => {
          e.preventDefault();
          if (!occupe) void creer();
        }}
      >
        <Champ
          nom="Identifiant"
          placeholder="alice"
          autoCapitalize="none"
          autoComplete="off"
          value={nom}
          onChange={setNom}
        />
        <Champ
          nom="Mot de passe"
          aide="Huit caractères au moins. La personne pourra le changer."
          type="password"
          autoComplete="new-password"
          value={secret}
          onChange={setSecret}
        />
        <LigneBascule
          nom="Administrateur"
          aide="Gère les comptes et les réglages du serveur."
          actif={admin}
          onChange={setAdmin}
        />
        {erreur && <Echec texte={erreur} />}
      </form>
    </Feuille>
  );
}

/** Les comptes du serveur, pour qui l'administre. */
export function Comptes({ moi }: { moi: string }) {
  const [comptes, setComptes] = useState<PhoneUserSummary[] | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [ajout, setAjout] = useState(false);
  const [retrait, setRetrait] = useState<PhoneUserSummary | null>(null);

  const lire = useCallback(async () => {
    try {
      setComptes(await api.listServerUsers());
      setErreur(null);
    } catch (e) {
      setErreur(texteErreur(e));
    }
  }, []);
  useEffect(() => {
    void lire();
  }, [lire]);

  return (
    <GroupeReglages
      titre="Comptes du serveur"
      action={
        <button type="button" className="lm-lien" onClick={() => setAjout(true)}>
          <Icon name="plus" size={16} />
          Ajouter
        </button>
      }
    >
      {erreur && <Echec texte={erreur} onReprendre={() => void lire()} />}
      {!erreur && comptes === null && <SqueletteListe quoi="Lecture des comptes" lignes={2} />}
      {comptes?.map((c) => (
        <LigneReglage
          key={c.id}
          nom={c.username}
          aide={c.disabled ? `${roleDe(c.role)}, désactivé` : roleDe(c.role)}
        >
          {c.username !== moi && (
            <button
              type="button"
              className="lo-icone"
              aria-label={`Supprimer le compte ${c.username}`}
              onClick={() => setRetrait(c)}
            >
              <Icon name="trash" size={18} />
            </button>
          )}
        </LigneReglage>
      ))}
      {ajout && <NouveauCompte onCree={lire} onFermer={() => setAjout(false)} />}
      {retrait && (
        <Confirmation
          titre={`Supprimer le compte « ${retrait.username} » ?`}
          texte="Cette personne ne pourra plus se connecter, et rien ne rétablit le compte."
          action="Supprimer"
          onConfirmer={() => api.deleteServerUser(retrait.id).then(lire)}
          onFermer={() => setRetrait(null)}
        />
      )}
    </GroupeReglages>
  );
}
