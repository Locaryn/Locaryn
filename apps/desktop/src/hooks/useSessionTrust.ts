import { useCallback, useEffect, useRef, useState } from "react";
import { type TrustLevel, core } from "../lib/core";

/** Émis quand la permission d'une conversation change, d'où que ce soit. */
export const SESSION_TRUST_CHANGED = "locaryn:session-trust-changed";

export interface PermissionDeSession {
  /** La permission en vigueur ; `null` tant qu'elle n'est pas lue. */
  effective: TrustLevel | null;
  /** L'exception posée sur cette conversation, s'il y en a une. */
  override: TrustLevel | null;
  busy: boolean;
  error: string | null;
  change: (level: TrustLevel | null) => Promise<void>;
}

const enClair = (e: unknown) => String(e).replace(/^Error:\s*/, "");

/**
 * La permission d'une conversation, lue et changée au même endroit par les
 * réglages du chat, le panneau du modèle et la ligne sous le champ de saisie :
 * un changement fait dans l'un se voit dans les autres.
 */
export function useSessionTrust(sessionId: string): PermissionDeSession {
  const [effective, setEffective] = useState<TrustLevel | null>(null);
  const [override, setOverride] = useState<TrustLevel | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Signe nos propres annonces : celui qui change sait déjà la réponse. */
  const moi = useRef({}).current;

  useEffect(() => {
    setEffective(null);
    setOverride(null);
    setError(null);
    let cancelled = false;
    const relire = () =>
      core
        .sessionTrust(sessionId)
        .then((t) => {
          if (cancelled) return;
          setEffective(t.effective);
          setOverride(t.override_value);
        })
        .catch((e: unknown) => {
          if (!cancelled) setError(`Permissions illisibles : ${enClair(e)}`);
        });
    void relire();
    const ailleurs = (e: Event) => {
      if ((e as CustomEvent<unknown>).detail !== moi) void relire();
    };
    window.addEventListener(SESSION_TRUST_CHANGED, ailleurs);
    return () => {
      cancelled = true;
      window.removeEventListener(SESSION_TRUST_CHANGED, ailleurs);
    };
  }, [sessionId, moi]);

  const change = useCallback(
    async (level: TrustLevel | null) => {
      setBusy(true);
      setError(null);
      try {
        setEffective(await core.setSessionTrust(sessionId, level));
        setOverride(level);
        window.dispatchEvent(new CustomEvent(SESSION_TRUST_CHANGED, { detail: moi }));
      } catch (e) {
        setError(`Changement impossible : ${enClair(e)}`);
      } finally {
        setBusy(false);
      }
    },
    [sessionId, moi],
  );

  return { effective, override, busy, error, change };
}
