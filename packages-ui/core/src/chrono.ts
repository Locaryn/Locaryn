import { useEffect, useState } from "react";

/** Les secondes écoulées depuis que `actif` est vrai ; repart de zéro à chaque
 *  fois. Un temps qui avance dit qu'une attente n'est pas un blocage. */
export function useChrono(actif: boolean): number {
  const [secondes, setSecondes] = useState(0);
  useEffect(() => {
    if (!actif) return;
    const debut = Date.now();
    setSecondes(0);
    const id = window.setInterval(() => setSecondes(Math.floor((Date.now() - debut) / 1000)), 1000);
    return () => window.clearInterval(id);
  }, [actif]);
  return secondes;
}

/** Une durée en clair : « 42 s », « 3 min 05 », « 1 h 12 ». */
export function dureeEnClair(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return `${s} s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} min ${String(s % 60).padStart(2, "0")}`;
  return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")}`;
}
