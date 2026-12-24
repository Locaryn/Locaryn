import { Icon, type IconName } from "@locaryn/ui-core";
import { type FormEvent, useCallback, useEffect, useState } from "react";
import { SEGMENT_LOCAL, useSegmentsAppairage } from "../hooks/useSegmentsAppairage";
import {
  type AccountDevice,
  type AccountDevicesReport,
  type DeviceClient,
  type DeviceConnection,
  type MachineAccount,
  core,
} from "../lib/core";
import { langueDesDates } from "../lib/dates";
import { confirmer } from "../lib/dialog";
import { useModeAcces } from "../lib/modeAcces";
import { UserLoginQr } from "./UserLoginQr";
import { GroupeReglages, LigneReglage, Precision, RepliReglages } from "./reglages/Reglage";

const CLIENTS: Record<DeviceClient, { icon: IconName; label: string }> = {
  mobile: { icon: "device-mobile", label: "Application mobile" },
  web: { icon: "globe", label: "Interface web" },
  desktop: { icon: "monitor", label: "Application PC" },
  cli: { icon: "terminal-window", label: "Terminal" },
  app: { icon: "devices", label: "Application" },
};

const METHODES: Record<string, string> = {
  password: "Connexion par mot de passe",
  code: "Connexion par QR code",
  pairing: "Appairage",
  new_address: "Nouvelle adresse",
};

/** « 12 novembre 2026 à 09:41:27 », à l'heure de cette machine. */
function horodatage(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(langueDesDates(), {
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function messageErreur(e: unknown): string {
  return String(e).replace(/^Error:\s*/, "");
}

type Props = { account: MachineAccount };

/**
 * L'onglet « Appareils et sécurité » d'un compte du serveur : mot de passe,
 * QR de connexion, appareils connectés et leur historique, à la manière des
 * pages « appareils » des grands services.
 */
export function DevicesSecurity({ account }: Props) {
  return (
    <>
      <LoginQrCard account={account} />
      <PasswordCard />
      <DevicesCard />
    </>
  );
}

function PasswordCard() {
  const [actuel, setActuel] = useState("");
  const [nouveau, setNouveau] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [busy, setBusy] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [fait, setFait] = useState(false);

  async function envoyer(e: FormEvent) {
    e.preventDefault();
    setFait(false);
    if (nouveau.length < 8) return setErreur("8 caractères minimum.");
    if (nouveau !== confirmation) return setErreur("Les deux mots de passe diffèrent.");
    setBusy(true);
    setErreur(null);
    try {
      await core.machineAccountPassword(actuel, nouveau);
      setActuel("");
      setNouveau("");
      setConfirmation("");
      setFait(true);
    } catch (err) {
      setErreur(messageErreur(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <RepliReglages
      titre="Mot de passe"
      aide={fait ? "Mot de passe changé." : "Les appareils déjà connectés le restent."}
    >
      <form className="lo-formulaire" onSubmit={(e) => void envoyer(e)}>
        <PasswordField
          label="Mot de passe actuel"
          value={actuel}
          onChange={setActuel}
          autoComplete="current-password"
        />
        <PasswordField
          label="Nouveau mot de passe"
          value={nouveau}
          onChange={setNouveau}
          autoComplete="new-password"
        />
        <PasswordField
          label="Confirmer"
          value={confirmation}
          onChange={setConfirmation}
          autoComplete="new-password"
        />
        {erreur && <div className="locaryn-vp-error">{erreur}</div>}
        <button
          type="submit"
          className="locaryn-btn-primary"
          disabled={busy || !actuel || !nouveau}
        >
          {busy ? "Modification…" : "Changer le mot de passe"}
        </button>
      </form>
    </RepliReglages>
  );
}

type PasswordFieldProps = {
  label: string;
  value: string;
  onChange: (v: string) => void;
  autoComplete: string;
};

function PasswordField({ label, value, onChange, autoComplete }: PasswordFieldProps) {
  return (
    <label>
      {label}
      <input
        type="password"
        className="locaryn-input"
        value={value}
        autoComplete={autoComplete}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  );
}

function LoginQrCard({ account }: Props) {
  const [ouvert, setOuvert] = useState(false);
  const [enMarche, setEnMarche] = useState<boolean | null>(null);
  const segments = useSegmentsAppairage();
  const { segment, transport } = useModeAcces();
  const choisi = segments.find((m) => m.id === segment) ?? SEGMENT_LOCAL;

  useEffect(() => {
    core
      .serverStatus()
      .then((s) => setEnMarche(s.running))
      .catch((e) => {
        console.warn("[Appareils] état du serveur illisible :", e);
        setEnMarche(false);
      });
  }, []);
  const pret = enMarche === true && (segment === "local" || transport !== null);

  return (
    <>
      <LigneReglage
        nom="Connecter un appareil"
        aide={
          pret
            ? "Un code à scanner depuis l'application mobile : la session s'ouvre sans mot de passe."
            : "Ouvrez d'abord l'accès dans la rubrique Serveur."
        }
      >
        <button
          type="button"
          className="locaryn-btn-ghost"
          disabled={!pret}
          onClick={() => setOuvert(true)}
        >
          Afficher le code
        </button>
      </LigneReglage>
      {ouvert && (
        <UserLoginQr
          userId={account.id}
          username={account.username}
          distant={choisi.id === SEGMENT_LOCAL.id ? null : choisi.label}
          onClose={() => setOuvert(false)}
        />
      )}
    </>
  );
}

function DevicesCard() {
  const [rapport, setRapport] = useState<AccountDevicesReport | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);

  const charger = useCallback(async () => {
    try {
      setRapport(await core.machineAccountDevices());
      setErreur(null);
    } catch (e) {
      setErreur(messageErreur(e));
    }
  }, []);

  useEffect(() => {
    void charger();
  }, [charger]);

  async function deconnecter(d: AccountDevice) {
    const nom = d.label ?? CLIENTS[d.client].label;
    if (!(await confirmer(`Déconnecter « ${nom} » ? Il devra se reconnecter.`))) return;
    try {
      await core.machineAccountRevoke(d.token_id);
      await charger();
    } catch (e) {
      setErreur(messageErreur(e));
    }
  }

  const actifs = rapport?.devices.filter((d) => !estFerme(d)) ?? [];
  const fermes = rapport?.devices.filter(estFerme) ?? [];
  return (
    <GroupeReglages
      titre="Appareils connectés"
      action={
        <button type="button" className="locaryn-btn-ghost" onClick={() => void charger()}>
          Actualiser
        </button>
      }
    >
      {erreur && <div className="locaryn-vp-error">{erreur}</div>}
      {!rapport && !erreur && <p className="lo-vide">Chargement…</p>}
      {rapport && actifs.length === 0 && (
        <p className="lo-vide">Aucun appareil n'est connecté à ce compte.</p>
      )}
      {actifs.map((d) => (
        <DeviceRow key={d.token_id} device={d} onRevoke={() => void deconnecter(d)} />
      ))}
      {fermes.length > 0 && (
        <RepliReglages titre="Sessions terminées" aide={`${fermes.length} appareils déconnectés`}>
          {fermes.map((d) => (
            <DeviceRow key={d.token_id} device={d} />
          ))}
        </RepliReglages>
      )}
      {rapport && (
        <GeolocationNote
          installed={rapport.geolocation}
          attribution={rapport.attribution}
          onInstalled={charger}
        />
      )}
    </GroupeReglages>
  );
}

function estFerme(d: AccountDevice): boolean {
  if (d.revoked_at) return true;
  return d.expires_at !== null && new Date(d.expires_at).getTime() < Date.now();
}

type DeviceRowProps = { device: AccountDevice; onRevoke?: () => void };

function DeviceRow({ device, onRevoke }: DeviceRowProps) {
  const client = CLIENTS[device.client] ?? CLIENTS.app;
  const derniere = device.history[0];
  const lieu = [derniere?.ip, derniere?.location].filter(Boolean).join(" · ");
  const nom = device.label ?? client.label;
  return (
    <LigneReglage
      nom={device.current ? `${nom} (cet appareil)` : nom}
      avant={<Icon name={client.icon} size={20} />}
      aide={
        <>
          {`${client.label} · ${horodatage(device.last_used_at ?? device.created_at)}`}
          {lieu && (
            <>
              <br />
              <span data-no-translate>{lieu}</span>
            </>
          )}
          {device.history.length > 0 && (
            <Precision titre={`Historique (${device.history.length})`}>
              <ul className="lo-historique">
                {device.history.map((c) => (
                  <ConnectionLine key={`${c.at}-${c.ip ?? ""}-${c.method}`} connection={c} />
                ))}
              </ul>
            </Precision>
          )}
        </>
      }
    >
      {onRevoke && (
        <button type="button" className="locaryn-btn-ghost" onClick={onRevoke}>
          Déconnecter
        </button>
      )}
    </LigneReglage>
  );
}

function ConnectionLine({ connection: c }: { connection: DeviceConnection }) {
  const client = CLIENTS[c.client] ?? CLIENTS.app;
  return (
    <li>
      <time dateTime={c.at}>{horodatage(c.at)}</time>
      {` · ${client.label} · ${METHODES[c.method] ?? c.method} · ${c.ip ?? "adresse inconnue"} · ${c.location ?? "lieu inconnu"}`}
    </li>
  );
}

type GeoProps = { installed: boolean; attribution: string; onInstalled: () => Promise<void> };

function GeolocationNote({ installed, attribution, onInstalled }: GeoProps) {
  const [busy, setBusy] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);

  async function installer() {
    setBusy(true);
    setErreur(null);
    try {
      await core.installGeolocation();
      await onInstalled();
    } catch (e) {
      setErreur(messageErreur(e));
    } finally {
      setBusy(false);
    }
  }

  if (installed) return <p className="lo-regle-aide">{attribution}</p>;
  return (
    <>
      <LigneReglage
        nom="Situer les connexions"
        aide="Ville et pays de chaque adresse, sans jamais envoyer d'adresse à personne."
        plus="Locaryn installe une base de géolocalisation sur ce PC (DB-IP Lite, environ 130 Mo). Seul ce fichier est téléchargé, depuis db-ip.com."
      >
        <button
          type="button"
          className="locaryn-btn-ghost"
          disabled={busy}
          onClick={() => void installer()}
        >
          {busy ? "Téléchargement…" : "Installer"}
        </button>
      </LigneReglage>
      {erreur && <div className="locaryn-vp-error">{erreur}</div>}
    </>
  );
}
