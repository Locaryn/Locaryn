import assert from "node:assert/strict";
import { test } from "node:test";
import {
  ACCENT_PRESETS,
  accentForLight,
  hexToChannels,
} from "../../../packages-ui/core/src/theme.ts";

type Canaux = [number, number, number];

const luminance = (c: Canaux): number => {
  const [r, g, b] = c.map((v) =>
    v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4,
  );
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contraste = (a: Canaux, b: Canaux): number => {
  const [haut, bas] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (haut + 0.05) / (bas + 0.05);
};

/** Le texte teinté se pose sur `--accent-fill`, lui-même sur `--surface-2`. */
test("chaque accent se lit sur son propre fond teinté, en mode clair", () => {
  for (const { name, hex } of [...ACCENT_PRESETS, { name: "très clair", hex: "#ffe9a8" }]) {
    const accent = hexToChannels(accentForLight(hex));
    const fond = accent.map((v, i) => v * 0.1 + [241, 241, 237][i] * 0.9) as Canaux;
    assert.ok(contraste(accent, fond) >= 4.45, `${name} : ${contraste(accent, fond).toFixed(2)}`);
    assert.ok(contraste(accent, [255, 255, 255]) >= 4.5, `${name} sur blanc`);
  }
});
