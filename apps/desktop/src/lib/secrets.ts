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
  { re: /\bsk-(?:proj-)?[A-Za-z0-9_-]{20,}/g, nature: "Clé d'API" },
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
  // « mot de passe : … », password=…, token: …
  {
    re: /\b(?:mot de passe|mdp|password|passwd|pwd|passphrase|token|jeton|secret|api[_ -]?key|cl[ée] d['’]api)\s*(?:est\s*)?[:=]\s*["'`]?([^\s"'`]{6,})/gi,
    nature: "Mot de passe",
    groupe: 1,
  },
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

/** Une chaîne au hasard : minuscules, majuscules et chiffres mêlés, longue,
 *  dense. Les empreintes hexadécimales (git, UUID) n'ont pas de majuscules et
 *  restent lisibles ; un chemin ou un mot composé n'a pas cette entropie. */
function auHasard(s: string): boolean {
  if (s.length < 32) return false;
  if (!/[a-z]/.test(s) || !/[A-Z]/.test(s) || !/[0-9]/.test(s)) return false;
  // Un identifiant de code (motsCollésEnCamel2) a peu de chiffres et de
  // majuscules ; un jeton tiré au hasard en a plusieurs de chaque.
  if ((s.match(/[0-9]/g)?.length ?? 0) < 3 || (s.match(/[A-Z]/g)?.length ?? 0) < 3) return false;
  return entropie(s) >= 4.2;
}

/** Les secrets d'un texte, dans l'ordre, sans chevauchement. */
export function trouverSecrets(texte: string, avecSpoilers = true): Secret[] {
  const trouves: Secret[] = [];
  for (const m of MOTIFS) {
    m.re.lastIndex = 0;
    for (const r of texte.matchAll(m.re)) {
      const brut = m.groupe ? r[m.groupe] : r[0];
      if (!brut || r.index === undefined) continue;
      const decal = m.groupe ? r[0].indexOf(brut) : 0;
      trouves.push({
        debut: r.index + decal,
        fin: r.index + decal + brut.length,
        nature: m.nature,
      });
    }
  }
  for (const r of texte.matchAll(/[A-Za-z0-9_+/=-]{32,}/g)) {
    if (r.index !== undefined && auHasard(r[0])) {
      trouves.push({ debut: r.index, fin: r.index + r[0].length, nature: "Jeton" });
    }
  }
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
