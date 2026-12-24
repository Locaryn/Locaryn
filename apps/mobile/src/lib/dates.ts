function ecrire(iso: string, mois: "long" | "short"): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("fr-FR", { day: "numeric", month: mois });
}

/** « 14 mars » : on cherche un souvenir, pas un horodatage. */
export const jourLong = (iso: string) => ecrire(iso, "long");
export const jourCourt = (iso: string) => ecrire(iso, "short");
