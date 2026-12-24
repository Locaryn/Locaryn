import { type RefObject, useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import { type BlocPese, debutAncre, debutDeFenetre } from "../lib/fenetreDuFil";

/** Distance au haut du fil, en pixels, où les messages précédents arrivent. */
const SEUIL_DU_HAUT = 600;

export interface FenetreDuFil {
  /** Indice du premier bloc dessiné. */
  debut: number;
  /** Indice du premier bloc dessiné à l'ouverture : ceux d'avant sont venus en
   *  remontant, sans animation d'entrée. */
  debutInitial: number;
  /** Dessiner les messages précédents, sans déplacer ce qu'on lit. */
  montrerPlus: () => void;
  /** À appeler au défilement : complète le fil quand on approche du haut. */
  surDefilement: () => void;
}

/**
 * La part du fil réellement dessinée (voir `lib/fenetreDuFil`).
 *
 * `cle` : la conversation. En changer repart de la fin.
 */
export function useFenetreDuFil(
  blocs: BlocPese[],
  cle: string | null,
  fil: RefObject<HTMLDivElement | null>,
): FenetreDuFil {
  const [ancre, setAncre] = useState<{ cle: string | null; id: string; initial: string } | null>(
    null,
  );
  const mienne = ancre !== null && ancre.cle === cle ? ancre : null;
  const debut = useMemo(() => debutAncre(blocs, mienne?.id ?? null), [blocs, mienne?.id]);
  const debutInitial = useMemo(
    () => (mienne ? debutAncre(blocs, mienne.initial) : debut),
    [blocs, mienne, debut],
  );

  // L'ancre se pose au premier contenu, et se repose si le fil a été relu avec
  // d'autres identités.
  const premier = blocs[debut]?.id ?? null;
  useLayoutEffect(() => {
    if (premier !== null && mienne?.id !== premier) {
      setAncre({ cle, id: premier, initial: premier });
    }
  }, [premier, mienne?.id, cle]);

  /** Où se trouvait, à l'écran, le premier message dessiné. */
  const repere = useRef<{ element: Element; haut: number } | null>(null);

  const montrerPlus = useCallback(() => {
    if (debut === 0 || !mienne || repere.current) return;
    const element = fil.current?.querySelector("[data-premier-bloc]")?.nextElementSibling;
    if (element) repere.current = { element, haut: element.getBoundingClientRect().top };
    setAncre({ ...mienne, id: blocs[debutDeFenetre(blocs, debut)].id });
  }, [blocs, debut, mienne, fil]);

  // Avant l'affichage : ce qu'on lisait reste sous les yeux. Le navigateur s'en
  // charge parfois seul ; l'écart mesuré est alors nul.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `debut` n'est pas lu, il date l'arrivée des messages précédents.
  useLayoutEffect(() => {
    const r = repere.current;
    repere.current = null;
    if (!r || !fil.current || !r.element.isConnected) return;
    const ecart = r.element.getBoundingClientRect().top - r.haut;
    if (ecart !== 0) fil.current.scrollTop += ecart;
  }, [debut, fil]);

  const surDefilement = useCallback(() => {
    const el = fil.current;
    if (el && el.scrollTop < SEUIL_DU_HAUT && el.scrollHeight > el.clientHeight) montrerPlus();
  }, [fil, montrerPlus]);

  return { debut, debutInitial, montrerPlus, surDefilement };
}
