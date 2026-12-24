import { type ActionMenu, MenuActions as MenuPartage } from "@locaryn/ui-core";
import type { ReactNode } from "react";
import { createPortal } from "react-dom";

interface Props {
  titre: string;
  aide?: ReactNode;
  /** La seule action pleine de l'écran. */
  action?: ReactNode;
  children: ReactNode;
}

/** Un écran de listes : un titre, une phrase, et des lignes. */
export function Page({ titre, aide, action, children }: Props) {
  return (
    <div className="web-page">
      <div className="lo-page">
        <header className="lo-page-tete">
          <div className="lo-regle-texte">
            <h2>{titre}</h2>
            {aide && <p className="lo-regle-aide">{aide}</p>}
          </div>
          {action}
        </header>
        {children}
      </div>
    </div>
  );
}

/** Le bouton « … » d'une ligne. */
export function MenuActions(props: { label: string; actions: ActionMenu[]; className?: string }) {
  return <MenuPartage {...props} poser={(menu) => createPortal(menu, document.body)} />;
}
