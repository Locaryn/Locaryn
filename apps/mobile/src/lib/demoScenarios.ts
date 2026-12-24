import type { ChatStreamEvent } from "./core";

export type Arret = { current: boolean };
type Emettre = (ev: ChatStreamEvent) => void;

export const attendre = (ms: number) => new Promise<void>((r) => window.setTimeout(r, ms));

async function ecrire(texte: string, onEvent: Emettre, arret: Arret): Promise<void> {
  for (const mot of texte.split(/(?<=\s)/)) {
    if (arret.current) return;
    await attendre(35);
    onEvent({ type: "token", text: mot });
  }
}

async function creerImages(onEvent: Emettre, arret: Arret): Promise<void> {
  const id = "img1";
  onEvent({ type: "tool_call", call_id: id, tool: "generate_image", args: { prompt: "Un phare" } });
  onEvent({ type: "media_pending", call_id: id, kind: "image", count: 2, width: 512, height: 640 });
  onEvent({ type: "task_update", task_id: id, status: "Le modèle de conversation se met de côté" });
  await attendre(1200);
  onEvent({ type: "task_update", task_id: id, status: "Création de 2 images" });
  for (const teinte of ["#5fa37e", "#d9b37e"]) {
    await attendre(1400);
    if (arret.current) break;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="640"><rect width="512" height="640" fill="${teinte}"/><circle cx="256" cy="260" r="70" fill="#f2f1ed" opacity="0.8"/></svg>`;
    onEvent({
      type: "image_ready",
      artifact_id: teinte,
      media: { name: `${teinte}.svg`, mime: "image/svg+xml", data_base64: btoa(svg) },
    });
  }
  onEvent({ type: "tool_result", call_id: id, ok: !arret.current, output: "2 images" });
}

/** Une commande dont la barre de progression se redessine sur sa ligne. */
async function lancerCommande(onEvent: Emettre, arret: Arret): Promise<void> {
  const lire = { call_id: "t1", tool: "read_file" };
  onEvent({ type: "tool_call", ...lire, args: { path: "src/main.rs" } });
  await attendre(300);
  onEvent({
    type: "tool_result",
    call_id: "t1",
    ok: true,
    output: "fn main() {\n  demarrer();\n}",
  });
  const args = { command: "npm run build" };
  onEvent({ type: "tool_call", call_id: "t2", tool: "run_command", args });
  onEvent({ type: "tool_output", call_id: "t2", text: "\x1b[1mvite\x1b[0m construction\r\n" });
  for (let i = 0; i <= 20 && !arret.current; i++) {
    await attendre(130);
    const barre = "#".repeat(i).padEnd(20, ".");
    onEvent({ type: "tool_output", call_id: "t2", text: `\r[${barre}] ${i * 5} %` });
  }
  const output = "[exit 0]\n128 modules transformés\nconstruit en 2,6 s";
  onEvent({ type: "tool_result", call_id: "t2", ok: !arret.current, output });
}

function poserQuestion(onEvent: Emettre): void {
  const args = {
    question: "Quel style pour la page d'accueil ?",
    detail: "Le reste du site suivra ce choix.",
    options: [
      { label: "Sobre", hint: "Beaucoup d'air, une seule couleur" },
      { label: "Éditorial", hint: "Grands titres, colonnes" },
      "Comme l'ancien site",
    ],
    allow_free_text: true,
  };
  onEvent({ type: "tool_call", call_id: "q1", tool: "ask_user", args });
  onEvent({
    type: "tool_result",
    call_id: "q1",
    ok: true,
    output: "Pas de réponse pour l'instant.",
  });
}

async function demanderAccord(onEvent: Emettre): Promise<void> {
  const appel = { call_id: "a1", tool: "write_file" };
  const args = { path: "src/pages/accueil.html", content: "<h1>Accueil</h1>\n<p>Bienvenue.</p>" };
  onEvent({ type: "tool_call", ...appel, args });
  onEvent({
    type: "tool_approval",
    ...appel,
    args,
    risk: "high",
    reason: "Cet outil écrit dans un fichier du projet",
  });
  await attendre(9000);
}

const MARKDOWN = `Voici l'essentiel, avec du *Markdown* et du \`code\`.

## Trois points

1. Le fil se lit **sans cadre**.
2. Les outils tiennent en une ligne.

\`\`\`ts
export const reponse: number = 42;
console.log("une ligne assez longue pour déborder sur un téléphone étroit", reponse);
\`\`\`

| Taille | Largeur |
| --- | --- |
| Petit | 360 |
| Tablette | 820 |

> Une citation, sans barre de couleur.
`;

/** Le mot qui choisit la scène : de quoi voir chaque état sans serveur. */
export async function jouerScenario(texte: string, onEvent: Emettre, arret: Arret): Promise<void> {
  onEvent({ type: "session", id: "demo" });
  onEvent({ type: "loading" });
  await attendre(1200);
  if (/réfléchi|markdown/i.test(texte)) {
    await ecrire("<think>Je relis la demande. Je choisis un plan court.</think>", onEvent, arret);
  }
  if (/image|icône|icone|logo/i.test(texte)) await creerImages(onEvent, arret);
  if (/commande|compile/i.test(texte)) await lancerCommande(onEvent, arret);
  if (/question|choix/i.test(texte)) poserQuestion(onEvent);
  if (/autoris|fichier/i.test(texte)) await demanderAccord(onEvent);
  const reponse = /markdown/i.test(texte)
    ? MARKDOWN
    : `Réponse de démonstration à « ${texte.slice(0, 80)} ».`;
  await ecrire(reponse, onEvent, arret);
  onEvent({ type: "timings", generated_tokens: 180, generation_tokens_per_sec: 34.2 });
  onEvent({ type: "message_end" });
}
