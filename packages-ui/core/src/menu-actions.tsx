import { type ReactNode, useId } from "react";
import { Icon, type IconName } from "./icons";
import { focusPremiereEntree, navigationMenu, useMenuUnique } from "./menuUnique";

export type ActionMenu = {
  icon: IconName;
  label: string;
  onClick: () => void;
  disabled?: boolean;
  danger?: boolean;
};

/** Place gardée sous le bouton : au-delà, le menu s'ouvre vers le haut. */
const HAUTEUR_ENTREE = 40;
const LARGEUR = 260;

/**
 * Le bouton « … » en bout de ligne. Une ligne ne montre qu'une action ; les
 * autres attendent ici, à la souris comme au clavier.
 */
export function MenuActions({
  label,
  actions,
  poser,
  className = "lo-icone",
}: {
  label: string;
  actions: ActionMenu[];
  /** Où dessiner le menu : hors de la liste, qui couperait ce qui la dépasse. */
  poser: (menu: ReactNode) => ReactNode;
  className?: string;
}) {
  const { menu, ouvrir, fermer } = useMenuUnique<{ x: number; y: number }>();
  const id = useId();
  if (actions.length === 0) return null;

  function basculer(bouton: HTMLButtonElement) {
    if (menu) {
      fermer();
      return;
    }
    const r = bouton.getBoundingClientRect();
    const hauteur = actions.length * HAUTEUR_ENTREE + 12;
    const dessous = r.bottom + 6 + hauteur < window.innerHeight;
    ouvrir({
      x: Math.max(8, Math.min(r.right - LARGEUR, window.innerWidth - LARGEUR - 8)),
      y: dessous ? r.bottom + 6 : Math.max(8, r.top - hauteur - 6),
    });
  }

  return (
    <>
      <button
        type="button"
        id={id}
        className={className}
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={menu !== null}
        data-menu-trigger
        onClick={(e) => basculer(e.currentTarget)}
      >
        <Icon name="dots-three" size={18} />
      </button>
      {menu &&
        poser(
          <div
            className="locaryn-ctx lo-menu"
            style={{ top: menu.y, left: menu.x, width: LARGEUR }}
            role="menu"
            tabIndex={-1}
            aria-labelledby={id}
            ref={focusPremiereEntree}
            onKeyDown={navigationMenu}
          >
            {actions.map((a) => (
              <button
                key={a.label}
                type="button"
                role="menuitem"
                className="locaryn-ctx-item"
                data-danger={a.danger}
                disabled={a.disabled}
                onClick={() => {
                  fermer();
                  a.onClick();
                }}
              >
                <Icon name={a.icon} size={15} /> {a.label}
              </button>
            ))}
          </div>,
        )}
    </>
  );
}
