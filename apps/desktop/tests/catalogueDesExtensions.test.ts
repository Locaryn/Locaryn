// Le catalogue de modèles pendant une relecture des extensions (#229).
// Lancer : node --experimental-strip-types --test apps/desktop/tests/
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  type ExtensionMarketplaceCatalog,
  garderExtensionsActives,
  loadExtensionMarketplaces,
} from "../src/lib/extensionMarketplace.ts";

const modele = (id: string) => ({
  id,
  name: id,
  brand: "Marque",
  description: "Essai",
  license: "MIT",
  releaseDate: "2026-01-01",
  releaseYear: 2026,
  capabilities: ["essai"],
  variants: [
    { size: "1B", tag: "https://exemple.fr/m.gguf", params: 1, storageGb: 1, quants: ["q4"] },
  ],
});

type Extensions = Parameters<typeof loadExtensionMarketplaces>[0];
const extension = (id: string) =>
  ({
    id,
    ui: { slots: [{ slot: "marketplace.catalogs", entry: "c.json" }] },
  }) as unknown as Extensions[number];

const a = extension("a");
const b = extension("b");

async function affiche(): Promise<ExtensionMarketplaceCatalog> {
  return loadExtensionMarketplaces([a, b], async (id) =>
    JSON.stringify({
      schemaVersion: 1,
      owns: [`poids-${id}`],
      categories: [{ id: "essai", label: "Essai", matches: ["essai"] }],
      models: [modele("m")],
    }),
  );
}

test("une relecture sans changement ne retire ni modèle ni catégorie", async () => {
  const avant = await affiche();
  assert.equal(avant.models.length, 2);
  assert.deepEqual(garderExtensionsActives(avant, [a, b]), avant);
});

test("les modèles d'une extension retirée partent sans attendre", async () => {
  const apres = garderExtensionsActives(await affiche(), [a]);
  assert.deepEqual(
    apres.models.map((m) => m.id),
    ["a:m"],
  );
  assert.deepEqual(
    apres.claims.map((c) => c.extensionId),
    ["a"],
  );
});
