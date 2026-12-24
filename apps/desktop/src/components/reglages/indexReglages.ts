import { t } from "../../lib/i18n";
import { CAPACITES_IMAGE, CAPACITES_VOIX, RUBRIQUES, type RubriqueNative } from "./rubriques";

export type EntreeIndex = {
  /** Le nom affiché, qui est aussi le repère `data-reglage` de la ligne. */
  nom: string;
  rubrique: RubriqueNative;
  /** Les autres mots par lesquels on cherche ce réglage. */
  mots?: string;
  /** La ligne n'existe que si une extension apporte l'une de ces capacités. */
  capacites?: readonly string[];
};

/** Ce que la recherche des réglages connaît. */
const INDEX: EntreeIndex[] = [
  { nom: "Nom affiché", rubrique: "profile", mots: "alias pseudo profil compte" },
  { nom: "Photo", rubrique: "profile", mots: "avatar image profil" },
  { nom: "Serveur distant", rubrique: "profile", mots: "connexion distante compte" },
  { nom: "Interface", rubrique: "appearance", mots: "mode simple expert simplifiée complète" },
  { nom: "Thème", rubrique: "appearance", mots: "sombre clair système nuit jour" },
  { nom: "Couleur d'accentuation", rubrique: "appearance", mots: "teinte accent vert" },
  { nom: "Langue", rubrique: "appearance", mots: "français anglais espagnol allemand traduction" },
  { nom: "Caractère du modèle", rubrique: "models", mots: "consigne système prompt personnalité" },
  { nom: "Garder le modèle en mémoire", rubrique: "models", mots: "éjection délai vram libérer" },
  { nom: "Modèle des petites tâches", rubrique: "models", mots: "titres nommer conversations" },
  {
    nom: "Modèle de voix",
    rubrique: "models",
    mots: "tts synthèse vocale parler",
    capacites: CAPACITES_VOIX,
  },
  {
    nom: "Modèle d'image",
    rubrique: "models",
    mots: "diffusion génération illustration",
    capacites: CAPACITES_IMAGE,
  },
  {
    nom: "Nouvelles conversations",
    rubrique: "permissions",
    mots: "permissions confiance prudent autonome outils accord",
  },
  {
    nom: "Micro, caméra et autres accès",
    rubrique: "permissions",
    mots: "position presse-papiers pages web",
  },
  { nom: "Notifications du système", rubrique: "notifications", mots: "bannière alerte" },
  { nom: "Approbations d'outil", rubrique: "notifications", mots: "accord bannière" },
  { nom: "Téléchargements", rubrique: "notifications", mots: "fin modèle bannière" },
  { nom: "Tâches longues", rubrique: "notifications", mots: "réponse terminée workflow" },
  { nom: "Modèles en mémoire", rubrique: "notifications", mots: "déchargé" },
  { nom: "Sécurité", rubrique: "notifications", mots: "appareil appairage" },
  { nom: "Entretien", rubrique: "notifications", mots: "mise à jour disque bas" },
  { nom: "Seulement en arrière-plan", rubrique: "notifications", mots: "fenêtre premier plan" },
  { nom: "Durée minimale d'une tâche", rubrique: "notifications", mots: "seuil secondes" },
  { nom: "Barre des tâches", rubrique: "notifications", mots: "avancement progression icône" },
  { nom: "Sons", rubrique: "notifications", mots: "bruit audio silence" },
  { nom: "La croix ferme Locaryn", rubrique: "notifications", mots: "quitter fermer fenêtre" },
  { nom: "Trier la mémoire", rubrique: "memory", mots: "fiches ranger historique" },
  { nom: "Tout oublier", rubrique: "memory", mots: "effacer vider mémoire" },
  { nom: "Récentes", rubrique: "conversations", mots: "historique reprendre chat" },
  { nom: "Archives", rubrique: "conversations", mots: "rangées ressortir supprimer" },
  { nom: "Installer l'app sur le téléphone", rubrique: "phone", mots: "android mobile apk" },
  { nom: "Ouvrir l'accès au téléphone", rubrique: "phone", mots: "réseau wifi mobile" },
  { nom: "Relier le téléphone", rubrique: "phone", mots: "qr code scanner appairage" },
  { nom: "Dossier de stockage", rubrique: "storage", mots: "déplacer modèles disque emplacement" },
  { nom: "Occupation", rubrique: "storage", mots: "taille place utilisée" },
  { nom: "Fichiers temporaires", rubrique: "storage", mots: "nettoyer cache" },
  { nom: "Disques", rubrique: "storage", mots: "espace libre" },
  { nom: "Remise à zéro", rubrique: "storage", mots: "effacer réinitialiser tout supprimer" },
  { nom: "Moteur de conversation", rubrique: "engine", mots: "llama.cpp runtime installer" },
  { nom: "Jeton HuggingFace", rubrique: "engine", mots: "token gated téléchargement dépôt" },
  { nom: "Adaptateurs LoRA", rubrique: "engine", mots: "gguf intensité" },
  { nom: "Capacités", rubrique: "engine", mots: "vision embeddings fonctions" },
  {
    nom: "Où tourne le modèle",
    rubrique: "performance",
    mots: "profil automatique économe gpu carte processeur disque",
  },
  { nom: "Fenêtre de contexte", rubrique: "performance", mots: "longueur jetons ctx" },
  { nom: "Couches sur la carte", rubrique: "performance", mots: "gpu offload layers" },
  { nom: "Compression du cache", rubrique: "performance", mots: "kv q8 q4 fp16 vram" },
  { nom: "Flash Attention", rubrique: "performance", mots: "vitesse" },
  { nom: "Chargement par mmap", rubrique: "performance", mots: "ram disque" },
  { nom: "Fils du processeur", rubrique: "performance", mots: "threads cpu cœurs" },
  { nom: "Taille de lot", rubrique: "performance", mots: "batch" },
  { nom: "Requêtes en parallèle", rubrique: "performance", mots: "slots agents" },
  { nom: "Décodage spéculatif", rubrique: "performance", mots: "draft vitesse" },
  { nom: "Experts MoE sur le processeur", rubrique: "performance", mots: "offload cmoe" },
  { nom: "Calcul sur plusieurs machines", rubrique: "performance", mots: "rpc distribué" },
  { nom: "Prudence au chargement", rubrique: "performance", mots: "vram réserve risqué" },
  { nom: "Décisions rapides", rubrique: "performance", mots: "bureau navigateur cliquer" },
  { nom: "Projets", rubrique: "projects", mots: "dossier archiver index rag" },
  { nom: "Créer un dépôt Git", rubrique: "projects", mots: "suivi versions" },
  { nom: "Signer les commits", rubrique: "projects", mots: "git co-author co-auteur" },
  { nom: "Morphs et skills", rubrique: "extensions", mots: "extensions plugins installer zip" },
  { nom: "Catalogue allégé", rubrique: "connectors", mots: "outils mcp petits modèles" },
  { nom: "Connecteurs", rubrique: "connectors", mots: "mcp serveur outils ajouter ssh" },
  { nom: "Secrets", rubrique: "secrets", mots: "mot de passe jeton trousseau" },
  { nom: "Accès depuis vos appareils", rubrique: "server", mots: "mode réseau local tunnel" },
  { nom: "Identifiants", rubrique: "server", mots: "comptes utilisateurs mot de passe qr" },
  { nom: "API fournisseur", rubrique: "server", mots: "openai cursor vs code claude" },
  { nom: "Modèle d'un autre PC", rubrique: "server", mots: "réseau calcul distant" },
  { nom: "Connexion à un serveur", rubrique: "server", mots: "distant local compte" },
  { nom: "Certificat de connexion", rubrique: "server", mots: "pem administrateur" },
  { nom: "Mises à jour", rubrique: "about", mots: "version vérifier nouveauté" },
  { nom: "Mises à jour automatiques", rubrique: "about", mots: "version arrière-plan" },
  { nom: "Versions bêta", rubrique: "about", mots: "testeur canal pré-version" },
  { nom: "Morphs en bêta", rubrique: "about", mots: "catalogue non testés" },
  { nom: "Présentation", rubrique: "about", mots: "accueil découverte tutoriel" },
  { nom: "Journaux", rubrique: "about", mots: "logs erreur diagnostic plantage" },
  { nom: "Rapports d'erreur", rubrique: "about", mots: "envoi automatique anonyme" },
  { nom: "Système", rubrique: "about", mots: "version gpu dossier base de données" },
  { nom: "Licences", rubrique: "about", mots: "open source mit" },
];

const NOMS = new Map(RUBRIQUES.map((r) => [r.id, r.label]));

function normaliser(texte: string): string {
  return texte.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase();
}

/** 0 : le nom commence ainsi ; 1 : il le contient ; 2 : trouvé par ses autres mots. */
function rang(entree: EntreeIndex, terme: string): number {
  const nom = normaliser(`${t(entree.nom)} ${entree.nom}`);
  if (nom.startsWith(terme)) return 0;
  return nom.includes(terme) ? 1 : 2;
}

/** Les réglages qui répondent à la recherche, du plus proche au plus lointain. */
export function chercherReglages(
  saisie: string,
  exclues: ReadonlySet<RubriqueNative>,
  capacites: readonly string[],
): EntreeIndex[] {
  const terme = normaliser(saisie.trim());
  if (!terme) return [];
  const mots = terme.split(/\s+/);
  return INDEX.filter((e) => {
    if (exclues.has(e.rubrique)) return false;
    if (e.capacites && !e.capacites.some((c) => capacites.includes(c))) return false;
    const rubrique = NOMS.get(e.rubrique) ?? "";
    const texte = normaliser([e.nom, t(e.nom), e.mots ?? "", rubrique, t(rubrique)].join(" "));
    return mots.every((m) => texte.includes(m));
  }).sort((a, b) => rang(a, terme) - rang(b, terme));
}

export function nomDeRubrique(id: RubriqueNative): string {
  return NOMS.get(id) ?? id;
}
