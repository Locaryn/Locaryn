/**
 * Pas de saisie automatique du navigateur dans les champs de l'application.
 *
 * La vue web proposait sous chaque champ ce qui y avait déjà été tapé — les
 * liens de dépôts collés la veille, des adresses, des noms — dans une liste
 * qui n'est pas la nôtre. Sous Windows, elle est coupée à la source (réglages
 * WebView2) ; ceci couvre les autres systèmes et les runtimes trop anciens.
 * Un champ qui fixe lui-même `autocomplete` garde sa valeur.
 */

const CHAMPS = "input:not([autocomplete]), textarea:not([autocomplete]), form:not([autocomplete])";

function couper(racine: ParentNode) {
  for (const el of racine.querySelectorAll(CHAMPS)) el.setAttribute("autocomplete", "off");
}

if (typeof document !== "undefined" && typeof MutationObserver !== "undefined") {
  const demarrer = () => {
    couper(document);
    new MutationObserver((changements) => {
      for (const c of changements) {
        for (const n of c.addedNodes) {
          if (!(n instanceof Element)) continue;
          if (n.matches(CHAMPS)) n.setAttribute("autocomplete", "off");
          couper(n);
        }
      }
    }).observe(document.documentElement, { childList: true, subtree: true });
  };
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", demarrer, { once: true });
  } else {
    demarrer();
  }
}
