import { echecVisible, patcherBlocs, renderMarkdownBlocs } from "@locaryn/ui-core";
import { useLayoutEffect, useRef } from "react";
import { copierTexte } from "../../lib/presse-papiers";

const COPIE_MS = 1500;

function boutonCopier(pre: HTMLPreElement): HTMLButtonElement {
  const bouton = document.createElement("button");
  bouton.type = "button";
  bouton.className = "md-code-btn";
  bouton.textContent = "Copier";
  bouton.onclick = () => {
    // Le code se lit au toucher : pendant l'écriture, le bloc s'allonge encore.
    copierTexte(pre.querySelector("code")?.textContent ?? "")
      .then(() => {
        bouton.textContent = "Copié";
        window.setTimeout(() => {
          bouton.textContent = "Copier";
        }, COPIE_MS);
      })
      .catch(echecVisible("Copie impossible"));
  };
  return bouton;
}

/** Donner à un bloc de code apparu sa barre : le langage, et « Copier ». */
function garnir(pre: HTMLPreElement): void {
  if (pre.dataset.enhanced === "1") return;
  pre.dataset.enhanced = "1";
  const barre = document.createElement("div");
  barre.className = "md-code-bar";
  const langage = document.createElement("span");
  langage.className = "md-code-lang";
  langage.textContent = (pre.dataset.lang ?? "").toLowerCase();
  barre.append(langage, boutonCopier(pre));
  pre.prepend(barre);
}

/**
 * Le Markdown d'une réponse, bloc par bloc : seul le bloc qui s'écrit est
 * redessiné. Avant l'affichage (`useLayoutEffect`), pour qu'aucun jeton ne
 * fasse sauter le texte.
 */
export function TexteMarkdown({ texte }: { texte: string }) {
  const racine = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!racine.current) return;
    patcherBlocs(racine.current, renderMarkdownBlocs(texte));
    for (const pre of racine.current.querySelectorAll<HTMLPreElement>("pre.md-code")) garnir(pre);
  }, [texte]);
  return <div ref={racine} className="locaryn-msg-md" />;
}
