import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

const RACINE = join(import.meta.dirname, "../../..");
const DOSSIERS = ["packages-ui", "apps/desktop/src", "apps/web/src", "apps/mobile/src"];

/** Leur état final n'est pas l'état normal de l'élément : elles doivent rester. */
const FINALES =
  /\b(lc-onde|lm-descend|lo-conf|lo-ob-ring|lo-shatter|locaryn-check-in|modal-in|locaryn-eveil|locaryn-ctx-hold|locaryn-ctx-squeeze)\b/;

const feuilles = (dossier: string): string[] =>
  readdirSync(join(RACINE, dossier), { recursive: true, encoding: "utf8" })
    .filter((f) => f.endsWith(".css") && !f.includes("node_modules"))
    .map((f) => join(dossier, f));

// Une animation d'entrée retenue après sa fin garde son `transform` : l'élément
// devient le repère des menus `position: fixed` qu'il contient, et la première
// zone qui défile les coupe. `backwards` suffit.
test("aucune animation d'entrée ne reste posée après sa fin", () => {
  const fautives = DOSSIERS.flatMap(feuilles).flatMap((f) =>
    [...readFileSync(join(RACINE, f), "utf8").matchAll(/animation:[^;}]*\b(both|forwards)\b/g)]
      .filter(([regle]) => !FINALES.test(regle))
      .map(([regle]) => `${f} : ${regle.trim()}`),
  );
  assert.deepEqual(fautives, []);
});
