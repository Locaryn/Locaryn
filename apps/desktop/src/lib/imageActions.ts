// Ce qu'on peut faire d'une image de la conversation : l'enregistrer, la
// copier, la retoucher. La visionneuse n'en montre que ce qui est possible.

import { core } from "./core";
import { pickSaveFile } from "./dialog";

/** Le chemin sur le disque d'une image servie par `asset:`, ou `null`. */
function cheminDepuisAdresse(src: string): string | null {
  if (!src.startsWith("asset:")) return null;
  try {
    const brut = decodeURIComponent(new URL(src).pathname.replace(/^\/+/, ""));
    // convertFileSrc encode tout le chemin Windows en un segment ; un chemin
    // POSIX perd sa barre de tête à la lecture de l'adresse.
    return /^[A-Za-z]:[\\/]/.test(brut) || brut.startsWith("/") ? brut : `/${brut}`;
  } catch (e) {
    console.warn("[Image] adresse illisible :", src, e);
    return null;
  }
}

/** Le fichier d'une image : celui qu'on connaît, sinon celui de son adresse. */
export function fichierDeImage(src: string, chemin?: string): string | null {
  // Les données de démonstration donnent l'image elle-même en guise de chemin.
  if (chemin && !chemin.startsWith("data:")) return chemin;
  return cheminDepuisAdresse(src);
}

/** Enregistre l'image là où la personne le choisit. Faux si elle renonce. */
export async function enregistrerImage(src: string, chemin: string | null): Promise<boolean> {
  const destination = await pickSaveFile("image.png", ["png", "jpg", "jpeg", "webp"], "Image");
  if (!destination) return false;
  if (chemin) {
    await core.saveImageAs(chemin, destination);
    return true;
  }
  const lien = document.createElement("a");
  lien.href = src;
  lien.download = destination.split(/[\\/]/).pop() || "image.png";
  document.body.appendChild(lien);
  lien.click();
  lien.remove();
  return true;
}

/** Prépare la demande de retouche dans le champ de saisie : le modèle appellera
 *  l'outil d'édition avec ce fichier, il ne reste qu'à dire quoi changer. */
export function demanderRetouche(chemin: string): void {
  window.dispatchEvent(
    new CustomEvent("locaryn:compose", { detail: `Retouche l'image ${chemin} : ` }),
  );
}
