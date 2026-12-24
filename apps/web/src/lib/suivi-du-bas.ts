import { allerAuBas, nouveauSuivi, suivreDefilement } from "@locaryn/ui-core";
import { useEffect, useRef, useState } from "react";

/** Garde le bas en vue tant que la personne n'est pas remontée lire.
 *  `vide` : l'accueil ne suit rien, il se lit depuis son titre. */
export function useSuiviDuBas(cle: string | null, vide = false) {
  const zone = useRef<HTMLDivElement>(null);
  const suivi = useRef(nouveauSuivi());
  const [detache, setDetache] = useState(false);

  const auBas = () => {
    suivi.current.colle = true;
    setDetache(false);
    allerAuBas(zone.current, suivi.current);
  };
  // Une autre conversation s'ouvre sur son dernier message.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `cle` est le déclencheur, pas une valeur lue.
  useEffect(() => {
    if (!vide) auBas();
  }, [cle]);
  useEffect(() => {
    const el = zone.current;
    if (vide || !el) return;
    const suivre = new ResizeObserver(() => allerAuBas(el, suivi.current));
    suivre.observe(el);
    const contenu = new MutationObserver(() => {
      for (const enfant of el.children) suivre.observe(enfant);
    });
    for (const enfant of el.children) suivre.observe(enfant);
    contenu.observe(el, { childList: true });
    return () => {
      suivre.disconnect();
      contenu.disconnect();
    };
  }, [vide]);
  const auDefilement = () => {
    if (zone.current) setDetache(!suivreDefilement(zone.current, suivi.current));
  };
  return { zone, detache, auBas, auDefilement };
}
