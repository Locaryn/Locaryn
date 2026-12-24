import { useSyncExternalStore } from "react";

/** Un état hors de React, qui survit aux changements d'écran. */
export interface Magasin<T> {
  lire(): T;
  changer(suite: (avant: T) => T): void;
  abonner(abonne: () => void): () => void;
}

/**
 * Les jetons d'une réponse arrivent bien plus vite que l'œil ne lit : les
 * abonnés sont prévenus une fois par image, pas à chaque jeton. Une minuterie
 * et non une image d'animation, qui s'arrête dans un onglet caché.
 */
const PAS_MS = 24;

export function creerMagasin<T>(initial: T): Magasin<T> {
  let etat = initial;
  let prevu = false;
  const abonnes = new Set<() => void>();
  const prevenir = () => {
    prevu = false;
    for (const a of abonnes) a();
  };
  return {
    lire: () => etat,
    changer(suite) {
      const apres = suite(etat);
      if (Object.is(apres, etat)) return;
      etat = apres;
      if (prevu) return;
      prevu = true;
      setTimeout(prevenir, PAS_MS);
    },
    abonner(abonne) {
      abonnes.add(abonne);
      return () => abonnes.delete(abonne);
    },
  };
}

export function useMagasin<T>(magasin: Magasin<T>): T {
  return useSyncExternalStore(magasin.abonner, magasin.lire);
}
