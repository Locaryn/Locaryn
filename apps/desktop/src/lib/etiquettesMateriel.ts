/**
 * Sur quel appareil un modèle peut tourner, dit sur sa carte.
 *
 * Deux sources, toutes deux publiées par les moteurs de la machine et jamais
 * devinées ici :
 * - le catalogue d'un moteur (`/v1/models` d'une passerelle) : chaque modèle
 *   y porte l'appareil de sa variante (`device`), s'il y tourne en entier ou
 *   en partie (`offload`) et ses autres noms (`aliases`) ;
 * - les fichiers qu'un moteur sait accélérer en plus (`accelerated_files` du
 *   manifeste) : un GGUF dont une partie des calculs passe sur un NPU, par
 *   exemple, jusqu'à une taille donnée.
 *
 * Sans l'une ou l'autre, pas d'étiquette : mieux vaut ne rien promettre que
 * promettre un appareil sur lequel le modèle ne tournera pas.
 *
 * Ce fichier n'importe que des types : il se teste seul (`node --test`).
 */

/** Un fichier que le manifeste d'un moteur déclare savoir accélérer. */
export interface FichiersAcceleres {
  formats: string[];
  device: string;
  offload: string;
  max_params_b?: number | null;
  note?: string | null;
}

/** Ce que l'étiquetage lit d'un modèle publié par un moteur. */
export interface ModelePublie {
  id: string;
  name: string;
  device?: string | null;
  offload?: string | null;
  engine?: string | null;
  execution_provider?: string | null;
  aliases?: string[];
}

/** Ce que l'étiquetage lit d'un moteur. */
export interface MoteurPublie {
  label: string;
  accelerated_files?: FichiersAcceleres[];
}

/** Un modèle d'un moteur de la machine, et ce moteur. */
export interface ModeleDuMoteur {
  provider: MoteurPublie;
  model: ModelePublie;
}

/** Ce qu'une carte sait du modèle qu'elle montre. */
export interface ModeleDeCarte {
  /** Ce qui le nomme : nom de fichier, dépôt, famille + taille. */
  textes: string[];
  /** Format du fichier (« GGUF »), quand on le connaît. */
  format?: string | null;
  /** Taille en milliards de paramètres, quand on la connaît. */
  paramsB?: number | null;
}

export type Niveau = "complet" | "partiel";

/** Une étiquette d'appareil, prête à afficher. */
export interface EtiquetteMateriel {
  /** « NPU », « NPU partiel ». */
  label: string;
  /** L'explication au survol : d'où vient l'étiquette, et ses conditions. */
  title: string;
  niveau: Niveau;
  /** L'appareil, en minuscules. */
  appareil: string;
}

/** Lettres et chiffres seuls : « Qwen2.5-1.5B » et « qwen2.5 1.5b » se valent. */
export function cleDeNom(texte: string): string {
  return texte.toLowerCase().replace(/[^a-z0-9]/g, "");
}

/** Un nom trop court (« phi ») reconnaîtrait n'importe quoi. */
const CLE_MIN = 5;

/** « 27B », « 1.5b », « 0,6 B » : la taille dans un nom, en milliards. */
export function milliardsDansLeNom(textes: string[]): number | null {
  for (const t of textes) {
    const m = /(?:^|[^a-z0-9.])(\d+(?:[.,]\d+)?)\s*b(?![a-z0-9])/i.exec(t);
    if (m) return Number.parseFloat(m[1].replace(",", "."));
  }
  return null;
}

/** Le libellé d'une étiquette : l'appareil, et « partiel » s'il le faut. */
export function libelle(appareil: string, niveau: Niveau): string {
  const nom = appareil.toUpperCase();
  return niveau === "partiel" ? `${nom} partiel` : nom;
}

function niveauDe(offload: string | null | undefined): Niveau {
  return offload?.toLowerCase() === "partial" ? "partiel" : "complet";
}

function nomsDuModele(m: ModelePublie): string[] {
  return [m.name, ...(m.aliases ?? [])].map(cleDeNom).filter((c) => c.length >= CLE_MIN);
}

/** Le modèle du moteur et celui de la carte sont-ils le même ? */
function correspond(m: ModelePublie, cles: string[]): boolean {
  const noms = nomsDuModele(m);
  return noms.some((n) => cles.some((c) => c.includes(n)));
}

function titreCatalogue(m: ModelePublie, moteur: MoteurPublie, niveau: Niveau): string {
  const appareil = (m.device ?? "").toUpperCase();
  const qui = m.engine ?? moteur.label;
  const ep = m.execution_provider ? ` (${m.execution_provider})` : "";
  return niveau === "complet"
    ? `${qui} publie une variante ${appareil}${ep} de ce modèle : il tourne entièrement sur le ${appareil}.`
    : `${qui} publie ce modèle${ep} : une partie des calculs seulement sur le ${appareil}, le reste ailleurs.`;
}

/** Les étiquettes venues des catalogues publiés par les moteurs. */
function depuisLesCatalogues(modeles: ModeleDuMoteur[], cles: string[]): EtiquetteMateriel[] {
  const out: EtiquetteMateriel[] = [];
  for (const { provider, model } of modeles) {
    if (!correspond(model, cles)) continue;
    const appareil = model.device?.toLowerCase();
    if (!appareil) {
      // Un moteur qui ne dit pas l'appareil : son nom, comme avant.
      out.push({
        label: provider.label,
        title: `Publié par ${provider.label}, qui ne précise pas l'appareil.`,
        niveau: "complet",
        appareil: cleDeNom(provider.label),
      });
      continue;
    }
    const niveau = niveauDe(model.offload);
    out.push({
      label: libelle(appareil, niveau),
      title: titreCatalogue(model, provider, niveau),
      niveau,
      appareil,
    });
  }
  return out;
}

/** Les étiquettes venues des fichiers que les moteurs savent accélérer. */
function depuisLesFichiers(moteurs: MoteurPublie[], carte: ModeleDeCarte): EtiquetteMateriel[] {
  const format = carte.format?.toLowerCase();
  if (!format) return [];
  const taille = carte.paramsB ?? milliardsDansLeNom(carte.textes);
  const out: EtiquetteMateriel[] = [];
  for (const moteur of moteurs) {
    for (const regle of moteur.accelerated_files ?? []) {
      if (!regle.device || !regle.formats.some((f) => f.toLowerCase() === format)) continue;
      const max = regle.max_params_b;
      // Une taille inconnue ne vaut pas promesse.
      if (max != null && (taille === null || taille > max)) continue;
      const niveau = niveauDe(regle.offload);
      const limite = max != null ? ` Jusqu'à ${max} milliards de paramètres.` : "";
      out.push({
        label: libelle(regle.device, niveau),
        title: `${moteur.label} : ${regle.note ?? "accélération déclarée par le moteur."}${limite}`,
        niveau,
        appareil: regle.device.toLowerCase(),
      });
    }
  }
  return out;
}

/**
 * Les étiquettes d'appareil d'une carte : une par appareil, la meilleure
 * (« complet » l'emporte sur « partiel »).
 */
export function etiquettesMateriel(
  modeles: ModeleDuMoteur[],
  moteurs: MoteurPublie[],
  carte: ModeleDeCarte,
): EtiquetteMateriel[] {
  const cles = carte.textes.map(cleDeNom).filter(Boolean);
  return meilleures([...depuisLesCatalogues(modeles, cles), ...depuisLesFichiers(moteurs, carte)]);
}

/** Une étiquette par appareil, la meilleure. */
function meilleures(toutes: EtiquetteMateriel[]): EtiquetteMateriel[] {
  const parAppareil = new Map<string, EtiquetteMateriel>();
  for (const e of toutes) {
    const deja = parAppareil.get(e.appareil);
    if (!deja || (deja.niveau === "partiel" && e.niveau === "complet")) {
      parAppareil.set(e.appareil, e);
    }
  }
  return [...parAppareil.values()];
}

/**
 * Les étiquettes d'une famille de modèles (plusieurs tailles sur une même
 * carte) : celles d'au moins une de ses tailles.
 */
export function etiquettesDeFamille(
  modeles: ModeleDuMoteur[],
  moteurs: MoteurPublie[],
  tailles: ModeleDeCarte[],
): EtiquetteMateriel[] {
  return meilleures(tailles.flatMap((t) => etiquettesMateriel(modeles, moteurs, t)));
}

/**
 * Les appareils que les moteurs de la machine déclarent : ceux de leurs
 * catalogues, et ceux de leurs fichiers accélérés. Ces derniers viennent du
 * manifeste : le filtre existe dès l'installation, même pendant que la
 * passerelle démarre encore.
 */
export function appareilsDeclares(modeles: ModeleDuMoteur[], moteurs: MoteurPublie[]): string[] {
  const vus = new Set<string>();
  for (const { model } of modeles) {
    const a = model.device?.toLowerCase();
    if (a) vus.add(a);
  }
  for (const m of moteurs) {
    for (const r of m.accelerated_files ?? []) {
      if (r.device) vus.add(r.device.toLowerCase());
    }
  }
  return [...vus].sort();
}

/** L'étiquette d'un modèle publié lui-même (ligne du sélecteur, carte « Stocké »). */
export function etiquetteDuModele(m: ModeleDuMoteur): EtiquetteMateriel {
  const appareil = m.model.device?.toLowerCase();
  if (!appareil) {
    return {
      label: m.provider.label,
      title: `Publié par ${m.provider.label}, qui ne précise pas l'appareil.`,
      niveau: "complet",
      appareil: cleDeNom(m.provider.label),
    };
  }
  const niveau = niveauDe(m.model.offload);
  return {
    label: libelle(appareil, niveau),
    title: titreCatalogue(m.model, m.provider, niveau),
    niveau,
    appareil,
  };
}

/** Ce qu'un moteur rapporte du modèle qui tourne. */
export interface ExecutionRapportee {
  engine: string;
  device: string;
  execution_provider?: string | null;
  variant: string;
  source: string;
}

/** « NPU · Foundry Local », et le détail au survol. */
export function decrireExecution(r: ExecutionRapportee): { label: string; title: string } {
  const appareil = r.device.toUpperCase() || "?";
  const ep = r.execution_provider ? `, ${r.execution_provider}` : "";
  const source =
    r.source === "engine"
      ? "déclaré par le moteur"
      : "variante que le moteur a servie à la dernière réponse";
  return {
    label: `${appareil} · ${r.engine}`,
    title: `Tourne sur : ${appareil} (${r.engine}${ep}). Variante ${r.variant} — ${source}.`,
  };
}
