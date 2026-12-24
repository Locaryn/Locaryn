/** La langue choisie dans l'application, pour écrire dates et nombres. */
export function langueDesDates(): string | undefined {
  return document.documentElement.lang || undefined;
}

/** « 14 mars », et l'année quand ce n'est plus la nôtre : dans une liste, on
 *  cherche un souvenir, pas un horodatage. */
export function dateBreve(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const cetteAnnee = d.getFullYear() === new Date().getFullYear();
  return d.toLocaleDateString(langueDesDates(), {
    day: "numeric",
    month: "long",
    year: cetteAnnee ? undefined : "numeric",
  });
}
