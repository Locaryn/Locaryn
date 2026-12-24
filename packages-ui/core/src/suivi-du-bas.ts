import { type RefObject, type UIEvent, useCallback, useEffect, useRef } from "react";
import { type Suivi, allerAuBas, nouveauSuivi, suivreDefilement } from "./defilement";

/**
 * Une zone qui reste sur sa dernière ligne à chaque nouveau `contenu`, tant que
 * la personne n'est pas remontée lire. `direct` faux : plus rien ne s'écrit, la
 * zone ne bouge plus d'elle-même.
 */
export function useColleAuBas<T extends HTMLElement>(
  contenu: unknown,
  direct = true,
): { ref: RefObject<T>; onScroll: (e: UIEvent<T>) => void } {
  const ref = useRef<T>(null);
  const suivi = useRef<Suivi>(nouveauSuivi());
  // biome-ignore lint/correctness/useExhaustiveDependencies: `contenu` n'est pas lu, il signale qu'il y a du nouveau à suivre.
  useEffect(() => {
    if (direct) allerAuBas(ref.current, suivi.current);
  }, [contenu, direct]);
  const onScroll = useCallback((e: UIEvent<T>) => {
    suivreDefilement(e.currentTarget, suivi.current);
  }, []);
  return { ref, onScroll };
}
