import { useCallback, useEffect, useState } from "react";
import { core } from "../../lib/core";
import { echecVisible } from "../../lib/messages";

function fichier(chemin: string): string {
  return (chemin.split(/[/\\]/).pop() ?? chemin).toLowerCase().replace(/\.gguf$/, "");
}

/**
 * Le modèle de conversation en mémoire, relu toutes les cinq secondes comme au
 * pied de la barre latérale, et de quoi l'en faire sortir.
 */
export function useModeleEnMemoire() {
  const [charge, setCharge] = useState<string | null>(null);
  const [liberation, setLiberation] = useState(false);

  const relire = useCallback(() => {
    core
      .modelResidency()
      .then((s) => setCharge(s.loaded ? s.model : null))
      .catch((e) => console.warn("[modèles] état de la mémoire illisible :", e));
  }, []);
  useEffect(() => {
    relire();
    const id = window.setInterval(relire, 5_000);
    return () => window.clearInterval(id);
  }, [relire]);

  async function liberer() {
    setLiberation(true);
    // Un plan en cours s'arrête d'abord : il relancerait le modèle.
    window.dispatchEvent(new Event("locaryn:model-ejecting"));
    try {
      await core.ejectChatModel();
      window.dispatchEvent(new Event("locaryn:model-ejected"));
    } catch (e) {
      echecVisible("Libérer la mémoire")(e);
    } finally {
      relire();
      setLiberation(false);
    }
  }

  const estCharge = (tag: string) => charge !== null && fichier(charge) === fichier(tag);
  return { estCharge, liberer, liberation };
}
