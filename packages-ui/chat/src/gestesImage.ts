import { type PointerEvent, type RefObject, useRef } from "react";

// Les gestes du doigt sur l'image en grand : balayer pour changer d'image,
// tirer vers le bas pour refermer, pincer ou toucher deux fois pour grossir.

/** Au-delà, lâcher change d'image ou referme. */
const SEUIL_PX = 70;
/** En deçà, le doigt n'a pas bougé : c'est un appui. */
const JEU_PX = 8;
const DOUBLE_MS = 300;
const ECHELLE_MAX = 4;
const ECHELLE_DOUBLE = 2.5;

type Point = { x: number; y: number };
type Vue = Point & { echelle: number };
/** Ce que fait le geste : changer d'image, refermer, ou déplacer l'image grossie. */
type Sens = "cote" | "bas" | "libre";
/** L'état au moment où un doigt s'est posé ou levé : les écarts en partent. */
type Depart = { vue: Vue; milieu: Point; ecart: number; bras: Point };
type Etat = {
  image: HTMLElement | null;
  doigts: Map<number, Point>;
  vue: Vue;
  depart: Depart | null;
  sens: Sens | null;
  bouge: boolean;
  appui: number;
};

const REPOS: Vue = { x: 0, y: 0, echelle: 1 };
const borner = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

function milieuDe(doigts: Point[]): Point {
  const somme = doigts.reduce((s, d) => ({ x: s.x + d.x, y: s.y + d.y }), { x: 0, y: 0 });
  return { x: somme.x / doigts.length, y: somme.y / doigts.length };
}

function ecartDe([a, b]: Point[]): number {
  return a && b ? Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)) : 0;
}

function poser(e: Etat, vue: Vue, anime: boolean): void {
  e.vue = vue;
  if (!e.image) return;
  e.image.style.transition = anime ? "transform var(--dur-med) var(--ease-out)" : "";
  const { x, y, echelle } = vue;
  e.image.style.transform =
    vue === REPOS ? "" : `translate(${x}px, ${y}px) scale(${echelle.toFixed(3)})`;
}

/** Repartir d'ici : le nombre de doigts vient de changer. */
function repartir(e: Etat): void {
  const doigts = [...e.doigts.values()];
  const cadre = e.image?.getBoundingClientRect();
  if (doigts.length === 0 || !cadre) {
    e.depart = null;
    return;
  }
  const milieu = milieuDe(doigts);
  const centre = { x: cadre.left + cadre.width / 2, y: cadre.top + cadre.height / 2 };
  const bras = { x: milieu.x - centre.x, y: milieu.y - centre.y };
  e.depart = { vue: e.vue, milieu, ecart: ecartDe(doigts), bras };
}

function sensDe(e: Etat, dx: number, dy: number): Sens | null {
  if (e.doigts.size > 1 || e.vue.echelle > 1) return "libre";
  if (e.sens) return e.sens;
  if (Math.hypot(dx, dy) < JEU_PX) return null;
  return Math.abs(dx) > Math.abs(dy) ? "cote" : "bas";
}

function suivre(e: Etat): void {
  if (!e.depart) return;
  const doigts = [...e.doigts.values()];
  const { vue, milieu, ecart, bras } = e.depart;
  const ici = milieuDe(doigts);
  const dx = ici.x - milieu.x;
  const dy = ici.y - milieu.y;
  e.sens = sensDe(e, dx, dy);
  if (!e.sens) return;
  e.bouge = true;
  if (e.sens === "cote") poser(e, { ...REPOS, x: dx }, false);
  else if (e.sens === "bas") poser(e, { ...REPOS, y: Math.max(0, dy) }, false);
  else {
    const voulue = ecart ? (vue.echelle * ecartDe(doigts)) / ecart : vue.echelle;
    const echelle = borner(voulue, 1, ECHELLE_MAX);
    // Le point sous les doigts y reste pendant que l'image grossit.
    const reste = 1 - echelle / vue.echelle;
    const x = vue.x + dx + bras.x * reste;
    poser(e, { x, y: vue.y + dy + bras.y * reste, echelle }, false);
  }
}

/** Une image grossie ne quitte pas l'écran ; une image à sa taille y revient. */
function ranger(e: Etat): void {
  const cadre = e.image?.getBoundingClientRect();
  if (!cadre || e.vue.echelle < 1.05) {
    poser(e, REPOS, true);
    return;
  }
  const largeur = Math.max(0, (cadre.width - window.innerWidth) / 2);
  const hauteur = Math.max(0, (cadre.height - window.innerHeight) / 2);
  const x = borner(e.vue.x, -largeur, largeur);
  poser(e, { ...e.vue, x, y: borner(e.vue.y, -hauteur, hauteur) }, true);
}

/** Deux appuis de suite au même endroit : grossir, ou revenir. */
function appuyer(e: Etat, ici: Point, quand: number): void {
  const double = quand - e.appui < DOUBLE_MS;
  e.appui = double ? 0 : quand;
  if (!double) return;
  if (e.vue.echelle > 1) {
    poser(e, REPOS, true);
    return;
  }
  const cadre = e.image?.getBoundingClientRect();
  if (!cadre) return;
  const reste = 1 - ECHELLE_DOUBLE;
  const x = (ici.x - cadre.left - cadre.width / 2) * reste;
  const y = (ici.y - cadre.top - cadre.height / 2) * reste;
  poser(e, { x, y, echelle: ECHELLE_DOUBLE }, true);
  ranger(e);
}

type Options = {
  image: RefObject<HTMLElement>;
  onFermer: () => void;
  /** L'image d'à côté : 1 la suivante, -1 la précédente. Absent s'il n'y en a qu'une. */
  onAutre?: (pas: 1 | -1) => void;
};

/** Les écouteurs à poser sur la scène. Seul le doigt compte, pas la souris. */
export function useGestesImage({ image, onFermer, onAutre }: Options) {
  const etat = useRef<Etat>({
    image: null,
    doigts: new Map(),
    vue: REPOS,
    depart: null,
    sens: null,
    bouge: false,
    appui: 0,
  });

  function finir(e: Etat, ici: Point, quand: number) {
    const { x, y } = e.vue;
    if (!e.bouge) appuyer(e, ici, quand);
    else if (e.sens === "bas" && y > SEUIL_PX) onFermer();
    else if (e.sens === "cote" && onAutre && Math.abs(x) > SEUIL_PX) onAutre(x < 0 ? 1 : -1);
    else ranger(e);
  }
  const lever = (ev: PointerEvent) => {
    const e = etat.current;
    if (!e.doigts.delete(ev.pointerId)) return;
    if (e.doigts.size > 0) repartir(e);
    else finir(e, { x: ev.clientX, y: ev.clientY }, ev.timeStamp);
  };

  return {
    onPointerDown: (ev: PointerEvent) => {
      if (ev.pointerType === "mouse") return;
      const e = etat.current;
      // Une autre image a pris la place : elle repart de sa taille.
      if (e.image !== image.current)
        Object.assign(e, { image: image.current, vue: REPOS, appui: 0 });
      if (e.doigts.size === 0) Object.assign(e, { sens: null, bouge: false });
      e.doigts.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
      repartir(e);
    },
    onPointerMove: (ev: PointerEvent) => {
      const e = etat.current;
      if (!e.doigts.has(ev.pointerId)) return;
      e.doigts.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
      suivre(e);
    },
    onPointerUp: lever,
    onPointerCancel: lever,
  };
}
