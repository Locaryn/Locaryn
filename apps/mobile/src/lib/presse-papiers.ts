import { type MediaResult, api } from "./core";

/**
 * Copier du texte. `navigator.clipboard` exige un contexte sûr ; la vue web
 * d'Android en est un, mais le repli couvre le cas contraire plutôt que
 * d'échouer sans rien dire.
 */
export async function copierTexte(texte: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(texte);
    return;
  } catch (e) {
    console.warn("presse-papiers indisponible, copie par sélection :", e);
  }
  const zone = document.createElement("textarea");
  zone.value = texte;
  zone.style.position = "fixed";
  zone.style.opacity = "0";
  document.body.appendChild(zone);
  zone.select();
  const fait = document.execCommand("copy");
  zone.remove();
  if (!fait) throw new Error("le presse-papiers a refusé");
}

export function adresseMedia(img: MediaResult): string {
  return `data:${img.mime};base64,${img.data_base64}`;
}

/** Écrire l'image sur l'appareil et la confier au système. */
export async function enregistrerImage(img: MediaResult): Promise<string> {
  return `${await api.saveImage(img)} enregistrée`;
}
