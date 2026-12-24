import {
  EtatPoint,
  GroupeReglages,
  LigneBascule,
  LigneReglage,
  afficherMessage,
} from "@locaryn/ui-core";
import { useState } from "react";
import type { MobileStatus } from "../../lib/core";
import {
  isPushEnabled,
  requestNotificationPermission,
  sendNotification,
  setPushEnabled,
} from "../../lib/notifications";
import { useLien } from "../../lib/reachability";

const REFUS =
  "Android n'a pas accordé le droit de notifier. Il se donne dans Paramètres, Applications, Locaryn, Notifications.";

function Notifications() {
  const [actives, setActives] = useState(isPushEnabled);
  const [refus, setRefus] = useState(false);

  async function basculer(voulu: boolean) {
    setRefus(false);
    if (!voulu) {
      setPushEnabled(false);
      setActives(false);
      return;
    }
    const accordees = await requestNotificationPermission();
    setActives(accordees);
    setRefus(!accordees);
  }
  const essayer = () => {
    const partie = sendNotification("Essai de Locaryn", { body: "Les notifications arrivent." });
    if (!partie) afficherMessage("La notification n'est pas partie", "error");
  };
  return (
    <GroupeReglages titre="Notifications">
      <LigneBascule
        nom="Me prévenir"
        aide="Réponse prête, création terminée, accord demandé."
        actif={actives}
        onChange={(v) => void basculer(v)}
      />
      {refus && <p className="lo-alerte">{REFUS}</p>}
      {actives && (
        <LigneReglage nom="Essai" aide="Envoyer une notification à ce téléphone.">
          <button type="button" className="locaryn-btn-ghost" onClick={essayer}>
            Essayer
          </button>
        </LigneReglage>
      )}
    </GroupeReglages>
  );
}

/** Le serveur auquel ce téléphone est relié, et ce dont il prévient. */
export function Serveur({ status }: { status: MobileStatus | null }) {
  const lien = useLien();
  return (
    <>
      <LigneReglage
        nom={status?.server_name ?? "Aucun serveur"}
        aide={status?.travelling ? "Joint depuis l'extérieur" : "Joint sur le réseau local"}
      >
        {status?.signed_in && (
          <EtatPoint ton={lien === "ok" ? "actif" : "erreur"}>
            {lien === "ok" ? "Connecté" : "Ne répond pas"}
          </EtatPoint>
        )}
      </LigneReglage>
      <p className="lo-note">
        Pour en changer, déconnectez-vous : l'écran de connexion propose les serveurs déjà connus et
        en ajoute d'autres.
      </p>
      <Notifications />
    </>
  );
}
