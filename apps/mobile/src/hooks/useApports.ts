import { echecJournalise } from "@locaryn/ui-core";
import { useCallback, useEffect, useState } from "react";
import { type PhoneExtension, api } from "../lib/core";
import { useRythme } from "./useRythme";

const RELECTURE_MS = 30_000;
const CHANGEMENT = "locaryn:extensions-changed";

/**
 * Ce que les extensions actives du serveur apportent à l'interface. Relu
 * souvent : une extension retirée sur l'ordinateur doit disparaître ici.
 */
export function useApports(connecte: boolean) {
  const [capacites, setCapacites] = useState<string[]>([]);
  const [extensions, setExtensions] = useState<PhoneExtension[]>([]);

  const relire = useCallback(async () => {
    const lu = await Promise.all([api.serverCapabilities(), api.listExtensions()]).catch(
      // Un serveur muet ne vide pas l'interface : on garde ce qu'on a.
      echecJournalise("extensions du serveur illisibles"),
    );
    if (!lu) return;
    setCapacites(lu[0]);
    setExtensions(lu[1].filter((e) => e.enabled));
  }, []);

  useEffect(() => {
    if (!connecte) return;
    void relire();
    const auChangement = () => void relire();
    window.addEventListener(CHANGEMENT, auChangement);
    return () => window.removeEventListener(CHANGEMENT, auChangement);
  }, [connecte, relire]);
  useRythme(relire, RELECTURE_MS, connecte);

  return { capacites, extensions, relire };
}
