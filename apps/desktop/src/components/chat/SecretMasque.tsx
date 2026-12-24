import { Fragment, useState } from "react";
import { core } from "../../lib/core";
import { ecrirePressePapiers } from "../../lib/pressePapiers";
import { VISIBLES, contientSecret, trouverSecrets, valeurDe } from "../../lib/secrets";

/**
 * Les secrets d'un message s'affichent masqués : leurs premiers caractères,
 * pour savoir lequel c'est, puis un bandeau opaque. Un clic demande au système
 * de vérifier qui est devant l'écran (Windows Hello) avant de montrer le reste.
 * Copier un message ou un bloc qui en contient passe par la même vérification.
 */

/** Combien de temps un secret révélé reste lisible. */
const DUREE_VISIBLE_MS = 30_000;

const RAISON = "Locaryn veut afficher un secret de la conversation.";

/** Vérifier l'identité ; vrai si l'affichage est permis. Sans Windows Hello
 *  configuré, rien de plus fort que la session ouverte ne protège l'écran : on
 *  laisse voir, comme avant. */
export async function verifierPourSecret(raison = RAISON): Promise<boolean> {
  try {
    return (await core.verifierIdentite(raison)) !== "refusee";
  } catch {
    return false;
  }
}

/** Avant de copier un texte : vérification s'il contient un secret. */
export async function copiePermise(texte: string): Promise<boolean> {
  if (!contientSecret(texte)) return true;
  return verifierPourSecret("Locaryn veut copier un texte qui contient un secret.");
}

/** Copier un texte, après vérification s'il contient un secret. */
export async function copierProtege(texte: string): Promise<boolean> {
  if (!(await copiePermise(texte))) return false;
  await ecrirePressePapiers(texte);
  return true;
}

function masque(valeur: string): string {
  const reste = Math.max(4, Math.min(12, valeur.length - VISIBLES));
  return `${valeur.slice(0, VISIBLES)}${"•".repeat(reste)}`;
}

/** Les secrets du texte rendu, déjà dans la page : `nature` → info-bulle. */
function etiquette(nature: string): string {
  return nature === "Masqué"
    ? "Texte masqué — cliquer pour l'afficher"
    : `${nature} — cliquer pour l'afficher`;
}

function Puce({ valeur, nature }: { valeur: string; nature: string }) {
  const [vu, setVu] = useState(false);
  const [refus, setRefus] = useState(false);
  async function basculer() {
    if (vu) {
      setVu(false);
      return;
    }
    if (await verifierPourSecret()) {
      setVu(true);
      window.setTimeout(() => setVu(false), DUREE_VISIBLE_MS);
    } else {
      setRefus(true);
      window.setTimeout(() => setRefus(false), 600);
    }
  }
  return (
    <button
      type="button"
      className={`secret-masque${vu ? " secret-masque--vu" : ""}${refus ? " secret-masque--refus" : ""}`}
      title={vu ? "Cliquer pour masquer" : etiquette(nature)}
      onClick={basculer}
    >
      {vu ? valeur : masque(valeur)}
    </button>
  );
}

/** Un texte brut dont les secrets sont masqués. */
export function TexteMasque({ texte }: { texte: string }) {
  const secrets = trouverSecrets(texte);
  if (secrets.length === 0) return <>{texte}</>;
  const morceaux: React.ReactNode[] = [];
  let pos = 0;
  for (const s of secrets) {
    if (s.debut > pos)
      morceaux.push(<Fragment key={`t${pos}`}>{texte.slice(pos, s.debut)}</Fragment>);
    morceaux.push(<Puce key={`s${s.debut}`} valeur={valeurDe(texte, s)} nature={s.nature} />);
    pos = s.fin;
  }
  if (pos < texte.length) morceaux.push(<Fragment key={`t${pos}`}>{texte.slice(pos)}</Fragment>);
  return <>{morceaux}</>;
}

/** Les valeurs des puces posées dans du HTML injecté : hors du DOM, pour
 *  qu'aucune lecture de la page (sélection, outil, extension) ne les trouve. */
const valeurs = new WeakMap<HTMLElement, string>();

/** Masquer les secrets d'un contenu HTML déjà rendu (réponses en markdown). */
/** Le texte d'un élément tel qu'il était avant `masquerDom` : les puces
 *  rendent leur valeur. Pour copier ou exécuter un bloc de code masqué. */
export function texteClair(el: Node | null): string {
  if (!el) return "";
  if (el.nodeType === Node.TEXT_NODE) return (el as Text).data;
  if (el instanceof HTMLElement && el.classList.contains("secret-masque")) {
    return valeurs.get(el) ?? el.textContent ?? "";
  }
  let texte = "";
  for (const enfant of el.childNodes) texte += texteClair(enfant);
  return texte;
}

export function masquerDom(racine: HTMLElement) {
  const marcheur = document.createTreeWalker(racine, NodeFilter.SHOW_TEXT, {
    acceptNode: (n) =>
      n.parentElement?.closest(".secret-masque")
        ? NodeFilter.FILTER_REJECT
        : NodeFilter.FILTER_ACCEPT,
  });
  const noeuds: Text[] = [];
  while (marcheur.nextNode()) noeuds.push(marcheur.currentNode as Text);
  for (const noeud of noeuds) {
    const texte = noeud.data;
    // Dans du code, `a || b` est un opérateur, pas un spoiler.
    const dansCode = !!noeud.parentElement?.closest("code, pre");
    const secrets = trouverSecrets(texte, !dansCode);
    if (secrets.length === 0) continue;
    const frag = document.createDocumentFragment();
    let pos = 0;
    for (const s of secrets) {
      if (s.debut > pos) frag.append(texte.slice(pos, s.debut));
      const valeur = valeurDe(texte, s);
      const puce = document.createElement("button");
      puce.type = "button";
      puce.className = "secret-masque";
      puce.textContent = masque(valeur);
      puce.title = etiquette(s.nature);
      valeurs.set(puce, valeur);
      puce.addEventListener("click", () => void basculerDom(puce));
      frag.append(puce);
      pos = s.fin;
    }
    if (pos < texte.length) frag.append(texte.slice(pos));
    noeud.replaceWith(frag);
  }
}

async function basculerDom(puce: HTMLElement) {
  const valeur = valeurs.get(puce);
  if (valeur === undefined) return;
  if (puce.classList.contains("secret-masque--vu")) {
    puce.classList.remove("secret-masque--vu");
    puce.textContent = masque(valeur);
    return;
  }
  if (!(await verifierPourSecret())) {
    puce.classList.add("secret-masque--refus");
    window.setTimeout(() => puce.classList.remove("secret-masque--refus"), 600);
    return;
  }
  puce.classList.add("secret-masque--vu");
  puce.textContent = valeur;
  puce.title = "Cliquer pour masquer";
  window.setTimeout(() => {
    if (!puce.isConnected || !puce.classList.contains("secret-masque--vu")) return;
    puce.classList.remove("secret-masque--vu");
    puce.textContent = masque(valeur);
  }, DUREE_VISIBLE_MS);
}

/** Ranger au coffre les secrets d'un message envoyé. Silencieux en cas
 *  d'échec : le message part quoi qu'il arrive. */
export function rangerSecrets(texte: string) {
  for (const s of trouverSecrets(texte)) {
    if (s.nature === "Masqué") continue;
    const valeur = valeurDe(texte, s);
    core.coffreGarder(valeur, s.nature).catch((e) => console.warn("coffre :", e));
  }
}
