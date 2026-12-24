import { type RefObject, useEffect, useRef, useState } from "react";

const ATTEIGNABLES =
  'a[href], button:not(:disabled), input:not(:disabled):not([type="hidden"]), select:not(:disabled), textarea:not(:disabled), summary, [tabindex="0"]';

/** Les fenêtres ouvertes, de la plus ancienne à celle du dessus. */
const pile: object[] = [];

/** Tab tourne dans la fenêtre au lieu de descendre dans la page derrière. */
function garderLeFocus(e: KeyboardEvent, fenetre: HTMLElement): void {
  const cibles = [...fenetre.querySelectorAll<HTMLElement>(ATTEIGNABLES)].filter(
    (c) => c.getClientRects().length > 0,
  );
  const actif = document.activeElement;
  const dedans = actif !== fenetre && fenetre.contains(actif);
  const bord = e.shiftKey ? cibles[0] : cibles.at(-1);
  if (dedans && actif !== bord) return;
  // Un menu ouvert depuis la fenêtre vit hors d'elle : il garde son clavier.
  if (!dedans && actif?.closest('[role="menu"]')) return;
  e.preventDefault();
  (e.shiftKey ? cibles.at(-1) : cibles[0])?.focus();
}

/**
 * Le clavier d'une fenêtre posée par-dessus l'écran : elle prend le focus en
 * s'ouvrant et le rend en se fermant, Tab y tourne, et Échap la ferme, elle
 * seule.
 *
 * Échap s'écoute sur le document, en phase de capture et pour la fenêtre du
 * dessus : la touche ferme une fenêtre à la fois, et ne descend pas jusqu'à
 * l'écran derrière, qui se fermait lui aussi.
 */
export function useFenetreModale(
  fenetre: RefObject<HTMLElement | null>,
  onFermer: () => void,
): void {
  const fermerRef = useRef(onFermer);
  fermerRef.current = onFermer;
  // Lu au premier rendu : un champ `autoFocus` l'a déjà pris quand l'effet passe.
  const [origine] = useState(() => document.activeElement);

  useEffect(() => {
    const element = fenetre.current;
    if (element && !element.contains(document.activeElement)) {
      element.focus({ preventScroll: true });
    }
    return () => {
      if (origine instanceof HTMLElement && origine.isConnected) {
        origine.focus({ preventScroll: true });
      }
    };
  }, [fenetre, origine]);

  useEffect(() => {
    const moi = {};
    pile.push(moi);
    const surTouche = (e: KeyboardEvent) => {
      if (pile.at(-1) !== moi) return;
      if (e.key === "Tab" && fenetre.current) garderLeFocus(e, fenetre.current);
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      fermerRef.current();
    };
    document.addEventListener("keydown", surTouche, true);
    return () => {
      document.removeEventListener("keydown", surTouche, true);
      const i = pile.indexOf(moi);
      if (i >= 0) pile.splice(i, 1);
    };
  }, [fenetre]);
}
