import { useEffect, useState } from "react";

/** Vrai tant que la requête de média tient : largeur d'écran, doigt ou souris. */
export function useMedia(requete: string): boolean {
  const [vrai, setVrai] = useState(() => window.matchMedia(requete).matches);
  useEffect(() => {
    const media = window.matchMedia(requete);
    const suivre = () => setVrai(media.matches);
    suivre();
    media.addEventListener("change", suivre);
    return () => media.removeEventListener("change", suivre);
  }, [requete]);
  return vrai;
}

/** L'écran est étroit : la colonne passe en tiroir. */
export const ETROIT = "(max-width: 859px)";
/** On touche au lieu de survoler. */
export const TACTILE = "(hover: none) and (pointer: coarse)";
