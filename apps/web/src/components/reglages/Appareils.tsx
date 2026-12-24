import { EtatPoint, GroupeReglages, LigneReglage, echecVisible } from "@locaryn/ui-core";
import { useState } from "react";
import { api } from "../../lib/api";
import { useLecture } from "../../lib/lecture";
import { heureCourte, jour } from "../../lib/temps";
import type { DeviceConnection, DeviceInfo } from "../../lib/types";
import { Confirmation } from "../Fenetre";

/** Les familles de clients que le service reconnaît, en clair. */
const CLIENTS: Record<string, string> = {
  mobile: "Téléphone",
  web: "Navigateur",
  desktop: "Ordinateur",
  cli: "Terminal",
  app: "Application",
};

const nomDe = (d: DeviceInfo) => d.label ?? CLIENTS[d.client] ?? "Appareil";
const lieuDe = (c?: DeviceConnection) => c?.location ?? c?.ip;

function resume(d: DeviceInfo): string {
  const quand = heureCourte(d.last_used_at ?? d.history[0]?.at ?? d.created_at ?? "");
  return [CLIENTS[d.client] ?? d.client, lieuDe(d.history[0]), quand && `vu le ${quand}`]
    .filter(Boolean)
    .join(" · ");
}

function Historique({ connexions }: { connexions: DeviceConnection[] }) {
  return (
    <ul>
      {connexions.map((c) => (
        <li key={`${c.at}-${c.method}`}>
          {heureCourte(c.at)} · {lieuDe(c) ?? "adresse inconnue"}
        </li>
      ))}
    </ul>
  );
}

/** Les sessions ouvertes sur ce compte, et de quoi en fermer une. */
export function Appareils() {
  const { donnees, erreur, relire } = useLecture(api.listDevices);
  const [aFermer, setAFermer] = useState<DeviceInfo | null>(null);
  const ouverts = donnees?.devices.filter((d) => !d.revoked_at);

  const fermer = async (d: DeviceInfo) => {
    if (d.current) {
      await api.signOut();
      window.location.reload();
      return;
    }
    await api.revokeToken(d.token_id).then(relire, echecVisible("Déconnexion de l'appareil"));
  };
  return (
    <GroupeReglages aide="Les sessions ouvertes sur votre compte. Une session fermée l'est tout de suite.">
      {erreur && <p className="lo-erreur">{erreur}</p>}
      {ouverts?.map((d) => (
        <LigneReglage
          key={d.token_id}
          nom={nomDe(d)}
          aide={
            <>
              {resume(d)}
              {d.expires_at && ` · jusqu'au ${jour(d.expires_at)}`}
              {d.current && (
                <div>
                  <EtatPoint ton="actif">Cet appareil</EtatPoint>
                </div>
              )}
            </>
          }
          plus={d.history.length > 1 && <Historique connexions={d.history} />}
        >
          <button type="button" className="locaryn-btn-ghost" onClick={() => setAFermer(d)}>
            Déconnecter
          </button>
        </LigneReglage>
      ))}
      {donnees?.attribution && <p className="lo-discret">{donnees.attribution}</p>}
      {aFermer && (
        <Confirmation
          titre="Déconnecter l'appareil ?"
          message={
            aFermer.current
              ? "C'est celui-ci : il faudra vous reconnecter."
              : `${nomDe(aFermer)} devra se reconnecter pour revenir.`
          }
          action="Déconnecter"
          onConfirmer={() => fermer(aFermer)}
          onFermer={() => setAFermer(null)}
        />
      )}
    </GroupeReglages>
  );
}
