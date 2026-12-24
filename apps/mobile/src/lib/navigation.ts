import { useCallback, useEffect, useRef, useState } from "react";

/**
 * La navigation du téléphone, adossée à l'historique du navigateur.
 *
 * Le bouton retour d'Android demande à la vue web de reculer ; si elle n'a
 * nulle part où reculer, il ferme l'application. Chaque écran ouvert et chaque
 * couche (tiroir, feuille, image en grand) pousse donc une entrée, que le
 * retour consomme. L'historique est la seule source de vérité : les boutons
 * « Revenir » de l'interface reculent par le même chemin que le geste système.
 *
 * Une couche fermée autrement (le voile, un bouton) laisse son entrée derrière
 * elle. Si elle est au sommet, on la retire ; si un écran s'est ouvert
 * par-dessus, elle reste et sera sautée au passage — sans quoi il fallait deux
 * retours pour quitter un écran ouvert depuis le menu.
 */
type Entree = { rang: number; ecran?: string; couche?: number };
type Couche = { id: number; rang: number; fermer: () => void };

const couches: Couche[] = [];
const ecouteurs = new Set<(ecran: string | undefined) => void>();
/** Ce qui attend la fin d'un recul demandé : `back()` n'agit pas tout de suite. */
const enAttente: Array<() => void> = [];
let reculEnCours = false;
let prochaineCouche = 0;

function sommet(): Entree {
  const etat = window.history.state as Partial<Entree> | null;
  return { rang: etat?.rang ?? 0, ecran: etat?.ecran, couche: etat?.couche };
}

function reculer(crans: number): void {
  reculEnCours = true;
  window.history.go(-crans);
}

/** Agir sur l'historique maintenant, ou dès que le recul en cours a abouti. */
function agir(geste: () => void): void {
  if (reculEnCours) enAttente.push(geste);
  else geste();
}

function couchePerdue(etat: Entree): boolean {
  return etat.couche !== undefined && !couches.some((c) => c.id === etat.couche);
}

function auRetour(): void {
  reculEnCours = false;
  const etat = sommet();
  for (const c of couches.filter((x) => x.rang > etat.rang)) {
    couches.splice(couches.indexOf(c), 1);
    c.fermer();
  }
  if (couchePerdue(etat)) {
    reculer(1);
    return;
  }
  for (const suite of enAttente.splice(0)) agir(suite);
  for (const f of ecouteurs) f(sommet().ecran);
}
if (typeof window !== "undefined") window.addEventListener("popstate", auRetour);

function pousser(ajout: Partial<Entree>): number {
  const { rang, ecran } = sommet();
  window.history.pushState({ ecran, ...ajout, rang: rang + 1 } satisfies Entree, "");
  return rang + 1;
}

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

/** Donner au retour système une couche à fermer, tant que `actif` est vrai. */
export function useCoucheRetour(actif: boolean, fermer: () => void): void {
  const fermerRef = useRef(fermer);
  fermerRef.current = fermer;

  useEffect(() => {
    if (!actif) return;
    const id = ++prochaineCouche;
    let vivante = true;
    agir(() => {
      if (!vivante) return;
      couches.push({ id, rang: pousser({ couche: id }), fermer: () => fermerRef.current() });
    });
    return () => {
      vivante = false;
      const place = couches.findIndex((c) => c.id === id);
      if (place >= 0) couches.splice(place, 1);
      // Au tour suivant : ce qui s'ouvre dans la foulée se pose par-dessus.
      window.setTimeout(() => agir(() => couchePerdue(sommet()) && reculer(1)), 0);
    };
  }, [actif]);
}
