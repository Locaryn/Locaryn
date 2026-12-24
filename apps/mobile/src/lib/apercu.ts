/** Ce qu'un code d'appairage porte, lu sans rien enregistrer. */
export type ApercuServeur = {
  serverUrl: string;
  organisation: string;
  accessMode: string | null;
  /** Code de connexion d'un compte : son code secret se saisit, il n'est pas
   *  dans l'image. */
  connexionParCode: boolean;
};

const texte = (v: unknown): string | null => (typeof v === "string" ? v : null);

function lireObjet(brut: string): Record<string, unknown> | null {
  try {
    const v: unknown = JSON.parse(brut);
    return typeof v === "object" && v !== null ? (v as Record<string, unknown>) : null;
  } catch (e) {
    console.warn("code d'appairage illisible :", e);
    return null;
  }
}

/**
 * Lire ce qu'un code contient. Rend `null` sur tout ce qui n'est pas un code
 * d'appairage ; la vérification qui compte se fait au moment d'enregistrer.
 */
export function lireApercu(brut: string): ApercuServeur | null {
  const v = lireObjet(brut);
  const serverUrl = texte(v?.serverUrl ?? v?.server_url);
  if (!v || !serverUrl) return null;
  return {
    serverUrl,
    organisation: texte(v.organisation) ?? "",
    accessMode: texte(v.accessMode ?? v.access_mode),
    // `loginCode` : les codes d'avant portaient le secret. Il n'est jamais
    // repris : une photo de l'image aurait suffi à ouvrir le compte.
    connexionParCode: v.login === true || typeof v.loginCode === "string",
  };
}
