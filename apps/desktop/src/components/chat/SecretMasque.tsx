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

/** Le même texte, masqué une fois pour toutes : là où une puce ne se clique
 *  pas (l'aperçu d'un raisonnement, déjà dans un bouton). */
export function texteMasque(texte: string): string {
  let sortie = "";
  let pos = 0;
  for (const s of trouverSecrets(texte)) {
    sortie += texte.slice(pos, s.debut) + masque(valeurDe(texte, s));
    pos = s.fin;
  }
  return sortie + texte.slice(pos);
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

/** Un texte lu d'un seul tenant, et les nœuds dont il vient. */
type Passage = { texte: string; dansBloc: boolean; morceaux: { noeud: Text; debut: number }[] };

/** Ce qui se lit d'un trait : un paragraphe, une cellule, un bloc de code. */
const PASSAGE = "pre code, p, li, td, th, h1, h2, h3, h4, h5, h6, blockquote";

/** Les passages d'un contenu. La coloration du code et le gras découpent une
 *  phrase en plusieurs nœuds : lus un par un, `mot de passe : **Soleil2024**`
 *  et `DB_PASSWORD=Xy12zz` ne montraient plus rien à reconnaître. */
function passages(racine: HTMLElement): Passage[] {
  const trouves = new Map<Element, Passage>();
  const marcheur = document.createTreeWalker(
    racine,
    NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT,
    (n) =>
      n instanceof HTMLElement && n.matches(".secret-masque, .md-code-bar")
        ? NodeFilter.FILTER_REJECT
        : NodeFilter.FILTER_ACCEPT,
  );
  while (marcheur.nextNode()) {
    const n = marcheur.currentNode;
    const lieu = n.parentElement?.closest(PASSAGE) ?? racine;
    if (n instanceof HTMLBRElement) {
      const p = trouves.get(lieu);
      if (p) p.texte += "\n";
    }
    if (!(n instanceof Text)) continue;
    const p = trouves.get(lieu) ?? { texte: "", dansBloc: lieu.matches("pre code"), morceaux: [] };
    p.morceaux.push({ noeud: n, debut: p.texte.length });
    p.texte += n.data;
    trouves.set(lieu, p);
  }
  return [...trouves.values()];
}

/** Où tombe une position du passage : le nœud, et la place dans ce nœud.
 *  `fin` : la position qui suit le dernier caractère, donc dans son nœud. */
function situer(p: Passage, position: number, fin: boolean): [Text, number] | null {
  const cherche = fin ? position - 1 : position;
  const m = p.morceaux.find((x) => cherche >= x.debut && cherche < x.debut + x.noeud.length);
  return m ? [m.noeud, position - m.debut] : null;
}

function creerPuce(valeur: string, nature: string): HTMLButtonElement {
  const puce = document.createElement("button");
  puce.type = "button";
  puce.className = "secret-masque";
  puce.textContent = masque(valeur);
  puce.title = etiquette(nature);
  valeurs.set(puce, valeur);
  puce.addEventListener("click", () => void basculerDom(puce));
  return puce;
}

/** Le contenu déjà relu de chaque bloc : une réponse en cours ne fait relire
 *  que celui qui s'écrit, pas toute la réponse à chaque image. */
const relus = new WeakMap<Element, string>();

/** Masquer les secrets d'un contenu HTML déjà rendu (réponses en markdown). */
export function masquerDom(racine: HTMLElement) {
  for (const bloc of racine.children) {
    if (!(bloc instanceof HTMLElement) || relus.get(bloc) === bloc.textContent) continue;
    for (const passage of passages(bloc)) masquerPassage(passage);
    relus.set(bloc, bloc.textContent ?? "");
  }
}

function masquerPassage(p: Passage) {
  // Dans un bloc de code, `a ||b|| c` est un opérateur, pas un spoiler. Du
  // dernier au premier : les positions qui précèdent restent justes.
  for (const s of trouverSecrets(p.texte, !p.dansBloc).reverse()) {
    const debut = situer(p, s.debut, false);
    const fin = situer(p, s.fin, true);
    if (!debut || !fin) continue;
    if (s.nature === "Masqué" && debut[0].parentElement?.closest("code")) continue;
    const zone = document.createRange();
    zone.setStart(...debut);
    zone.setEnd(...fin);
    zone.deleteContents();
    zone.insertNode(creerPuce(valeurDe(p.texte, s), s.nature));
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
