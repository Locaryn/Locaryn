// L'image qui s'agrandit depuis sa vignette, et y retourne.
//
// La grande image est déjà à sa place finale ; on la fait partir de la place de
// la vignette (position, taille et rognage), puis on laisse le compositeur
// l'amener. Rien n'est remis en page pendant le mouvement.

const ALLER_MS = 420;
const RETOUR_MS = 260;

function mouvementReduit(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** La grande image, posée exactement sur la vignette. */
function surLaVignette(grande: HTMLElement, vignette: HTMLElement): Keyframe | null {
  const v = vignette.getBoundingClientRect();
  const g = grande.getBoundingClientRect();
  if (!v.width || !v.height || !g.width || !g.height) return null;
  const echelle = Math.max(v.width / g.width, v.height / g.height);
  // Une vignette recadrée : le surplus se rogne, au lieu de déborder.
  const cote = (g.width - v.width / echelle) / 2;
  const haut = (g.height - v.height / echelle) / 2;
  const rayon = (Number.parseFloat(getComputedStyle(vignette).borderRadius) || 0) / echelle;
  const dx = v.left + v.width / 2 - (g.left + g.width / 2);
  const dy = v.top + v.height / 2 - (g.top + g.height / 2);
  return {
    transform: `translate(${dx}px, ${dy}px) scale(${echelle})`,
    clipPath: `inset(${haut}px ${cote}px round ${rayon}px)`,
  };
}

const EN_PLACE: Keyframe = { transform: "none", clipPath: "inset(0px 0px round 12px)" };

/** L'aller. Rend l'animation, pour pouvoir la rebrousser en chemin. */
export function agrandir(grande: HTMLElement, vignette: HTMLElement | null): Animation | null {
  const depart = vignette && !mouvementReduit() ? surLaVignette(grande, vignette) : null;
  if (!depart) return null;
  return grande.animate([depart, EN_PLACE], {
    duration: ALLER_MS,
    easing: "cubic-bezier(0.16, 1, 0.3, 1)",
  });
}

/** Le retour, depuis là où en est l'aller s'il n'est pas fini. */
export async function replier(
  grande: HTMLElement,
  vignette: HTMLElement | null,
  aller: Animation | null,
): Promise<void> {
  if (mouvementReduit()) return;
  if (aller?.playState === "running") {
    aller.updatePlaybackRate(-ALLER_MS / RETOUR_MS);
    await aller.finished;
    return;
  }
  vignette?.scrollIntoView({ block: "nearest" });
  // Un doigt a pu la déplacer ou la grossir : elle repart de là.
  const depart = { ...EN_PLACE, transform: grande.style.transform || "none" };
  grande.style.transition = "none";
  grande.style.transform = "";
  const arrivee = vignette ? surLaVignette(grande, vignette) : null;
  await grande.animate([depart, arrivee ?? { transform: "scale(0.96)", opacity: 0 }], {
    duration: RETOUR_MS,
    easing: "cubic-bezier(0.4, 0, 0.2, 1)",
    fill: "forwards",
  }).finished;
}
