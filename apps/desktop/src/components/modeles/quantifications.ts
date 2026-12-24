export interface Conseil {
  badge: string;
  advice: string;
  detail: string;
  priority: number;
  isRecommended: boolean;
  category: "recommended" | "high" | "max" | "light" | "raw" | "default";
}

/** Ce que vaut une compression, en clair, et son rang dans la liste. */
export function conseilQuantification(quant?: string | null, format?: string | null): Conseil {
  const q = (quant || "").toUpperCase();

  // --- Q4 Variants ---
  if (q.includes("Q4_K_M")) {
    return {
      badge: "Recommandé (K-Quant Medium)",
      advice:
        "Standard d'or recommandé : compresse intelligemment chaque couche selon son importance. Meilleur équilibre vitesse / mémoire / qualité.",
      detail: "Standard universel pour 90% des usages.",
      priority: 100,
      isRecommended: true,
      category: "recommended",
    };
  }
  if (q.includes("Q4_K_S")) {
    return {
      badge: "K-Quant Compact (Small)",
      advice:
        "Variante 4-bit plus légère que Q4_K_M : gagne ~10% de RAM avec une qualité quasi identique.",
      detail: "Idéal si vous êtes un peu juste en mémoire.",
      priority: 96,
      isRecommended: true,
      category: "recommended",
    };
  }
  if (q.includes("Q4_K_L") || q.includes("Q4_K_XL")) {
    return {
      badge: "K-Quant Large",
      advice: "K-Quant renforcé en précision sur les couches d'attention critiques.",
      detail: "Légèrement plus lourd que Q4_K_M pour un gain subtil.",
      priority: 94,
      isRecommended: true,
      category: "recommended",
    };
  }
  if (q.includes("Q4_0_4_4") || q.includes("Q4_0_8_8") || q.includes("Q4_0_4_8")) {
    return {
      badge: "4-bit ARM (format retiré)",
      advice:
        "Ancien réarrangement de Q4_0 pour les processeurs ARM. Les versions récentes de llama.cpp ne le chargent plus : prenez Q4_0, réarrangé automatiquement au chargement.",
      detail: "Format obsolète.",
      priority: 40,
      isRecommended: false,
      category: "recommended",
    };
  }
  if (q === "Q4_0" || q === "Q4_K") {
    return {
      badge: "4-bit Uniforme (Legacy)",
      advice:
        "Quantification 4-bit uniforme simple. Très rapide et universelle, mais un peu moins fine que Q4_K_M.",
      detail: "Format classique universel.",
      priority: 85,
      isRecommended: false,
      category: "recommended",
    };
  }
  if (q === "Q4_1") {
    return {
      badge: "4-bit Uniforme + Offset",
      advice: "4-bit uniforme avec offset pour une fidélité légèrement supérieure à Q4_0.",
      detail: "Variante de Q4_0.",
      priority: 84,
      isRecommended: false,
      category: "recommended",
    };
  }

  // --- Q5 Variants ---
  if (q.includes("Q5_K_M")) {
    return {
      badge: "5-bit K-Quant Medium",
      advice:
        "Raisonnement accru (logique, code, maths). Qualité quasi indiscernable du modèle complet.",
      detail: "Idéal si vous avez 16-32 Go de mémoire.",
      priority: 92,
      isRecommended: false,
      category: "high",
    };
  }
  if (q.includes("Q5_K_S") || q.includes("Q5_0") || q.includes("Q5_1") || q.includes("Q5_K")) {
    return {
      badge: "5-bit Compact",
      advice: "Excellente fidélité avec ~15% de mémoire en moins que Q6_K.",
      detail: "Alternative 5-bit équilibrée.",
      priority: 89,
      isRecommended: false,
      category: "high",
    };
  }

  // --- Q6 & Q8 Variants ---
  if (q.includes("Q6_K")) {
    return {
      badge: "6-bit K-Quant (Qualité / RAM)",
      advice:
        "99.5% de la qualité de Q8_0 tout en économisant ~20% de RAM. Souvent le meilleur choix haut de gamme.",
      detail: "Privilégiez Q6_K face à Q8_0 pour économiser 20% d'espace sans perte perceptible.",
      priority: 82,
      isRecommended: false,
      category: "max",
    };
  }
  if (q.includes("Q8_0") || q.includes("Q8_1") || q.includes("Q8_K")) {
    return {
      badge: "8-bit Pleine Fidélité (Sans perte)",
      advice:
        "Reproduction parfaite et sans aucune altération du modèle original. Exige beaucoup de RAM/VRAM.",
      detail: "À choisir uniquement si votre machine dispose d'une grande marge de mémoire.",
      priority: 78,
      isRecommended: false,
      category: "max",
    };
  }

  // --- IQ (Importance Matrix) Variants ---
  if (q.includes("IQ4")) {
    return {
      badge: "I-Matrix 4-bit Calibré",
      advice:
        "Compression 4-bit guidée par matrice d'importance (imatrix) pour une précision supérieure à Q4_0.",
      detail: "Excellente qualité compressée par calibration.",
      priority: 91,
      isRecommended: false,
      category: "recommended",
    };
  }
  if (q.includes("IQ3")) {
    return {
      badge: "I-Matrix 3-bit Calibré",
      advice:
        "Quantification 3-bit calibrée par imatrix : préserve la cohérence textuelle bien mieux que Q3_K classique.",
      detail: "Idéal pour faire tourner un gros modèle avec peu de mémoire.",
      priority: 72,
      isRecommended: false,
      category: "light",
    };
  }
  if (q.includes("IQ2") || q.includes("IQ1")) {
    return {
      badge: "I-Matrix Ultra-Compact",
      advice:
        "Compression extrême (1 à 2 bits) calibrée par imatrix pour faire tourner de gros modèles sur 4-6 Go de RAM.",
      detail: "Permet de tester de grands modèles sur très petit matériel.",
      priority: 50,
      isRecommended: false,
      category: "light",
    };
  }

  // --- Q3 Variants ---
  if (q.includes("Q3_K_M")) {
    return {
      badge: "3-bit K-Quant Medium",
      advice:
        "Compromis pour réduire l'empreinte mémoire sous les 8 Go tout en gardant des phrases bien structurées.",
      detail: "Pour PC portables ou configurations 8 Go.",
      priority: 65,
      isRecommended: false,
      category: "light",
    };
  }
  if (q.includes("Q3_K_S") || q.includes("Q3_K_L") || q.includes("Q3_K_XL") || q.includes("Q3_K")) {
    return {
      badge: "3-bit K-Quant",
      advice: "Quantification 3-bit ultra-légère pour machines très contraintes en mémoire.",
      detail: "Très économe en RAM.",
      priority: 62,
      isRecommended: false,
      category: "light",
    };
  }

  // --- Q2 Variants ---
  if (q.includes("Q2_K")) {
    return {
      badge: "2-bit Extrême",
      advice:
        "Compression maximale en 2-bit (dégradation possible, réservé aux tests sur matériel très limité).",
      detail: "Très faible mémoire mais perte de précision possible.",
      priority: 45,
      isRecommended: false,
      category: "light",
    };
  }

  // --- Full Precision / Raw ---
  if (q.includes("F16") || q.includes("FP16") || q.includes("BF16") || q.includes("FP32")) {
    return {
      badge: "Poids bruts (Non compressé)",
      advice:
        "Modèle 16/32-bit d'origine. Très lourd et inutilement gourmand pour une exécution locale standard.",
      detail: "À éviter sauf besoin spécifique d'archivage ou conversion.",
      priority: 20,
      isRecommended: false,
      category: "raw",
    };
  }

  return {
    badge: (format || "Modèle").toUpperCase(),
    advice: "Variante standard disponible dans le dépôt.",
    detail: "Fichier de poids du modèle.",
    priority: 50,
    isRecommended: false,
    category: "default",
  };
}

/** Les poids, plus une marge pour le moteur. */
export function memoireMinimale(bytes: number): string {
  const gb = bytes / (1024 * 1024 * 1024);
  const minRam = (gb + 0.8).toFixed(1);
  return `${minRam} Go de mémoire au moins`;
}

/** L'adresse d'un dépôt HuggingFace entier, ou rien si c'est autre chose. */
export function hfRepoSource(tag: string): string | null {
  const trimmed = tag.trim();
  if (!trimmed) return null;
  let source = trimmed.startsWith("hf.co/")
    ? `https://huggingface.co/${trimmed.slice(6)}`
    : trimmed;
  if (
    !source.startsWith("http") &&
    !source.includes(":") &&
    (source.match(/\//g) || []).length === 1
  ) {
    source = `https://huggingface.co/${source}`;
  }
  if (!source.startsWith("https://huggingface.co/")) return null;
  if (source.includes("/resolve/") || source.includes("/blob/")) return null;
  return source.replace(/\/+$/, "");
}
