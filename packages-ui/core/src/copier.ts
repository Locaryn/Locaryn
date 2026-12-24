/**
 * Copier du texte. `navigator.clipboard` exige un contexte sûr : une page
 * servie en http sur le réseau local n'en est pas un, d'où la copie par
 * sélection en second recours.
 */
export async function copierTexte(texte: string): Promise<void> {
  if (navigator.clipboard) {
    try {
      await navigator.clipboard.writeText(texte);
      return;
    } catch (e) {
      console.warn("Presse-papiers refusé, copie par sélection :", e);
    }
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
