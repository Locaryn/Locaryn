import { useEffect, useRef } from "react";

/**
 * Refaire un geste à intervalle régulier, tant que l'application est à l'écran,
 * et tout de suite quand on y revient. L'ordinateur écrit dans les mêmes
 * conversations : sans cela, ce qui s'y passe n'apparaissait jamais ici.
 */
export function useRythme(geste: () => Promise<void> | void, ms: number, actif = true): void {
  const gesteRef = useRef(geste);
  gesteRef.current = geste;
  useEffect(() => {
    if (!actif) return;
    const jouer = () => {
      if (document.visibilityState === "visible") void gesteRef.current();
    };
    const minuterie = window.setInterval(jouer, ms);
    document.addEventListener("visibilitychange", jouer);
    return () => {
      window.clearInterval(minuterie);
      document.removeEventListener("visibilitychange", jouer);
    };
  }, [ms, actif]);
}
