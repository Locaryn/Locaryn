import type { KeyboardEvent } from "react";

const ARRETS = "button:not(:disabled),input:not([hidden]),select,textarea,a[href]";

/** Garder la tabulation dans ce qui recouvre l'écran : derrière, rien n'est
 *  atteignable. À poser sur le `onKeyDown` de l'élément qui a pris le focus. */
export function garderDedans(e: KeyboardEvent<HTMLElement>): void {
  if (e.key !== "Tab") return;
  const arrets = [...e.currentTarget.querySelectorAll<HTMLElement>(ARRETS)];
  const bord = e.shiftKey ? arrets[0] : arrets[arrets.length - 1];
  if (document.activeElement !== bord && document.activeElement !== e.currentTarget) return;
  e.preventDefault();
  (e.shiftKey ? arrets[arrets.length - 1] : arrets[0])?.focus();
}
