/** Les dates, telles qu'on les lit dans l'interface. */

const lire = (iso: string | null | undefined): Date | null => {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
};

/** « 14:03 » aujourd'hui, « 15/10, 14:03 » un autre jour. */
export function heureCourte(iso: string): string {
  const d = lire(iso);
  if (!d) return "";
  const heure = d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
  if (d.toDateString() === new Date().toDateString()) return heure;
  return `${d.toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit" })}, ${heure}`;
}

export function heureLongue(iso: string): string {
  return lire(iso)?.toLocaleString("fr-FR", { dateStyle: "full", timeStyle: "medium" }) ?? "";
}

/** « 23 décembre 2026 », ou « date inconnue ». */
export function jour(iso: string | null | undefined): string {
  return lire(iso)?.toLocaleDateString("fr-FR", { dateStyle: "long" }) ?? "date inconnue";
}
