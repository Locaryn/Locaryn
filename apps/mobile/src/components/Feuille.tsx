import { Icon } from "@locaryn/ui-core";
import { type KeyboardEvent, type ReactNode, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useCoucheRetour } from "../lib/navigation";

type Props = {
  titre: string;
  /** Sous le titre : de quoi il est question. */
  precision?: string;
  onFermer: () => void;
  /** Revenir à l'étape d'avant, dans une feuille qui en a plusieurs. */
  onRetour?: () => void;
  children: ReactNode;
  /** Les actions, toujours à portée de pouce sous le contenu qui défile. */
  pied?: ReactNode;
};

/** Au-delà, lâcher la feuille la ferme. */
const SEUIL_PX = 90;
const ARRETS = "button:not(:disabled),input:not([hidden]),select,textarea,a[href]";

/** Garder la tabulation dans la feuille : derrière, rien n'est atteignable. */
function garderDedans(e: KeyboardEvent<HTMLElement>): void {
  if (e.key !== "Tab") return;
  const arrets = [...e.currentTarget.querySelectorAll<HTMLElement>(ARRETS)];
  const bord = e.shiftKey ? arrets[0] : arrets[arrets.length - 1];
  if (document.activeElement !== bord && document.activeElement !== e.currentTarget) return;
  e.preventDefault();
  (e.shiftKey ? arrets[arrets.length - 1] : arrets[0])?.focus();
}

/** Tirer la feuille vers le bas par sa poignée. */
function useTirer(fermer: () => void) {
  const feuille = useRef<HTMLDivElement>(null);
  const depart = useRef<number | null>(null);
  const ecart = useRef(0);
  const bouger = (y: number) => {
    ecart.current = y;
    if (feuille.current) feuille.current.style.transform = y > 0 ? `translateY(${y}px)` : "";
  };
  const lacher = () => {
    if (depart.current === null) return;
    depart.current = null;
    if (ecart.current > SEUIL_PX) fermer();
    else bouger(0);
  };
  const poignee = {
    onPointerDown: (e: React.PointerEvent<HTMLElement>) => {
      if ((e.target as HTMLElement).closest("button")) return;
      depart.current = e.clientY;
      e.currentTarget.setPointerCapture(e.pointerId);
    },
    onPointerMove: (e: React.PointerEvent) => {
      if (depart.current !== null) bouger(Math.max(0, e.clientY - depart.current));
    },
    onPointerUp: lacher,
    onPointerCancel: lacher,
  };
  return { feuille, poignee };
}

/**
 * La feuille du bas : menus, formulaires, confirmations. Tout ce qui s'ouvre
 * par-dessus un écran passe par elle — un seul geste pour fermer (la poignée,
 * le voile, le retour d'Android), une seule place pour les actions.
 */
export function Feuille({ titre, precision, onFermer, onRetour, children, pied }: Props) {
  const [sort, setSort] = useState(false);
  const fermer = () => setSort(true);
  const { feuille, poignee } = useTirer(fermer);
  const id = useId();
  useCoucheRetour(true, onFermer);

  useEffect(() => {
    const avant = document.activeElement;
    feuille.current?.focus({ preventScroll: true });
    return () => {
      if (avant instanceof HTMLElement && avant.isConnected) avant.focus({ preventScroll: true });
    };
  }, [feuille]);

  return createPortal(
    <div className="lm-voile" data-sort={sort}>
      <button type="button" className="lm-voile-fond" tabIndex={-1} aria-hidden onClick={fermer} />
      <div
        ref={feuille}
        className="lm-feuille"
        role="dialog"
        aria-modal="true"
        aria-labelledby={id}
        tabIndex={-1}
        onKeyDown={(e) => {
          garderDedans(e);
          if (e.key === "Escape") fermer();
        }}
        onAnimationEnd={(e) => {
          if (sort && e.target === e.currentTarget) onFermer();
        }}
      >
        <div className="lm-feuille-tete" {...poignee}>
          <span className="lm-feuille-poignee" aria-hidden />
          {onRetour && (
            <button
              type="button"
              className="lo-icone"
              onClick={onRetour}
              aria-label="Étape d'avant"
            >
              <Icon name="back" size={20} />
            </button>
          )}
          <div className="lm-feuille-titres">
            <h2 id={id}>{titre}</h2>
            {precision && <p>{precision}</p>}
          </div>
          <button type="button" className="lo-icone" onClick={fermer} aria-label="Fermer">
            <Icon name="close" size={20} />
          </button>
        </div>
        <div className="lm-feuille-corps">{children}</div>
        {pied && <div className="lm-feuille-pied">{pied}</div>}
      </div>
    </div>,
    document.body,
  );
}
