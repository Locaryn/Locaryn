import { useCoucheRetour } from "@locaryn/ui-core";
import { type ReactNode, useLayoutEffect, useRef, useState } from "react";

interface Props {
  /** Ce qu'un lecteur d'écran annonce en entrant. */
  label: string;
  className?: string;
  onFermer: () => void;
  children: ReactNode;
}

/**
 * Une fenêtre au-dessus de la page. C'est le `<dialog>` du navigateur : il
 * garde le focus dedans, rend la page derrière inerte et ferme sur Échap. Le
 * retour du navigateur la ferme aussi, avant de changer de page.
 */
export function Fenetre({ label, className = "web-fenetre", onFermer, children }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  useCoucheRetour(true, onFermer);
  useLayoutEffect(() => {
    const dialogue = ref.current;
    dialogue?.showModal();
    return () => dialogue?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className={className}
      aria-label={label}
      onCancel={(e) => {
        e.preventDefault();
        onFermer();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onFermer();
      }}
    >
      {children}
    </dialog>
  );
}

interface PropsConfirmation {
  titre: string;
  message: string;
  /** Le verbe de l'action : « Supprimer ». */
  action: string;
  onConfirmer: () => Promise<void>;
  onFermer: () => void;
}

/** Avant ce qui ne se rattrape pas. L'action seule peut échouer : la fenêtre reste. */
export function Confirmation(props: PropsConfirmation) {
  const { titre, message, action, onConfirmer, onFermer } = props;
  const [occupe, setOccupe] = useState(false);
  return (
    <Fenetre label={titre} onFermer={onFermer}>
      <div className="web-fenetre-corps">
        <h2>{titre}</h2>
        <p>{message}</p>
        <div className="lo-fin">
          <button type="button" className="locaryn-btn-ghost" onClick={onFermer}>
            Annuler
          </button>
          <button
            type="button"
            className="locaryn-btn-ghost web-danger"
            disabled={occupe}
            onClick={() => {
              setOccupe(true);
              void onConfirmer().finally(onFermer);
            }}
          >
            {action}
          </button>
        </div>
      </div>
    </Fenetre>
  );
}
