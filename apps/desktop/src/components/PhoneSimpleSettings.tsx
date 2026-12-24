import { Icon } from "@locaryn/ui-core";
import { open } from "@tauri-apps/plugin-shell";
import { type ReactNode, useCallback, useEffect, useState } from "react";
import {
  type PairingCode,
  type PairingState,
  type ServerStatus,
  type ServerUserSummary,
  core,
  coreMode,
} from "../lib/core";
import { UserLoginQr } from "./UserLoginQr";
import { LigneReglage, Precision } from "./reglages/Reglage";

/**
 * Le téléphone, en mode simple : trois étapes et ce que ça permet, sans un
 * mot technique. Le détail (port, comptes, accès hors de chez soi) reste dans
 * les réglages avancés, section « Serveur & fonctions ».
 */

const BON_A_SAVOIR = [
  "Cet ordinateur fait le travail : il doit rester allumé, avec Locaryn ouvert ou réduit.",
  "Le téléphone doit être sur le même Wi‑Fi que l'ordinateur. Hors de chez vous, il ne le trouvera pas.",
  "Les réponses ne vont pas plus vite que sur l'ordinateur.",
  "Installer des modèles et changer les réglages se fait sur l'ordinateur.",
  "L'app existe pour Android. Sur iPhone, elle n'est pas encore disponible.",
];

type EtapeProps = {
  n: number;
  titre: string;
  aide: string;
  fait?: boolean;
  /** La commande tient sur la ligne ; sinon elle passe dessous. */
  large?: boolean;
  children?: ReactNode;
};

function Etape({ n, titre, aide, fait = false, large, children }: EtapeProps) {
  return (
    <LigneReglage
      nom={titre}
      aide={aide}
      large={large}
      avant={
        <span className="lo-etape-n" data-fait={fait} aria-hidden="true">
          {fait ? <Icon name="check" size={14} /> : n}
        </span>
      }
    >
      {children}
    </LigneReglage>
  );
}

function CodeQr({ svg }: { svg: string }) {
  return (
    <div
      className="lo-qr"
      // biome-ignore lint/security/noDangerouslySetInnerHtml: SVG produit par le service local.
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
}

function sansErreur(e: unknown): string {
  return String(e).replace(/^Error:\s*/, "");
}

export function PhoneSimpleSettings() {
  const [app, setApp] = useState<{ url: string; qr_svg: string } | null>(null);
  const [server, setServer] = useState<ServerStatus | null>(null);
  const [comptes, setComptes] = useState<ServerUserSummary[]>([]);
  const [code, setCode] = useState<PairingCode | null>(null);
  const [appairage, setAppairage] = useState<PairingState | null>(null);
  const [nom, setNom] = useState("");
  const [mdp, setMdp] = useState("");
  const [occupe, setOccupe] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [qrConnexion, setQrConnexion] = useState(false);

  const relire = useCallback(async () => {
    try {
      const s = await core.serverStatus();
      setServer(s);
      setComptes(await core.listServerUsers());
    } catch (e) {
      console.warn("[Téléphone] état du partage illisible :", e);
    }
  }, []);

  useEffect(() => {
    core
      .appTelephone()
      .then(setApp)
      .catch((e: unknown) => console.warn("[Téléphone] lien de l'app indisponible :", e));
    void relire();
    const t = window.setInterval(() => void relire(), 4000);
    return () => window.clearInterval(t);
  }, [relire]);

  const ouvert = Boolean(server?.running);

  // Le QR de liaison dès que l'accès est ouvert.
  useEffect(() => {
    if (!ouvert) {
      setCode(null);
      return;
    }
    let annule = false;
    core
      .pairingCode("local")
      .then((c) => {
        if (!annule) setCode(c);
      })
      .catch((e: unknown) => {
        if (!annule) setErreur(sansErreur(e));
      });
    return () => {
      annule = true;
    };
  }, [ouvert]);

  // Qui scanne, pour afficher le code à taper sur le téléphone.
  useEffect(() => {
    if (!code?.qr_svg) return;
    let annule = false;
    const lire = () => {
      core
        .pairingState()
        .then((e) => {
          if (!annule) setAppairage(e);
        })
        .catch((e: unknown) => console.warn("[Téléphone] appairage illisible :", e));
    };
    lire();
    const t = window.setInterval(lire, 2000);
    return () => {
      annule = true;
      window.clearInterval(t);
    };
  }, [code?.qr_svg]);

  async function ouvrir() {
    setErreur(null);
    setOccupe(true);
    try {
      if (server && server.accounts === 0) {
        if (nom.trim() === "") throw new Error("Choisissez un nom.");
        if (mdp.length < 8) throw new Error("Le mot de passe doit faire au moins 8 caractères.");
        await core.createServerUser(nom.trim(), mdp, true);
        setMdp("");
      }
      setServer(await core.setServerMode(true));
      await relire();
    } catch (e) {
      setErreur(sansErreur(e));
    } finally {
      setOccupe(false);
    }
  }

  async function fermer() {
    setErreur(null);
    setOccupe(true);
    try {
      setServer(await core.setServerMode(false));
    } catch (e) {
      setErreur(sansErreur(e));
    } finally {
      setOccupe(false);
    }
  }

  async function refuserAppareil() {
    try {
      await core.rejectPairing();
      setAppairage(null);
      setCode(await core.pairingCode("local"));
    } catch (e) {
      setErreur(sansErreur(e));
    }
  }

  const sansCompte = server !== null && server.accounts === 0;
  const compte = comptes.find((c) => c.role === "admin") ?? comptes[0] ?? null;

  return (
    <>
      <p className="lo-note">
        Le téléphone se sert des modèles de cet ordinateur et retrouve vos conversations. Rien ne
        passe par Internet.
      </p>
      <Etape
        n={1}
        titre="Installer l'app sur le téléphone"
        aide="Scannez ce code avec l'appareil photo du téléphone Android, puis ouvrez le fichier téléchargé."
        large
      >
        {app && <CodeQr svg={app.qr_svg} />}
        {app && coreMode === "tauri" && (
          <button
            type="button"
            className="locaryn-btn-ghost"
            onClick={() => void open(app.url).catch((e: unknown) => setErreur(sansErreur(e)))}
          >
            Ouvrir le lien ici
          </button>
        )}
      </Etape>

      <Etape
        n={2}
        titre="Ouvrir l'accès au téléphone"
        fait={ouvert}
        large={!ouvert && sansCompte}
        aide={
          ouvert
            ? "L'accès est ouvert. Vous pouvez le fermer à tout moment."
            : (server?.blocker ??
              (sansCompte
                ? "Choisissez un nom et un mot de passe : ils protègent votre ordinateur des autres personnes sur le Wi‑Fi."
                : "Si Windows le demande, autorisez Locaryn sur les réseaux privés."))
        }
      >
        {!ouvert && sansCompte && (
          <>
            <input
              className="locaryn-input"
              placeholder="Nom"
              aria-label="Nom"
              value={nom}
              autoComplete="username"
              disabled={occupe}
              onChange={(e) => setNom(e.target.value)}
            />
            <input
              className="locaryn-input"
              type="password"
              placeholder="Mot de passe"
              aria-label="Mot de passe"
              value={mdp}
              autoComplete="new-password"
              disabled={occupe}
              onChange={(e) => setMdp(e.target.value)}
            />
          </>
        )}
        <button
          type="button"
          className={ouvert ? "locaryn-btn-ghost" : "locaryn-btn-primary"}
          disabled={occupe || (!ouvert && Boolean(server?.blocker) && !sansCompte)}
          onClick={() => void (ouvert ? fermer() : ouvrir())}
        >
          {ouvert ? "Fermer l'accès" : occupe ? "Ouverture…" : "Ouvrir l'accès"}
        </button>
      </Etape>

      <Etape
        n={3}
        titre="Relier le téléphone"
        large={ouvert}
        aide={
          ouvert
            ? "Visez ce code avec l'appareil photo, ou touchez « Scanner un QR code » dans l'app Locaryn."
            : "Le code apparaît ici dès que l'accès est ouvert."
        }
      >
        {ouvert && code?.qr_svg && <CodeQr svg={code.qr_svg} />}
        {ouvert && appairage?.announced && appairage.pairing_code && (
          <div className="lo-alerte">
            <span>
              <strong data-no-translate>{appairage.device || "Android"}</strong>{" "}
              <span>veut se relier. Tapez ce code sur le téléphone :</span>
            </span>
            <p className="lo-code">{appairage.pairing_code}</p>
            <button
              type="button"
              className="locaryn-btn-ghost"
              onClick={() => void refuserAppareil()}
            >
              Ce n'est pas mon téléphone
            </button>
          </div>
        )}
        {ouvert && compte && (
          <button
            type="button"
            className="locaryn-btn-ghost"
            title="Pour ouvrir la session sans taper le mot de passe"
            onClick={() => setQrConnexion(true)}
          >
            Code de connexion
          </button>
        )}
      </Etape>

      {erreur && <div className="locaryn-vp-error">{erreur}</div>}
      <Precision titre="Bon à savoir">
        <ul className="lo-historique">
          {BON_A_SAVOIR.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ul>
      </Precision>

      {qrConnexion && compte && (
        <UserLoginQr
          userId={compte.id}
          username={compte.username}
          onClose={() => setQrConnexion(false)}
        />
      )}
    </>
  );
}
