import { type AccesCommandes, type ToolEntry, commandesSuivies } from "@locaryn/ui-chat";
import { core } from "./core";

/** Les commandes ouvertes d'une conversation, pour les cartes de son fil. */
export function accesCommandes(conversation: string | null): AccesCommandes | null {
  if (!conversation) return null;
  return {
    voir: (session) => core.commandeOuverte(conversation, session),
    repondre: (session, reponse) => core.repondreCommande(conversation, session, reponse),
    arreter: (session) => core.arreterCommande(conversation, session),
  };
}

/** Range dans chaque appel la commande qu'il montre. */
export function marquerOuvertes(entrees: ToolEntry[]): void {
  const suivies = commandesSuivies(entrees);
  for (const e of entrees) e.ouverte = suivies.get(e.id);
}
