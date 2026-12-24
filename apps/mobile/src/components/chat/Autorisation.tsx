import { ChoixReglage, LoSpinner, echecVisible } from "@locaryn/ui-core";
import { useState } from "react";
import type {
  RiskLevel,
  RiskScope,
  ToolApprovalDecision,
  ToolApprovalRequest,
} from "../../lib/core";

const NIVEAUX: Record<RiskLevel, string> = {
  low: "Lecture",
  medium: "Modification",
  high: "Risque élevé",
  critical: "Critique",
};

const PORTEES: { value: RiskScope; label: string; aide: string }[] = [
  { value: "once", label: "Cette fois", aide: "La question reviendra la prochaine fois." },
  {
    value: "session",
    label: "Session",
    aide: "Cet outil passera sans question jusqu'à la fermeture de Locaryn.",
  },
  {
    value: "always",
    label: "Toujours",
    aide: "Partout, sans limite de durée. À garder pour les outils sûrs.",
  },
];

/** Les arguments tels qu'ils partiront : un script se lit ligne à ligne, en
 *  JSON ses retours à la ligne seraient illisibles. */
function lireArguments(args: Record<string, unknown> | undefined): string {
  return Object.entries(args ?? {})
    .map(([cle, v]) => {
      if (typeof v !== "string") return `${cle} : ${JSON.stringify(v)}`;
      return v.includes("\n") ? `${cle} :\n${v}` : `${cle} : ${v}`;
    })
    .join("\n");
}

type Props = {
  demande: ToolApprovalRequest;
  /** Combien d'autres attendent derrière celle-ci. */
  suivantes: number;
  onTrancher: (d: ToolApprovalDecision) => Promise<void>;
  /** Ne plus demander dans cette conversation. */
  onAutonome?: () => Promise<void>;
};

/**
 * Le modèle attend un accord. Un îlot au-dessus du champ, pas une fenêtre : on
 * peut relire le fil avant de répondre, et le retour d'Android ne referme pas
 * une demande sans que personne ait tranché.
 */
export function Autorisation({ demande, suivantes, onTrancher, onAutonome }: Props) {
  const [ouvert, setOuvert] = useState(demande.risk === "critical");
  const [portee, setPortee] = useState<RiskScope>("once");
  const [occupe, setOccupe] = useState(false);
  const { call_id, tool, reason = "", risk, diff, is_remote } = demande;
  const installation = reason.startsWith("Installation");
  const detail = diff ?? lireArguments(demande.args);

  const faire = (geste: () => Promise<void>) => {
    setOccupe(true);
    geste()
      .catch(echecVisible("Réponse non transmise"))
      .finally(() => setOccupe(false));
  };
  const trancher = (allow: boolean) =>
    faire(() => onTrancher({ call_id, tool, allow, scope: allow ? portee : "once" }));

  return (
    <section className="locaryn-ilot lm-accord" aria-label="Le modèle attend votre accord">
      <div className="locaryn-ilot-tete">
        <p className="locaryn-ilot-titre">
          {installation ? "Installation à autoriser" : "Autorisation demandée"}
        </p>
        <span className="lm-accord-niveau" data-risque={risk}>
          {NIVEAUX[risk]}
          {is_remote && ", à distance"}
        </span>
      </div>
      <p className="locaryn-ilot-detail">
        <code>{tool}</code> {reason}
      </p>
      <button
        type="button"
        className="lm-lien"
        aria-expanded={ouvert}
        onClick={() => setOuvert((v) => !v)}
      >
        {ouvert ? "Masquer le détail" : "Détail et portée"}
      </button>
      {ouvert && (
        <div className="lm-accord-detail">
          {detail && <pre className="locaryn-outil-pre">{detail}</pre>}
          <ChoixReglage
            label="Portée de l'accord"
            valeur={portee}
            options={PORTEES}
            onChange={setPortee}
          />
          <p className="lm-texte">{PORTEES.find((p) => p.value === portee)?.aide}</p>
          {onAutonome && !installation && (
            <button
              type="button"
              className="lm-lien"
              disabled={occupe}
              onClick={() => faire(onAutonome)}
            >
              Passer cette conversation en Autonome
            </button>
          )}
        </div>
      )}
      <div className="lm-accord-pied">
        <button
          type="button"
          className="locaryn-btn-ghost"
          disabled={occupe}
          onClick={() => trancher(false)}
        >
          Refuser
        </button>
        <button
          type="button"
          className="locaryn-btn-primary"
          disabled={occupe}
          onClick={() => trancher(true)}
        >
          {occupe && <LoSpinner size="sm" />}
          {installation ? "Installer" : "Autoriser"}
        </button>
      </div>
      {suivantes > 0 && (
        <p className="lm-texte">
          {suivantes === 1
            ? "Une autre demande attend."
            : `${suivantes} autres demandes attendent.`}
        </p>
      )}
    </section>
  );
}
