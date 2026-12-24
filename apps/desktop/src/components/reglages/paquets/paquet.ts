import type {
  CatalogCompat,
  CatalogEntry,
  InstalledExtension,
  MorphVersionRelease,
} from "../../../lib/core";

/** Ce qu'un paquet du catalogue peut faire ici, dit en mots. */
export const COMPATIBILITE: Record<CatalogCompat, { label: string; aide: string }> = {
  native: { label: "Compatible", aide: "S'installe et fonctionne tel quel." },
  adapted: {
    label: "Converti",
    aide: "Format étranger, entièrement déclaratif : converti sans perte à l'installation.",
  },
  partial: {
    label: "Partiel",
    aide: "Une partie du paquet ne peut pas fonctionner ici. Le détail est indiqué après l'installation.",
  },
  unsupported: {
    label: "Non exécutable",
    aide: "Listé pour la recherche : rien dans ce paquet ne peut tourner dans Locaryn.",
  },
};

export type FamillePaquet = "morphs" | "skills" | "noyaux";

/** Toute installation est enregistrée comme `plugin` : c'est l'écosystème qui
 *  distingue un morph Locaryn d'un paquet venu d'un autre outil. */
export function familleDe(e: InstalledExtension): FamillePaquet {
  if (e.core) return "noyaux";
  return e.ecosystem === "locaryn" ? "morphs" : "skills";
}

export function composants(e: InstalledExtension): string {
  const c = e.components;
  const s = (n: number, un: string) => (n ? `${n} ${un}${n > 1 ? "s" : ""}` : "");
  const parts = [
    s(c.commands, "commande"),
    s(c.skills, "skill"),
    s(c.agents, "agent"),
    c.mcp_servers ? `${c.mcp_servers} connecteur MCP` : "",
    s(c.rules, "règle"),
    s(c.hooks, "hook"),
    c.lsp_adapters ? `${c.lsp_adapters} LSP` : "",
    s(c.figures, "figure"),
  ].filter(Boolean);
  return parts.length ? parts.join(" · ") : "aucun composant";
}

/** La maturité vient de la version, jamais de l'écosystème : un morph officiel
 *  peut être stable comme bêta. */
export function estBeta(entree: CatalogEntry): boolean {
  return Boolean(entree.is_beta || entree.version?.includes("beta"));
}

/** Les versions publiées, ou la seule que l'on connaisse vraiment quand le
 *  catalogue n'en déclare aucune. */
export function versionsDe(entree: CatalogEntry): MorphVersionRelease[] {
  if (entree.versions && entree.versions.length > 0) return entree.versions;
  if (!entree.version) return [];
  return [
    {
      version: entree.version,
      tag: `v${entree.version}`,
      is_beta: estBeta(entree),
      install_source: entree.install_source,
    },
  ];
}

/** La description de l'auteur dans la langue affichée. Les noms sont des noms
 *  de produit : jamais traduits. */
export function descriptionPaquet(
  e: { description?: string | null; descriptionEn?: string | null },
  lang: "fr" | "en",
  defaut: string,
): string {
  if (lang === "en") return e.descriptionEn ?? e.description ?? defaut;
  return e.description ?? defaut;
}
