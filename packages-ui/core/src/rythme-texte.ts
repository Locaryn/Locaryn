/**
 * Le temps minimal entre deux avancées du texte. Chaque avancée relit toute la
 * réponse : à chaque image d'un écran à 144 Hz, une réponse un peu longue
 * occupait la page entière. Le rythme se desserre avec la longueur ; l'œil ne
 * voit pas la différence, la souris et le clavier si.
 */
export function pasMinimal(longueur: number): number {
  return Math.min(120, Math.max(16, longueur / 400));
}
