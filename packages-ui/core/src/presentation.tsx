/**
 * La présentation du premier lancement, commune au bureau, au téléphone et au
 * web.
 *
 * Chaque application donne ses étapes : une scène animée, un titre, deux
 * phrases. Les scènes illustrent ce qui surprend dans Locaryn — un modèle qui
 * tourne sur la machine, un dossier de travail choisi au départ, des niveaux
 * de permission, une conversation qu'on glisse vers la corbeille. Le
 * mouvement reste calme et se fige quand le système demande moins
 * d'animations. Les scènes vivent dans `presentation-scenes.tsx`, la matière
 * dans `packages-ui/tokens/presentation.css`.
 */

import {
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
  type TouchEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { garderDedans } from "./garder-focus";
import { type PresentationScene, Scene } from "./presentation-scenes";
import { useCoucheRetour } from "./retour";

/** En deçà, un doigt qui bouge n'est pas un glissement. */
const GLISSER_PX = 48;

export type { PresentationScene };

export interface PresentationStep {
  scene: PresentationScene;
  title: string;
  body: string;
}

interface Props {
  steps: PresentationStep[];
  /** Clé de stockage : une fois vue, la présentation ne revient plus seule. */
  storageKey: string;
  /** Rejouer depuis les réglages, même déjà vue. */
  forceOpen?: boolean;
  onClose?: () => void;
  /** Le bouton retour du système recule d'une étape (téléphone). Il s'appuie
   *  sur l'historique : à n'activer qu'une fois celui-ci en place. */
  retourSysteme?: boolean;
}

/** Déjà vue ? Un stockage indisponible (navigation privée) vaut « jamais vue ». */
function dejaVue(key: string): boolean {
  try {
    return window.localStorage.getItem(key) === "1";
  } catch {
    return false;
  }
}

function retenir(key: string): void {
  try {
    window.localStorage.setItem(key, "1");
  } catch {
    // Sans stockage, elle reviendra au prochain lancement : rien de grave.
  }
}

export function Presentation(props: Props) {
  const { steps, storageKey, forceOpen = false, onClose, retourSysteme = false } = props;
  const [ouverte, setOuverte] = useState(() => forceOpen || !dejaVue(storageKey));

  useEffect(() => {
    if (forceOpen) setOuverte(true);
  }, [forceOpen]);

  const fermer = useCallback(() => {
    retenir(storageKey);
    setOuverte(false);
    onClose?.();
  }, [storageKey, onClose]);

  if (!ouverte || steps.length === 0) return null;
  return <Fenetre steps={steps} retourSysteme={retourSysteme} onFermer={fermer} />;
}

/** Glisser d'un doigt : vers la gauche on avance, vers la droite on revient. */
function useGlisser(suivant: () => void, precedent: () => void) {
  const touche = useRef<number | null>(null);
  return {
    onTouchStart: (e: TouchEvent) => {
      touche.current = e.touches[0]?.clientX ?? null;
    },
    onTouchEnd: (e: TouchEvent) => {
      const depart = touche.current;
      const fin = e.changedTouches[0]?.clientX;
      touche.current = null;
      if (depart === null || fin === undefined || Math.abs(fin - depart) < GLISSER_PX) return;
      if (fin < depart) suivant();
      else precedent();
    },
  };
}

/**
 * Le focus entre dans la fenêtre à l'ouverture, et revient d'où il était à la
 * fermeture. Une étape peut emporter le bouton qui l'avait (« Précédent », en
 * revenant à la première) : la fenêtre le reprend, sans quoi le clavier
 * agirait sur l'application derrière.
 */
function useFocusDedans(fenetre: RefObject<HTMLElement>, index: number): void {
  useEffect(() => {
    const avant = document.activeElement;
    return () => {
      if (avant instanceof HTMLElement && avant.isConnected) avant.focus({ preventScroll: true });
    };
  }, []);
  // biome-ignore lint/correctness/useExhaustiveDependencies: c'est le changement d'étape qui compte.
  useEffect(() => {
    if (!fenetre.current?.contains(document.activeElement)) {
      fenetre.current?.focus({ preventScroll: true });
    }
  }, [fenetre, index]);
}

type Gestes = { suivant: () => void; precedent: () => void; onFermer: () => void };

/** Le clavier de la fenêtre : Entrée et les flèches changent d'étape, Échap ferme. */
function surTouche(e: KeyboardEvent<HTMLElement>, gestes: Gestes): void {
  garderDedans(e);
  const surBouton = (e.target as HTMLElement).closest("button") !== null;
  if (e.key === "Escape") gestes.onFermer();
  // Entrée sur un bouton appuie sur ce bouton, pas sur « Suivant ».
  else if (e.key === "ArrowRight" || (e.key === "Enter" && !surBouton)) gestes.suivant();
  else if (e.key === "ArrowLeft") gestes.precedent();
  else return;
  // La touche a servi : ni l'écran derrière, ni ce qui reprend le focus.
  e.preventDefault();
  e.stopPropagation();
}

/** Une étape franchie : le retour du système la défait. */
function EtapeFranchie({ onRetour }: { onRetour: () => void }) {
  useCoucheRetour(true, onRetour);
  return null;
}

interface PropsFenetre {
  steps: PresentationStep[];
  retourSysteme: boolean;
  onFermer: () => void;
}

function Fenetre({ steps, retourSysteme, onFermer }: PropsFenetre) {
  const [index, setIndex] = useState(0);
  const fenetre = useRef<HTMLDivElement>(null);
  const suivant = () => (index === steps.length - 1 ? onFermer() : setIndex(index + 1));
  const precedent = () => setIndex((i) => Math.max(0, i - 1));
  const glisser = useGlisser(suivant, precedent);
  const rang = { index, total: steps.length };
  useFocusDedans(fenetre, index);
  return (
    <div
      ref={fenetre}
      className="lo-pres"
      role="dialog"
      aria-modal="true"
      aria-label="Présentation de Locaryn"
      tabIndex={-1}
      onKeyDown={(e) => surTouche(e, { suivant, precedent, onFermer })}
      {...glisser}
    >
      {retourSysteme &&
        Array.from({ length: index }, (_, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: les étapes sont fixes, l'indice est leur identité.
          <EtapeFranchie key={i} onRetour={precedent} />
        ))}
      <button type="button" className="lo-pres-skip" onClick={onFermer}>
        Passer
      </button>
      <div className="lo-pres-card">
        <Etape etape={steps[index]} index={index}>
          <Controles {...rang} onGo={setIndex} onPrev={precedent} onNext={suivant} />
        </Etape>
      </div>
    </div>
  );
}

/** La scène et son texte, rejoués à chaque étape. Les commandes restent en
 *  place à côté : remontées avec eux, elles perdaient le focus à chaque pas. */
function Etape({
  etape,
  index,
  children,
}: {
  etape: PresentationStep;
  index: number;
  children: ReactNode;
}) {
  return (
    <>
      <div className="lo-pres-stage" key={`scene-${index}`} aria-hidden="true">
        <Scene name={etape.scene} />
      </div>
      <div>
        <div aria-live="polite">
          <div className="lo-pres-text" key={`texte-${index}`}>
            <h2 className="lo-pres-title">{etape.title}</h2>
            <p className="lo-pres-body">{etape.body}</p>
          </div>
        </div>
        {children}
      </div>
    </>
  );
}

function Controles({
  index,
  total,
  onGo,
  onPrev,
  onNext,
}: {
  index: number;
  total: number;
  onGo: (i: number) => void;
  onPrev: () => void;
  onNext: () => void;
}) {
  return (
    <div className="lo-pres-controls">
      <div className="lo-pres-dots" role="tablist" aria-label="Étapes">
        {Array.from({ length: total }, (_, i) => (
          <button
            // biome-ignore lint/suspicious/noArrayIndexKey: les étapes sont fixes, l'indice est leur identité.
            key={i}
            type="button"
            role="tab"
            aria-selected={i === index}
            aria-label={`Étape ${i + 1}`}
            className="lo-pres-dot"
            data-state={i < index ? "done" : i === index ? "now" : "todo"}
            onClick={() => onGo(i)}
          />
        ))}
      </div>
      <div className="lo-pres-buttons">
        {index > 0 && (
          <button type="button" className="lo-pres-btn" onClick={onPrev}>
            Précédent
          </button>
        )}
        <button type="button" className="lo-pres-btn locaryn-btn-primary" onClick={onNext}>
          {index === total - 1 ? "Commencer" : "Suivant"}
        </button>
      </div>
    </div>
  );
}
