/**
 * Repérer les secrets dans un texte : jetons d'API, mots de passe, clés.
 *
 * Deux sources : les formats connus (préfixes des grands services, clés PEM,
 * JWT, identifiants dans une URL, « mot de passe : … ») et, pour le reste,
 * les longues chaînes au hasard trop marqué pour être un mot ou un chemin.
 * `||texte||` masque à la main ce que rien n'a repéré, comme les spoilers.
 */

export type Secret = { debut: number; fin: number; nature: string };

type Motif = { re: RegExp; nature: string; groupe?: number };

const MOTIFS: Motif[] = [
  {
    re: /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g,
    nature: "Clé privée",
  },
  { re: /\bsk-ant-[A-Za-z0-9_-]{20,}/g, nature: "Clé Anthropic" },
  { re: /\bsk-or-v1-[A-Za-z0-9]{20,}/g, nature: "Clé OpenRouter" },
  // Un chiffre au moins : « sk-learn-contrib-… » est un nom de paquet.
  { re: /\bsk-(?=[A-Za-z_-]*\d)[A-Za-z0-9_-]{20,}/g, nature: "Clé d'API" },
  { re: /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{30,}/g, nature: "Jeton GitHub" },
  { re: /\bgithub_pat_[A-Za-z0-9_]{22,}/g, nature: "Jeton GitHub" },
  { re: /\bglpat-[A-Za-z0-9_-]{20,}/g, nature: "Jeton GitLab" },
  { re: /\bxox[abprs]-[A-Za-z0-9-]{10,}/g, nature: "Jeton Slack" },
  { re: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g, nature: "Clé AWS" },
  { re: /\bAIza[0-9A-Za-z_-]{35}\b/g, nature: "Clé Google" },
  { re: /\bhf_[A-Za-z0-9]{30,}/g, nature: "Jeton Hugging Face" },
  { re: /\bnvapi-[A-Za-z0-9_-]{20,}/g, nature: "Clé NVIDIA" },
  { re: /\bnpm_[A-Za-z0-9]{30,}/g, nature: "Jeton npm" },
  { re: /\blocaryn_[A-Za-z0-9_-]{30,}/g, nature: "Jeton Locaryn" },
  { re: /\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g, nature: "Jeton JWT" },
  // https://utilisateur:motdepasse@hôte
  { re: /[a-z][a-z0-9+.-]*:\/\/[^\s:/@]+:([^\s@/]{3,})@/gi, nature: "Mot de passe", groupe: 1 },
];

/** « mot de passe : … », `DB_PASSWORD=…`, `"token": "…"` : l'étiquette, un
 *  guillemet s'il y en a un, la valeur. Ce qui suit l'étiquette n'est un
 *  secret que si [`estUneValeur`] le dit. */
const ETIQUETTE =
  /(?<![A-Za-z0-9])(?:[A-Za-z0-9]+[_-])*(mot de passe|mdp|password|passwd|pwd|passphrase|token|jeton|secret(?:[_-]access)?(?:[_-]key)?|api[_ -]?key|cl[ée] d['’]api)["'`]?\s*(?:est\s*)?[:=]\s*(["'`]?)([^\s"'`]{6,})/gi;

/** Ce qui a l'air tiré au hasard et se publie pourtant : certificats, clés
 *  publiques, empreintes de paquets, images intégrées, adresses de pages. */
const PUBLICS = [
  /-----BEGIN (?:CERTIFICATE|[A-Z ]*PUBLIC KEY)-----[\s\S]*?(?:-----END [A-Z ]+-----|$)/g,
  /\bssh-(?:rsa|ed25519)\s+\S+/g,
  /\bsha(?:1|256|384|512)-[A-Za-z0-9+/=]+/g,
  /\bdata:[\w.+-]+\/[\w.+-]+;base64,[A-Za-z0-9+/=]+/g,
  /\bhttps?:\/\/[^\s"'`<>?#]+/g,
];

const SPOILER = /\|\|(?=\S)([^|\n]{0,299}\S)\|\|/g;

/** Bits d'entropie par caractère. */
function entropie(s: string): number {
  const n = new Map<string, number>();
  for (const c of s) n.set(c, (n.get(c) ?? 0) + 1);
  let h = 0;
  for (const k of n.values()) {
    const p = k / s.length;
    h -= p * Math.log2(p);
  }
  return h;
}

/** Combien de fois le texte passe d'une sorte de caractère à l'autre
 *  (minuscule, majuscule, chiffre), sur le nombre de passages possibles. Un
 *  tirage au hasard change six fois sur dix ; un chemin, un identifiant ou un
 *  alphabet recopié reste longtemps dans la même sorte. */
function alternance(s: string): number {
  const sortes = [...s.replace(/[^A-Za-z0-9]/g, "")].map((c) =>
    /[a-z]/.test(c) ? "a" : /[A-Z]/.test(c) ? "A" : "0",
  );
  const passages = sortes.filter((c, i) => i > 0 && c !== sortes[i - 1]).length;
  return passages / Math.max(1, sortes.length - 1);
}

/** Entre guillemets, en bout de ligne, ou suivie d'autre chose. */
type Contexte = "guillemets" | "fin" | "suite";

const MOTS_ORDINAIRES =
  /^(?:string|number|boolean|object|bearer|required|optional|undefined|password|passwd|secret|obligatoire|requis|incorrect|invalide|oubli|inchang)/i;

/** Un appel, un index, un type générique, un champ d'objet. */
const CODE =
  /^[A-Za-z_$][\w$]*(?:(?:\.|::|->|\?\.)[A-Za-z_$][\w$]*)*(?:[!?]?[([<{]|(?<=[.:>][\w$]*)[;,)]*$)/;

/** Ce qui suit « password = » est-il un secret, ou du code ordinaire ?
 *
 *  `password: string`, `token = lireJeton()`, `secret: process.env.SECRET` et
 *  `password=$DB_PASSWORD` parlent d'un secret sans en contenir : les masquer
 *  rendait illisible tout code qui en manipule, et rangeait « string; » au
 *  coffre. */
function estUneValeur(etiquette: string, valeur: string, contexte: Contexte): boolean {
  // Un exemple à remplacer, une variable, un gabarit.
  if (/^(?:your|votre|xxx|<|\*{3})|\.{3}|…/i.test(valeur)) return false;
  if (/^(?:[$%{@?]|[&*!]+[A-Za-z_])/.test(valeur)) return false;
  // « token : 128000 » compte des jetons ; un mot de passe peut être un code.
  if (/^\d+$/.test(valeur)) return !/token|jeton|secret/i.test(etiquette);
  // Personne n'écrit « mot de passe » avec des espaces dans du code.
  const enPhrase = /\s/.test(etiquette.trim());
  if (/^[\p{L}_.:-]+$/u.test(valeur)) {
    // Que des lettres : un mot de passe faible, ou un mot tout court. Entre
    // guillemets ou seul au bout d'une phrase, le premier est plus probable —
    // sauf un libellé (« Password ») ou un mot du métier.
    if (MOTS_ORDINAIRES.test(valeur)) return false;
    return contexte === "guillemets" ? /^[a-z]+$/.test(valeur) : enPhrase && contexte === "fin";
  }
  return contexte === "guillemets" || enPhrase || !CODE.test(valeur);
}

/** Une chaîne au hasard : minuscules, majuscules et chiffres mêlés, longue,
 *  dense. Les empreintes hexadécimales (git, UUID) n'ont pas de majuscules et
 *  restent lisibles ; un chemin ou un mot composé n'a pas cette entropie. */
function auHasard(s: string): boolean {
  if (s.length < 32) return false;
  if (!/[a-z]/.test(s) || !/[A-Z]/.test(s) || !/[0-9]/.test(s)) return false;
  // Un identifiant de code (motsCollésEnCamel2) a peu de chiffres et de
  // majuscules ; un jeton tiré au hasard en a plusieurs de chaque.
  if ((s.match(/[0-9]/g)?.length ?? 0) < 3 || (s.match(/[A-Z]/g)?.length ?? 0) < 3) return false;
  return entropie(s) >= 4.2 && alternance(s) >= 0.4;
}

const fin = (apres: string): Contexte => (/^[ \t]*(?:\n|$)/.test(apres) ? "fin" : "suite");

/** Les valeurs qui suivent une étiquette (« mot de passe : … »). */
function secretsEtiquetes(texte: string): Secret[] {
  const trouves: Secret[] = [];
  for (const r of texte.matchAll(ETIQUETTE)) {
    const [tout, etiquette, guillemet, brut] = r;
    // La ponctuation de la phrase ou de l'instruction n'en fait pas partie.
    const valeur = guillemet ? brut : brut.replace(/[;,]+$/, "");
    const apres = texte.slice(r.index + tout.length);
    const contexte = guillemet && apres.startsWith(guillemet) ? "guillemets" : fin(apres);
    if (valeur.length < 6 || !estUneValeur(etiquette, valeur, contexte)) continue;
    const debut = r.index + tout.length - brut.length;
    trouves.push({ debut, fin: debut + valeur.length, nature: "Mot de passe" });
  }
  return trouves;
}

/** Les longues chaînes au hasard, hors de ce qui se publie. */
function jetonsAuHasard(texte: string): Secret[] {
  const publics = PUBLICS.flatMap((re) =>
    [...texte.matchAll(re)].map((r) => ({ debut: r.index, fin: r.index + r[0].length })),
  );
  return [...texte.matchAll(/[A-Za-z0-9_+/=-]{32,}/g)]
    .map((r) => {
      // `access_token=Zb3k…` : le nom du paramètre reste lisible.
      const nom = /^[A-Za-z_-]+=/.exec(r[0])?.[0].length ?? 0;
      return { debut: r.index + nom, fin: r.index + r[0].length, nature: "Jeton" };
    })
    .filter((s) => auHasard(texte.slice(s.debut, s.fin)))
    .filter((s) => !publics.some((p) => s.debut >= p.debut && s.debut < p.fin));
}

/** Les secrets d'un texte, dans l'ordre, sans chevauchement. */
export function trouverSecrets(texte: string, avecSpoilers = true): Secret[] {
  const trouves: Secret[] = [];
  for (const m of MOTIFS) {
    m.re.lastIndex = 0;
    for (const r of texte.matchAll(m.re)) {
      const brut = m.groupe ? r[m.groupe] : r[0];
      if (!brut || r.index === undefined) continue;
      // Le dernier : `https://abc:abc@hôte` masquait l'identifiant.
      const decal = m.groupe ? r[0].lastIndexOf(brut) : 0;
      trouves.push({
        debut: r.index + decal,
        fin: r.index + decal + brut.length,
        nature: m.nature,
      });
    }
  }
  trouves.push(...secretsEtiquetes(texte), ...jetonsAuHasard(texte));
  if (avecSpoilers) {
    for (const r of texte.matchAll(SPOILER)) {
      if (r.index !== undefined) {
        trouves.push({ debut: r.index, fin: r.index + r[0].length, nature: "Masqué" });
      }
    }
  }
  trouves.sort((a, b) => a.debut - b.debut || b.fin - a.fin);
  const nets: Secret[] = [];
  for (const s of trouves) {
    const der = nets[nets.length - 1];
    if (der && s.debut < der.fin) continue;
    nets.push(s);
  }
  return nets;
}

export function contientSecret(texte: string): boolean {
  return trouverSecrets(texte).length > 0;
}

/** La valeur d'un secret repéré : le texte d'un spoiler sans ses `||`. */
export function valeurDe(texte: string, s: Secret): string {
  const v = texte.slice(s.debut, s.fin);
  return s.nature === "Masqué" ? v.slice(2, -2) : v;
}

/** Ce que l'écran montre d'un secret : les premiers caractères. */
export const VISIBLES = 4;
