import { useEffect } from "react";

/** Temps laissé à un volet pour lire ses données et dessiner ses lignes. */
const ATTENTE_MS = 2500;

function montrer(ligne: HTMLElement): void {
  // Une ligne rangée dans un repli s'ouvre avec lui.
  for (let e: Element | null = ligne; e; e = e.parentElement) {
    if (e instanceof HTMLDetailsElement) e.open = true;
  }
  ligne.scrollIntoView({ block: "center" });
  ligne.dataset.trouve = "true";
  ligne.addEventListener("animationend", () => delete ligne.dataset.trouve, { once: true });
  // Le focus va à la ligne, jamais à sa commande : Entrée, encore enfoncée ou
  // répétée, aurait basculé l'interrupteur ou lancé le nettoyage. Tab y mène.
  ligne.tabIndex = -1;
  ligne.addEventListener("blur", () => ligne.removeAttribute("tabindex"), { once: true });
  ligne.focus({ preventScroll: true });
}

/**
 * Amène à l'écran le réglage choisi dans la recherche, dès que son volet l'a
 * dessiné. `cible.fois` distingue deux demandes du même réglage.
 */
export function useReglageCible(cible: { nom: string; fois: number } | null): void {
  useEffect(() => {
    if (!cible) return;
    const selecteur = `[data-reglage="${CSS.escape(cible.nom)}"]`;
    const chercher = () => {
      const ligne = document.querySelector<HTMLElement>(selecteur);
      if (!ligne) return false;
      montrer(ligne);
      return true;
    };
    if (chercher()) return;
    const observateur = new MutationObserver(() => {
      if (chercher()) observateur.disconnect();
    });
    observateur.observe(document.body, { childList: true, subtree: true });
    const fin = window.setTimeout(() => observateur.disconnect(), ATTENTE_MS);
    return () => {
      window.clearTimeout(fin);
      observateur.disconnect();
    };
  }, [cible]);
}
