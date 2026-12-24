// Ce qui garde la page réactive : la part du fil dessinée, le rythme du texte
// en cours, et le rendu Markdown bloc par bloc.
// Lancer : node --experimental-strip-types --test apps/desktop/tests/
import assert from "node:assert/strict";
import { test } from "node:test";
import { renderMarkdown, renderMarkdownBlocs } from "../../../packages-ui/core/src/markdown.ts";
import { pasMinimal } from "../../../packages-ui/core/src/rythme-texte.ts";
import {
  BLOCS_MAXIMUM,
  BLOCS_MINIMUM,
  BUDGET_CARACTERES,
  type BlocPese,
  debutAncre,
  debutDeFenetre,
} from "../src/lib/fenetreDuFil.ts";

const fil = (n: number, poids: number): BlocPese[] =>
  Array.from({ length: n }, (_, i) => ({ id: `m${i}`, poids }));

test("une conversation courte se dessine en entier", () => {
  assert.equal(debutDeFenetre(fil(20, 500)), 0);
  assert.equal(debutDeFenetre([]), 0);
});

test("une longue conversation ne dessine que sa fin", () => {
  const debut = debutDeFenetre(fil(200, 11_000));
  assert.equal(200 - debut, BLOCS_MINIMUM);
  assert.equal(200 - debutDeFenetre(fil(200, 5_000)), BUDGET_CARACTERES / 5_000);
  assert.equal(500 - debutDeFenetre(fil(500, 1)), BLOCS_MAXIMUM);
});

test("un message de plus en bas n'en retire pas en haut", () => {
  const avant = fil(200, 5_000);
  const debut = debutDeFenetre(avant);
  const ancre = avant[debut].id;
  const apres = [...avant, { id: "neuf", poids: 90_000 }];
  assert.equal(debutAncre(apres, ancre), debut);
  // Fil relu avec d'autres identités : on repart de la fin.
  assert.equal(debutAncre(avant, "disparu"), debut);
});

test("remonter finit par tout montrer", () => {
  const blocs = fil(200, 11_000);
  let debut = debutDeFenetre(blocs);
  let tours = 0;
  while (debut > 0) {
    const suivant = debutDeFenetre(blocs, debut);
    assert.ok(suivant < debut);
    debut = suivant;
    tours += 1;
  }
  assert.ok(tours < 60);
});

test("le texte ralentit avec la longueur, sans jamais se figer", () => {
  assert.equal(pasMinimal(0), 16);
  assert.ok(pasMinimal(20_000) > pasMinimal(8_000));
  assert.equal(pasMinimal(10_000_000), 120);
});

const REPONSE = [
  "# Titre",
  "",
  "Un paragraphe avec `code`, **gras** et <balise>.",
  "suite du paragraphe",
  "",
  "1. un",
  "2. deux",
  "   - dessous",
  "",
  "```ts",
  `const a = "${"x".repeat(200)}"; // note`,
  "```",
  "",
  "> citation",
  "",
  "| a | b |",
  "| - | - |",
  "| 1 | 2 |",
  "",
  "---",
  "3. trois",
].join("\n");

test("le rendu par blocs est le rendu entier, à chaque étape de l'écriture", () => {
  for (let n = 0; n <= REPONSE.length; n += 7) {
    const debut = REPONSE.slice(0, n);
    assert.equal(renderMarkdownBlocs(debut).join(""), renderMarkdown(debut));
  }
});

test("chaque bloc est un seul élément de premier niveau", () => {
  for (const bloc of renderMarkdownBlocs(REPONSE)) {
    const nom = /^<([a-z]+)/.exec(bloc)?.[1];
    assert.ok(nom, bloc);
    assert.ok(nom === "hr" ? bloc === "<hr/>" : bloc.endsWith(`</${nom}>`), bloc);
  }
});

test("les blocs finis gardent le même HTML pendant que la suite s'écrit", () => {
  const fini = renderMarkdownBlocs(REPONSE.slice(0, REPONSE.indexOf("> citation")));
  const tout = renderMarkdownBlocs(REPONSE);
  assert.deepEqual(tout.slice(0, fini.length), fini);
});
