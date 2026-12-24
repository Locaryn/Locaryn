import { useEffect, useRef } from "react";

/**
 * Le retour — celui d'Android comme celui du navigateur —, adossé à
 * l'historique. Le téléphone et le web partagent ce fichier.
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
export type Entree = { rang: number; ecran?: string; couche?: number; avant?: string };
type Couche = { id: number; rang: number; fermer: () => void };

const couches: Couche[] = [];
/** Prévenus après chaque retour, une fois les couches fermées. */
export const ecouteurs = new Set<(ecran: string | undefined) => void>();
/** Ce qui attend la fin d'un recul demandé : `back()` n'agit pas tout de suite. */
export const enAttente: Array<() => void> = [];
let enChemin = false;
/** D'où l'on vient, et jusqu'où l'historique va : l'une dit le sens d'un
 *  déplacement, l'autre s'il reste une entrée devant. */
let dernierRang = 0;
let rangMax = 0;
/** Recharger la page garde l'historique : on garde donc jusqu'où il va. */
const CLE_RANG_MAX = "locaryn.retour.rangMax";

/** Une entrée neuve au bout de l'historique : elle efface ce qui suivait. */
function noterBout(rang: number): void {
  dernierRang = rangMax = rang;
  try {
    window.sessionStorage.setItem(CLE_RANG_MAX, String(rang));
  } catch (e) {
    console.debug("rang de l'historique non gardé :", e);
  }
}

function lireBout(): number {
  try {
    return Number(window.sessionStorage.getItem(CLE_RANG_MAX)) || 0;
  } catch (e) {
    console.debug("rang de l'historique illisible :", e);
    return 0;
  }
}
let prochaineCouche = 0;

export function sommet(): Entree {
  const etat = window.history.state as Partial<Entree> | null;
  return { rang: etat?.rang ?? 0, ecran: etat?.ecran, couche: etat?.couche, avant: etat?.avant };
}

function deplacer(pas: number): void {
  enChemin = true;
  window.history.go(pas);
}

export function reculer(crans: number): void {
  deplacer(-crans);
}

/** Agir sur l'historique maintenant, ou dès que le recul en cours a abouti. */
export function agir(geste: () => void): void {
  if (enChemin) enAttente.push(geste);
  else geste();
}

function couchePerdue(etat: Entree): boolean {
  return etat.couche !== undefined && !couches.some((c) => c.id === etat.couche);
}

/** Une adresse tapée ou collée ouvre une entrée sans état : elle prend sa place
 *  au bout, et ce qui était ouvert par-dessus l'écran d'avant se ferme. */
function adopterEntree(): void {
  const { ecran } = sommet();
  const rang = dernierRang + 1;
  window.history.replaceState({ ecran, rang } satisfies Entree, "");
  noterBout(rang);
  for (const c of couches.splice(0)) c.fermer();
}

function auRetour(): void {
  if (window.history.state === null) adopterEntree();
  enChemin = false;
  const etat = sommet();
  const avance = etat.rang > dernierRang;
  dernierRang = etat.rang;
  for (const c of couches.filter((x) => x.rang > etat.rang)) {
    couches.splice(couches.indexOf(c), 1);
    c.fermer();
  }
  if (couchePerdue(etat)) {
    // « Avancer » saute la couche fermée comme « Retour ». La dernière entrée
    // n'a rien devant elle : on revient sur ses pas.
    deplacer(avance && etat.rang < rangMax ? 1 : -1);
    return;
  }
  for (const suite of enAttente.splice(0)) agir(suite);
  for (const f of ecouteurs) f(sommet().ecran);
}
if (typeof window !== "undefined") {
  if (window.history.state === null) {
    window.history.replaceState({ rang: 0 } satisfies Entree, "");
    noterBout(0);
  }
  dernierRang = sommet().rang;
  rangMax = Math.max(dernierRang, lireBout());
  window.addEventListener("popstate", auRetour);
}

export function pousser(ajout: Partial<Entree>, adresse?: string): number {
  const { rang, ecran } = sommet();
  window.history.pushState({ ecran, ...ajout, rang: rang + 1 } satisfies Entree, "", adresse);
  noterBout(rang + 1);
  return rang + 1;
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
