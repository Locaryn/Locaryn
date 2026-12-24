import { type KeyboardEvent as ReactKeyboardEvent, useCallback, useEffect, useState } from "react";

/**
 * Un seul menu contextuel ouvert à la fois dans toute l'application.
 *
 * Chaque composant garde son propre contenu de menu, mais l'ouverture passe par
 * ce module : ouvrir un menu ferme celui qui était ouvert ailleurs, et un clic
 * dehors, Échap, un défilement fait par l'utilisateur, un clic droit ailleurs
 * ou la perte du focus de la fenêtre les ferment tous — jamais le flux du
 * modèle.
 */

const DANS_UN_MENU = '[role="menu"], [data-menu-trigger]';

let fermeurCourant: (() => void) | null = null;
let ecouteursPoses = false;

/** Ferme le menu ouvert, où qu'il soit. */
export function fermerTousLesMenus(): void {
  const fermeur = fermeurCourant;
  fermeurCourant = null;
  fermeur?.();
}

/** Le bouton du menu ouvert. Absent quand un clic droit l'a ouvert sans bouton. */
function boutonDuMenu(): HTMLElement | null {
  return document.querySelector<HTMLElement>('[data-menu-trigger][aria-expanded="true"]');
}

/** Échap ferme le menu et lui seul : sans l'arrêt, l'écran ou la fenêtre qui
 *  le porte se fermait avec lui. Le focus revient au bouton du menu. */
function fermerAuClavier(e: KeyboardEvent): void {
  e.preventDefault();
  e.stopPropagation();
  const bouton = boutonDuMenu();
  fermerTousLesMenus();
  bouton?.focus();
}

/** Tab quitte le menu, qui se ferme. La touche garde son effet : elle repart du
 *  bouton du menu vers l'élément voisin. */
function quitterAuClavier(): void {
  const bouton = boutonDuMenu();
  const dedans = document.activeElement?.closest('[role="menu"]') != null;
  fermerTousLesMenus();
  if (dedans) bouton?.focus();
}

function estDansUnMenu(cible: EventTarget | null): boolean {
  return cible instanceof Element && cible.closest(DANS_UN_MENU) !== null;
}

function poserEcouteurs(): void {
  if (ecouteursPoses) return;
  ecouteursPoses = true;
  // Phase de capture : un nouveau clic droit ferme l'ancien menu avant que le
  // composant visé n'ouvre le sien.
  window.addEventListener(
    "mousedown",
    (e) => {
      if (!estDansUnMenu(e.target)) fermerTousLesMenus();
    },
    true,
  );
  window.addEventListener("contextmenu", () => fermerTousLesMenus(), true);
  // Défilement : seul le geste de l'utilisateur ferme le menu. L'événement
  // `scroll` partait aussi du fil du chat, que chaque jeton du modèle fait
  // redescendre : le menu disparaissait pendant toute la génération. La barre
  // de défilement saisie passe par `mousedown`, les touches par le menu, qui
  // a le focus.
  const surGesteDeDefilement = (e: Event): void => {
    if (!estDansUnMenu(e.target)) fermerTousLesMenus();
  };
  window.addEventListener("wheel", surGesteDeDefilement, { capture: true, passive: true });
  window.addEventListener("touchmove", surGesteDeDefilement, { capture: true, passive: true });
  window.addEventListener(
    "keydown",
    (e) => {
      if (!fermeurCourant) return;
      if (e.key === "Escape") fermerAuClavier(e);
      else if (e.key === "Tab") quitterAuClavier();
    },
    true,
  );
  window.addEventListener("blur", fermerTousLesMenus);
  window.addEventListener("resize", fermerTousLesMenus);
}

/** Le menu qui porte un élément : le sien, pas celui d'un cran au-dessus. */
function menuDe(element: Element): Element | null {
  return element.closest('[role="menu"]');
}

/** Les entrées actives d'un menu, dans l'ordre d'affichage, sans celles de ses
 *  sous-menus. */
function entrees(menu: HTMLElement): HTMLElement[] {
  return Array.from(menu.querySelectorAll<HTMLElement>('[role="menuitem"]:not(:disabled)')).filter(
    (entree) => menuDe(entree) === menu,
  );
}

/** Flèches, Début et Fin déplacent le focus d'une entrée à l'autre. */
export function navigationMenu(e: ReactKeyboardEvent<HTMLElement>): void {
  // La touche remonte d'un sous-menu, qui l'a déjà traitée.
  if (e.target instanceof Element && menuDe(e.target) !== e.currentTarget) return;
  const liste = entrees(e.currentTarget);
  if (liste.length === 0) return;
  const index = liste.indexOf(document.activeElement as HTMLElement);
  let cible: number | null = null;
  if (e.key === "ArrowDown") cible = (index + 1) % liste.length;
  else if (e.key === "ArrowUp") cible = (index <= 0 ? liste.length : index) - 1;
  else if (e.key === "Home") cible = 0;
  else if (e.key === "End") cible = liste.length - 1;
  if (cible === null) return;
  e.preventDefault();
  liste[cible]?.focus();
}

/** Place laissée entre un menu et le bord de la fenêtre. */
const MARGE = 8;

/** De combien décaler `debut..fin` pour tenir dans `taille` ; le début prime. */
function decalage(debut: number, fin: number, taille: number): number {
  const versLeBord = Math.min(0, taille - MARGE - fin);
  return Math.max(versLeBord, MARGE - debut);
}

/**
 * À poser en `ref` d'un panneau flottant : ramène dans la fenêtre ce qui en
 * dépasse. La mesure se fait avant l'affichage, sur la taille réelle — une
 * hauteur estimée laissait sortir les menus longs — et sans l'animation
 * d'entrée, qui part décalée.
 */
export function garderDansLaFenetre(panneau: HTMLElement | null): void {
  if (!panneau) return;
  panneau.style.animation = "none";
  panneau.style.translate = "";
  const r = panneau.getBoundingClientRect();
  const x = decalage(r.left, r.right, window.innerWidth);
  const y = decalage(r.top, r.bottom, window.innerHeight);
  if (x !== 0 || y !== 0) panneau.style.translate = `${x}px ${y}px`;
  panneau.style.animation = "";
}

/** À poser en `ref` du menu : le garde dans la fenêtre et donne le focus à sa
 *  première entrée. */
export function focusPremiereEntree(menu: HTMLElement | null): void {
  if (!menu) return;
  garderDansLaFenetre(menu);
  entrees(menu)[0]?.focus({ preventScroll: true });
}

/**
 * État d'un menu contextuel participant à la règle « un seul ouvert ».
 * `ouvrir` ferme d'abord celui d'un autre composant.
 */
export function useMenuUnique<T>(): {
  menu: T | null;
  ouvrir: (valeur: T) => void;
  fermer: () => void;
} {
  const [menu, setMenu] = useState<T | null>(null);

  useEffect(() => {
    poserEcouteurs();
  }, []);

  const fermer = useCallback(() => setMenu(null), []);

  const ouvrir = useCallback(
    (valeur: T) => {
      fermerTousLesMenus();
      fermeurCourant = fermer;
      setMenu(valeur);
    },
    [fermer],
  );

  // Un menu fermé par le composant lui-même ne doit plus être « le courant ».
  useEffect(() => {
    if (menu === null && fermeurCourant === fermer) fermeurCourant = null;
  }, [menu, fermer]);

  return { menu, ouvrir, fermer };
}
