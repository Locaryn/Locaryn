// @locaryn/ui-core — primitives partagées par le bureau, le téléphone et le web.
//
// Les valeurs de design ne vivent PAS ici : la seule source de vérité est
// `packages-ui/tokens/tokens.css`. Ce paquet ne porte que ce que le CSS ne
// peut pas faire seul — les icônes, le vocabulaire des capacités, et les
// quatre formes de chargement dont deux demandent du calcul.

// Un seul jeu d'icônes pour l'ordinateur et le téléphone : deux dessins pour
// la même idée, ce sont deux applications qui se contredisent de près.
export { Icon, isIconName, type IconName } from "./icons";

// Un seul vocabulaire de capacités pour le daemon et les deux clients : la
// liste canonique de `packages/shared-types/capabilities.json`, lue ici et
// embarquée côté Rust. La documentation n'en tient plus de copie.
export {
  CAPABILITIES,
  CAPABILITY_IDS,
  isCapability,
  capabilityLabel,
  type Capability,
} from "./capabilities";

// Le thème : mode sombre / clair et couleur d'accentuation. Partagé pour que
// la dérivation de l'accent en mode clair ne diverge pas d'un client à l'autre.
export {
  ACCENT_PRESETS,
  accentForLight,
  accentForMode,
  applyTheme,
  hexToChannels,
  hexToRgb,
  resolveMode,
  systemMode,
  watchSystemMode,
  type AccentPreset,
  type ResolvedMode,
  type ThemeMode,
} from "./theme";

// L'interrupteur : il se clique et il se tire. Un seul dessin, un seul geste,
// sur les trois clients.
export { LoSwitch, type LoSwitchProps } from "./switch";

// Les formes d'attente du système visuel : fil fin, squelette, rotateur.
// On n'en invente pas d'autres.
export {
  LoProgress,
  LoSkeleton,
  LoSpinner,
  type LoProgressProps,
  type LoSkeletonProps,
  type LoSpinnerProps,
} from "./loading";

// La présentation du premier lancement : une seule mise en scène, des étapes
// propres à chaque client.
export {
  Presentation,
  type PresentationScene,
  type PresentationStep,
} from "./presentation";
export {
  type Entree,
  agir,
  ecouteurs,
  enAttente,
  pousser,
  reculer,
  sommet,
  useCoucheRetour,
} from "./retour";
export { garderDedans } from "./garder-focus";

export {
  codeLanguage,
  highlightCode,
  languageFromPath,
  renderMarkdown,
  renderMarkdownBlocs,
} from "./markdown";
export { TRUST_LEVELS, trustInfo, type TrustLevel } from "./trust";

// La fenêtre de contexte en anneau : la même mesure se lit pareil partout.
export {
  ContextRing,
  formatTokens,
  type ContextRingPart,
  type ContextRingProps,
} from "./context-ring";

// Une réponse qui s'écrit : dévoilée à rythme régulier, et posée bloc par bloc
// au lieu d'être refaite en entier à chaque jeton.
export { pasMinimal } from "./rythme-texte";
export { patcherBlocs, useTexteFluide } from "./texte-fluide";
export {
  reasoningPeek,
  reasoningSummary,
  splitReasoning,
  type SplitMessage,
} from "./reasoning";

// Un appel d'outil, lu en une ligne, et la sortie d'une commande rejouée.
export {
  INTERROMPU,
  decrireOutil,
  estOutilCommande,
  estOutilWeb,
  lireCommande,
  lireResultat,
  lisible,
  sansAnsi,
  type Commande,
  type EtatCommande,
  type EtatOutil,
} from "./outils";
export { jouerTerminal, suiteEnDirect } from "./terminal";

// L'image qui s'agrandit depuis sa vignette, le compteur d'une attente, et les
// messages passagers.
export { agrandir, replier } from "./agrandir";
export { useGesteRetenu } from "./geste-retenu";
export { copierTexte } from "./copier";
export { dureeEnClair, useChrono } from "./chrono";
export {
  EVENEMENT_MESSAGE,
  afficherMessage,
  echecJournalise,
  echecVisible,
  texteErreur,
  type DetailMessage,
  type GenreMessage,
} from "./messages";
export { Messages } from "./messages-pile";

// Les lignes des réglages et des listes : un nom, une précision, une commande.
export {
  ChoixReglage,
  EtatPoint,
  GroupeReglages,
  LigneBascule,
  LigneLien,
  LigneReglage,
  Precision,
  RepliReglages,
  type OptionChoix,
} from "./reglage";

// Les fichiers joints : lus, enveloppés dans le message, retrouvés à la relecture.
export { composerMessage, lirePiece, separerFichiers, type PieceJointe } from "./pieces";

// Un nom de fichier de modèle, lu comme une personne le lirait.
export { decrireModele, nomCourt, type NomDeModele } from "./modelName";

// Rester sur la dernière ligne tant qu'on ne remonte pas lire.
export { allerAuBas, nouveauSuivi, suivreDefilement, type Suivi } from "./defilement";
export { useColleAuBas } from "./suivi-du-bas";

// Le menu en bout de ligne et la recherche d'une liste.
export { ChampRecherche } from "./champ-recherche";
export { MenuActions, type ActionMenu } from "./menu-actions";
export {
  fermerTousLesMenus,
  focusPremiereEntree,
  garderDansLaFenetre,
  navigationMenu,
  useMenuUnique,
} from "./menuUnique";
