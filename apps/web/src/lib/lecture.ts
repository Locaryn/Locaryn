import { texteErreur } from "@locaryn/ui-core";
import { useCallback, useEffect, useRef, useState } from "react";
import { creerMagasin } from "./magasin";

/** Combien d'écrans attendent leur première donnée : un seul fil le montre. */
export const attentes = creerMagasin(0);

/** Montre l'attente tant que cette lecture dure. */
export function faireAttendre<T>(lecture: Promise<T>): Promise<T> {
  attentes.changer((n) => n + 1);
  return lecture.finally(() => attentes.changer((n) => n - 1));
}

export interface Lecture<T> {
  /** `null` tant que rien n'est arrivé. */
  donnees: T | null;
  erreur: string | null;
  relire: () => Promise<void>;
}

/** Lit une donnée du service à l'ouverture d'un écran, et sait la relire. */
export function useLecture<T>(lire: () => Promise<T>): Lecture<T> {
  const lecture = useRef(lire);
  lecture.current = lire;
  const [donnees, setDonnees] = useState<T | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const relire = useCallback(async () => {
    try {
      setDonnees(await lecture.current());
      setErreur(null);
    } catch (e) {
      setErreur(texteErreur(e));
    }
  }, []);
  useEffect(() => void faireAttendre(relire()), [relire]);
  return { donnees, erreur, relire };
}
