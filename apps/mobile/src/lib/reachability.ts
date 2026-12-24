import { useSyncExternalStore } from "react";

/**
 * Le serveur répond-il ? Un seul endroit le sait.
 *
 * Chaque écran affiche ses propres erreurs, mais quand la cause est la même —
 * le serveur est injoignable — la réponse l'est aussi : proposer de reprendre
 * la connexion. Les appels passent tous par `core.invoke`, qui signale ici ses
 * échecs et ses réussites.
 */

/** `muet` : injoignable. `expire` : il répond, mais la session n'ouvre plus rien. */
export type EtatLien = "ok" | "muet" | "expire";

/** Les phrases que le côté Rust écrit dans chaque cas. */
const SIGNES: { etat: EtatLien; phrases: string[] }[] = [
  { etat: "muet", phrases: ["Le serveur ne répond pas"] },
  { etat: "expire", phrases: ["Votre session a expiré", "Vous n'êtes pas connecté"] },
];

/** Ces commandes répondent sans joindre le serveur : elles ne prouvent rien. */
const LOCALES = new Set([
  "status",
  "sign_out",
  "check_update",
  "install_update",
  "resume_install",
  "read_connect_link",
  "save_image",
  "discover_servers",
  "known_servers",
  "select_server",
]);

let lien: EtatLien = "ok";
const ecouteurs = new Set<() => void>();

function poser(etat: EtatLien): void {
  if (lien === etat) return;
  lien = etat;
  for (const f of ecouteurs) f();
}

/** Signaler un échec. Un mot de passe refusé n'est pas un serveur muet. */
export function signalerErreur(message: string): void {
  const signe = SIGNES.find((s) => s.phrases.some((p) => message.includes(p)));
  if (signe) poser(signe.etat);
}

/** Signaler une commande qui a abouti : le serveur est là. */
export function signalerReponse(commande: string): void {
  if (!LOCALES.has(commande)) poser("ok");
}

function abonner(f: () => void): () => void {
  ecouteurs.add(f);
  return () => {
    ecouteurs.delete(f);
  };
}

export function useLien(): EtatLien {
  return useSyncExternalStore(abonner, () => lien);
}
