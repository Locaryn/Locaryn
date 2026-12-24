// Quelle part d'une conversation dessiner.
//
// Une longue conversation, ce sont des dizaines de milliers d'éléments de page :
// l'ouvrir figeait la fenêtre plusieurs secondes, et tout ce qui touchait
// ensuite à la mise en page repassait dessus. On dessine la fin ; le reste vient
// quand on remonte.

/** Ce qu'un bloc du fil pèse, en caractères de texte à dessiner. */
export interface BlocPese {
  id: string;
  poids: number;
}

/** Caractères dessinés à l'ouverture, puis ajoutés à chaque remontée. */
export const BUDGET_CARACTERES = 60_000;
/** Toujours au moins ces blocs, même énormes. */
export const BLOCS_MINIMUM = 6;
/** Jamais plus de blocs d'un coup : cent messages courts coûtent aussi. */
export const BLOCS_MAXIMUM = 80;

/**
 * L'indice du premier bloc à dessiner pour montrer la fin d'une liste qui
 * s'arrête avant `fin`.
 */
export function debutDeFenetre(
  blocs: BlocPese[],
  fin: number = blocs.length,
  budget: number = BUDGET_CARACTERES,
): number {
  let total = 0;
  let i = fin;
  while (i > 0) {
    const pris = fin - i;
    if (pris >= BLOCS_MAXIMUM) break;
    if (pris >= BLOCS_MINIMUM && total + blocs[i - 1].poids > budget) break;
    total += blocs[i - 1].poids;
    i -= 1;
  }
  return i;
}

/**
 * L'indice du premier bloc affiché, gardé d'un rendu à l'autre par son
 * identité : un message de plus en bas ne doit pas en retirer un en haut
 * pendant qu'on lit.
 */
export function debutAncre(blocs: BlocPese[], ancre: string | null): number {
  if (ancre !== null) {
    const i = blocs.findIndex((b) => b.id === ancre);
    if (i >= 0) return i;
  }
  return debutDeFenetre(blocs);
}
