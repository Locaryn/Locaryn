import { useEffect } from "react";
import { core } from "../lib/core";
import { echecJournalise } from "../lib/messages";

/** Le service vient d'apprendre que l'application sert encore. */
export const ACTIVITE_SIGNALEE = "locaryn:activite-signalee";

const CADENCE_MS = 60_000;

/**
 * Taper ou cliquer dans l'application, c'est s'en servir : le délai
 * d'inactivité du modèle repart, au plus une fois par minute. Sans cela, seul
 * l'envoi d'un message comptait, et le modèle pouvait être libéré pendant
 * qu'on lisait sa réponse ou qu'on écrivait la suite.
 *
 * Posé sur l'application entière : la ligne du modèle disparaît avec la
 * colonne repliée, pas ce rappel.
 */
export function useSignalActivite(): void {
  useEffect(() => {
    let dernier = 0;
    const surActivite = (e: Event) => {
      // Regarder le compte à rebours n'est pas se servir du modèle : un clic
      // sur sa ligne le remettait à 30 min, et il n'était jamais libéré tant
      // qu'on le surveillait.
      if (e.target instanceof Element && e.target.closest(".locaryn-residency")) return;
      if (Date.now() - dernier < CADENCE_MS) return;
      dernier = Date.now();
      void core
        .signalerActivite()
        .then(() => window.dispatchEvent(new Event(ACTIVITE_SIGNALEE)))
        .catch(echecJournalise("Activité non signalée au service"));
    };
    window.addEventListener("keydown", surActivite);
    window.addEventListener("pointerdown", surActivite);
    return () => {
      window.removeEventListener("keydown", surActivite);
      window.removeEventListener("pointerdown", surActivite);
    };
  }, []);
}
