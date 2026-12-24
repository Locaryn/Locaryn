import { type Entree, agir, pousser, reculer, sommet } from "@locaryn/ui-core";
import { useCallback, useEffect, useState } from "react";

/** Les écrans autres que la conversation. */
export const ECRANS = [
  "studio",
  "figures",
  "extensions",
  "modeles",
  "memoire",
  "archives",
  "reglages",
] as const;
export type Ecran = (typeof ECRANS)[number];

export type Route =
  | { ecran: "conversation"; id: string | null; projet?: string }
  | { ecran: Ecran; rubrique?: string };

/** L'adresse après le dièse : le retour du navigateur et du téléphone marche donc. */
export function lireRoute(ancre: string): Route {
  const [tete, suite] = ancre.replace(/^#\/?/, "").split("/").map(decodeURIComponent);
  if (tete === "c" && suite) return { ecran: "conversation", id: suite };
  if (tete === "projet" && suite) return { ecran: "conversation", id: null, projet: suite };
  const ecran = ECRANS.find((e) => e === tete);
  return ecran ? { ecran, rubrique: suite || undefined } : { ecran: "conversation", id: null };
}

export function ecrireRoute(r: Route): string {
  if (r.ecran !== "conversation") {
    return `#/${r.ecran}${r.rubrique ? `/${encodeURIComponent(r.rubrique)}` : ""}`;
  }
  if (r.id) return `#/c/${encodeURIComponent(r.id)}`;
  return r.projet ? `#/projet/${encodeURIComponent(r.projet)}` : "#/";
}

/**
 * Écrit l'adresse. Remplacer un écran par celui d'où l'on vient, c'est reculer :
 * sinon le même écran se suit deux fois, et un retour semble ne rien faire.
 */
function ecrireAdresse(adresse: string, remplacer: boolean): void {
  const ici = window.location.hash || "#/";
  if (adresse === ici) return;
  const { rang, avant } = sommet();
  if (!remplacer) pousser({ avant: ici }, adresse);
  else if (avant === adresse) reculer(1);
  else window.history.replaceState({ rang, avant } satisfies Entree, "", adresse);
}

export function useRoute(): [Route, (r: Route, remplacer?: boolean) => void] {
  const [route, setRoute] = useState(() => lireRoute(window.location.hash));
  useEffect(() => {
    const suivre = () => setRoute(lireRoute(window.location.hash));
    window.addEventListener("popstate", suivre);
    return () => window.removeEventListener("popstate", suivre);
  }, []);
  const aller = useCallback((r: Route, remplacer = false) => {
    agir(() => ecrireAdresse(ecrireRoute(r), remplacer));
    setRoute(r);
  }, []);
  return [route, aller];
}
