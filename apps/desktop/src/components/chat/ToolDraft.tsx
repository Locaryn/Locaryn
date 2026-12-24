import { LoProgress, highlightCode, languageFromPath } from "@locaryn/ui-core";
import { useEffect, useRef } from "react";

export type Brouillon = {
  index: number;
  tool: string;
  path: string | null;
  chars: number;
  tail: string;
};

function taille(n: number): string {
  if (n < 1000) return `${n} caractères`;
  return `${(n / 1000).toFixed(1)} k caractères`;
}

/**
 * Un appel d'outil pendant qu'il s'écrit : « Rédige index.html », la
 * taille déjà produite et la fin du contenu, en direct. Sans elle, un fichier
 * de plusieurs milliers de jetons laissait la réponse figée des minutes.
 */
export function ToolDraft({ brouillon }: { brouillon: Brouillon }) {
  const codeRef = useRef<HTMLPreElement>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: on suit la fin à chaque nouveau fragment
  useEffect(() => {
    const el = codeRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [brouillon.tail]);

  const nom = brouillon.path?.split(/[\\/]/).pop();
  return (
    <div className="locaryn-outils">
      <div className="locaryn-outil" aria-live="polite">
        <div className="locaryn-outil-ligne">
          <span className="locaryn-outil-verbe lo-lum">{nom ? "Rédige" : "Prépare"}</span>
          <span className="locaryn-outil-cible" data-no-translate>
            {nom ?? brouillon.tool}
          </span>
          <span className="locaryn-outil-resultat">{taille(brouillon.chars)}</span>
        </div>
        <LoProgress value={null} />
        {brouillon.tail && (
          <pre
            ref={codeRef}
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
