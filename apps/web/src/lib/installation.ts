/** L'installation de la page comme application. */

import { creerMagasin } from "./magasin";
import { isIOS, isStandalone, rememberDismissed, rememberInstalled, shouldPrompt } from "./pwa";

/** L'événement d'Android et de Chrome, gardé pour ouvrir leur demande au bon moment. */
interface EvenementInstallation extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

interface Installation {
  /** `null` : le navigateur ne sait pas installer cette page. */
  moyen: "natif" | "instructions" | null;
  /** L'invitation est à l'écran. */
  ouverte: boolean;
}

export const installation = creerMagasin<Installation>({ moyen: null, ouverte: false });
let evenement: EvenementInstallation | null = null;

/** À appeler une fois, au démarrage : l'événement ne se répète pas. */
export function guetterInstallation(): void {
  if (isStandalone()) return;
  if (isIOS()) {
    installation.changer(() => ({ moyen: "instructions", ouverte: shouldPrompt() }));
    return;
  }
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    evenement = e as EvenementInstallation;
    installation.changer(() => ({ moyen: "natif", ouverte: shouldPrompt() }));
  });
}

export function ouvrirInvitation(): void {
  installation.changer((i) => ({ ...i, ouverte: true }));
}

/** La réponse est retenue : la question ne revient pas d'elle-même. */
export function fermerInvitation(): void {
  rememberDismissed();
  installation.changer((i) => ({ ...i, ouverte: false }));
}

export async function installer(): Promise<void> {
  installation.changer((i) => ({ ...i, ouverte: false }));
  if (!evenement) return rememberInstalled();
  await evenement.prompt();
  const { outcome } = await evenement.userChoice;
  if (outcome === "accepted") rememberInstalled();
  else rememberDismissed();
}
