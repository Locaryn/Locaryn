import { GroupeReglages, LigneReglage } from "@locaryn/ui-core";
import { api } from "../../lib/api";
import { useLecture } from "../../lib/lecture";
import { isStandalone } from "../../lib/pwa";
import { useInstallation } from "../Installation";

/** L'ordinateur d'en face, et cette page posée sur l'écran d'accueil. */
export function Service() {
  const { donnees, erreur } = useLecture(api.info);
  const { proposer } = useInstallation();
  return (
    <GroupeReglages>
      {erreur && <p className="lo-erreur">{erreur}</p>}
      <LigneReglage nom="Ordinateur" compacte>
        <span className="lo-valeur">{donnees?.machine ?? "…"}</span>
      </LigneReglage>
      <LigneReglage nom="Adresse" compacte>
        <span className="lo-valeur">{window.location.host}</span>
      </LigneReglage>
      <LigneReglage nom="Version" compacte>
        <span className="lo-valeur">{donnees?.version ?? "…"}</span>
      </LigneReglage>
      {proposer && !isStandalone() && (
        <LigneReglage
          nom="Installer comme une application"
          aide="Locaryn s'ouvre alors en plein écran, depuis l'écran d'accueil."
        >
          <button type="button" className="locaryn-btn-ghost" onClick={proposer}>
            Installer
          </button>
        </LigneReglage>
      )}
    </GroupeReglages>
  );
}
