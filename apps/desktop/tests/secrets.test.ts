// Ce qui se masque dans une conversation, et surtout ce qui ne se masque pas :
// du code ordinaire qui parle d'un mot de passe sans en contenir un.
// Lancer : pnpm --dir apps/desktop test
import assert from "node:assert/strict";
import { test } from "node:test";
import { trouverSecrets, valeurDe } from "../src/lib/secrets.ts";

const vus = (texte: string, avecSpoilers = false): string[] =>
  trouverSecrets(texte, avecSpoilers).map((s) => valeurDe(texte, s));

/** Un jeton fabriqué : aucun service ne le connaît. */
const HASARD = "Zb3kqH8zv1mXn0c4wAfr2p1Q9sT5uV7yX3aB6dE8";

test("le code ordinaire reste lisible", () => {
  for (const ligne of [
    "password: string;",
    'const token = localStorage.getItem("jeton");',
    "secret = process.env.SECRET_KEY",
    'api_key=os.environ["OPENAI_API_KEY"]',
    "token: Option<String>,",
    "let mdp = lire_le_mot_de_passe(&nom)?;",
    "const mdp2 = motDePasse.value2;",
    "password=$DB_PASSWORD",
    "token: ${{ secrets.GITHUB_TOKEN }}",
    "password: <votre mot de passe>",
    "API_KEY=your_api_key_here",
    '{"password": "string", "token": "Passwort"}',
    "max_token: 128000",
    "Mot de passe : obligatoire",
    "import sk-learn-contrib-imbalanced-datasets",
  ]) {
    assert.deepEqual(vus(ligne), [], ligne);
  }
});

test("ce qui se publie n'est pas un jeton", () => {
  for (const ligne of [
    `"integrity": "sha512-${HASARD}${HASARD}=="`,
    `data:image/png;base64,${HASARD}`,
    `ssh-ed25519 AAAAC3${HASARD} moi@pc`,
    `https://docs.exemple.fr/document/d/${HASARD}/edit`,
    `-----BEGIN CERTIFICATE-----\n${HASARD}\n-----END CERTIFICATE-----`,
    '"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"',
    "/Users/Moi/Documents/Projet2024/src/Components/App3/IndexV2.tsx",
    "442b3b34aa0912bbfeadcafe442b3b34aa0912bb",
  ]) {
    assert.deepEqual(vus(ligne), [], ligne);
  }
});

test("un vrai secret est trouvé, et lui seul est masqué", () => {
  const cas: [string, string][] = [
    ['password = "changeme123";', "changeme123"],
    ["password: hunter22,", "hunter22"],
    ["Mot de passe : Soleil(2024)", "Soleil(2024)"],
    ["Mon mot de passe : tournesol", "tournesol"],
    ["DB_PASSWORD=Xy12zz!!", "Xy12zz!!"],
    ['{"password": "hunter22"}', "hunter22"],
    [`https://x.fr/cb?access_token=${HASARD}`, HASARD],
    [`cle = "${HASARD}"`, HASARD],
    ["https://abcabc:abcabc@hote.fr", "abcabc"],
    ["password: password123", "password123"],
  ];
  for (const [ligne, secret] of cas) assert.deepEqual(vus(ligne), [secret], ligne);
  // Le mot de passe d'une adresse, pas l'identifiant identique devant lui.
  const [s] = trouverSecrets("https://abcabc:abcabc@hote.fr");
  assert.equal(s.debut, "https://abcabc:".length);
});

test("les barres d'un message masquent, celles du code non", () => {
  assert.deepEqual(vus("le code est ||1234||", true), ["1234"]);
  assert.deepEqual(vus("si a ||b|| c", false), []);
});
