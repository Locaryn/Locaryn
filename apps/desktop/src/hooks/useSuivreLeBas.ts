import { type Suivi, allerAuBas } from "@locaryn/ui-core";
import { type RefObject, useEffect } from "react";

/**
 * Garder le fil sur sa dernière ligne tant que `suivi` le demande.
 *
 * Le texte se dévoile plus lentement qu'il n'arrive : la colonne grandit encore
 * après le dernier événement du flux. On suit donc sa taille, pas les messages.
 * `colonne` change quand le contenu du fil est remplacé (accueil, squelette) ;
 * seul le fil suit : l'accueil, lui, se lit depuis son titre.
 */
export function useSuivreLeBas(
  fil: RefObject<HTMLElement | null>,
  suivi: RefObject<Suivi>,
  colonne: "accueil" | "squelette" | "fil",
): void {
  useEffect(() => {
    const el = fil.current;
    if (!el || colonne !== "fil") return;
    const observateur = new ResizeObserver(() => {
      if (suivi.current) allerAuBas(el, suivi.current);
    });
    observateur.observe(el);
    if (el.firstElementChild) observateur.observe(el.firstElementChild);
    return () => observateur.disconnect();
  }, [fil, suivi, colonne]);
}
