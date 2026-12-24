import { lireResultat } from "@locaryn/ui-core";
import type { ToolEntry } from "./ToolRun";

/** La commande qu'un appel suit ou a laissée ouverte. */
function commandeDe(e: ToolEntry): string | undefined {
  const demandee = (e.args as { session?: unknown } | null)?.session;
  if (e.tool === "command_session" && typeof demandee === "string") return demandee;
  return e.tool === "run_command" ? lireResultat(e.output)?.session : undefined;
}

/** Les appels qui montrent une commande encore ouverte, avec son nom. Plusieurs
 *  appels suivent la même : seul le dernier la montre, et propose d'y répondre. */
export function commandesSuivies(entrees: ToolEntry[]): Map<string, string> {
  const vues = new Set<string>();
  const suivies = new Map<string, string>();
  for (const e of [...entrees].reverse()) {
    const session = commandeDe(e);
    if (!session || vues.has(session)) continue;
    vues.add(session);
    if (lireResultat(e.output)?.session) suivies.set(e.id, session);
  }
  return suivies;
}
