import { type RefObject, useEffect } from "react";
import type { RubriqueId } from "./rubriques";

/**
 * Où l'on en était dans les réglages. L'écran est démonté dès qu'on en ouvre
 * un autre : gardé ici, on retrouve sa place en y revenant.
 */
export const positionReglages: { rubrique: RubriqueId; volet: boolean; defilement: number } = {
  rubrique: "profile",
  volet: false,
  defilement: 0,
};

/** Temps laissé à un volet pour lire ses données et reprendre sa hauteur. */
const ATTENTE_MS = 2500;
const GESTES = ["wheel", "pointerdown", "touchstart", "keydown"] as const;

/**
 * Remet le volet au défilement gardé, puis le suit.
 *
 * Les lignes arrivent après le volet : tant qu'il est trop court, chaque
 * agrandissement rapproche du but. Le premier geste de la personne l'emporte.
 */
export function useDefilementGarde(
  volet: RefObject<HTMLElement | null>,
  rubrique: RubriqueId,
): void {
  useEffect(() => {
    const element = volet.current;
    // Une rubrique montrée faute de mieux n'efface pas la place gardée.
    if (!element || positionReglages.rubrique !== rubrique) return;
    const but = positionReglages.defilement;
    let enReprise = but > 0;
    const finir = () => {
      enReprise = false;
      taille.disconnect();
    };
    const reprendre = () => {
      if (!enReprise) return;
      element.scrollTop = but;
      if (Math.abs(element.scrollTop - but) <= 1) finir();
    };
    const taille = new ResizeObserver(reprendre);
    for (const enfant of element.children) taille.observe(enfant);
    reprendre();
    const suivre = () => {
      if (!enReprise) positionReglages.defilement = element.scrollTop;
    };
    const fin = window.setTimeout(finir, ATTENTE_MS);
    element.addEventListener("scroll", suivre, { passive: true });
    for (const g of GESTES) window.addEventListener(g, finir, { passive: true });
    return () => {
      window.clearTimeout(fin);
      finir();
      element.removeEventListener("scroll", suivre);
      for (const g of GESTES) window.removeEventListener(g, finir);
    };
  }, [volet, rubrique]);
}
