import { useEffect, useRef, useState } from "react";

/** À cette distance du bas, on suit encore ce qui s'écrit. */
const PRES_DU_BAS = 48;

/** Garde le bas en vue tant que la personne n'est pas remontée lire. */
export function useSuiviDuBas(cle: string | null) {
  const zone = useRef<HTMLDivElement>(null);
  const colle = useRef(true);
  const [detache, setDetache] = useState(false);

  const auBas = () => {
    colle.current = true;
    setDetache(false);
    if (zone.current) zone.current.scrollTop = zone.current.scrollHeight;
  };
  // Une autre conversation s'ouvre sur son dernier message.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `cle` est le déclencheur, pas une valeur lue.
  useEffect(auBas, [cle]);
  useEffect(() => {
    const el = zone.current;
    if (!el) return;
    const suivre = new ResizeObserver(() => {
      if (colle.current) el.scrollTop = el.scrollHeight;
    });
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
  }, []);
  const auDefilement = () => {
    const el = zone.current;
    if (!el) return;
    colle.current = el.scrollHeight - el.scrollTop - el.clientHeight < PRES_DU_BAS;
    setDetache(!colle.current);
  };
  return { zone, detache, auBas, auDefilement };
}
