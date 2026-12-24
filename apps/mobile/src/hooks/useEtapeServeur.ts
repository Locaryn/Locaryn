import { useCallback, useState } from "react";
import { useCoucheRetour } from "../lib/navigation";

/**
 * - `racine` : l'écran sur lequel l'application s'ouvre ;
 * - `choix` : la liste des serveurs, ouverte par-dessus ;
 * - `choisi` : un serveur vient d'être pris dans cette liste, qui reste derrière.
 */
type Vue = "racine" | "choix" | "choisi";

/**
 * Choisir son serveur, puis dire qui l'on est, avec un retour à chaque pas.
 *
 * « Changer de serveur » effaçait les serveurs connus de l'écran sans rien
 * poser dans l'historique : ni flèche, ni bouton retour, il fallait relancer
 * l'application pour retrouver le sien.
 */
export function useEtapeServeur(serveurs: number, parCode: boolean, oublierCode: () => void) {
  const [vue, setVue] = useState<Vue>("racine");
  const choisit = serveurs === 0 || vue === "choix";
  const versChoix = useCallback(() => setVue("choix"), []);
  const versRacine = useCallback(() => setVue("racine"), []);
  const choisi = useCallback(() => setVue("choisi"), []);
  const quitterCode = useCallback(() => {
    oublierCode();
    setVue("choix");
  }, [oublierCode]);

  useCoucheRetour(serveurs > 0 && vue === "choix" && !parCode, versRacine);
  useCoucheRetour(serveurs > 0 && vue === "choisi" && !parCode, versChoix);
  useCoucheRetour(parCode, quitterCode);

  return {
    choisit,
    versChoix,
    choisi,
    quitterCode,
    /** Absent quand il n'y a rien derrière : la flèche ne se dessine pas. */
    retourDuChoix: serveurs > 0 ? versRacine : undefined,
    retourDesIdentifiants: vue === "choisi" ? versChoix : undefined,
  };
}
