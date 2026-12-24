/** À cette distance du bas, redescendre rattache la vue à la fin. */
const PRES_DU_BAS = 48;

/** Où en est une zone qui suit sa dernière ligne. */
export interface Suivi {
  colle: boolean;
  /** Le défilement au dernier relevé : dit si l'on remonte ou si l'on descend. */
  haut: number;
}

export const nouveauSuivi = (): Suivi => ({ colle: true, haut: 0 });

/**
 * À appeler au défilement ; rend vrai tant que la vue suit la fin.
 *
 * C'est le sens qui compte, pas la distance : remonter, même d'un cran, détache
 * aussitôt. La distance seule ramenait en bas qui remontait doucement, et
 * détachait la vue quand un gros morceau arrivait avant l'événement.
 */
export function suivreDefilement(
  zone: Pick<HTMLElement, "scrollTop" | "scrollHeight" | "clientHeight">,
  suivi: Suivi,
): boolean {
  const reste = zone.scrollHeight - zone.clientHeight - zone.scrollTop;
  const remonte = zone.scrollTop < suivi.haut;
  suivi.haut = zone.scrollTop;
  if (reste <= 1) suivi.colle = true;
  else if (remonte) suivi.colle = false;
  else if (reste < PRES_DU_BAS) suivi.colle = true;
  return suivi.colle;
}

/** Descend sur la dernière ligne, si la vue la suit. */
export function allerAuBas(zone: HTMLElement | null, suivi: Suivi): void {
  if (!zone || !suivi.colle) return;
  zone.scrollTop = zone.scrollHeight;
  suivi.haut = zone.scrollTop;
}
