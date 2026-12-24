import { Icon } from "@locaryn/ui-core";
import type { ReactNode } from "react";

type Props = {
  title: string;
  onBack: () => void;
  /** Posé à droite de la barre : une action propre à l'écran. */
  action?: ReactNode;
  children: ReactNode;
};

/**
 * L'ossature commune des écrans secondaires : une seule barre, une seule façon
 * de revenir, un titre au même endroit.
 */
export function Screen({ title, onBack, action, children }: Props) {
  return (
    <div className="lm-ecran">
      <header className="lm-tete">
        <button type="button" className="lo-icone" onClick={onBack} aria-label="Revenir">
          <Icon name="back" size={22} />
        </button>
        <h1 className="lm-tete-titre">{title}</h1>
        {action}
      </header>
      <main className="lm-page">
        <div className="lm-colonne">{children}</div>
      </main>
    </div>
  );
}
