import { type FormEvent, useCallback, useEffect, useState } from "react";
import { useMachineAccount } from "../hooks/useMachineAccount";
import { SEGMENT_LOCAL, useSegmentsAppairage } from "../hooks/useSegmentsAppairage";
import {
  MACHINE_ACCOUNT_EVENT,
  type ServerStatus,
  type ServerUserSummary,
  core,
} from "../lib/core";
import { confirmer } from "../lib/dialog";
import { choisirSegment, useModeAcces } from "../lib/modeAcces";
import { ecrirePressePapiers } from "../lib/pressePapiers";
import { UserLoginQr } from "./UserLoginQr";
import { MenuActions } from "./reglages/MenuActions";
import {
  ChoixReglage,
  EtatPoint,
  GroupeReglages,
  LigneReglage,
  RepliReglages,
} from "./reglages/Reglage";

/** Le serveur arrêté : pas un segment d'appairage, l'état du service. */
const OFF = "off";

/**
 * Share this machine's models with other people.
 *
 * The application does not serve HTTP itself — it starts the Locaryn service,
 * which already carries the accounts, the tokens and the encryption. What the
 * switch really does is expose that service on the network, and everything the
 * service guarantees comes with it: authentication becomes mandatory, traffic
 * is encrypted, and it refuses to run at all with no account.
 */
export function ServerSettings() {
  const [status, setStatus] = useState<ServerStatus | null>(null);
  const [users, setUsers] = useState<ServerUserSummary[]>([]);
  /** Le compte dont on affiche le QR de connexion. */
  const [qrCompte, setQrCompte] = useState<{ id: string; username: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Le compte du serveur que l'application de cette machine utilise. */
  const compteMachine = useMachineAccount();
  const [liaison, setLiaison] = useState<string | null>(null);
  const segments = useSegmentsAppairage();
  const { segment, transport } = useModeAcces();

  // Le formulaire d'un nouvel identifiant ; il peut démarrer le serveur ensuite.
  const [showAddUser, setShowAddUser] = useState(false);
  const [autoStartAfterUser, setAutoStartAfterUser] = useState(false);

  const refreshUsers = useCallback(async () => {
    try {
      const list = await core.listServerUsers();
      setUsers(list);
    } catch (e) {
      // Pas bloquant : la base n'est peut-être pas encore créée.
      console.warn("[Serveur] identifiants illisibles :", e);
    }
  }, []);

  const refresh = useCallback(async () => {
    try {
      const s = await core.serverStatus();
      setStatus(s);
      await refreshUsers();
    } catch (e) {
      setError(String(e));
    }
  }, [refreshUsers]);

  useEffect(() => {
    void refresh();
    const t = window.setInterval(() => void refresh(), 5000);
    return () => window.clearInterval(t);
  }, [refresh]);

  async function definirUtilisateur(u: ServerUserSummary) {
    setLiaison(u.id);
    setError(null);
    try {
      await core.setMachineAccount(u.id);
      window.dispatchEvent(new Event(MACHINE_ACCOUNT_EVENT));
    } catch (e) {
      setError(String(e));
    } finally {
      setLiaison(null);
    }
  }

  async function toggle(enabled: boolean) {
    if (enabled && status && status.accounts === 0) {
      // Aucun compte n'existe encore : demander à l'utilisateur de définir son identifiant
      setAutoStartAfterUser(true);
      setShowAddUser(true);
      return;
    }

    setBusy(true);
    setError(null);
    try {
      setStatus(await core.setServerMode(enabled));
      await refreshUsers();
    } catch (e) {
      setError(String(e));
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  /** Le compte est créé ; le serveur qui l'attendait démarre. */
  async function apresCreation(newStatus: ServerStatus) {
    setStatus(newStatus);
    await refreshUsers();
    setShowAddUser(false);
    // Ouvrir la machine au réseau se demande : ajouter un compte ne suffit pas.
    if (!autoStartAfterUser) return;
    setBusy(true);
    try {
      setStatus(await core.setServerMode(true));
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
      setAutoStartAfterUser(false);
    }
  }

  async function handleDeleteUser(userId: string, uName: string) {
    if (!(await confirmer(`Supprimer l'identifiant « ${uName} » ?`))) return;
    try {
      const s = await core.deleteServerUser(userId);
      setStatus(s);
      await refreshUsers();
      window.dispatchEvent(new Event(MACHINE_ACCOUNT_EVENT));
    } catch (e) {
      setError(String(e));
    }
  }

  const aucunAdmin = !users.some((u) => u.role === "admin");
  const blocked = Boolean(status?.blocker);
  const bloqueSansCompte = blocked && !status?.running && (status?.accounts ?? 0) > 0;
  const choisi = segments.find((m) => m.id === segment) ?? SEGMENT_LOCAL;
  const actif = status?.running ? choisi.id : OFF;
  const quiPeutSeConnecter = !status?.running
    ? "Personne : le serveur est arrêté, Locaryn reste sur cette machine."
    : choisi.description;

  // Le QR d'un compte reprend l'adresse du code d'appairage : tant que
  // celui-ci n'existe pas (serveur arrêté, adresse publique ou tunnel encore
  // en recherche), il n'y a rien de valable à mettre dedans.
  const qrPret = Boolean(status?.running) && (segment === "local" || transport !== null);

  async function choisirMode(id: string) {
    if (id === OFF) {
      await toggle(false);
      return;
    }
    choisirSegment(id);
    if (!status?.running) await toggle(true);
  }

  const demanderCompte = (demarrer: boolean) => {
    setAutoStartAfterUser(demarrer);
    setShowAddUser(true);
  };
  const manqueUnCompte = blocked && !status?.running && (status?.accounts ?? 0) === 0;

  return (
    <>
      {/* Un seul choix : qui peut joindre ce serveur. Chaque palier garde le
          précédent — l'accès par Internet ou par un tunnel sert aussi le
          réseau local. */}
      <LigneReglage
        nom="Accès depuis vos appareils"
        aide={<span aria-live="polite">{busy ? "Un instant…" : quiPeutSeConnecter}</span>}
      >
        <ChoixReglage
          label="Accès depuis vos appareils"
          valeur={actif}
          options={[
            { value: OFF, label: "Désactivé" },
            ...segments.map((m) => ({ value: m.id, label: m.label })),
          ]}
          disabled={busy || bloqueSansCompte}
          onChange={(id) => void choisirMode(id)}
        />
      </LigneReglage>

      {blocked && !status?.running && (
        <div className="lo-alerte">
          <p>{status?.blocker}</p>
          {manqueUnCompte && !showAddUser && (
            <button type="button" className="lo-suite" onClick={() => demanderCompte(true)}>
              Créer un identifiant administrateur
            </button>
          )}
        </div>
      )}
      {error && <div className="locaryn-vp-error">{error}</div>}
      {/* Une seule adresse, celle du mode choisi. Hors du réseau local, elle
          n'est écrite que dans le QR : une IP publique ne s'affiche pas. */}
      {status?.running && choisi.id === SEGMENT_LOCAL.id && (
        <Adresse url={status.url} onErreur={setError} />
      )}

      <GroupeReglages
        titre="Identifiants"
        aide="Chacun ouvre sa session depuis un autre appareil."
        action={
          !showAddUser && (
            <button
              type="button"
              className="locaryn-btn-ghost"
              onClick={() => demanderCompte(false)}
            >
              Ajouter
            </button>
          )
        }
      >
        {showAddUser && (
          <NouvelIdentifiant
            aucunAdmin={aucunAdmin}
            demarre={autoStartAfterUser}
            onCree={apresCreation}
            onAnnuler={() => {
              setShowAddUser(false);
              setAutoStartAfterUser(false);
            }}
          />
        )}
        {users.length === 0 && !showAddUser && <p className="lo-vide">Aucun identifiant.</p>}
        {users.map((u) => (
          <LigneIdentifiant
            key={u.id}
            compte={u}
            ici={compteMachine?.id === u.id}
            occupe={liaison !== null}
            qrPret={qrPret}
            onLier={() => void definirUtilisateur(u)}
            onQr={() => setQrCompte({ id: u.id, username: u.username })}
            onSupprimer={() => void handleDeleteUser(u.id, u.username)}
          />
        ))}
      </GroupeReglages>

      {qrCompte && (
        <UserLoginQr
          userId={qrCompte.id}
          username={qrCompte.username}
          distant={choisi.id === SEGMENT_LOCAL.id ? null : choisi.label}
          onClose={() => setQrCompte(null)}
        />
      )}
      <Technique status={status} />
    </>
  );
}

function Adresse({ url, onErreur }: { url: string; onErreur: (message: string) => void }) {
  const [copiee, setCopiee] = useState(false);
  async function copier() {
    try {
      await ecrirePressePapiers(url);
      setCopiee(true);
      window.setTimeout(() => setCopiee(false), 1500);
    } catch (e) {
      onErreur(`Presse-papiers indisponible : ${String(e)}`);
    }
  }
  return (
    <LigneReglage nom="Adresse de connexion" aide={<span data-no-translate>{url}</span>}>
      <button type="button" className="locaryn-btn-ghost" onClick={() => void copier()}>
        {copiee ? "Copiée" : "Copier"}
      </button>
    </LigneReglage>
  );
}

type IdentifiantProps = {
  compte: ServerUserSummary;
  /** L'application de cette machine utilise ce compte. */
  ici: boolean;
  occupe: boolean;
  qrPret: boolean;
  onLier: () => void;
  onQr: () => void;
  onSupprimer: () => void;
};

function LigneIdentifiant(props: IdentifiantProps) {
  const { compte, ici, occupe, qrPret, onLier, onQr, onSupprimer } = props;
  return (
    <LigneReglage
      nom={<span data-no-translate>{compte.username}</span>}
      aide={compte.role === "admin" ? "Administrateur" : "Membre"}
    >
      {ici && <EtatPoint ton="actif">Cette machine</EtatPoint>}
      <button
        type="button"
        className="locaryn-btn-ghost"
        disabled={compte.disabled || !qrPret}
        title={
          qrPret
            ? "Ouvre la session de ce compte sur un téléphone, sans mot de passe"
            : "Disponible dès que le code QR du mode choisi est affiché"
        }
        onClick={onQr}
      >
        QR de connexion
      </button>
      <MenuActions
        label={`Autres actions pour ${compte.username}`}
        actions={[
          {
            icon: "laptop",
            label: "Utiliser sur cette machine",
            disabled: compte.disabled || ici || occupe,
            onClick: onLier,
          },
          { icon: "trash", label: "Supprimer", danger: true, onClick: onSupprimer },
        ]}
      />
    </LigneReglage>
  );
}

function verifier(nom: string, motDePasse: string, confirmation: string): string | null {
  if (!nom) return "Veuillez saisir un nom d'utilisateur.";
  if (motDePasse.length < 8) return "Le mot de passe doit comporter au moins 8 caractères.";
  return motDePasse === confirmation ? null : "Les mots de passe ne correspondent pas.";
}

type NouveauProps = {
  aucunAdmin: boolean;
  /** Le serveur attend ce compte pour démarrer. */
  demarre: boolean;
  onCree: (status: ServerStatus) => Promise<void>;
  onAnnuler: () => void;
};

/** Le premier compte est forcément administrateur (un serveur en a besoin) ;
 *  les suivants sont membres, sauf choix contraire. */
function NouvelIdentifiant({ aucunAdmin, demarre, onCree, onAnnuler }: NouveauProps) {
  const [nom, setNom] = useState("");
  const [motDePasse, setMotDePasse] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [admin, setAdmin] = useState(aucunAdmin);
  const [erreur, setErreur] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);

  async function creer(e: FormEvent) {
    e.preventDefault();
    const probleme = verifier(nom.trim(), motDePasse, confirmation);
    setErreur(probleme);
    if (probleme) return;
    setOccupe(true);
    try {
      await onCree(await core.createServerUser(nom.trim(), motDePasse, admin || aucunAdmin));
    } catch (err) {
      setErreur(String(err));
    } finally {
      setOccupe(false);
    }
  }

  return (
    <form className="lo-formulaire" onSubmit={(e) => void creer(e)}>
      <label>
        Nom d'utilisateur
        <input
          className="locaryn-input"
          value={nom}
          autoComplete="username"
          autoFocus
          onChange={(e) => setNom(e.target.value)}
        />
      </label>
      <label>
        Mot de passe, 8 caractères au moins
        <input
          type="password"
          className="locaryn-input"
          value={motDePasse}
          autoComplete="new-password"
          onChange={(e) => setMotDePasse(e.target.value)}
        />
      </label>
      <label>
        Le même, une seconde fois
        <input
          type="password"
          className="locaryn-input"
          value={confirmation}
          autoComplete="new-password"
          onChange={(e) => setConfirmation(e.target.value)}
        />
      </label>
      <label className="lo-case">
        <input
          type="checkbox"
          checked={admin || aucunAdmin}
          disabled={aucunAdmin}
          onChange={(e) => setAdmin(e.target.checked)}
        />
        {aucunAdmin
          ? "Administrateur : le premier compte l'est toujours"
          : "Administrateur : gère les comptes et les clés d'API"}
      </label>
      {erreur && <div className="locaryn-vp-error">{erreur}</div>}
      <button
        type="button"
        className="locaryn-btn-ghost"
        data-echap
        disabled={occupe}
        onClick={onAnnuler}
      >
        Annuler
      </button>
      <button type="submit" className="locaryn-btn-primary" disabled={occupe}>
        {occupe ? "Création…" : demarre ? "Créer et démarrer" : "Créer"}
      </button>
    </form>
  );
}

/** Le technique, pour qui le cherche : rien ici ne sert à agir. */
function Technique({ status }: { status: ServerStatus | null }) {
  return (
    <RepliReglages titre="Détails du service" aide="Port, écoute et empreinte du certificat.">
      <LigneReglage nom="Port" compacte>
        <span className="lo-valeur">{status?.port ?? "—"}</span>
      </LigneReglage>
      {status?.running && (
        <>
          <LigneReglage nom="Écoute" compacte>
            <span className="lo-valeur">{status.bind}</span>
          </LigneReglage>
          {status.authority_fingerprint && (
            <LigneReglage
              nom="Empreinte de l'autorité"
              aide="Un autre PC qui ajoute celui-ci affiche cette empreinte avant d'envoyer le mot de passe : elle doit être identique."
            >
              <code className="lo-empreinte" data-no-translate>
                {status.authority_fingerprint}
              </code>
            </LigneReglage>
          )}
        </>
      )}
      {status?.fingerprint && (
        <LigneReglage
          nom="Empreinte du certificat"
          aide="Le téléphone la vérifie seul, avec le QR."
          large
        >
          <span className="lo-valeur">{status.fingerprint}</span>
        </LigneReglage>
      )}
      <p className="lo-regle-aide">
        Fermer la fenêtre garde le service actif ; « Quitter Locaryn », près de l'horloge, arrête
        les deux.
      </p>
    </RepliReglages>
  );
}
