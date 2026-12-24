import { LoProgress, Messages, Presentation, echecVisible } from "@locaryn/ui-core";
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
import { PRESENTATION_KEY, PRESENTATION_MOBILE } from "./lib/presentation";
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
  const oublierCode = useCallback(() => setParCode(false), [setParCode]);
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
    if (!status) return devant ?? <Demarrage erreur={erreur} onReprendre={() => void relire()} />;
    // Sans session, seuls la connexion et les réglages ont un sens : la mise à
    // jour doit rester atteignable même quand le serveur refuse. La connexion
    // reste montée derrière : en revenir rend l'étape et la saisie en cours.
    const pose = devant ?? (ecran === "settings" && <Settings status={status} onBack={revenir} />);
    return (
      <>
        <div className="lm-scene" hidden={Boolean(pose)}>
          <Connexion
            key={appairage.arrivees}
            status={status}
            parCode={parCode}
            onOublierCode={oublierCode}
            onConnecte={changerSession}
            onServeur={setStatus}
            onScanner={viser}
            onReglages={() => aller("settings")}
          />
        </div>
        {pose && <div className="lm-scene">{pose}</div>}
      </>
    );
  }

  return (
    <div className="lm-app">
      <div className="lm-contenu">{scene()}</div>
      {etape?.nom === "visee" && <Visee onAnnuler={() => void annulerScan()} />}
      <Messages />
      {/* Lire l'état de départ repart d'un historique neuf : les étapes de la
          présentation ne s'y posent qu'après, sans quoi il les effaçait. */}
      <Presentation
        steps={PRESENTATION_MOBILE}
        storageKey={PRESENTATION_KEY}
        retourSysteme={status !== null}
      />
    </div>
  );
}
