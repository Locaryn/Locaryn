// Les demandes d'accord quand un modèle numérote ses appels depuis zéro : le
// même identifiant revient d'une conversation, d'un agent ou d'une réponse à
// l'autre, et chaque demande doit pourtant s'afficher.
// Lancer : pnpm --dir apps/desktop test
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";

// Les modules de l'application s'importent sans extension : Vite la trouve,
// Node non. Les agents se rangent aussi dans le stockage du navigateur.
registerHooks({
  resolve: (cible, contexte, suite) =>
    suite(/^\..*\/[^./]+$/.test(cible) ? `${cible}.ts` : cible, contexte),
});
Object.assign(globalThis, {
  window: globalThis,
  localStorage: { getItem: () => null, setItem: () => {} },
});
const { cleAccord, cloreAccords, demanderAccord, suivreReponse } = await import(
  "../src/lib/accords.ts"
);
const { agentConnu, ajouterAgent, attendreAccord } = await import("../src/lib/equipesAgents.ts");

const APPEL = "functions.run_command:0";
const DEMANDE = {
  type: "tool_approval" as const,
  call_id: APPEL,
  tool: "run_command",
  args: { command: "ls" },
  risk: "medium" as const,
  reason: "Commande",
  diff: null,
  is_remote: false,
};
const RESULTAT = { type: "tool_result" as const, call_id: APPEL, ok: true, output: "" };
const debut = (message_id: string) => ({
  type: "message_start" as const,
  message_id,
  task_id: "t",
});
const agent = (id: string) => ({ id, nom: id });

/** Répondre à une demande, comme le bouton : elle seule se ferme. */
function repondre(sessionId: string, de: ReturnType<typeof agent> | null = null): number {
  let closes = 0;
  const visee = cleAccord({ ...DEMANDE, sessionId, agent: de });
  cloreAccords((a) => {
    const elle = cleAccord(a) === visee;
    if (elle) closes += 1;
    return elle;
  });
  return closes;
}

test("le même identifiant sert à deux conversations", () => {
  assert.ok(demanderAccord(DEMANDE, "a1", null));
  assert.equal(repondre("a1"), 1);
  assert.ok(demanderAccord(DEMANDE, "b1", null), "close ailleurs, elle s'affiche ici");
  assert.ok(demanderAccord(DEMANDE, "c1", null), "en attente ailleurs, elle s'affiche ici");
  suivreReponse(RESULTAT, "b1");
  assert.equal(repondre("b1"), 0, "son résultat l'a close");
  assert.equal(repondre("c1"), 1, "sans toucher à celle de l'autre conversation");
});

test("deux agents demandent en même temps avec le même identifiant", () => {
  for (const id of ["x", "y"]) {
    ajouterAgent({ id, parent: "a2", nom: id, modele: "m", etape: null, limiteS: null });
    attendreAccord(id);
    assert.ok(demanderAccord(DEMANDE, "a2", agent(id)));
  }
  assert.ok(demanderAccord(DEMANDE, "a2", null), "la conversation aussi");
  assert.equal(repondre("a2", agent("x")), 1);
  assert.equal(agentConnu("x")?.etat, "cours");
  assert.equal(agentConnu("y")?.etat, "accord", "le second attend toujours");
  suivreReponse(RESULTAT, "a2");
  assert.equal(repondre("a2"), 0);
  assert.equal(repondre("a2", agent("y")), 1);
  assert.ok(demanderAccord(DEMANDE, "a2", agent("x")), "un agent n'est jamais relu");
  assert.ok(demanderAccord(DEMANDE, "a2", agent("x")), "sa demande expirée est remplacée");
  assert.equal(repondre("a2", agent("x")), 1, "et ne reste pas en double");
});

test("une réponse relue ne repose pas une demande close", () => {
  suivreReponse(debut("m1"), "a3");
  assert.ok(demanderAccord(DEMANDE, "a3", null));
  suivreReponse(debut("m1"), "a3");
  assert.equal(demanderAccord(DEMANDE, "a3", null), false, "déjà affichée");
  assert.equal(repondre("a3"), 1);
  suivreReponse(debut("m1"), "a3");
  assert.equal(demanderAccord(DEMANDE, "a3", null), false, "déjà répondue");
  suivreReponse({ type: "tool_output", call_id: APPEL, text: "…" }, "a3");
  assert.equal(demanderAccord(DEMANDE, "a3", null), false, "la commande tourne encore");
});

test("une nouvelle réponse réutilise un identifiant", () => {
  suivreReponse(debut("m1"), "a4");
  assert.ok(demanderAccord(DEMANDE, "a4", null));
  assert.equal(repondre("a4"), 1);
  // Arrêtée avant le résultat : l'identifiant était encore tenu pour clos.
  suivreReponse(debut("m2"), "a4");
  assert.ok(demanderAccord(DEMANDE, "a4", null));
  // Suivie d'un autre écran puis quittée : sa demande n'attend plus personne.
  suivreReponse(debut("m3"), "a4");
  assert.equal(repondre("a4"), 0);
  assert.ok(demanderAccord(DEMANDE, "a4", null));
});

test("l'étape suivante d'une même réponse réutilise un identifiant", () => {
  suivreReponse(debut("m1"), "a5");
  assert.ok(demanderAccord(DEMANDE, "a5", null));
  assert.equal(repondre("a5"), 1);
  suivreReponse(RESULTAT, "a5");
  assert.ok(demanderAccord(DEMANDE, "a5", null));
});
