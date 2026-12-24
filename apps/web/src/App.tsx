import { LoProgress, Presentation, texteErreur, watchSystemMode } from "@locaryn/ui-core";
import { useCallback, useEffect, useState } from "react";
import { Coque } from "./components/Coque";
import { Installation } from "./components/Installation";
import { SignIn } from "./components/SignIn";
import { api } from "./lib/api";
import { SESSION_FINIE, lireSession } from "./lib/http";
import { PRESENTATION_KEY, PRESENTATION_WEB } from "./lib/presentation";
import { appliquerTheme, lireTheme } from "./lib/theme";
import type { InfoService } from "./lib/types";

/** En mode « système », la page suit le changement de thème de l'appareil. */
function useThemeDuSysteme(): void {
  useEffect(
    () =>
      watchSystemMode(() => {
        const reglage = lireTheme();
        if (reglage.mode === "system") appliquerTheme(reglage, true);
      }),
    [],
  );
}

export function App() {
  const [info, setInfo] = useState<InfoService | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [connecte, setConnecte] = useState(() => lireSession() !== null);
  useThemeDuSysteme();

  const joindre = useCallback(() => {
    setErreur(null);
    api.info().then(setInfo, (e: unknown) => setErreur(texteErreur(e)));
  }, []);
  useEffect(joindre, []);
  useEffect(() => {
    const finie = () => setConnecte(false);
    window.addEventListener(SESSION_FINIE, finie);
    return () => window.removeEventListener(SESSION_FINIE, finie);
  }, []);

  if (erreur) {
    return (
      <main className="web-connexion">
        <div>
          <h1>Ordinateur injoignable</h1>
          <p role="alert">{erreur}</p>
          <button type="button" className="locaryn-btn-primary" onClick={joindre}>
            Réessayer
          </button>
        </div>
      </main>
    );
  }
  if (!info) return <LoProgress value={null} label="Connexion au service" />;
  // Un service qui n'écoute que sa propre machine sert sans compte : demander
  // un mot de passe n'y protégerait rien.
  if (info.auth_required && !connecte) {
    return <SignIn machine={info.machine} onEntre={() => setConnecte(true)} />;
  }
  return (
    <>
      <Coque />
      <Installation />
      <Presentation steps={PRESENTATION_WEB} storageKey={PRESENTATION_KEY} />
    </>
  );
}
