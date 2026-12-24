// Étiquettes d'appareil des cartes de modèles, avec de faux catalogues.
// Lancer : node --experimental-strip-types --test apps/desktop/tests/
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  type ModeleDuMoteur,
  type MoteurPublie,
  appareilsDeclares,
  decrireExecution,
  etiquetteDuModele,
  etiquettesMateriel,
  milliardsDansLeNom,
} from "../src/lib/etiquettesMateriel.ts";

/** Un moteur fictif qui accélère aussi des GGUF, en partie, jusqu'à 14B. */
const moteur: MoteurPublie = {
  label: "Moteur local",
  accelerated_files: [
    {
      formats: ["gguf"],
      device: "npu",
      offload: "partial",
      max_params_b: 14,
      note: "une partie des calculs sur le NPU ; exige le mode test de Windows.",
    },
  ],
};

/** Un catalogue de moteur avec une variante NPU. */
const avecNpu: ModeleDuMoteur[] = [
  {
    provider: moteur,
    model: {
      id: "deepseek-r1-distill-qwen-7b-qnn-npu:1",
      name: "deepseek-r1-7b",
      device: "npu",
      offload: "full",
      engine: "Moteur local",
      execution_provider: "QNNExecutionProvider",
      aliases: ["deepseek-r1-7b", "DeepSeek-R1-Distill-Qwen-7B"],
    },
  },
];

test("une variante NPU au catalogue donne « NPU », même sous son nom long", () => {
  const e = etiquettesMateriel(avecNpu, [moteur], {
    textes: ["DeepSeek-R1-Distill-Qwen-7B-Q4_K_M.gguf"],
    format: "GGUF",
  });
  assert.equal(e.length, 1);
  assert.equal(e[0].label, "NPU");
  assert.equal(e[0].niveau, "complet");
  assert.match(e[0].title, /entièrement sur le NPU/);
});

test("un GGUF sans variante NPU mais accéléré en partie donne « NPU partiel »", () => {
  const e = etiquettesMateriel(avecNpu, [moteur], {
    textes: ["Qwen3-8B-Q4_K_M.gguf"],
    format: "GGUF",
  });
  assert.deepEqual(
    e.map((x) => x.label),
    ["NPU partiel"],
  );
  assert.match(e[0].title, /mode test/);
});

test("un GGUF de 27B n'a aucune étiquette : ni variante NPU, ni dans la limite", () => {
  const e = etiquettesMateriel(avecNpu, [moteur], {
    textes: ["Qwen3.8-27B-Q4_K_M.gguf", "Qwen3.8 27B"],
    format: "GGUF",
  });
  assert.deepEqual(e, []);
});

test("un catalogue sans aucune variante NPU ne pose aucune étiquette complète", () => {
  // Le PC x64 de développement : la passerelle répond, mais sa liste est vide.
  const e = etiquettesMateriel([], [], {
    textes: ["DeepSeek-R1-Distill-Qwen-7B-Q4_K_M.gguf"],
    format: "GGUF",
  });
  assert.deepEqual(e, []);
});

test("une taille inconnue ne vaut pas promesse", () => {
  const e = etiquettesMateriel([], [moteur], { textes: ["mon-modele.gguf"], format: "GGUF" });
  assert.deepEqual(e, []);
});

test("le complet l'emporte sur le partiel pour un même appareil", () => {
  const e = etiquettesMateriel(avecNpu, [moteur], {
    textes: ["DeepSeek-R1-Distill-Qwen-7B"],
    format: "GGUF",
    paramsB: 7,
  });
  assert.deepEqual(
    e.map((x) => x.label),
    ["NPU"],
  );
});

test("un moteur qui ne dit pas l'appareil garde son nom comme étiquette", () => {
  const ancien: ModeleDuMoteur = {
    provider: { label: "Passerelle" },
    model: { id: "phi-4-mini", name: "phi-4-mini" },
  };
  assert.equal(etiquetteDuModele(ancien).label, "Passerelle");
  assert.equal(etiquetteDuModele(avecNpu[0]).label, "NPU");
});

test("le filtre d'appareil existe dès que le manifeste le déclare", () => {
  // Passerelle encore en démarrage : aucun modèle publié, le manifeste suffit.
  assert.deepEqual(appareilsDeclares([], [moteur]), ["npu"]);
  assert.deepEqual(appareilsDeclares(avecNpu, []), ["npu"]);
  assert.deepEqual(appareilsDeclares([], [{ label: "Distant" }]), []);
});

test("la taille se lit dans le nom", () => {
  assert.equal(milliardsDansLeNom(["Qwen3.8 27B"]), 27);
  assert.equal(milliardsDansLeNom(["qwen2.5-1.5b-instruct"]), 1.5);
  assert.equal(milliardsDansLeNom(["phi-4-mini"]), null);
  assert.equal(milliardsDansLeNom(["model-bf16.gguf"]), null);
});

test("l'exécution rapportée se lit en clair, repli CPU compris", () => {
  const d = decrireExecution({
    engine: "Moteur local",
    device: "cpu",
    execution_provider: "CPUExecutionProvider",
    variant: "qwen2.5-0.5b-instruct-generic-cpu:4",
    source: "served_variant",
  });
  assert.equal(d.label, "CPU · Moteur local");
  assert.match(d.title, /CPUExecutionProvider/);
});
