import { useCallback, useEffect, useState } from "react";
import { type CertificateStatus, type ServerEntry, type ServerSession, core } from "../lib/core";
import { pickAnyFile } from "../lib/dialog";
import { ServeursDuReseau } from "./ServeursDuReseau";
import { MenuActions } from "./reglages/MenuActions";
import { GroupeReglages, LigneReglage } from "./reglages/Reglage";

/**
 * The other half of server mode: this machine as a *client*.
 *
 * The connection screen already covers signing in, but it is only shown when
 * there is no session — so without this panel there would be no way to sign
 * out, and no way to replace an expired certificate short of reinstalling.
 *
 * Le panneau porte aussi la bascule que le scénario nomme « full local ↔
 * serveur » : passer en 100 % local, c'est déconnecter la session ; revenir à
 * un serveur, c'est recliquer une entrée de l'historique. Les modèles peuvent
 * tourner sur cette machine dans les deux cas — la connexion ne décide que de
 * là où passent les conversations.
 */
export function ConnectionSettings() {
  const [session, setSession] = useState<ServerSession | null>(null);
  const [cert, setCert] = useState<CertificateStatus | null>(null);
  const [history, setHistory] = useState<ServerEntry[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [serverUrl, setServerUrl] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  // Case « mémoriser le mot de passe » : décochée par défaut — le secret ne
  // part au trousseau que sur un choix explicite, et décocher l'efface.
  const [remember, setRemember] = useState(false);

  const refreshHistory = useCallback(() => {
    core
      .listServers()
      .then(setHistory)
      .catch((e) => {
        console.warn("[Connexion] serveurs passés illisibles :", e);
        setHistory([]);
      });
  }, []);

  useEffect(() => {
    void (async () => {
      try {
        const [s, c] = await Promise.all([core.currentSession(), core.clientCertificateStatus()]);
        setSession(s);
        setCert(c);
      } catch (e) {
        setError(String(e));
      }
    })();
    refreshHistory();
  }, [refreshHistory]);

  /** Pré-remplit le formulaire depuis une entrée d'historique, en allant
   *  chercher le mot de passe mémorisé s'il y en a un — c'est tout leur
   *  intérêt. Une entrée sans secret laisse le champ vide à compléter. */
  async function replay(entry: ServerEntry) {
    setError(null);
    setServerUrl(entry.server_url);
    setUsername(entry.username);
    setRemember(entry.password_saved);
    try {
      const saved = await core.getSavedPassword(entry.server_url, entry.username);
      setPassword(saved ?? "");
    } catch (e) {
      console.warn("[Connexion] mot de passe mémorisé illisible :", e);
      setPassword("");
    }
  }

  async function handleSignIn() {
    setError(null);
    const cleanUrl = serverUrl.trim().replace(/\/+$/, "");
    const cleanUser = username.trim();
    if (!cleanUrl || !cleanUser || !password) {
      setError("Veuillez renseigner l'adresse du serveur, l'identifiant et le mot de passe.");
      return;
    }
    setBusy(true);
    try {
      await core.signIn(cleanUrl, cleanUser, password);
      // Le choix explicite avant tout le reste : mémorisé au trousseau, ou
      // effacé — ne jamais laisser un secret de la fois d'avant traîner.
      try {
        await core.setSavedPassword(cleanUrl, cleanUser, remember ? password : null);
      } catch (e) {
        // Le trousseau peut refuser (session verrouillée…) : la connexion
        // reste vraie, on dit juste que le souvenir a échoué.
        setError(`Connecté, mais le mot de passe n'a pas pu être mémorisé (${String(e)}).`);
      }
      setPassword("");
      refreshHistory();
      window.location.reload();
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }

  async function forget(entry: ServerEntry) {
    setError(null);
    try {
      await core.forgetServer(entry.server_url, entry.username);
      refreshHistory();
    } catch (e) {
      setError(String(e));
    }
  }

  async function install() {
    setError(null);
    const picked = await pickAnyFile("Certificat", ["pem", "crt", "key"]);
    if (!picked) return;
    setBusy(true);
    try {
      setCert(await core.installClientCertificate(picked));
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }

  async function passerEnLocal() {
    setBusy(true);
    try {
      await core.signOut();
      window.location.reload();
    } catch (e) {
      setError(String(e));
      setBusy(false);
    }
  }

  async function retirerCertificat() {
    try {
      setCert(await core.removeClientCertificate());
    } catch (e) {
      setError(String(e));
    }
  }

  return (
    <GroupeReglages
      titre="Connexion à un serveur"
      aide="Conversations, projets, fichiers et outils passent alors par l'autre machine."
    >
      {session ? (
        <LigneReglage
          nom={<span data-no-translate>{session.server_url}</span>}
          aide={<span data-no-translate>{session.username}</span>}
        >
          <button
            type="button"
            className="locaryn-btn-ghost"
            disabled={busy}
            onClick={() => void passerEnLocal()}
          >
            Revenir en local
          </button>
        </LigneReglage>
      ) : (
        <form
          className="lo-formulaire"
          onSubmit={(e) => {
            e.preventDefault();
            void handleSignIn();
          }}
        >
          <ServeursDuReseau disabled={busy} onChoisir={setServerUrl} />
          <label>
            Adresse
            <input
              className="locaryn-input"
              placeholder="https://192.168.1.50:7474"
              value={serverUrl}
              disabled={busy}
              onChange={(e) => setServerUrl(e.target.value)}
            />
          </label>
          <label>
            Identifiant
            <input
              className="locaryn-input"
              value={username}
              disabled={busy}
              onChange={(e) => setUsername(e.target.value)}
            />
          </label>
          <label>
            Mot de passe
            <input
              type="password"
              className="locaryn-input"
              value={password}
              disabled={busy}
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>
          <label className="lo-case">
            <input
              type="checkbox"
              checked={remember}
              disabled={busy}
              onChange={(e) => setRemember(e.target.checked)}
            />
            Garder le mot de passe dans le trousseau du système
          </label>
          <button
            type="submit"
            className="locaryn-btn-primary"
            disabled={busy || !serverUrl.trim() || !username.trim() || !password}
          >
            {busy ? "Connexion…" : "Se connecter"}
          </button>
        </form>
      )}
      {error && <div className="locaryn-vp-error">{error}</div>}

      {history.map((entry) => (
        <LigneReglage
          key={`${entry.server_url}#${entry.username}`}
          nom={<span data-no-translate>{entry.server_url}</span>}
          aide={
            <>
              <span data-no-translate>{entry.username}</span>
              {entry.password_saved && (
                <>
                  {" · "}
                  <span>mot de passe gardé</span>
                </>
              )}
            </>
          }
        >
          <button
            type="button"
            className="locaryn-btn-ghost"
            disabled={busy}
            onClick={() => void replay(entry)}
          >
            Reprendre
          </button>
          <MenuActions
            label={`Autres actions pour ${entry.server_url}`}
            actions={[
              {
                icon: "trash",
                label: "Oublier ce serveur",
                danger: true,
                disabled: busy,
                onClick: () => void forget(entry),
              },
            ]}
          />
        </LigneReglage>
      ))}

      <LigneReglage
        nom="Certificat de connexion"
        aide={
          cert?.installed ? (
            <span data-no-translate title={cert.path ?? undefined}>
              {cert.issued_to ?? cert.path}
            </span>
          ) : (
            "Le fichier .pem de votre administrateur, si le serveur en demande un."
          )
        }
      >
        <button
          type="button"
          className="locaryn-btn-ghost"
          disabled={busy}
          onClick={() => void (cert?.installed ? retirerCertificat() : install())}
        >
          {cert?.installed ? "Retirer" : "Installer"}
        </button>
      </LigneReglage>
    </GroupeReglages>
  );
}
