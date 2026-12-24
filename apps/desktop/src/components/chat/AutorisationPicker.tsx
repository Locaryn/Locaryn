import { useEffect } from "react";
import { useSessionTrust } from "../../hooks/useSessionTrust";
import { afficherMessage } from "../../lib/messages";
import { TRUST_LEVELS } from "../../lib/trust";
import { MenuDeLigne } from "./MenuDeLigne";

const CHOIX = TRUST_LEVELS.map((n) => ({
  id: n.value,
  label: n.label,
  hint: n.hint,
  danger: n.value === "unrestricted",
}));

/** Ce que le modèle peut faire sans demander, dans cette conversation. */
export function AutorisationPicker({ sessionId }: { sessionId: string }) {
  const { effective, busy, error, change } = useSessionTrust(sessionId);
  useEffect(() => {
    if (error) afficherMessage(error, "error");
  }, [error]);

  if (!effective) return null;
  return (
    <MenuDeLigne
      icone="shield"
      titre="Autorisation"
      valeur={effective}
      choix={CHOIX}
      onChange={(v) => void change(v)}
      disabled={busy}
      alerte={effective === "unrestricted"}
      toujoursLisible
    />
  );
}
