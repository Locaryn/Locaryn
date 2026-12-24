import { useEffect, useState } from "react";
import { type SessionTrust, api } from "../lib/core";

/** La permission de la conversation, ou celle choisie avant son premier message. */
export function useNiveau(conversation: string | null) {
  const [avant, setAvant] = useState<string | null>(null);
  const [permission, setPermission] = useState<SessionTrust | null>(null);

  useEffect(() => {
    setPermission(null);
    if (!conversation) return;
    let annule = false;
    api
      .sessionTrust(conversation)
      .then((p) => {
        if (!annule) setPermission(p);
      })
      .catch((e) => console.warn("permission illisible :", e));
    return () => {
      annule = true;
    };
  }, [conversation]);

  const poser = async (niveau: string) => {
    if (!conversation) setAvant(niveau);
    else setPermission(await api.setSessionTrust(conversation, niveau));
  };
  const niveau = conversation ? (permission?.effective ?? null) : avant;
  return { niveau, avant, poser, oublier: () => setAvant(null) };
}
