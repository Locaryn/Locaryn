import { Icon, type IconName } from "@locaryn/ui-core";
import type { ReactNode } from "react";

type Props = {
  titre: string;
  texte?: ReactNode;
  icone?: IconName;
  onRetour?: () => void;
  onReglages?: () => void;
  children: ReactNode;
};

/** Les écrans d'avant la conversation : un titre, une phrase, une action. */
export function Porte({ titre, texte, icone, onRetour, onReglages, children }: Props) {
  return (
    <div className="lm-ecran">
      <header className="lm-tete">
        {onRetour && (
          <button type="button" className="lo-icone" onClick={onRetour} aria-label="Revenir">
            <Icon name="back" size={22} />
          </button>
        )}
        <span className="lm-tete-textes" />
        {onReglages && (
          <button type="button" className="lo-icone" onClick={onReglages} aria-label="Réglages">
            <Icon name="settings" size={22} />
          </button>
        )}
      </header>
      <main className="lm-page">
        <div className="lm-porte">
          {icone && <Icon name={icone} size={28} />}
          <h1>{titre}</h1>
          {texte && <p className="lm-texte">{texte}</p>}
          {children}
        </div>
      </main>
    </div>
  );
}
