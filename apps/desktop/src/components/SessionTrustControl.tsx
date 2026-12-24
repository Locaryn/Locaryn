import { useSessionTrust } from "../hooks/useSessionTrust";
import { TRUST_LEVELS, trustInfo } from "../lib/trust";
import { ChoixReglage } from "./reglages/Reglage";

/**
 * Les permissions d'une conversation, telles que le modèle les reçoit.
 *
 * Une exception posée ici ne concerne que cette conversation : les autres et
 * le projet qui la porte ne bougent pas. Sans exception, la conversation suit
 * le projet — ou, pour un chat libre, le réglage des nouvelles conversations.
 * Le même contrôle sert à la fenêtre « Paramètres du chat » et au panneau du
 * modèle, pour qu'un chat sans projet se règle aussi facilement qu'un autre.
 */
export function SessionTrustControl({ sessionId }: { sessionId: string }) {
  const { effective, override, busy, error, change } = useSessionTrust(sessionId);

  return (
    <div className="lo-niveau">
      <ChoixReglage
        label="Autorisations de la conversation"
        valeur={effective}
        options={TRUST_LEVELS.map((n) => ({ value: n.value, label: n.label, titre: n.hint }))}
        onChange={change}
        disabled={busy || effective === null}
      />
      {effective && <p className="lo-regle-aide">{trustInfo(effective).hint}</p>}
      {override ? (
        <button type="button" className="lo-suite" disabled={busy} onClick={() => change(null)}>
          Ne vaut qu'ici. Revenir au réglage habituel
        </button>
      ) : (
        <p className="lo-regle-aide">
          Suit le réglage du projet, ou celui des nouvelles conversations.
        </p>
      )}
      {error && <div className="locaryn-vp-error">{error}</div>}
    </div>
  );
}
