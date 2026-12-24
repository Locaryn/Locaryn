import {
  Icon,
  type IconName,
  agrandir,
  replier,
  texteErreur,
  useGesteRetenu,
} from "@locaryn/ui-core";
import { type ReactNode, useEffect, useRef, useState } from "react";
import type { ImageOuverte } from "./ImagesDuMessage";
import { useGestesImage } from "./gestesImage";

/** Ce qu'on peut faire de l'image affichée. */
export type ActionImage = {
  icone: IconName;
  texte: string;
  /** Rend la phrase à montrer une fois l'action faite ; vide : rien à dire. */
  faire: () => Promise<string>;
  /** Le début de la phrase si l'action échoue. */
  echec: string;
};

/** Ferme en repliant l'image ; `ensuite` remplace le retour du focus. */
type Fermer = (ensuite?: () => void) => void;

interface Props extends ImageOuverte {
  /** Les images de la même réponse. */
  images: string[];
  actions: (index: number, fermer: Fermer) => ActionImage[];
  /** La fenêtre de l'application autour de l'image : voile, Échap, focus. */
  fenetre: (f: { fermer: Fermer; sort: boolean; contenu: ReactNode }) => ReactNode;
}

/** Garder la tabulation dans la visionneuse : derrière, rien n'est visible. */
function garderDedans(e: React.KeyboardEvent<HTMLElement>) {
  const arrets = [...e.currentTarget.querySelectorAll<HTMLElement>("button:not(:disabled)")];
  const bord = e.shiftKey ? arrets[0] : arrets[arrets.length - 1];
  const surLeBord = document.activeElement === bord || document.activeElement === e.currentTarget;
  if (!surLeBord || (!e.shiftKey && document.activeElement === e.currentTarget)) return;
  e.preventDefault();
  (e.shiftKey ? arrets[arrets.length - 1] : arrets[0])?.focus();
}

function Bouton(props: { icone: IconName; texte: string; onClick: () => void }) {
  return (
    <button type="button" className="locaryn-vision-action" onClick={props.onClick}>
      <Icon name={props.icone} size={17} />
      {props.texte}
    </button>
  );
}

function Miniatures(props: { images: string[]; index: number; onChoix: (i: number) => void }) {
  if (props.images.length < 2) return null;
  return (
    <div className="locaryn-vision-minis">
      {props.images.map((src, i) => (
        <button
          // L'indice : deux variantes peuvent être identiques.
          key={`${i}:${src}`}
          type="button"
          className="locaryn-vision-mini"
          aria-label={`Image ${i + 1} sur ${props.images.length}`}
          aria-current={i === props.index}
          onClick={() => props.onChoix(i)}
        >
          <img src={src} alt="" />
        </button>
      ))}
    </div>
  );
}

/**
 * L'ouverture et la fermeture de la visionneuse : l'image part de sa vignette,
 * que sa place vide remplace dans la conversation, et y retourne.
 */
function useVisionneuse({ depart, vignette, onFermer }: ImageOuverte) {
  const [index, setIndex] = useState(depart);
  const [taille, setTaille] = useState<{ l: number; h: number } | null>(null);
  const [sort, setSort] = useState(false);
  const cadre = useRef<HTMLDivElement>(null);
  const grande = useRef<HTMLImageElement>(null);
  const aller = useRef<Animation | null>(null);
  const partie = useRef(false);
  const vignetteRef = useRef(vignette);
  vignetteRef.current = vignette;
  const prete = taille !== null;

  useEffect(() => {
    cadre.current?.focus();
  }, []);

  // La taille connue, la grande image est à sa place : elle peut partir.
  useEffect(() => {
    if (!prete || partie.current || !grande.current) return;
    partie.current = true;
    aller.current = agrandir(grande.current, vignetteRef.current(depart));
  }, [prete, depart]);

  useEffect(() => {
    const place = prete ? vignetteRef.current(index) : null;
    if (!place) return;
    place.style.visibility = "hidden";
    return () => {
      place.style.visibility = "";
    };
  }, [index, prete]);

  /** `ensuite` remplace le retour du focus à la vignette. */
  async function fermer(ensuite?: () => void) {
    if (sort) return;
    setSort(true);
    const place = vignetteRef.current(index);
    if (grande.current) await replier(grande.current, place, aller.current);
    onFermer();
    if (place) place.style.visibility = "";
    if (ensuite) ensuite();
    else place?.focus({ preventScroll: true });
  }

  return { index, setIndex, taille, setTaille, sort, cadre, grande, fermer };
}

/**
 * Une image de la conversation, en grand : ce qu'on peut en faire dessous, et
 * les autres images de la même réponse à portée de flèche.
 */
export function Visionneuse({ images, actions, fenetre, ...ouverte }: Props) {
  const v = useVisionneuse(ouverte);
  const [retour, setRetour] = useState("");
  const fermer: Fermer = (ensuite) => void v.fermer(ensuite);

  const montrer = (i: number) => {
    setRetour("");
    v.setIndex((i + images.length) % images.length);
  };
  const lancer = (a: ActionImage) =>
    void a
      .faire()
      .then(setRetour)
      .catch((e: unknown) => setRetour(`${a.echec} : ${texteErreur(e)}`));

  function auClavier(e: React.KeyboardEvent<HTMLDivElement>) {
    if (e.key === "Tab") garderDedans(e);
    if (e.key === "ArrowRight") montrer(v.index + 1);
    if (e.key === "ArrowLeft") montrer(v.index - 1);
  }

  const contenu = (
    <div ref={v.cadre} className="locaryn-vision-cadre" tabIndex={-1} onKeyDown={auClavier}>
      <button
        type="button"
        className="locaryn-vision-action locaryn-vision-fermer"
        onClick={() => fermer()}
        aria-label="Fermer l'image"
        title="Fermer"
      >
        <Icon name="close" size={19} />
      </button>
      <Scene
        v={v}
        src={images[v.index]}
        total={images.length}
        onFermer={() => fermer()}
        onAller={(pas) => montrer(v.index + pas)}
      />
      <div className="locaryn-vision-bas">
        <div className="locaryn-vision-actions">
          {actions(v.index, fermer).map((a) => (
            <Bouton key={a.texte} icone={a.icone} texte={a.texte} onClick={() => lancer(a)} />
          ))}
        </div>
        <Miniatures images={images} index={v.index} onChoix={montrer} />
        <p className="locaryn-vision-retour" role="status">
          {retour}
        </p>
      </div>
    </div>
  );
  return <>{fenetre({ fermer, sort: v.sort, contenu })}</>;
}

function Scene(props: {
  v: ReturnType<typeof useVisionneuse>;
  src: string;
  total: number;
  onFermer: () => void;
  onAller: (pas: 1 | -1) => void;
}) {
  const { v, src, total, onFermer, onAller } = props;
  const scene = useRef<HTMLDivElement>(null);
  useGesteRetenu(scene, () => true);
  const gestes = useGestesImage({
    image: v.grande,
    onFermer,
    onAutre: total > 1 ? onAller : undefined,
  });
  return (
    <div
      ref={scene}
      className="locaryn-vision-scene"
      {...gestes}
      onClick={(e) => {
        if (e.target === e.currentTarget) onFermer();
      }}
    >
      <img
        key={v.index}
        ref={v.grande}
        className="locaryn-vision-image"
        src={src}
        alt={`Image ${v.index + 1} sur ${total}`}
        data-prete={v.taille !== null}
        style={
          v.taille
            ? ({
                "--ratio": v.taille.l / v.taille.h,
                "--large": `${v.taille.l * 2}px`,
              } as React.CSSProperties)
            : undefined
        }
        onLoad={(e) => {
          const i = e.currentTarget;
          v.setTaille({ l: i.naturalWidth || 1, h: i.naturalHeight || 1 });
        }}
      />
    </div>
  );
}
