/**
 * Le dialogue avec le service : même origine, puisque c'est lui qui sert cette
 * page. Le jeton de session est la seule chose que le navigateur garde.
 */

const CLE_SESSION = "locaryn.session";

export interface Session {
  token: string;
  username: string;
  role: string;
}

export function lireSession(): Session | null {
  const brut = localStorage.getItem(CLE_SESSION);
  if (!brut) return null;
  try {
    const lue = JSON.parse(brut) as Partial<Session>;
    if (!lue.token) return null;
    return { token: lue.token, username: lue.username ?? "", role: lue.role ?? "" };
  } catch (e) {
    console.warn("Session illisible dans le stockage du navigateur : à refaire.", e);
    return null;
  }
}

export function garderSession(session: Session): void {
  localStorage.setItem(CLE_SESSION, JSON.stringify(session));
}

/** Émis quand le service ne reconnaît plus la session : l'écran de connexion revient. */
export const SESSION_FINIE = "locaryn:session-finie";

export function oublierSession(): void {
  localStorage.removeItem(CLE_SESSION);
}

/** Une réponse en erreur, avec le code que le service lui donne. */
export class ErreurService extends Error {
  constructor(
    message: string,
    readonly statut: number,
    readonly code: string | null,
  ) {
    super(message);
  }
}

/** Les refus que le service désigne par un code, sans phrase. */
const PHRASES: Record<string, string> = {
  admin_required: "Réservé à un administrateur de ce service.",
  current_password_wrong: "Le mot de passe actuel n'est pas le bon.",
  invalid_credentials: "Identifiant ou mot de passe incorrect.",
  no_account: "Cette action demande un compte.",
  token_not_found: "Cet accès n'existe déjà plus.",
  unauthorized: "Identifiant ou mot de passe incorrect.",
};

function texte(v: unknown): string | null {
  return typeof v === "string" && v.trim() ? v : null;
}

/** Lit `{error:{code,message}}`, `{error:"code",detail:"…"}`, `{error:"…"}` ou du texte brut. */
export function lireErreur(statut: number, corps: string): ErreurService {
  const defaut = `Le service a répondu ${statut}.`;
  let lu: unknown;
  try {
    lu = JSON.parse(corps);
  } catch {
    // Pas du JSON (un mandataire, une page d'erreur) : le texte tel quel.
    return new ErreurService(texte(corps)?.slice(0, 300) ?? defaut, statut, null);
  }
  const { error, detail } = (lu ?? {}) as { error?: unknown; detail?: unknown };
  if (error && typeof error === "object") {
    const { code, message } = error as { code?: unknown; message?: unknown };
    return new ErreurService(texte(message) ?? defaut, statut, texte(code));
  }
  const court = texte(error);
  const phrase = texte(detail) ?? (court && PHRASES[court]) ?? court ?? defaut;
  return new ErreurService(phrase, statut, court);
}

const estAbandon = (e: unknown) => e instanceof DOMException && e.name === "AbortError";

type Requete = Omit<RequestInit, "body"> & { body?: unknown };

/** Une requête authentifiée ; rejette avec une phrase lisible si elle échoue. */
export async function demander(chemin: string, init: Requete = {}): Promise<Response> {
  const entetes: Record<string, string> = { Accept: "application/json" };
  const session = lireSession();
  if (session) entetes.Authorization = `Bearer ${session.token}`;
  if (init.body !== undefined) entetes["Content-Type"] = "application/json";
  let reponse: Response;
  try {
    reponse = await fetch(chemin, {
      ...init,
      headers: entetes,
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    });
  } catch (e) {
    if (estAbandon(e)) throw e;
    throw new ErreurService("Le service ne répond pas. Vérifiez qu'il tourne.", 0, "injoignable");
  }
  if (reponse.ok) return reponse;
  const erreur = lireErreur(reponse.status, await reponse.text());
  if (reponse.status === 401 && session) {
    oublierSession();
    window.dispatchEvent(new Event(SESSION_FINIE));
    throw new ErreurService("Votre session a expiré. Reconnectez-vous.", 401, erreur.code);
  }
  throw erreur;
}

export async function http<T>(chemin: string, init?: Requete): Promise<T> {
  const reponse = await demander(chemin, init);
  // Une action réussie répond souvent sans corps.
  const corps = await reponse.text();
  return (corps ? JSON.parse(corps) : undefined) as T;
}

/** Les objets JSON d'un flux d'événements (`data: {…}`), un par un. */
export async function* lireFlux<T>(reponse: Response): AsyncGenerator<T> {
  if (!reponse.body) throw new Error("Le service n'a renvoyé aucun flux.");
  const lecteur = reponse.body.pipeThrough(new TextDecoderStream()).getReader();
  let tampon = "";
  try {
    for (;;) {
      const { done, value } = await lecteur.read();
      if (done) return;
      tampon += value;
      const blocs = tampon.split("\n\n");
      tampon = blocs.pop() ?? "";
      for (const bloc of blocs) {
        const evenement = lireBloc<T>(bloc);
        if (evenement !== null) yield evenement;
      }
    }
  } finally {
    // Un flux abandonné par cette page s'est déjà fermé, et le redit ici.
    await lecteur.cancel().catch((e: unknown) => {
      if (!estAbandon(e)) console.warn("Fermeture du flux :", e);
    });
  }
}

function lireBloc<T>(bloc: string): T | null {
  const donnees = bloc
    .split("\n")
    .filter((l) => l.startsWith("data:"))
    .map((l) => l.slice(5).trim())
    .join("\n");
  if (!donnees) return null;
  try {
    return JSON.parse(donnees) as T;
  } catch (e) {
    // Un événement abîmé ne vaut pas de perdre le reste de la réponse.
    console.warn("Événement illisible dans le flux :", e);
    return null;
  }
}
