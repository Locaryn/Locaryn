// Des sous-agents scriptés pour l'aperçu dans un navigateur.
//
// `/equipe` y lance une équipe qui travaille par les mêmes événements que le
// service : c'est la seule façon de voir vivre la carte, la matrice et les
// conversations sans modèle ni noyau. Une demande qui contient « 120 » en lance
// cent vingt. Ce module n'est chargé que dans l'aperçu.

import { DEMO_ARRET_AGENT, DEMO_EQUIPE } from "./core";
import { agentConnu } from "./equipesAgents";
import type { EvenementSousAgent } from "./sousAgents";

type Recevoir = (ev: EvenementSousAgent) => void;

const FICHIERS = ["panier.ts", "facture.ts", "remise.ts", "webhook.ts", "devise.ts", "session.ts"];
const ETAPES = [
  { nom: "Explorer", verbe: "Lire", petit: 2, grand: 30 },
  { nom: "Écrire", verbe: "Réécrire", petit: 4, grand: 60 },
  { nom: "Vérifier", verbe: "Vérifier", petit: 2, grand: 30 },
];
/** Agents au travail en même temps. */
const EN_PARALLELE = 12;
const PAS_MS = 700;

const arretes = new Set<string>();
const pause = (ms: number) => new Promise<void>((fin) => window.setTimeout(fin, ms));

/** Ce que l'agent `n` fait de `fichier`, un pas après l'autre. */
function pas(fichier: string, n: number): Pick<EvenementSousAgent, "phase" | "texte" | "detail">[] {
  const chemin = `src/paiement/${fichier}`;
  return [
    { phase: "jeton", texte: `<think>Je lis ${fichier} et ses appels avant de ` },
    { phase: "jeton", texte: "toucher au code.</think>" },
    { phase: "outil", texte: "read_file", detail: chemin },
    { phase: "jeton", texte: "Deux fonctions font le même arrondi, " },
    { phase: "jeton", texte: "je les réunis." },
    { phase: "outil", texte: "edit_file", detail: chemin },
    ...Array.from({ length: n % 4 }, () => ({
      phase: "outil" as const,
      texte: "search",
      detail: "calculerTtc",
    })),
    { phase: "outil", texte: "run_command", detail: "pnpm test paiement" },
    { phase: "jeton", texte: `**${fichier}** repris sans changer son interface. ` },
    { phase: "jeton", texte: "Les 21 tests du module réussissent." },
  ];
}

async function travailler(recevoir: Recevoir, parent: string, etape: number, n: number) {
  const { nom: nomEtape, verbe } = ETAPES[etape];
  const fichier = FICHIERS[n % FICHIERS.length];
  const id = `demo-agent-${Date.now()}-${etape}-${n}`;
  const socle = {
    id,
    parent,
    nom: `${verbe} ${fichier}`,
    modele: "qwen2.5:3b",
    etape: nomEtape,
    limite_s: 1200,
  };
  recevoir({ ...socle, phase: "debut", texte: `Reprends ${fichier} sans changer son interface.` });
  for (const p of pas(fichier, n)) {
    await pause(PAS_MS * (0.6 + ((n * 7) % 10) / 10));
    if (arretes.delete(id)) return;
    recevoir({ ...socle, ...p });
  }
  if (etape === 1 && n === 3) {
    recevoir({ ...socle, phase: "echec", texte: "le moteur local n'a pas répondu" });
    return;
  }
  recevoir({ ...socle, phase: "fin", texte: `${fichier} repris, tests au vert.` });
}

async function lancerEquipe(recevoir: Recevoir, parent: string, grande: boolean) {
  for (const [rang, etape] of ETAPES.entries()) {
    const reste = Array.from({ length: grande ? etape.grand : etape.petit }, (_, n) => n);
    const file = async () => {
      for (let n = reste.shift(); n !== undefined; n = reste.shift())
        await travailler(recevoir, parent, rang, n);
    };
    await Promise.all(Array.from({ length: EN_PARALLELE }, file));
  }
}

export function installerDemoSousAgents(recevoir: Recevoir): void {
  window.addEventListener(DEMO_EQUIPE, (e) => {
    const { parent, demande } = (e as CustomEvent<{ parent: string; demande: string }>).detail;
    void lancerEquipe(recevoir, parent, demande.includes("120"));
  });
  window.addEventListener(DEMO_ARRET_AGENT, (e) => {
    const id = (e as CustomEvent<string>).detail;
    const agent = agentConnu(id);
    if (!agent) return;
    arretes.add(id);
    recevoir({
      id,
      parent: agent.parent,
      nom: agent.nom,
      modele: agent.modele,
      phase: "echec",
      texte: "arrêté par la personne",
    });
  });
}
