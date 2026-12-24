import {
  type Entree,
  agir,
  ecouteurs,
  enAttente,
  pousser,
  reculer,
  sommet,
  useCoucheRetour,
} from "@locaryn/ui-core";
import { useCallback, useEffect, useRef, useState } from "react";

export { useCoucheRetour };

/** Les écrans du téléphone, empilés dans l'historique (voir `retour.ts`). */
export function useNavigation<T extends string>(racine: T) {
  const [ecran, setEcran] = useState<T>(racine);
  const racineRef = useRef<T>(racine);
  const ecranRef = useRef<T>(racine);

  const montrer = useCallback((vers: T) => {
    ecranRef.current = vers;
    setEcran(vers);
  }, []);

  useEffect(() => {
    window.history.replaceState({ rang: 0, ecran: racineRef.current } satisfies Entree, "");
    const suivre = (vers: string | undefined) => montrer((vers as T) ?? racineRef.current);
    ecouteurs.add(suivre);
    return () => {
      ecouteurs.delete(suivre);
    };
  }, [montrer]);

  /** Ouvrir un écran. Le retour y ramènera. */
  const aller = useCallback(
    (vers: T) => {
      // Rouvrir l'écran courant n'empile rien : deux appuis sur le même bouton
      // demanderaient deux retours.
      if (vers === ecranRef.current) return;
      montrer(vers);
      agir(() => {
        const { rang } = sommet();
        if (vers !== racineRef.current) pousser({ ecran: vers });
        // Revenir à la racine, c'est vider la pile, pas l'allonger.
        else if (rang > 0) reculer(rang);
      });
    },
    [montrer],
  );

  /** Reculer d'un cran, comme le ferait le geste système. */
  const revenir = useCallback(() => agir(() => reculer(1)), []);

  /** Repartir d'un écran neuf (connexion, déconnexion) : reculer après cela
   *  doit quitter, pas revenir sur un écran qui ne veut plus rien dire. */
  const remplacer = useCallback(
    (vers: T) => {
      racineRef.current = vers;
      montrer(vers);
      agir(() => {
        const poser = () =>
          window.history.replaceState({ rang: 0, ecran: vers } satisfies Entree, "");
        const { rang } = sommet();
        if (rang === 0) {
          poser();
          return;
        }
        enAttente.push(poser);
        reculer(rang);
      });
    },
    [montrer],
  );

  return { ecran, aller, revenir, remplacer };
}
