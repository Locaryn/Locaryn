import assert from "node:assert/strict";
import { test } from "node:test";
import { nouveauSuivi, suivreDefilement } from "../../../packages-ui/core/src/defilement.ts";

const zone = (scrollTop: number, scrollHeight = 2000) => ({
  scrollTop,
  scrollHeight,
  clientHeight: 500,
});

test("remonter d'un cran détache, même tout près du bas", () => {
  const suivi = nouveauSuivi();
  assert.equal(suivreDefilement(zone(1500), suivi), true);
  assert.equal(suivreDefilement(zone(1492), suivi), false);
});

test("un gros morceau arrivé avant l'événement ne détache pas", () => {
  const suivi = nouveauSuivi();
  suivreDefilement(zone(1500), suivi);
  assert.equal(suivreDefilement(zone(1500, 2600), suivi), true);
});

test("redescendre près du bas rattache", () => {
  const suivi = nouveauSuivi();
  suivreDefilement(zone(1500), suivi);
  suivreDefilement(zone(900), suivi);
  assert.equal(suivreDefilement(zone(1200), suivi), false);
  assert.equal(suivreDefilement(zone(1470), suivi), true);
});

test("un contenu qui raccourcit laisse la vue en bas", () => {
  const suivi = nouveauSuivi();
  suivreDefilement(zone(1500), suivi);
  assert.equal(suivreDefilement(zone(1100, 1600), suivi), true);
});
