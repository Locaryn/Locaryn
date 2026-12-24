import { useSyncExternalStore } from "react";

const TABLETTE = window.matchMedia("(min-width: 800px) and (min-height: 600px)");

function abonner(f: () => void): () => void {
  TABLETTE.addEventListener("change", f);
  return () => TABLETTE.removeEventListener("change", f);
}

/** Assez de place pour garder l'historique à côté du fil. */
export function useLargeEcran(): boolean {
  return useSyncExternalStore(abonner, () => TABLETTE.matches);
}
