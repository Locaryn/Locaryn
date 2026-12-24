import { type RefObject, useEffect, useRef } from "react";

/**
 * Garder un geste du doigt pour soi. Sans cela, le navigateur prend un
 * balayage rapide pour un défilement lancé, et avale le toucher qui le suit :
 * le premier appui après le geste ne faisait rien.
 *
 * L'écouteur est posé à la main : ceux de React ne peuvent pas retenir
 * `touchmove`.
 */
export function useGesteRetenu(
  cible: RefObject<HTMLElement>,
  /** Ce mouvement est-il à nous ? Les autres (défiler) restent au navigateur. */
  aNous: (e: TouchEvent) => boolean,
): void {
  const juge = useRef(aNous);
  juge.current = aNous;
  useEffect(() => {
    const element = cible.current;
    if (!element) return;
    const retenir = (e: TouchEvent) => {
      if (e.cancelable && juge.current(e)) e.preventDefault();
    };
    element.addEventListener("touchmove", retenir, { passive: false });
    return () => element.removeEventListener("touchmove", retenir);
  }, [cible]);
}
