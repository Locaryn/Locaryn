import { useEffect, useRef } from "react";
import { coreMode } from "../lib/core";

/**
 * Les liens `locaryn://` qu'Android confie à l'application : celui qui l'a
 * lancée, puis ceux qui arrivent pendant qu'elle tourne. Le premier n'est lu
 * qu'une fois, sans quoi un code déjà accepté rouvrirait sa confirmation.
 */
export function useLiens(recevoir: (lien: string) => void): void {
  const recevoirRef = useRef(recevoir);
  recevoirRef.current = recevoir;
  const lancementLu = useRef(false);

  useEffect(() => {
    if (coreMode !== "tauri") return;
    let annule = false;
    let arreter: (() => void) | null = null;
    const ecouter = async () => {
      const { onOpenUrl, getCurrent } = await import("@tauri-apps/plugin-deep-link");
      if (!lancementLu.current) {
        lancementLu.current = true;
        const lances = await getCurrent();
        if (lances?.length) recevoirRef.current(lances[0]);
      }
      const fin = await onOpenUrl((liens) => {
        if (liens.length > 0) recevoirRef.current(liens[0]);
      });
      if (annule) fin();
      else arreter = fin;
    };
    // Absent des compilations de bureau ; la caméra couvre le même besoin.
    ecouter().catch((e) => console.warn("liens locaryn:// indisponibles :", e));
    return () => {
      annule = true;
      arreter?.();
    };
  }, []);
}
