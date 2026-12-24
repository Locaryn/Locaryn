/**
 * Les fichiers joints à un message. Une image part vers le modèle de vision ;
 * un texte rejoint le message sous une enveloppe qui dit d'où il vient ; un
 * document (PDF…) passe d'abord par le service, qui en tire le texte.
 */

export type PieceJointe = {
  id: string;
  nom: string;
  genre: "image" | "texte";
  /** Image : base64 sans préfixe. Texte : le contenu lu. */
  contenu: string;
  /** Image : l'adresse de la miniature. */
  apercu?: string;
};

/** Un texte lu sur place garde au plus ce nombre de caractères, comme le service. */
const TEXTE_MAX = 60_000;
/** Un document envoyé au service pour en tirer le texte pèse au plus ceci. */
const DOCUMENT_MAX = 40 * 1024 * 1024;
const ENTETE = "\n\n--- Fichier joint : ";

/** Le message qui part : ce que la personne a écrit, puis chaque texte joint. */
export function composerMessage(texte: string, pieces: PieceJointe[]): string {
  return pieces
    .filter((p) => p.genre === "texte")
    .reduce((m, p) => `${m}${ENTETE}${p.nom} ---\n${p.contenu}\n--- Fin de ${p.nom} ---`, texte);
}

/** L'inverse, pour relire : le message écrit, et le nom de ce qui y était joint. */
export function separerFichiers(contenu: string): { texte: string; fichiers: string[] } {
  const fichiers = [...contenu.matchAll(/\n\n--- Fichier joint : (.+?) ---\n/g)].map((m) => m[1]);
  return { texte: contenu.split(ENTETE)[0].trim(), fichiers };
}

function lireAdresse(f: File): Promise<string> {
  return new Promise((resoudre, rejeter) => {
    const lecteur = new FileReader();
    lecteur.onload = () => resoudre(String(lecteur.result));
    lecteur.onerror = () => rejeter(lecteur.error ?? new Error(`« ${f.name} » est illisible.`));
    lecteur.readAsDataURL(f);
  });
}

const sansPrefixe = (adresse: string) => adresse.slice(adresse.indexOf(",") + 1);

/** Le début du fichier dit si c'est du texte : un binaire porte des zéros. */
function porteDuTexte(octets: Uint8Array): boolean {
  const debut = octets.subarray(0, 8192);
  if (debut.includes(0)) return false;
  // `stream` : une séquence coupée par la limite n'est pas une erreur.
  try {
    new TextDecoder("utf-8", { fatal: true }).decode(debut, { stream: true });
    return true;
  } catch {
    // Pas de l'UTF-8 : c'est la réponse à la question posée.
    return false;
  }
}

function tronquer(texte: string): string {
  if (texte.length <= TEXTE_MAX) return texte;
  return `${texte.slice(0, TEXTE_MAX)}\n\n[Document tronqué : seuls les ${TEXTE_MAX} premiers caractères ont été joints.]`;
}

/** Lit un fichier choisi, collé ou déposé. `extraire` rend le texte d'un document. */
export async function lirePiece(
  f: File,
  extraire: (nom: string, base64: string) => Promise<string>,
): Promise<PieceJointe> {
  const base = { id: `${f.name}-${f.size}-${f.lastModified}`, nom: f.name };
  if (f.type.startsWith("image/")) {
    const apercu = await lireAdresse(f);
    return { ...base, genre: "image", contenu: sansPrefixe(apercu), apercu };
  }
  if (f.size > DOCUMENT_MAX) {
    const mo = Math.round(f.size / (1024 * 1024));
    throw new Error(`« ${f.name} » est trop lourd (${mo} Mo, 40 Mo au plus).`);
  }
  const octets = new Uint8Array(await f.arrayBuffer());
  const contenu = porteDuTexte(octets)
    ? tronquer(new TextDecoder().decode(octets))
    : await extraire(f.name, sansPrefixe(await lireAdresse(f)));
  return { ...base, genre: "texte", contenu };
}
