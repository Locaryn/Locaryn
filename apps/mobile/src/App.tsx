import { LoProgress, Messages, echecVisible } from "@locaryn/ui-core";
import { useCallback, useEffect } from "react";
import { Connecte } from "./components/Connecte";
import { Echec } from "./components/Lignes";
import { Settings } from "./components/Settings";
import { Connexion } from "./components/connexion/Connexion";
import { EtapeAppairage } from "./components/connexion/EtapeAppairage";
import { Porte } from "./components/connexion/Porte";
import { Visee } from "./components/connexion/Visee";
import { useAppairage } from "./hooks/useAppairage";
import { useSession } from "./hooks/useSession";
import { type MobileStatus, api } from "./lib/core";
import { useNavigation } from "./lib/navigation";
import { initNotifications } from "./lib/notifications";
import { annulerScan } from "./lib/scanner";
import { appliquerTheme, lireTheme } from "./lib/theme";

function Demarrage({ erreur, onReprendre }: { erreur: string | null; onReprendre: () => void }) {
  if (erreur) {
    return (
      <Porte
        titre="Locaryn n'a pas pu démarrer"
        texte="Rien n'est perdu. Si cela persiste, réinstallez l'application."
      >
        <Echec texte={erreur} onReprendre={onReprendre} />
      </Porte>
    );
  }
  return (
    <div className="lm-demarrage">
      <LoProgress value={null} label="Connexion" />
    </div>
  );
}

/** Le thème choisi, et la demande de notifier une fois connecté. */
function useMiseEnPlace(connecte: boolean): void {
  // Sans fondu : au premier rendu, un voile se verrait comme un clignotement.
  useEffect(() => {
    appliquerTheme(lireTheme());
  }, []);
  useEffect(() => {
    if (connecte) void initNotifications();
  }, [connecte]);
}

export function App() {
  const { ecran, aller, revenir, remplacer } = useNavigation<string>("chat");
  const arriver = useCallback(
    (s: MobileStatus) => remplacer(s.signed_in ? "chat" : "signin"),
    [remplacer],
  );
  const { status, setStatus, erreur, relire } = useSession(arriver);
  const appairage = useAppairage({ relire, setStatus });
  const { etape, setParCode, parCode } = appairage;
  const viser = () => void appairage.viser();
  useMiseEnPlace(status?.signed_in ?? false);

  const changerSession = (s: MobileStatus) => {
    setParCode(false);
    setStatus(s);
    arriver(s);
  };
  const quitter = () =>
    void api.signOut().then(changerSession).catch(echecVisible("Déconnexion impossible"));

  function scene() {
    const devant =
      etape && etape.nom !== "visee" ? (
        <EtapeAppairage appairage={appairage} serveur={status?.server_name ?? null} />
      ) : null;
    if (status?.signed_in) {
      return (
        <Connecte
          status={status}
          ecran={ecran}
          aller={aller}
          revenir={revenir}
          onRepris={changerSession}
          onScanner={viser}
          onQuitter={quitter}
          devant={devant}
        />
      );
    }
    if (devant) return devant;
    if (!status) return <Demarrage erreur={erreur} onReprendre={() => void relire()} />;
    // Sans session, seuls la connexion et les réglages ont un sens : la mise à
    // jour doit rester atteignable même quand le serveur refuse.
    if (ecran === "settings") return <Settings status={status} onBack={revenir} />;
    return (
      <Connexion
        status={status}
        parCode={parCode}
        onConnecte={changerSession}
        onServeur={(s) => {
          setParCode(false);
          setStatus(s);
        }}
        onScanner={viser}
        onReglages={() => aller("settings")}
      />
    );
  }

  return (
    <div className="lm-app">
      <div className="lm-contenu">{scene()}</div>
      {etape?.nom === "visee" && <Visee onAnnuler={() => void annulerScan()} />}
      <Messages />
    </div>
  );
}
