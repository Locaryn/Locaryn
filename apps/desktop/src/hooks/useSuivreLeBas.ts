import { type RefObject, useEffect } from "react";

/**
 * Garder le fil sur sa dernière ligne tant que `suivi` le demande.
 *
 * Le texte se dévoile plus lentement qu'il n'arrive : la colonne grandit encore
 * après le dernier événement du flux. On suit donc sa taille, pas les messages.
 * `colonne` change quand le contenu du fil est remplacé (accueil, squelette).
 */
export function useSuivreLeBas(
  fil: RefObject<HTMLElement | null>,
  suivi: RefObject<boolean>,
  colonne: unknown,
): void {
  // biome-ignore lint/correctness/useExhaustiveDependencies: `colonne` n'est pas lue, elle signale un nouvel élément à observer.
  useEffect(() => {
    const el = fil.current;
    if (!el) return;
    const observateur = new ResizeObserver(() => {
      if (suivi.current) el.scrollTop = el.scrollHeight;
    });
    observateur.observe(el);
    if (el.firstElementChild) observateur.observe(el.firstElementChild);
    return () => observateur.disconnect();
  }, [fil, suivi, colonne]);
}
