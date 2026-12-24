import {
  type Commande,
  type EtatOutil,
  Icon,
  LoProgress,
  decrireOutil,
  jouerTerminal,
  lireCommande,
  lireResultat,
  lisible,
  useChrono,
} from "@locaryn/ui-core";
import { useEffect, useMemo, useRef, useState } from "react";
import { type EtatCommandeOuverte, SuiteDeCommande, useCommandeOuverte } from "./CommandeOuverte";

type Props = {
  tool: string;
  args: unknown;
  status: EtatOutil;
  output: string;
  /** La sortie reçue en direct pendant l'exécution. */
  live?: string;
  /** La commande laissée ouverte par cet appel, à suivre jusqu'à sa fin. */
  ouverte?: string;
  /** Pas encore commencé : l'accord de la personne est attendu. */
  accord?: boolean;
};

/** Le terminal d'une commande : en direct pendant qu'elle tourne. */
function Terminal({
  texte,
  erreur,
  direct,
}: {
  texte: string;
  erreur?: string;
  direct: boolean;
}) {
  const ref = useRef<HTMLPreElement>(null);
  const colle = useRef(true);
  // biome-ignore lint/correctness/useExhaustiveDependencies: suivre la fin à chaque nouveau morceau.
  useEffect(() => {
    const el = ref.current;
    if (el && colle.current) el.scrollTop = el.scrollHeight;
  }, [texte, erreur]);
  if (!texte && !erreur) {
    return (
      <pre className="locaryn-cmd-sortie is-vide">
        {direct ? "Rien d'affiché pour l'instant…" : "(aucune sortie)"}
      </pre>
    );
  }
  return (
    <pre
      ref={ref}
      className="locaryn-cmd-sortie"
      onScroll={(e) => {
        const el = e.currentTarget;
        colle.current = el.scrollHeight - el.scrollTop - el.clientHeight < 24;
      }}
    >
      {jouerTerminal(texte)}
      {erreur && <span className="locaryn-cmd-stderr">{jouerTerminal(erreur)}</span>}
    </pre>
  );
}

function CarteCommande({
  c,
  status,
  output,
  live,
  ouverte,
  vue,
  accord,
}: {
  c: Commande;
  status: Props["status"];
  output: string;
  live?: string;
  ouverte?: string;
  vue?: EtatCommandeOuverte | null;
  accord?: boolean;
}) {
  const r = status === "running" ? null : lireResultat(output);
  return (
    <div className="locaryn-cmd">
      <div className="locaryn-cmd-tete">
        <span className={`locaryn-cmd-lieu is-${c.sorte}`}>{c.lieu}</span>
        {c.root && <span className="locaryn-cmd-root">root</span>}
        {c.dossier && <span className="locaryn-cmd-dossier">{c.dossier}</span>}
        <span className="locaryn-cmd-espace" />
        {r && r.code !== null && (
          <span className={`locaryn-cmd-code ${r.code === 0 ? "is-ok" : "is-ko"}`}>
            code {r.code}
          </span>
        )}
        {c.delai !== undefined && <span className="locaryn-cmd-delai">délai {c.delai} s</span>}
      </div>
      {c.commande && (
        <pre className="locaryn-cmd-ligne">
          <span className="locaryn-cmd-invite" aria-hidden="true">
            {c.suite ? ">" : c.root ? "#" : "$"}
          </span>
          {c.commande}
        </pre>
      )}
      {accord ? null : status === "running" ? (
        <Terminal texte={live ?? ""} direct />
      ) : vue && ouverte ? (
        <>
          <Terminal texte={vue.output} direct={vue.state === "running"} />
          <SuiteDeCommande session={ouverte} vue={vue} />
        </>
      ) : r ? (
        <>
          <Terminal texte={r.stdout} erreur={r.stderr} direct={false} />
          {r.notes.map((n) => (
            <p key={n} className="locaryn-cmd-note">
              {n}
            </p>
          ))}
        </>
      ) : (
        <Terminal texte={lisible(output)} direct={false} />
      )}
    </div>
  );
}

/** La réponse d'un outil au-delà de cette taille est coupée à l'affichage. */
const REPONSE_MAX = 8000;

function DetailOutil({ args, status, output, live }: Omit<Props, "tool">) {
  const texte = status === "running" ? jouerTerminal(live ?? "") : lisible(output);
  return (
    <>
      <div className="locaryn-outil-section">Demande</div>
      <pre className="locaryn-outil-pre">{JSON.stringify(args, null, 2)}</pre>
      {texte && (
        <>
          <div className="locaryn-outil-section">Réponse</div>
          <pre className="locaryn-outil-pre">
            {texte.length > REPONSE_MAX ? `${texte.slice(0, REPONSE_MAX)}…` : texte}
          </pre>
        </>
      )}
    </>
  );
}

/** Ce que la ligne dit d'une commande restée ouverte. */
function etatOuvert(vue: EtatCommandeOuverte): string {
  if (vue.state === "waiting") return "attend une réponse";
  return vue.state === "running" ? `en cours, ${vue.seconds} s` : "terminée";
}

/** Un appel d'outil : une ligne (verbe, cible, résultat) qui se déplie. */
export function ToolCard({ tool, args, status, output, live, ouverte, accord }: Props) {
  const enCours = status === "running";
  const tourne = enCours && !accord;
  const vue = useCommandeOuverte(enCours ? undefined : ouverte);
  // Une carte relue plus tard ne s'ouvre que si sa commande vit vraiment.
  const aTourne = useRef(enCours);
  if (enCours) aTourne.current = true;
  const vivante = vue ? vue.state !== "exited" : vue === undefined && !!ouverte && aTourne.current;
  const secondes = useChrono(tourne);
  const commande = lireCommande(tool, args);
  const { verbe, cible, resultat } = useMemo(
    () => decrireOutil(tool, args, status, output),
    [tool, args, status, output],
  );
  // Une commande qui tourne s'ouvre d'elle-même : on voit sa sortie arriver en
  // direct, et sa question tant que personne n'y a répondu. Une fois finie,
  // elle se referme — ouvrable d'un clic pour relire.
  // Un clic fige ce choix (`manuel`) et l'emporte sur l'ouverture automatique.
  const [manuel, setManuel] = useState<boolean | null>(null);
  const open = manuel ?? ((enCours || vivante) && commande !== null);

  return (
    <div className={`locaryn-outil is-${status}`}>
      <button
        type="button"
        className="locaryn-outil-ligne"
        onClick={() => setManuel(!open)}
        aria-expanded={open}
        title={tool}
      >
        <span className={`locaryn-outil-verbe${tourne ? " lo-lum" : ""}`}>{verbe}</span>
        <span className="locaryn-outil-cible" data-no-translate>
          {cible}
        </span>
        <span className="locaryn-outil-resultat">
          {accord
            ? "attend votre accord"
            : enCours
              ? secondes > 0 && `${secondes} s`
              : vue
                ? etatOuvert(vue)
                : resultat}
        </span>
        <span className="locaryn-outil-caret" aria-hidden="true">
          <Icon name="caret-right" size={14} />
        </span>
      </button>
      {tourne && <LoProgress value={null} label="Outil en cours" />}
      {open && (
        <div className="locaryn-outil-detail">
          {commande ? (
            <CarteCommande
              c={commande}
              status={status}
              output={output}
              live={live}
              ouverte={ouverte}
              vue={vue}
              accord={accord}
            />
          ) : (
            <DetailOutil args={args} status={status} output={output} live={live} />
          )}
        </div>
      )}
    </div>
  );
}
