import { type ReactNode, useRef } from "react";
import { useFenetreModale } from "../hooks/useFenetreModale";

type Props = {
  className: string;
  /** Ce que le lecteur d'écran annonce en entrant. */
  label: string;
  onFermer: () => void;
  children: ReactNode;
};

/**
 * La carte d'une fenêtre qui garde son propre voile : montée avec elle, elle
 * prend le clavier (focus, Tab, Échap) par `useFenetreModale`.
 */
export function CarteModale({ className, label, onFermer, children }: Props) {
  const carte = useRef<HTMLDivElement>(null);
  useFenetreModale(carte, onFermer);
  return (
    <div
      ref={carte}
      className={className}
      role="dialog"
      aria-modal="true"
      aria-label={label}
      tabIndex={-1}
    >
      {children}
    </div>
  );
}
