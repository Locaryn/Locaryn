import { ChoixReglage, LoSpinner, decrireOutil, echecVisible } from "@locaryn/ui-core";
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

const estInstallation = ({ reason }: ToolApprovalRequest) =>
  reason?.startsWith("Installation") ?? false;

function Tete({ demande }: { demande: ToolApprovalRequest }) {
  const { agent, risk, is_remote, hors_projet } = demande;
  const quoi = estInstallation(demande) ? "Installation à autoriser" : "Autorisation demandée";
  return (
    <div className="locaryn-ilot-tete">
      <p className="locaryn-ilot-titre">
        {agent ? `${quoi} par «\u00a0${agent.nom}\u00a0»` : quoi}
      </p>
      <span className="lm-accord-niveau" data-risque={risk}>
        {NIVEAUX[risk]}
        {is_remote && ", à distance"}
        {hors_projet && ", hors projet"}
      </span>
    </div>
  );
}

/** Ce que l'accord laissera faire : le verbe et sa cible, comme dans le fil.
 *  Une commande de plusieurs lignes se lit entière dans le détail. */
function Objet({ demande }: { demande: ToolApprovalRequest }) {
  const { tool, args, reason } = demande;
  if (estInstallation(demande)) {
    return (
      <p className="locaryn-ilot-detail">
        <code>{tool}</code> {reason}
      </p>
    );
  }
  const { verbe, cible } = decrireOutil(tool, args, "running", "");
  const [debut, ...suite] = cible.split("\n");
  return (
    <p className="locaryn-ilot-detail lm-accord-objet">
      {verbe} <code>{suite.length > 0 ? `${debut} …` : debut}</code>
    </p>
  );
}

type DetailProps = {
  demande: ToolApprovalRequest;
  portee: RiskScope;
  onPortee: (p: RiskScope) => void;
  occupe: boolean;
  onAutonome?: () => void;
};

function Detail({ demande, portee, onPortee, occupe, onAutonome }: DetailProps) {
  const detail = demande.diff ?? lireArguments(demande.args);
  const installation = estInstallation(demande);
  return (
    <div className="lm-accord-detail">
      {!installation && (
        <p className="lm-texte">
          <code>{demande.tool}</code> {demande.reason}
        </p>
      )}
      {detail && <pre className="locaryn-outil-pre">{detail}</pre>}
      {demande.hors_projet ? (
        <p className="lm-texte">
          Hors du projet : <code>{demande.hors_projet}</code>. L'accord ne vaut que pour cette fois.
        </p>
      ) : (
        <>
          <ChoixReglage
            label="Portée de l'accord"
            valeur={portee}
            options={PORTEES}
            onChange={onPortee}
          />
          <p className="lm-texte">{PORTEES.find((p) => p.value === portee)?.aide}</p>
        </>
      )}
      {onAutonome && !installation && (
        <button type="button" className="lm-lien" disabled={occupe} onClick={onAutonome}>
          Passer cette conversation en Autonome
        </button>
      )}
    </div>
  );
}

type PiedProps = { oui: string; occupe: boolean; onTrancher: (allow: boolean) => void };

function Pied({ oui, occupe, onTrancher }: PiedProps) {
  return (
    <div className="lm-accord-pied">
      <button
        type="button"
        className="locaryn-btn-ghost"
        disabled={occupe}
        onClick={() => onTrancher(false)}
      >
        Refuser
      </button>
      <button
        type="button"
        className="locaryn-btn-primary"
        disabled={occupe}
        onClick={() => onTrancher(true)}
      >
        {occupe && <LoSpinner size="sm" />}
        {oui}
      </button>
    </div>
  );
}

function Ilot({ demande, suivantes, onTrancher, onAutonome }: Props) {
  const [ouvert, setOuvert] = useState(demande.risk === "critical");
  const [portee, setPortee] = useState<RiskScope>("once");
  const [occupe, setOccupe] = useState(false);
  const { call_id, tool, agent } = demande;

  const faire = (geste: () => Promise<void>) => {
    setOccupe(true);
    geste()
      .catch(echecVisible("Réponse non transmise"))
      .finally(() => setOccupe(false));
  };
  const trancher = (allow: boolean) =>
    faire(() =>
      onTrancher({ call_id, tool, allow, scope: allow ? portee : "once", agent: agent?.id }),
    );

  return (
    <section className="locaryn-ilot lm-accord" aria-label="Le modèle attend votre accord">
      <Tete demande={demande} />
      <Objet demande={demande} />
      <button
        type="button"
        className="lm-lien"
        aria-expanded={ouvert}
        onClick={() => setOuvert((v) => !v)}
      >
        {ouvert ? "Masquer le détail" : "Détail et portée"}
      </button>
      {ouvert && (
        <Detail
          demande={demande}
          portee={portee}
          onPortee={setPortee}
          occupe={occupe}
          onAutonome={onAutonome && (() => faire(onAutonome))}
        />
      )}
      <Pied
        oui={estInstallation(demande) ? "Installer" : "Autoriser"}
        occupe={occupe}
        onTrancher={trancher}
      />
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

/**
 * Le modèle attend un accord. Un îlot au-dessus du champ, pas une fenêtre : on
 * peut relire le fil avant de répondre, et le retour d'Android ne referme pas
 * une demande sans que personne ait tranché.
 *
 * Deux sous-agents peuvent numéroter leur appel pareil : chacun a son îlot,
 * et la portée choisie pour l'un ne passe pas à l'autre.
 */
export function Autorisation(props: Props) {
  return <Ilot key={props.demande.agent?.id ?? ""} {...props} />;
}
