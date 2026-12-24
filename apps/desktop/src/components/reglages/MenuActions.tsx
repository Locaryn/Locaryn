import { type ActionMenu, MenuActions as MenuPartage } from "@locaryn/ui-core";
import { createPortal } from "react-dom";

export type { ActionMenu };

/** Le bouton « … » en bout de ligne, partagé avec le navigateur. */
export function MenuActions(props: { label: string; actions: ActionMenu[] }) {
  return <MenuPartage {...props} poser={(menu) => createPortal(menu, document.body)} />;
}
