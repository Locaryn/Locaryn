// La sortie d'une commande telle qu'un terminal la montre.
//
// Une barre de progression réécrit sa ligne avec `\r`, ou remonte le curseur
// pour en redessiner plusieurs. Retirer ces séquences laissait cent barres
// bout à bout ; ici elles sont jouées sur une petite grille, et il ne reste
// que ce qu'on verrait à l'écran.

/** Une séquence d'échappement complète, un reste coupé en route, ou un
 *  caractère de contrôle. */
const SEQUENCE =
  // biome-ignore lint/suspicious/noControlCharactersInRegex: ce sont justement ces caractères qu'on interprète.
  /\x1b\[([0-9;?]*)[ -/]*([@-~])|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\|$)|\x1b(?:\[[0-9;?]*[ -/]*)?$|\x1b[=>78A-Z]|[\x00-\x1f\x7f]/g;

class Grille {
  private lignes: string[] = [""];
  private rang = 0;
  private colonne = 0;

  private ecrire(texte: string): void {
    const ligne = this.lignes[this.rang].padEnd(this.colonne);
    this.lignes[this.rang] =
      ligne.slice(0, this.colonne) + texte + ligne.slice(this.colonne + texte.length);
    this.colonne += texte.length;
  }

  private aller(rang: number): void {
    this.rang = Math.max(0, rang);
    while (this.lignes.length <= this.rang) this.lignes.push("");
  }

  private effacer(mode: number): void {
    const ligne = this.lignes[this.rang];
    if (mode === 0) this.lignes[this.rang] = ligne.slice(0, this.colonne);
    else if (mode === 1) this.lignes[this.rang] = ligne.slice(this.colonne).padStart(ligne.length);
    else this.lignes[this.rang] = "";
  }

  private commander(lettre: string, parametres: string): void {
    const n = Number.parseInt(parametres, 10);
    const pas = Number.isNaN(n) ? 1 : Math.max(1, n);
    if (lettre === "A") this.aller(this.rang - pas);
    else if (lettre === "B") this.aller(this.rang + pas);
    else if (lettre === "C") this.colonne += pas;
    else if (lettre === "D") this.colonne = Math.max(0, this.colonne - pas);
    else if (lettre === "G") this.colonne = pas - 1;
    else if (lettre === "K") this.effacer(Number.isNaN(n) ? 0 : n);
    else if (lettre === "J") {
      this.effacer(0);
      this.lignes.length = this.rang + 1;
    }
  }

  private controler(signe: string): void {
    if (signe === "\n") {
      this.aller(this.rang + 1);
      this.colonne = 0;
    } else if (signe === "\r") this.colonne = 0;
    else if (signe === "\b") this.colonne = Math.max(0, this.colonne - 1);
    else if (signe === "\t") this.ecrire(" ".repeat(8 - (this.colonne % 8)));
  }

  jouer(sortie: string): string {
    let fin = 0;
    for (const m of sortie.matchAll(SEQUENCE)) {
      if (m.index > fin) this.ecrire(sortie.slice(fin, m.index));
      fin = m.index + m[0].length;
      if (m[2]) this.commander(m[2], m[1]);
      else if (m[0].length === 1) this.controler(m[0]);
    }
    if (fin < sortie.length) this.ecrire(sortie.slice(fin));
    return this.lignes.map((l) => l.trimEnd()).join("\n");
  }
}

/** Caractères gardés d'une sortie en direct : ses dernières lignes. */
const DIRECT_MAX = 40_000;

/** La sortie en direct après un nouveau morceau (`tool_output`). On garde ce
 *  qui s'affiche, pas ce qui est arrivé : une barre redessinée mille fois ne
 *  chasse pas les lignes d'avant. */
export function suiteEnDirect(avant: string, morceau: string): string {
  const vu = jouerTerminal(avant + morceau);
  if (vu.length <= DIRECT_MAX) return vu;
  const coupe = vu.length - DIRECT_MAX;
  return vu.slice(vu.indexOf("\n", coupe) + 1 || coupe);
}

/** Le texte visible après avoir joué `sortie` dans un terminal. */
export function jouerTerminal(sortie: string): string {
  return new Grille().jouer(sortie);
}
