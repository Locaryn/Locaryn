import { Icon, type IconName } from "@locaryn/ui-core";
import { focusPremiereEntree, navigationMenu, useMenuUnique } from "../../lib/menuUnique";

export interface EntreeDeMenu {
  nom: string;
  icone: IconName;
  faire: () => void;
}

/** Les entrées d'un menu : chacune le ferme, puis agit. */
export function EntreesDeMenu({
  entrees,
  fermer,
}: { entrees: EntreeDeMenu[]; fermer: () => void }) {
  return entrees.map((e) => (
    <button
      key={e.nom}
      type="button"
      role="menuitem"
      className="locaryn-ctx-item lc-menu-item"
      onClick={() => {
        fermer();
        e.faire();
      }}
    >
      <Icon name={e.icone} size={16} />
      {e.nom}
    </button>
  ));
}

/** Le menu « ⋯ » de la barre du haut. `groupes` : un filet sépare chacun. */
export function MenuDeLaBarre({ groupes }: { groupes: EntreeDeMenu[][] }) {
  const { menu, ouvrir, fermer } = useMenuUnique<{ haut: number; droite: number }>();
  return (
    <>
      <button
        type="button"
        className="lw-icon-btn"
        aria-label="Plus d'actions"
        title="Plus d'actions"
        aria-haspopup="menu"
        aria-expanded={menu !== null}
        data-menu-trigger=""
        onClick={(e) => {
          if (menu) return fermer();
          const r = e.currentTarget.getBoundingClientRect();
          ouvrir({ haut: r.bottom + 6, droite: Math.max(8, window.innerWidth - r.right) });
        }}
      >
        <Icon name="dots-three" size={20} />
      </button>
      {menu && (
        <div
          ref={focusPremiereEntree}
          className="locaryn-ctx"
          role="menu"
          tabIndex={-1}
          style={{ top: menu.haut, right: menu.droite }}
          onKeyDown={navigationMenu}
        >
          {groupes
            .filter((g) => g.length > 0)
            .map((groupe) => (
              <div key={groupe[0].nom} className="lc-menu-groupe">
                <EntreesDeMenu entrees={groupe} fermer={fermer} />
              </div>
            ))}
        </div>
      )}
    </>
  );
}
