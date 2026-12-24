import { Icon } from "@locaryn/ui-core";
import { type ReactNode, useRef } from "react";
import { createPortal } from "react-dom";
import { useFenetreModale } from "../hooks/useFenetreModale";
import { useI18n } from "../lib/i18n";

type Props = {
  nom: string;
  sousTitre: string;
  onFermer: () => void;
  children: ReactNode;
};

/**
 * La fiche qui s'ouvre à droite : la liste reste en place, et l'on ne perd pas
 * de vue ce que l'on comparait.
 *
 * Portée dans `document.body` : `.locaryn-app` a un transform d'entrée, qui en
 * ferait le bloc conteneur de tout `position: fixed`.
 */
export function Tiroir({ nom, sousTitre, onFermer, children }: Props) {
  const { t } = useI18n();
  const tiroir = useRef<HTMLElement>(null);
  useFenetreModale(tiroir, onFermer);
  return createPortal(
    <div className="locaryn-drawer-layer">
      <button
        type="button"
        className="locaryn-drawer-scrim"
        aria-label="Fermer le détail"
        tabIndex={-1}
        onClick={onFermer}
      />
      <aside
        ref={tiroir}
        className="locaryn-drawer"
        role="dialog"
        aria-modal="true"
        tabIndex={-1}
        aria-label={t(`Détail de ${nom}`)}
      >
        <header className="locaryn-drawer-head">
          <div className="locaryn-drawer-ident">
            <h2 className="locaryn-drawer-name" data-no-translate>
              {nom}
            </h2>
            <span className="lo-regle-aide" data-no-translate>
              {sousTitre}
            </span>
          </div>
          <button type="button" className="lo-icone" aria-label="Fermer" onClick={onFermer}>
            <Icon name="close" size={16} />
          </button>
        </header>
        <div className="locaryn-drawer-body">{children}</div>
      </aside>
    </div>,
    document.body,
  );
}
