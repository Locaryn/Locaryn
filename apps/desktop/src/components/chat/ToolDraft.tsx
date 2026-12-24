import {
  LoProgress,
  decrireOutil,
  highlightCode,
  languageFromPath,
  useColleAuBas,
} from "@locaryn/ui-core";

export type Brouillon = {
  index: number;
  tool: string;
  path: string | null;
  chars: number;
  tail: string;
};

function taille(n: number): string {
  if (n < 1000) return `${n} caractère${n > 1 ? "s" : ""}`;
  return `${(n / 1000).toFixed(1)} k caractères`;
}

/**
 * Un appel d'outil pendant qu'il s'écrit : « Rédige index.html », la
 * taille déjà produite et la fin du contenu, en direct. Sans elle, un fichier
 * de plusieurs milliers de jetons laissait la réponse figée des minutes.
 */
export function ToolDraft({ brouillon }: { brouillon: Brouillon }) {
  const { ref, onScroll } = useColleAuBas<HTMLPreElement>(brouillon.tail);

  const nom = brouillon.path?.split(/[\\/]/).pop();
  // Le verbe de l'outil : une lecture qui s'écrit n'est pas une rédaction.
  const { verbe } = decrireOutil(brouillon.tool, { path: nom }, "running", "");
  return (
    <div className="locaryn-outils">
      <div className="locaryn-outil" aria-live="polite">
        <div className="locaryn-outil-ligne">
          <span className="locaryn-outil-verbe lo-lum">{nom ? verbe : "Prépare"}</span>
          <span className="locaryn-outil-cible" data-no-translate>
            {nom ?? brouillon.tool}
          </span>
          <span className="locaryn-outil-resultat">{taille(brouillon.chars)}</span>
        </div>
        <LoProgress value={null} />
        {brouillon.tail && (
          <pre
            ref={ref}
            onScroll={onScroll}
            className="locaryn-tool-draft-code"
            // biome-ignore lint/security/noDangerouslySetInnerHtml: highlightCode échappe chaque morceau avant de l'envelopper
            dangerouslySetInnerHTML={{
              __html: highlightCode(brouillon.tail, languageFromPath(brouillon.path ?? "")),
            }}
          />
        )}
      </div>
    </div>
  );
}
