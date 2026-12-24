import { useEffect } from "react";

/** Les champs où l'on écrit : Échap n'y emporte jamais la saisie. */
const CHAMPS_DE_TEXTE = [
  "textarea",
  ...["text", "password", "email", "url", "tel", "number"].map((t) => `input[type="${t}"]`),
  "input:not([type])",
].join(",");

/** Le champ de la page en cours de saisie, s'il contient quelque chose. */
function champRempli(page: Element): HTMLElement | null {
  const actif = document.activeElement;
  if (!(actif instanceof HTMLInputElement || actif instanceof HTMLTextAreaElement)) return null;
  if (!page.contains(actif) || !actif.matches(CHAMPS_DE_TEXTE)) return null;
  return actif.value ? actif : null;
}

/**
 * Referme ce qui est ouvert dans la page, d'un cran. Rend `false` quand il ne
 * reste rien à refermer.
 *
 * Un sous-écran ou un formulaire se déclare en posant `data-echap` sur le
 * bouton qui le referme (« Annuler », le retour) : Échap fait alors le même
 * geste que lui. Le dernier affiché est le plus profond.
 */
export function refermerUnCran(page: Element): boolean {
  const sortie = [...page.querySelectorAll<HTMLElement>("[data-echap]")]
    // Pas `checkVisibility` : les Mac d'avant Safari 17.4 ne l'ont pas.
    .filter((b) => b.getClientRects().length > 0)
    .at(-1);
  const champ = champRempli(page);
  // Un champ rempli hors du formulaire à refermer : on le quitte, et son
  // propre `blur` l'enregistre s'il le fait d'habitude.
  if (champ && !champ.closest("form, .lo-formulaire")?.contains(sortie ?? null)) {
    champ.blur();
    return true;
  }
  sortie?.click();
  return sortie !== undefined;
}

/**
 * Échap, sur un écran ouvert à la place du chat : d'abord ce qui est ouvert
 * dedans, puis l'écran lui-même.
 *
 * Posé sur la fenêtre plutôt que sur la page : elle contient des champs et des
 * listes qui prennent le focus, et l'évènement ne remonterait pas jusqu'à elle
 * depuis un menu natif.
 */
export function useEchapDePage(ouverte: boolean, onQuitter: () => void): void {
  useEffect(() => {
    if (!ouverte) return;
    const surTouche = (e: KeyboardEvent) => {
      // Ce qui s'ouvre par-dessus l'écran (panneau, recherche) se ferme en
      // premier et le dit par `preventDefault`.
      if (e.key !== "Escape" || e.defaultPrevented) return;
      const page = document.querySelector(".locaryn-page");
      if (page && refermerUnCran(page)) {
        e.preventDefault();
        return;
      }
      onQuitter();
    };
    window.addEventListener("keydown", surTouche);
    return () => window.removeEventListener("keydown", surTouche);
  }, [ouverte, onQuitter]);
}
