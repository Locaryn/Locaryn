//! `morph.json` manifest schema and validation.
//!
//! Schema URL: https://locaryn.dev/schema/morph.json/v0.1

use locaryn_shared_types::Permission;
use serde::{Deserialize, Serialize};
use std::path::Path;

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct PluginManifest {
    /// URL du schéma, purement documentaire.
    ///
    /// `$schema` est la convention JSON Schema, et c'est ce qu'écrivent tous
    /// les manifestes publiés — y compris les treize extensions officielles.
    /// L'exiger sous le nom `schema` faisait échouer leur installation avec
    /// « missing field `schema` ». On accepte les deux, et son absence : un
    /// champ qui ne sert qu'à aider les éditeurs de texte n'a pas à bloquer
    /// une installation.
    #[serde(default, alias = "$schema")]
    pub schema: String,
    #[serde(rename = "apiVersion")]
    pub api_version: String,
    pub name: String,
    /// Le nom produit, quand il diffère du slug du dépôt. Le catalogue
    /// l'affiche tel quel ; à défaut, il dérive un nom du slug.
    #[serde(
        default,
        rename = "displayName",
        skip_serializing_if = "Option::is_none"
    )]
    pub display_name: Option<String>,
    /// Les noms que l'extension a portés avant. Une fois installée, elle
    /// remplace l'extension restée sous l'un de ces noms — activation,
    /// permissions et réglages repris — au lieu de s'installer à côté.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub replaces: Vec<String>,
    pub version: String,
    #[serde(default)]
    pub description: Option<String>,
    #[serde(default)]
    pub author: Option<String>,
    #[serde(default)]
    pub license: Option<String>,
    #[serde(default)]
    pub homepage: Option<String>,
    #[serde(default)]
    pub repository: Option<String>,
    #[serde(default)]
    pub keywords: Vec<String>,
    #[serde(default, rename = "minLocarynVersion")]
    pub min_locaryn_version: Option<String>,
    #[serde(default)]
    pub permissions: PermissionsMap,
    #[serde(default)]
    pub components: Components,
    #[serde(default)]
    pub deps: Vec<Dep>,
    #[serde(default)]
    pub config: Option<ConfigSchema>,
    /// Ce que l'extension apporte comme fonction, en mots que l'interface
    /// comprend : `image-gen`, `voice-tts`, `model-training`…
    ///
    /// C'est ce qui décide de la présence d'un écran : le Studio de génération
    /// n'existe que si une extension installée sait générer quelque chose.
    /// Retirer l'extension retire l'écran.
    #[serde(default)]
    pub capabilities: Vec<String>,
    /// Comment la désigner après « @ », et ce qu'une valeur ajoutée
    /// (`@nom:valeur`) dit au modèle.
    #[serde(default)]
    pub mention: Option<MentionSpec>,
    /// Ce que l'extension ajoute à l'interface.
    #[serde(default, rename = "ui_contributions", alias = "uiContributions")]
    pub ui: UiContributions,
    /// Quand elle est présente, l'extension est un **noyau** : Locaryn la
    /// pilote (cycle de vie, healthcheck, sessions) au lieu d'utiliser son
    /// propre agent. Le noyau Locaryn n'est jamais remplacé — une session
    /// choisit le sien via `sessions.core_id`.
    #[serde(default)]
    pub core: Option<CoreManifest>,
    /// Quand elle est présente, l'extension apporte un **moteur d'inférence** :
    /// un serveur local compatible OpenAI que Locaryn installe, démarre,
    /// sonde et arrête comme il le fait de llama-server. Le moteur intégré
    /// n'est jamais remplacé — le moteur actif est un choix, moteur par
    /// moteur, dans Réglages → Moteur.
    ///
    /// Un moteur n'est pas un noyau : le noyau change *l'agent* (sa boucle,
    /// sa mémoire), un moteur change seulement *qui calcule les jetons*. La
    /// boucle d'outils, l'approbation, le streaming et la persistance de
    /// Locaryn restent les siens.
    #[serde(default)]
    pub engine: Option<EngineManifest>,
    /// Quand elle est présente, l'extension apporte un **fournisseur
    /// distant** : un catalogue de modèles servis par une API compatible
    /// OpenAI, que l'utilisateur paie chez son fournisseur.
    ///
    /// Ce n'est ni un moteur ni un noyau. Rien ne tourne sur la machine :
    /// l'extension ne fait que déclarer où appeler, où lire la liste des
    /// modèles, et où l'utilisateur va chercher sa clé. La clé, elle, ne
    /// passe jamais par l'extension — l'hôte la garde dans le trousseau du
    /// système et l'ajoute lui-même aux requêtes.
    #[serde(default, rename = "cloud_provider", alias = "cloudProvider")]
    pub cloud_provider: Option<CloudProviderManifest>,
    /// Vrai : l'extension doit **aussi** tourner sur chaque poste client
    /// connecté à un serveur qui l'a installée.
    ///
    /// Un poste client voit les extensions du serveur, et leurs outils
    /// tournent sur le serveur. C'est ce qu'on veut presque toujours — sauf
    /// pour une extension dont le travail est de faire quelque chose *sur ce
    /// poste* : prêter sa carte graphique, héberger une copie de modèle. Une
    /// telle extension le déclare ici ; le poste client propose alors de
    /// l'installer localement (avec ses autorisations, comme toute
    /// installation), et c'est la copie locale qui répond sur ce poste.
    #[serde(default, alias = "deviceCompanion")]
    pub device_companion: bool,
    /// Les outils qui chargent **leur propre modèle** sur la carte graphique
    /// (diffusion, synthèse vocale, transcription). L'hôte les arbitre : il
    /// vérifie l'appel à blanc (`__locaryn_preflight`), libère la carte du
    /// modèle de conversation si elle n'a pas la place, puis le recharge.
    #[serde(default)]
    pub gpu: GpuManifest,
    /// Un programme qui remplace llama-server pour le moteur intégré, sur les
    /// plateformes listées : une autre build de llama.cpp, ou un lanceur qui
    /// choisit les périphériques d'une puce. L'application lui passe les
    /// arguments qu'elle aurait passés à llama-server.
    #[serde(
        default,
        rename = "llama_runtime",
        alias = "llamaRuntime",
        skip_serializing_if = "Option::is_none"
    )]
    pub llama_runtime: Option<LlamaRuntimeManifest>,
}

/// Section `llama_runtime` d'un manifeste.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct LlamaRuntimeManifest {
    /// Le programme, relatif au paquet ou avec `{{plugin_bin_dir}}` /
    /// `{{plugin_root}}`. Le suffixe `.exe` est ajouté sous Windows.
    #[serde(default)]
    pub program: String,
    /// Où il vaut quelque chose : `windows-aarch64`, `linux-x86_64`…
    /// (système et architecture, au vocabulaire de Rust).
    #[serde(default)]
    pub platforms: Vec<String>,
}

/// Section `gpu` d'un manifeste.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct GpuManifest {
    /// Par nom d'outil MCP : ce qu'il produit.
    #[serde(default)]
    pub tools: std::collections::BTreeMap<String, GpuTool>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct GpuTool {
    /// `image`, `audio`, `video` — l'interface réserve la place du résultat.
    /// Absent : l'outil charge un modèle mais ne rend pas de média (une
    /// transcription).
    #[serde(default)]
    pub produces: Option<String>,
}

/// Section `cloud_provider` d'un manifeste : un catalogue de modèles distants.
///
/// Tout est déclaratif, et volontairement minuscule : l'intérêt d'un
/// fournisseur distant est qu'il n'y a rien à installer. L'application sait
/// lire une liste de modèles au format OpenAI (`{ "data": [...] }`), garder
/// une clé, et appeler `{api_url}/v1/chat/completions`. Un deuxième
/// fournisseur ne demande donc pas une ligne de code de plus — seulement un
/// autre manifeste.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[allow(clippy::doc_markdown)]
pub struct CloudProviderManifest {
    /// Identifiant stable (`openrouter`). Sert de clé de trousseau et de
    /// marqueur sur le fournisseur enregistré. À défaut, le nom de l'extension.
    #[serde(default)]
    pub id: String,
    /// Nom affiché (« OpenRouter »).
    #[serde(default)]
    pub label: String,
    /// Base de l'API, **sans** `/v1` : la boucle de conversation ajoute
    /// `/v1/chat/completions` elle-même. Pour OpenRouter :
    /// `https://openrouter.ai/api`.
    #[serde(default)]
    pub api_url: String,
    /// URL complète de la liste des modèles. À défaut, `{api_url}/v1/models`.
    #[serde(default, rename = "models_url", alias = "modelsUrl")]
    pub models_url: Option<String>,
    /// Où l'utilisateur crée sa clé, et où il lit la documentation. Affichés
    /// tels quels : une clé qu'on ne sait pas où chercher ne sera pas créée.
    #[serde(default, rename = "keys_url", alias = "keysUrl")]
    pub keys_url: Option<String>,
    #[serde(default, rename = "docs_url", alias = "docsUrl")]
    pub docs_url: Option<String>,
    /// Forme attendue de la clé (`sk-or-v1-…`), montrée en aide à la saisie.
    #[serde(default, rename = "key_hint", alias = "keyHint")]
    pub key_hint: Option<String>,
    /// En-têtes ajoutés aux appels — l'attribution que demandent certains
    /// fournisseurs. Jamais de secret ici : le manifeste est en clair.
    #[serde(default)]
    pub headers: std::collections::BTreeMap<String, String>,
    /// Au bout de combien d'heures la liste des modèles est relue. 0 = à
    /// chaque ouverture. C'est ce qui garde le catalogue à jour sans que
    /// l'extension ait à publier une version.
    #[serde(
        default = "heures_de_fraicheur",
        rename = "refresh_hours",
        alias = "refreshHours"
    )]
    pub refresh_hours: u32,
    /// Faut-il une clé pour converser ? Vrai par défaut : un service distant
    /// facture, et l'appeler sans clé ne mène qu'à un refus.
    ///
    /// Une passerelle locale peut le déclarer faux : quand elle obtient sa clé
    /// toute seule (`provision_key`) ou converse sans, exiger qu'on en colle une
    /// avant de choisir un modèle bloquait un chemin qui fonctionnait déjà.
    #[serde(default, rename = "key_required", alias = "keyRequired")]
    pub key_required: Option<bool>,
    /// Montrer ses modèles directement dans la liste des modèles, sans
    /// dossier à ouvrir : pour un moteur qui tourne sur la machine et dont
    /// les modèles se choisissent comme ceux déjà installés.
    #[serde(default, rename = "inline_models", alias = "inlineModels")]
    pub inline_models: bool,
    /// Des fichiers de modèle de la machine que ce moteur sait accélérer en
    /// plus de son propre catalogue (des GGUF dont une partie des calculs
    /// passe sur un NPU, par exemple). Sert à étiqueter les cartes de
    /// modèles ; vide : seul le catalogue publié compte.
    #[serde(default, rename = "accelerated_files", alias = "acceleratedFiles")]
    pub accelerated_files: Vec<AcceleratedFiles>,
    /// Où lire les limites d'utilisation du compte (quotas sur 5 h, à la
    /// semaine, crédits). URL complète ; la réponse suit le format décrit dans
    /// `docs/writing-an-extension.md` (« Jauge de limites »). Absent : pas de
    /// jauge — un fournisseur payé à l'usage n'a pas de quota à suivre.
    #[serde(default, rename = "usage_url", alias = "usageUrl")]
    pub usage_url: Option<String>,
    /// Quand le fournisseur tourne **sur la machine** — une passerelle
    /// auto-hébergée qu'apporte un morph — ce bloc dit comment l'installer, la
    /// démarrer, et où se trouve son tableau de bord.
    ///
    /// Absent, le fournisseur est purement distant : il n'y a rien à lancer.
    #[serde(default)]
    pub local: Option<CloudLocalRuntime>,
}

/// Comment l'hôte obtient lui-même la clé d'une passerelle locale.
///
/// Une passerelle qui tourne ici peut souvent émettre une clé depuis sa propre
/// ligne de commande. Le faire à la place de l'utilisateur lui épargne un
/// aller-retour — ouvrir le tableau de bord, créer la clé, la recopier — dont
/// l'oubli laissait le dossier sans modèles.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct CloudKeyProvisioning {
    /// Commande qui imprime un objet JSON, sans shell. Mêmes marqueurs que
    /// `start` (`{{gateway_dir}}`, `{{data_dir}}`).
    #[serde(default)]
    pub command: Vec<String>,
    /// Champ de l'objet qui porte la clé (`key`).
    #[serde(default)]
    pub field: String,
}

/// La mention d'une extension dans un message : `@nom`, ou `@nom:valeur`.
///
/// Le socle sait désigner une extension par son nom ; ce qu'une valeur veut
/// dire (une distribution, un serveur, un projet…) n'appartient qu'à elle.
/// Elle l'écrit ici, et le socle le transmet au modèle tel quel.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct MentionSpec {
    /// D'autres noms qui la désignent après « @ » (`wsl` pour une extension
    /// dont le nom est plus long).
    #[serde(default)]
    pub aliases: Vec<String>,
    /// La phrase ajoutée à la demande quand une valeur suit le nom ; `{valeur}`
    /// y est remplacé par ce qui suit « : ».
    #[serde(default)]
    pub argument: Option<String>,
}

/// Les modèles qu'une passerelle peut **vraiment** servir.
///
/// Une passerelle publie souvent, dans sa liste OpenAI, tous les modèles
/// qu'elle sait router — y compris ceux de fournisseurs que l'utilisateur n'a
/// pas connectés, qui échouent tous. La commande déclarée ici rend la liste
/// de ceux qui répondent ; l'hôte marque chaque modèle `available` d'après
/// elle, et montre ceux-là d'abord.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct CloudAvailableModels {
    /// Commande qui imprime du JSON, sans shell. Mêmes marqueurs que `start`.
    #[serde(default)]
    pub command: Vec<String>,
    /// Le champ de l'objet qui porte la liste (`models`). Vide : la sortie
    /// est la liste elle-même.
    #[serde(default)]
    pub list: Option<String>,
    /// Le champ d'une entrée qui porte l'identifiant tel que `models_url` le
    /// publie (`id` par défaut).
    #[serde(default = "champ_id", rename = "id_field", alias = "idField")]
    pub id_field: String,
    /// Un champ booléen qui, à `false`, écarte l'entrée (`available`).
    #[serde(default, rename = "flag_field", alias = "flagField")]
    pub flag_field: Option<String>,
    /// La commande essaie-t-elle elle-même les modèles ? L'hôte ne les sonde
    /// alors pas : deux séries d'essais sur le même compte dépassaient sa
    /// limite de requêtes par minute.
    #[serde(default)]
    pub checked: bool,
}

fn champ_id() -> String {
    "id".into()
}

/// Une famille de fichiers de modèle qu'un moteur accélère sur un appareil.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
pub struct AcceleratedFiles {
    /// Extensions de fichier concernées, sans point (`gguf`).
    #[serde(default)]
    pub formats: Vec<String>,
    /// L'appareil (`npu`, `gpu`).
    #[serde(default)]
    pub device: String,
    /// `full` ou `partial` : tout le modèle sur l'appareil, ou une partie des
    /// calculs seulement.
    #[serde(default)]
    pub offload: String,
    /// Au-delà de cette taille (milliards de paramètres), pas d'étiquette.
    #[serde(default, rename = "max_params_b", alias = "maxParamsB")]
    pub max_params_b: Option<f64>,
    /// Ce qu'il faut savoir avant d'y compter (une condition, un réglage).
    #[serde(default)]
    pub note: Option<String>,
}

/// La partie d'un fournisseur qui tourne sur la machine de l'utilisateur.
///
/// Une passerelle auto-hébergée n'est ni un moteur d'inférence — elle ne
/// calcule aucun jeton — ni un service distant : elle écoute sur la boucle
/// locale, garde les clés de l'utilisateur chez lui, et route vers les
/// fournisseurs qu'il a connectés. Locaryn se contente de savoir si elle
/// répond, de la démarrer si on le lui demande, et d'ouvrir son tableau de
/// bord. Tout le reste — les clés des fournisseurs, les stratégies de
/// routage, les quotas — appartient à la passerelle, et c'est bien pour cela
/// qu'on l'utilise plutôt que de la réécrire.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[allow(clippy::doc_markdown)]
pub struct CloudLocalRuntime {
    /// Commande de démarrage, sans shell. Vide : rien à démarrer, la
    /// passerelle est lancée par l'utilisateur.
    #[serde(default)]
    pub start: Vec<String>,
    /// Variables d'environnement du processus.
    #[serde(default)]
    pub env: std::collections::BTreeMap<String, String>,
    /// URL sondée pour savoir si la passerelle répond. À défaut, la liste des
    /// modèles fait l'affaire — si elle répond, tout le reste suit.
    #[serde(default, rename = "health_url", alias = "healthUrl")]
    pub health_url: Option<String>,
    /// Le tableau de bord de la passerelle, ouvert depuis son dossier.
    #[serde(default, rename = "dashboard_url", alias = "dashboardUrl")]
    pub dashboard_url: Option<String>,
    /// Comment l'installer, en une phrase montrée telle quelle quand la
    /// commande est introuvable.
    #[serde(default, rename = "install_hint", alias = "installHint")]
    pub install_hint: Option<String>,
    /// Comment l'hôte l'installe lui-même.
    ///
    /// Sans ce bloc, `install_hint` reste une phrase à lire et à exécuter à la
    /// main : installer le morph ne pose alors rien sur la machine, et le
    /// dossier s'ouvre sur une passerelle absente. Avec, l'installation du
    /// morph installe aussi ce dont il a besoin.
    #[serde(default)]
    pub install: Option<CloudLocalInstall>,
    /// Commande d'arrêt, sans shell. Vide : l'hôte ne sait pas l'arrêter.
    #[serde(default)]
    pub stop: Vec<String>,
    /// Variables d'environnement secrètes que l'hôte génère **une fois par
    /// installation**, garde dans le trousseau, et passe à chaque démarrage.
    ///
    /// Une passerelle publiée avec ses secrets par défaut (un `.env` au même
    /// secret pour tous, un mot de passe connu) est ouverte à qui connaît le
    /// paquet : ceux-ci les remplacent par des valeurs propres à
    /// l'installation, passées dans l'environnement.
    #[serde(default)]
    pub secrets: Vec<String>,
    /// Lequel de ces secrets est le mot de passe du tableau de bord. L'hôte le
    /// montre à l'utilisateur, et à lui seul — jamais au panneau du morph.
    #[serde(default, rename = "dashboard_password", alias = "dashboardPassword")]
    pub dashboard_password: Option<String>,
    /// Obtenir la clé sans que l'utilisateur ait à la créer.
    #[serde(default, rename = "provision_key", alias = "provisionKey")]
    pub provision_key: Option<CloudKeyProvisioning>,
    /// La liste des modèles réellement utilisables, si la passerelle sait la
    /// donner.
    #[serde(default, rename = "available_models", alias = "availableModels")]
    pub available_models: Option<CloudAvailableModels>,
    /// Les limites d'utilisation, quand la passerelle ne les sert pas en HTTP
    /// (`usage_url`) : une commande sans shell, mêmes marqueurs que `start`,
    /// qui imprime l'objet que `usage_url` aurait rendu (`windows`, `note`…).
    #[serde(default, rename = "usage_command", alias = "usageCommand")]
    pub usage_command: Vec<String>,
    /// Des commandes lancées une fois la passerelle prête, à chaque
    /// démarrage : régler ce que ses défauts règlent mal pour Locaryn (une
    /// file d'attente trop courte pour des sous-agents en parallèle…).
    /// Sans shell, mêmes marqueurs que `start` ; un échec est noté, jamais
    /// bloquant.
    #[serde(default, rename = "after_start", alias = "afterStart")]
    pub after_start: Vec<Vec<String>>,
    /// Combien de secondes attendre qu'elle réponde après l'avoir lancée.
    ///
    /// Un premier démarrage peut être long (migrations de base avant d'ouvrir
    /// le port, parfois bien au-delà d'une minute). Rendre la main trop tôt
    /// affichait « ne répond pas » sur une passerelle qui démarrait normalement.
    #[serde(
        default = "secondes_de_demarrage",
        rename = "start_timeout_seconds",
        alias = "startTimeoutSeconds"
    )]
    pub start_timeout_seconds: u32,
}

fn secondes_de_demarrage() -> u32 {
    30
}

/// L'installation d'une passerelle locale.
///
/// Déclarative, comme le reste : l'application ne connaît aucun programme en
/// particulier, elle sait exécuter `npm install -g <paquet>`, `pip install
/// <paquet>`, `docker run …`, ou la commande explicite que le manifeste écrit.
/// Le paquet et sa version sont épinglés par le manifeste — une chaîne
/// d'approvisionnement sans version installe autre chose à chaque fois.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[allow(clippy::doc_markdown)]
pub struct CloudLocalInstall {
    /// `npm`, `pip`, `docker`, `command`, ou `manual`.
    #[serde(default)]
    pub kind: String,
    /// Nom du paquet (`ma-passerelle`).
    #[serde(default)]
    pub package: Option<String>,
    /// Version épinglée. Absente : la dernière publiée.
    #[serde(default)]
    pub version: Option<String>,
    /// Exécutable à chercher pour savoir si c'est déjà installé. À défaut, le
    /// premier mot de la commande de démarrage.
    #[serde(default, rename = "probe_bin", alias = "probeBin")]
    pub probe_bin: Option<String>,
    /// Les versions de Node acceptées, dans la forme d'npm
    /// (`>=22.22.2 <23 || >=24`). La première alternative est la préférée : c'est elle que
    /// l'hôte installe, pour la passerelle seule, quand la machine n'a pas de
    /// Node qui convienne. Absent : ce que déclare le paquet installé.
    #[serde(default)]
    pub node: Option<String>,
    /// Commande explicite, quand aucun gestionnaire de paquets ne convient.
    /// Exécutée sans shell.
    #[serde(default)]
    pub command: Vec<String>,
}

impl CloudLocalInstall {
    /// L'hôte sait-il installer, ou faut-il le faire à la main ?
    pub fn is_runnable(&self) -> bool {
        self.command_line(Path::new(".")).is_some()
    }

    /// La commande à exécuter, déduite du gestionnaire déclaré.
    ///
    /// `dir` est le dossier que l'hôte réserve à cette passerelle. Un paquet
    /// npm s'y installe (`--prefix`) plutôt que globalement : `-g` le posait
    /// dans le dossier de npm, sur le disque système, sur le `PATH` de tout le
    /// poste, et hors de portée de la désinstallation du morph.
    ///
    /// Rien n'est deviné : un `kind` inconnu, ou un paquet manquant, ne donne
    /// pas de commande — mieux vaut renvoyer l'utilisateur à `install_hint`
    /// que lancer une commande approximative en son nom.
    pub fn command_line(&self, dir: &Path) -> Option<Vec<String>> {
        if !self.command.is_empty() {
            return Some(self.command.clone());
        }
        let package = self.package.as_deref()?.trim();
        if package.is_empty() {
            return None;
        }
        let versionne = |sep: &str| match self.version.as_deref() {
            Some(v) if !v.trim().is_empty() => format!("{package}{sep}{}", v.trim()),
            _ => package.to_string(),
        };
        match self.kind.as_str() {
            "npm" => Some(vec![
                "npm".into(),
                "install".into(),
                "--prefix".into(),
                dir.display().to_string(),
                "--no-audit".into(),
                "--no-fund".into(),
                versionne("@"),
            ]),
            "pip" => Some(vec!["pip".into(), "install".into(), versionne("==")]),
            "docker" => Some(vec!["docker".into(), "pull".into(), versionne(":")]),
            _ => None,
        }
    }
}

fn heures_de_fraicheur() -> u32 {
    12
}

impl CloudProviderManifest {
    /// Identifiant effectif : celui déclaré, sinon le nom de l'extension.
    pub fn effective_id(&self, plugin_name: &str) -> String {
        let id = self.id.trim();
        if id.is_empty() {
            plugin_name.trim().to_string()
        } else {
            id.to_string()
        }
    }

    /// URL de la liste des modèles, déduite quand elle n'est pas déclarée.
    pub fn effective_models_url(&self) -> String {
        match self.models_url.as_deref().map(str::trim) {
            Some(url) if !url.is_empty() => url.to_string(),
            _ => format!("{}/v1/models", self.api_url.trim_end_matches('/')),
        }
    }
}

/// Section `engine` d'un manifeste : un moteur d'inférence apporté par une
/// extension.
///
/// Tout est déclaratif — l'application ne contient aucun code propre à un
/// moteur donné. Elle sait installer (`install`), lancer (`lifecycle.start`),
/// sonder (`lifecycle.health`), et quels poids ce moteur sait servir
/// (`model_formats`).
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[allow(clippy::doc_markdown)]
pub struct EngineManifest {
    /// Identifiant du moteur, tel qu'il apparaît dans le jeton `ext:<id>`.
    /// Minuscules, chiffres, `-` ou `_`. À défaut, le nom de l'extension.
    #[serde(default)]
    pub id: String,
    /// Nom affiché dans Réglages → Moteur. À défaut, l'identifiant.
    #[serde(default)]
    pub label: Option<String>,
    /// Dialecte parlé par le serveur. `openai_compat` (défaut) couvre
    /// `/v1/chat/completions` + `/v1/models`, ce que servent llama-server,
    /// vLLM, SGLang, FreeToken et les autres.
    #[serde(default = "dialecte_moteur_par_defaut")]
    pub driver: String,
    /// URL de base du serveur, loopback obligatoire.
    #[serde(default)]
    pub api_url: String,
    /// Port local attendu. Substitué dans `lifecycle` par `{{port}}`.
    #[serde(default)]
    pub port: u16,
    /// D'où vient le programme, et comment le poser sur la machine.
    #[serde(default)]
    pub install: EngineInstall,
    /// Comment le démarrer, le sonder, l'arrêter.
    #[serde(default)]
    pub lifecycle: EngineLifecycle,
    /// Quels poids ce moteur sait charger. C'est ce qui rend un modèle
    /// sélectionnable comme modèle de conversation : sans cette liste, un
    /// répertoire safetensors reste invisible parce que le runtime intégré,
    /// lui, ne lit que du GGUF.
    #[serde(default)]
    pub model_formats: EngineModelFormats,
    /// Combien de temps accorder au premier chargement avant de déclarer
    /// l'échec. Un moteur qui convertit ses poids au premier lancement met
    /// des minutes, pas des secondes.
    #[serde(default = "budget_demarrage_par_defaut")]
    pub startup_timeout_secs: u64,
    /// Ce que le moteur exige de la machine, pour le dire avant l'échec
    /// plutôt qu'après.
    #[serde(default)]
    pub requires: EngineRequirements,
}

fn dialecte_moteur_par_defaut() -> String {
    "openai_compat".to_string()
}

fn budget_demarrage_par_defaut() -> u64 {
    300
}

/// Provenance du programme qui sert les jetons.
///
/// `kind` vaut `pip` (paquet Python dans un environnement géré), `binary`
/// (archive téléchargée), `npm`, ou `existing` (l'utilisateur l'a déjà
/// installé, on le cherche sur le chemin).
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[allow(clippy::doc_markdown)]
pub struct EngineInstall {
    #[serde(default)]
    pub kind: String,
    /// Nom du paquet (`pip`, `npm`) ou de l'exécutable (`existing`).
    #[serde(default)]
    pub package: Option<String>,
    /// Version épinglée. Une chaîne d'approvisionnement sans version épinglée
    /// installe autre chose à chaque fois (D12, doc 14).
    #[serde(default)]
    pub version: Option<String>,
    /// Extras pip (`["accel"]` → `paquet[accel]`).
    #[serde(default)]
    pub extras: Vec<String>,
    /// Exécutable à chercher pour savoir si c'est déjà installé.
    #[serde(default)]
    pub probe_bin: Option<String>,
}

/// Cycle de vie du processus moteur.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[allow(clippy::doc_markdown)]
pub struct EngineLifecycle {
    /// Liste d'arguments — jamais une ligne de shell. Les substitutions
    /// disponibles : `{{port}}`, `{{model}}`, `{{models_dir}}`,
    /// `{{plugin_root}}`, `{{plugin_bin_dir}}`, `{{data_dir}}`,
    /// `{{extension_data_dir}}`, `{{token}}`.
    #[serde(default)]
    pub start: Vec<String>,
    /// Variables d'environnement, mêmes substitutions.
    #[serde(default)]
    pub env: std::collections::HashMap<String, String>,
    /// Sonde de santé attendue avant de déclarer le moteur en marche.
    #[serde(default)]
    pub health: Option<CoreHealth>,
    /// Arguments à ajouter quand aucun modèle n'est choisi (certains moteurs
    /// refusent de démarrer sans poids).
    #[serde(default)]
    pub requires_model: bool,
}

/// Ce qu'un moteur sait charger.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[allow(clippy::doc_markdown)]
pub struct EngineModelFormats {
    /// Extensions de fichier servies telles quelles (`gguf`, `safetensors`).
    #[serde(default)]
    pub files: Vec<String>,
    /// Le moteur sait charger un **répertoire** de checkpoint (répertoire
    /// Transformers en shards safetensors, répertoire FTW…).
    #[serde(default)]
    pub directories: bool,
    /// Le moteur accepte un identifiant de dépôt Hugging Face
    /// (`Qwen/Qwen3.6-35B-A3B`) et se charge du téléchargement.
    #[serde(default, rename = "hf_repo_ids", alias = "hfRepoIds")]
    pub hf_repo_ids: bool,
    /// Fichiers dont la présence signe un répertoire servable
    /// (`config.json`, `model.safetensors.index.json`…).
    #[serde(default)]
    pub directory_markers: Vec<String>,
}

/// Exigences matérielles et système, affichées avant l'installation.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[allow(clippy::doc_markdown)]
pub struct EngineRequirements {
    /// Systèmes où le moteur tourne : `linux`, `windows`, `macos`.
    #[serde(default)]
    pub os: Vec<String>,
    /// Fabricant de GPU exigé (`nvidia`, `amd`, `apple`).
    #[serde(default)]
    pub gpu: Option<String>,
    /// Mémoire système minimale, en gibioctets.
    #[serde(default)]
    pub min_ram_gb: Option<u32>,
    /// Phrase montrée à l'utilisateur quand la machine ne convient pas.
    /// Écrite par l'auteur du moteur, affichée telle quelle.
    #[serde(default)]
    pub note: Option<String>,
}

/// Section `core` d'un manifeste de noyau.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[allow(clippy::doc_markdown)]
pub struct CoreManifest {
    /// Dialecte piloté : `responses` (OpenResponses d'OpenClaw), `runs`
    /// (Runs API d'Hermes), `chat_completions` (générique).
    #[serde(default)]
    pub driver: String,
    /// URL de base de l'API du noyau (loopback obligatoire).
    #[serde(default)]
    pub api_url: String,
    /// Port local attendu.
    #[serde(default)]
    pub port: u16,
    /// Modèle annoncé par défaut (ex. `hermes-agent`, `openclaw`).
    #[serde(default)]
    pub model: Option<String>,
    /// Comment démarrer, superviser et sonder le noyau.
    #[serde(default)]
    pub lifecycle: CoreLifecycle,
    /// Skills de l'écosystème du noyau (ClawHub, Hermes…).
    #[serde(default)]
    pub skills: CoreSkills,
    /// Partage des outils entre Locaryn et le noyau.
    #[serde(default)]
    pub tools: CoreTools,
    /// Routage des sessions Locaryn → sessions du noyau.
    #[serde(default)]
    pub session: CoreSession,
}

/// Cycle de vie : commande de lancement, environnement, sonde de santé.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[allow(clippy::doc_markdown)]
pub struct CoreLifecycle {
    /// Liste d'arguments, jamais un shell. `{{port}}` et `{{token}}` y sont
    /// remplacés à l'exécution.
    #[serde(default)]
    pub start: Vec<String>,
    /// Variables d'environnement injectées au lancement (`{{port}}`,
    /// `{{token}}` remplacés).
    #[serde(default)]
    pub env: std::collections::HashMap<String, String>,
    /// Sonde de santé : attendue avant de déclarer le noyau « en marche ».
    #[serde(default)]
    pub health: Option<CoreHealth>,
}

/// Sonde de santé HTTP.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[allow(clippy::doc_markdown)]
pub struct CoreHealth {
    #[serde(default = "methode_par_defaut")]
    pub method: String,
    #[serde(default)]
    pub url: String,
    #[serde(default = "essais_par_defaut")]
    pub retries: u32,
    #[serde(default = "intervalle_par_defaut")]
    pub interval_ms: u64,
}

fn methode_par_defaut() -> String {
    "GET".to_string()
}

fn essais_par_defaut() -> u32 {
    30
}

fn intervalle_par_defaut() -> u64 {
    1000
}

/// Partage des outils entre Locaryn et le noyau.
///
/// Décision D1 (doc 14 §9) : par défaut le pont ne déclare **aucun** outil
/// Locaryn au noyau — OpenClaw et Hermes ont déjà leurs propres outils
/// terminal/fichiers, et déclarer les deux donnerait au modèle deux chemins
/// pour la même action avec deux politiques. `client_tools: true` reste
/// possible en opt-in (ex. exposer un MCP serveur Locaryn au noyau).
#[derive(Debug, Clone, Serialize, Deserialize)]
#[allow(clippy::doc_markdown)]
pub struct CoreTools {
    /// Déclarer les outils Locaryn (read_file, write_file, search,
    /// run_command, outils MCP) au noyau comme outils **client**.
    /// `false` par défaut (D1).
    #[serde(default)]
    pub client_tools: bool,
    /// Qui arbitre les appels d'outils en attente : `locaryn` (le gating
    /// existant, modal d'approbation) ou `core` (le noyau décide, Locaryn
    /// n'affiche que la progression).
    #[serde(default = "approbation_par_defaut")]
    pub approval: String,
    /// Noms des événements de progression du noyau à traduire en cartes
    /// d'outil (ex. `hermes.tool.progress`).
    #[serde(default)]
    pub progress_events: Vec<String>,
}

fn approbation_par_defaut() -> String {
    "locaryn".to_string()
}

// `#[derive(Default)]` est piégé ici : quand la clé `tools` est absente du
// JSON, serde construit `CoreTools::default()` — et le derive mettrait
// `approval = ""` au lieu de `"locaryn"`. Le `Default` manuel garde les
// mêmes valeurs que les attributs serde, dans les deux chemins.
impl Default for CoreTools {
    fn default() -> Self {
        Self {
            client_tools: false,
            approval: "locaryn".to_string(),
            progress_events: Vec::new(),
        }
    }
}

/// Routage des sessions Locaryn vers les sessions du noyau.
///
/// Chaque session Locaryn reçoit une clé stable `locaryn-{uuid}` ; le champ
/// du protocole qui la porte dépend du dialecte :
///
/// - `user` : champ `user` (OpenResponses) ou `session_id` (Runs) ;
/// - `conversation` : nom de conversation stable (Runs API d'Hermes) ;
/// - `response` : chaînage par `previous_response_id` (état porté par le
///   pont, pas par le client).
#[derive(Debug, Clone, Serialize, Deserialize)]
#[allow(clippy::doc_markdown)]
pub struct CoreSession {
    /// `user` (défaut), `conversation` ou `response`.
    #[serde(default = "routage_par_defaut")]
    pub routing: String,
    /// Nombre maximal de sessions noyau simultanées par noyau.
    #[serde(default)]
    pub max_sessions: u32,
    /// Sessions éphémères par défaut (clé jetable, D9) — les conversations
    /// sans projet ne laissent pas de trace chez le noyau.
    #[serde(default)]
    pub stateless_by_default: bool,
}

fn routage_par_defaut() -> String {
    "user".to_string()
}

// Même piège que `CoreTools` : sans la clé `session` dans le JSON, serde
// appelle `CoreSession::default()` — le derive mettrait `routing = ""` et
// le pont basculerait silencieusement sur `conversation`. Le `Default`
// manuel garantit `user` dans tous les chemins.
impl Default for CoreSession {
    fn default() -> Self {
        Self {
            routing: "user".to_string(),
            max_sessions: 0,
            stateless_by_default: false,
        }
    }
}

/// Skills de l'écosystème du noyau.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[allow(clippy::doc_markdown)]
pub struct CoreSkills {
    /// Registre d'origine (`clawhub`, `hermes`, `folder`).
    #[serde(default)]
    pub registry: String,
    /// Chemin (relatif au dossier de l'extension) d'un index JSON de skills
    /// (`{ "skills": [{ "slug", "name", "description", "verified" }] }`).
    #[serde(default)]
    pub index: Option<String>,
    /// Commande d'installation d'un skill, `{{slug}}` à remplacer. Exécutée
    /// sans shell, avec la permission `shell` de l'extension.
    #[serde(default)]
    pub install: Option<String>,
    /// Dossier où le noyau lit ses skills (affiché dans l'interface).
    #[serde(default)]
    pub install_dir: Option<String>,
}

/// Entrées d'interface apportées par une extension.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct UiContributions {
    /// Points d'extension et composants dynamiques (Slots universels).
    #[serde(default)]
    pub slots: Vec<UiSlotContribution>,
    /// Entrées de navigation de premier niveau.
    #[serde(default, rename = "nav_items", alias = "navItems")]
    pub nav_items: Vec<UiEntry>,
    /// Onglets à l'intérieur du Studio de génération.
    #[serde(default, rename = "studio_tabs", alias = "studioTabs")]
    pub studio_tabs: Vec<UiEntry>,
    /// Boutons posés à côté du champ de saisie — un micro pour dicter, un
    /// modèle de demande à insérer. Ils suivent l'extension : sur
    /// l'ordinateur comme sur le téléphone.
    #[serde(default, rename = "composer_actions", alias = "composerActions")]
    pub composer_actions: Vec<ComposerAction>,
    /// Sections ajoutées à l'écran des réglages, avec leurs champs. C'est là
    /// qu'une extension fait choisir son modèle, sa langue, sa voix.
    #[serde(default, rename = "settings_sections", alias = "settingsSections")]
    pub settings_sections: Vec<SettingsSection>,
}

impl UiContributions {
    /// Vrai quand l'extension n'ajoute rien à l'interface.
    pub fn is_empty(&self) -> bool {
        self.slots.is_empty()
            && self.nav_items.is_empty()
            && self.studio_tabs.is_empty()
            && self.composer_actions.is_empty()
            && self.settings_sections.is_empty()
    }
}

/// Contribution d'un composant ou d'une action à un point d'extension (Slot) de l'interface.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct UiSlotContribution {
    pub id: String,
    /// Nom du slot cible. Ceux que l'interface monte réellement aujourd'hui —
    /// déclarer autre chose est accepté par le manifeste mais n'affiche rien :
    ///
    /// - `nav.drawer` — entrée du menu principal (bureau, mobile, web)
    /// - `topbar.actions` — bouton de la barre du haut (bureau, mobile)
    /// - `composer.toolbar` — bouton à côté du champ de saisie (bureau, mobile).
    ///   C'est là qu'atterrissent aussi les `composer_actions`.
    /// - `chat.header` — en-tête de la conversation (mobile)
    /// - `chat.workspaces` — sélecteur d'espace de travail (bureau)
    /// - `studio.tabs` — onglet du Studio de génération
    /// - `engines.runtimes` — moteur d'inférence proposé dans les réglages
    /// - `marketplace.catalogs` — catalogue de modèles apporté par le paquet.
    ///   L'entrée pointe le fichier, typiquement `dist/marketplace.json`.
    /// - `settings.account` — une sous-section de Réglages → Compte, rendue
    ///   par l'élément personnalisé de l'entrée (bureau)
    /// - `models.folder` — page pleine ouverte depuis le dossier d'un
    ///   fournisseur distant, dans « Mes modèles » comme dans le sélecteur de
    ///   modèle du chat. L'entrée pointe l'élément personnalisé qui l'affiche ;
    ///   sans elle, l'application montre son propre tableau de bord.
    pub slot: String,
    /// Priorité d'ordre d'affichage (ex: 10, 50, 100).
    #[serde(default = "ordre_par_defaut")]
    pub order: i32,
    /// Type de rendu : `button`, `action`, `custom-element`, `iframe`, `modal`.
    #[serde(default = "type_slot_par_defaut", rename = "type")]
    pub kind: String,
    #[serde(default)]
    pub label: String,
    #[serde(default)]
    pub icon: Option<String>,
    #[serde(default)]
    pub hint: Option<String>,
    /// Action : `insert`, `tool`, `event`, `view`, `script`.
    #[serde(default)]
    pub action: Option<String>,
    /// Valeur associée à l'action.
    #[serde(default)]
    pub value: Option<String>,
    /// Fichier d'entrée pour les scripts ou interfaces personnalisées (ex: `dist/ui.js`).
    #[serde(default)]
    pub entry: Option<String>,
    /// Nom de balise custom-element (ex: `mon-morph-bouton`).
    #[serde(default)]
    pub tag: Option<String>,
    /// Catégorie ou domaine (ex: `image`, `audio`, `video`).
    #[serde(default)]
    pub category: Option<String>,
    /// Surfaces visées : `desktop`, `mobile`, `web`. Vide = toutes.
    ///
    /// Deux contributions au même slot, chacune avec ses plateformes, donnent
    /// deux formes du même écran — un panneau large sur l'ordinateur, autre
    /// chose sur le téléphone.
    #[serde(default)]
    pub platforms: Vec<String>,
}

fn ordre_par_defaut() -> i32 {
    100
}

fn type_slot_par_defaut() -> String {
    "button".to_string()
}

/// Un bouton à côté du champ de saisie.
///
/// Deux comportements, pas plus. `insert` écrit un texte dans le champ : un
/// modèle de demande, une consigne récurrente. `tool` appelle un outil de
/// l'extension avec ce que contient le champ, et met la réponse à la place.
/// Tout le reste demanderait de faire tourner du code de l'extension dans
/// l'interface, ce qu'aucune extension ne devrait pouvoir faire.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct ComposerAction {
    pub id: String,
    pub label: String,
    #[serde(default)]
    pub icon: Option<String>,
    /// `insert` ou `tool`.
    #[serde(default = "action_par_defaut")]
    pub action: String,
    /// Le texte à insérer, ou le nom de l'outil à appeler.
    #[serde(default)]
    pub value: String,
    /// Ce que le bouton fait, dit à la personne au survol.
    #[serde(default)]
    pub hint: Option<String>,
}

fn action_par_defaut() -> String {
    "insert".to_string()
}

/// Une section de réglages, telle que l'extension la décrit.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct SettingsSection {
    pub id: String,
    /// `label` est la forme documentée ; `title` est acceptée aussi, parce que
    /// c'est le mot qu'écrivent la moitié des manifestes existants.
    #[serde(alias = "label")]
    pub title: String,
    #[serde(default)]
    pub description: Option<String>,
    #[serde(default)]
    pub fields: Vec<SettingsField>,
}

/// Un réglage. `model` fait choisir parmi les modèles installés — c'est le cas
/// le plus fréquent, et celui qu'une extension ne peut pas remplir seule.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct SettingsField {
    /// `id` dans la documentation ; `key` est acceptée de la même façon.
    #[serde(alias = "id")]
    pub key: String,
    pub label: String,
    /// `boolean`, `string`, `number`, `select`, `model`, `prompt` ou `action`
    /// (un bouton qui appelle l'outil `tool` de l'extension).
    ///
    /// Ces mots sont ceux de la documentation. Ils sont ramenés à quatre
    /// rendus au moment de l'affichage : un interrupteur, une liste, un choix
    /// de modèle, ou du texte — un champ numérique et une zone multiligne
    /// restent du texte, et prétendre le contraire ferait une promesse que
    /// l'écran ne tiendrait pas.
    #[serde(default = "champ_par_defaut", alias = "type")]
    pub kind: String,
    #[serde(default)]
    pub hint: Option<String>,
    /// Les valeurs offertes, pour `choice`.
    #[serde(default)]
    pub options: Vec<String>,
    #[serde(default)]
    pub default: Option<String>,
    /// Pour `action` : l'outil de l'extension que le bouton appelle.
    #[serde(default)]
    pub tool: Option<String>,
}

fn champ_par_defaut() -> String {
    "text".to_string()
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct UiEntry {
    pub id: String,
    pub label: String,
    #[serde(default)]
    pub icon: Option<String>,
}

/// Permissions can be `false` (explicit no), `true` (request with defaults),
/// or an object with reason/scope/requireApproval.
///
/// Ordonnée : une table de hachage rendait les permissions dans un ordre
/// différent à chaque lecture du manifeste. L'application relit la liste
/// toutes les vingt secondes, la croyait changée et rechargeait le catalogue
/// de modèles sous les yeux de la personne, filtres perdus (#229).
pub type PermissionsMap = std::collections::BTreeMap<String, PermissionValue>;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(untagged)]
pub enum PermissionValue {
    Bool(bool),
    Object(PermissionRequest),
    /// List of env var names (for `env`).
    EnvList(Vec<String>),
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PermissionRequest {
    pub reason: Option<String>,
    #[serde(default)]
    pub scope: Option<String>,
    #[serde(default, rename = "requireApproval")]
    pub require_approval: Option<bool>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct Components {
    #[serde(default)]
    pub skills: Vec<String>,
    #[serde(default)]
    pub commands: Vec<String>,
    #[serde(default)]
    pub agents: Vec<String>,
    #[serde(default)]
    pub hooks: Option<String>,
    #[serde(default)]
    pub mcp: Option<String>,
    #[serde(default)]
    pub rules: Vec<String>,
    #[serde(default)]
    pub lsp: Option<String>,
}

impl Components {
    /// True when the bundle contributes nothing Locaryn can load.
    pub fn is_empty(&self) -> bool {
        self.skills.is_empty()
            && self.commands.is_empty()
            && self.agents.is_empty()
            && self.rules.is_empty()
            && self.hooks.is_none()
            && self.mcp.is_none()
            && self.lsp.is_none()
    }
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct Dep {
    pub name: String,
    pub version: String,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct ConfigSchema {
    pub schema: serde_json::Value,
}

#[derive(Debug, thiserror::Error)]
pub enum ManifestError {
    #[error("io error: {0}")]
    Io(#[from] std::io::Error),
    #[error("parse error: {0}")]
    Parse(#[from] serde_json::Error),
    #[error("invalid manifest: {0}")]
    Invalid(String),
}

/// Load and validate a `morph.json` from `dir/morph.json`.
pub fn load(dir: &Path) -> Result<PluginManifest, ManifestError> {
    let path = dir.join("morph.json");
    let raw = std::fs::read_to_string(&path)?;
    let m: PluginManifest = serde_json::from_str(&raw)?;
    validate(&m)?;
    Ok(m)
}

/// Validate the manifest invariants.
pub fn validate(m: &PluginManifest) -> Result<(), ManifestError> {
    if m.name.is_empty() {
        return Err(ManifestError::Invalid("name is required".into()));
    }
    if m.version.is_empty() {
        return Err(ManifestError::Invalid("version is required".into()));
    }
    if m.api_version.is_empty() {
        return Err(ManifestError::Invalid("apiVersion is required".into()));
    }
    // apiVersion must be a known Locaryn extension API version.
    if !is_supported_api_version(&m.api_version) {
        return Err(ManifestError::Invalid(format!(
            "unsupported apiVersion {} (supported: 0.1)",
            m.api_version
        )));
    }
    // Names must be lowercase kebab-ish.
    if !m
        .name
        .chars()
        .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-' || c == '_')
    {
        return Err(ManifestError::Invalid(
            "name must be lowercase ascii, digits, '-' or '_'".into(),
        ));
    }
    if let Some(engine) = &m.engine {
        validate_engine(engine, &m.name)?;
    }
    Ok(())
}

/// L'hôte d'une URL est-il la machine locale ?
///
/// Un moteur comme un noyau ne se joint qu'en local : ce qui écoute ailleurs
/// n'est pas un runtime que Locaryn supervise, c'est un service distant, et
/// l'accepter ici enverrait les conversations à une adresse posée dans un
/// manifeste.
pub fn is_loopback_url(url: &str) -> bool {
    let host = url
        .trim()
        .trim_start_matches("http://")
        .trim_start_matches("https://")
        .split(['/', ':'])
        .next()
        .unwrap_or("");
    matches!(host, "127.0.0.1" | "localhost" | "::1" | "[::1]")
}

/// Valide la section `engine`. Refuser à l'installation vaut mieux que
/// découvrir à la première conversation qu'aucune commande n'était déclarée.
pub fn validate_engine(e: &EngineManifest, plugin_name: &str) -> Result<(), ManifestError> {
    let id = if e.id.is_empty() { plugin_name } else { &e.id };
    if id.is_empty() {
        return Err(ManifestError::Invalid(
            "engine.id est requis (ou le nom de l'extension)".into(),
        ));
    }
    if !id
        .chars()
        .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-' || c == '_')
    {
        return Err(ManifestError::Invalid(format!(
            "engine.id « {id} » : minuscules ascii, chiffres, '-' ou '_' seulement"
        )));
    }
    const DIALECTES: &[&str] = &["openai_compat"];
    if !DIALECTES.contains(&e.driver.as_str()) {
        return Err(ManifestError::Invalid(format!(
            "engine.driver « {} » inconnu (connus : {})",
            e.driver,
            DIALECTES.join(", ")
        )));
    }
    if e.api_url.is_empty() {
        return Err(ManifestError::Invalid(
            "engine.api_url est requis (URL loopback du serveur)".into(),
        ));
    }
    if !is_loopback_url(&e.api_url) {
        return Err(ManifestError::Invalid(format!(
            "engine.api_url « {} » n'est pas une adresse locale — un moteur ne              se joint qu'en loopback",
            e.api_url
        )));
    }
    if e.lifecycle.start.is_empty() {
        return Err(ManifestError::Invalid(
            "engine.lifecycle.start est requis : la liste d'arguments qui lance le serveur".into(),
        ));
    }
    if e.lifecycle.start.iter().any(|a| a.trim().is_empty()) {
        return Err(ManifestError::Invalid(
            "engine.lifecycle.start contient un argument vide".into(),
        ));
    }
    const INSTALLS: &[&str] = &["pip", "binary", "npm", "existing", ""];
    if !INSTALLS.contains(&e.install.kind.as_str()) {
        return Err(ManifestError::Invalid(format!(
            "engine.install.kind « {} » inconnu (connus : pip, binary, npm, existing)",
            e.install.kind
        )));
    }
    if matches!(e.install.kind.as_str(), "pip" | "npm") && e.install.package.is_none() {
        return Err(ManifestError::Invalid(format!(
            "engine.install.package est requis pour kind « {} »",
            e.install.kind
        )));
    }
    if e.model_formats.files.is_empty()
        && !e.model_formats.directories
        && !e.model_formats.hf_repo_ids
    {
        return Err(ManifestError::Invalid(
            "engine.model_formats ne déclare aucun format : aucun modèle ne pourrait              être choisi pour ce moteur"
                .into(),
        ));
    }
    Ok(())
}

/// Locaryn extension API versions this build supports.
pub fn supported_api_versions() -> &'static [&'static str] {
    &["0.1"]
}

pub fn is_supported_api_version(v: &str) -> bool {
    supported_api_versions().contains(&v)
}

/// Enumerate the permissions requested by the manifest, paired with the
/// `Permission` variant each request corresponds to (so the registry can
/// match a request to a granted permission end-to-end).
pub fn requested_permissions(m: &PluginManifest) -> Vec<(Permission, PermissionRequest)> {
    let mut out = Vec::new();
    for (name, val) in &m.permissions {
        let perm = match name.as_str() {
            "shell" => Some(Permission::Shell),
            "files.read" => Some(Permission::FilesRead),
            "files.write" => Some(Permission::FilesWrite),
            "network" => Some(Permission::Network),
            "extensions" => Some(Permission::Extensions),
            "mcp" => Some(Permission::Mcp),
            "preview" => Some(Permission::Preview),
            "lsp" => Some(Permission::Lsp),
            "env" => Some(Permission::Env),
            _ => None,
        };
        let Some(p) = perm else { continue };
        let req = match val {
            PermissionValue::Bool(false) => continue,
            PermissionValue::Bool(true) => PermissionRequest {
                reason: None,
                scope: None,
                require_approval: None,
            },
            PermissionValue::Object(r) => r.clone(),
            PermissionValue::EnvList(_) => PermissionRequest {
                reason: Some("env access".into()),
                scope: None,
                require_approval: Some(true),
            },
        };
        out.push((p, req));
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Deux lectures du même manifeste rendent les permissions dans le même
    /// ordre : l'interface compare les listes pour savoir si rien n'a changé.
    #[test]
    fn les_permissions_gardent_leur_ordre_d_une_lecture_a_l_autre() {
        let brut = r#"{"apiVersion":"0.1","name":"essai","version":"1.0.0","permissions":{
            "shell":true,"network":true,"mcp":true,"files.read":true,"files.write":true,
            "preview":true,"lsp":true,"extensions":true}}"#;
        let lire = || {
            let m: PluginManifest = serde_json::from_str(brut).unwrap();
            requested_permissions(&m)
                .into_iter()
                .map(|(p, _)| p)
                .collect::<Vec<_>>()
        };
        let premiere = lire();
        assert_eq!(premiere.len(), 8);
        for _ in 0..20 {
            assert_eq!(lire(), premiere);
        }
    }

    #[test]
    fn valid_manifest_parses() {
        let json = r#"{
            "schema":"x","apiVersion":"0.1","name":"my-plugin","version":"1.0.0",
            "permissions": { "shell": { "reason": "run tests" } }
        }"#;
        let m: PluginManifest = serde_json::from_str(json).unwrap();
        assert!(validate(&m).is_ok());
    }

    #[test]
    fn un_morph_renomme_declare_ses_anciens_noms() {
        let json = r#"{"apiVersion":"0.1","name":"morph-remote","version":"3.2.0",
            "replaces":["morph-travel-tunnel"]}"#;
        let m: PluginManifest = serde_json::from_str(json).unwrap();
        assert_eq!(m.replaces, vec!["morph-travel-tunnel".to_string()]);
        let sans: PluginManifest =
            serde_json::from_str(r#"{"apiVersion":"0.1","name":"ok","version":"1"}"#).unwrap();
        assert!(sans.replaces.is_empty());
    }

    #[test]
    fn rejects_bad_name() {
        let json = r#"{"schema":"x","apiVersion":"0.1","name":"Bad Name","version":"1"}"#;
        let m: PluginManifest = serde_json::from_str(json).unwrap();
        assert!(validate(&m).is_err());
    }

    #[test]
    fn rejects_unsupported_api() {
        let json = r#"{"schema":"x","apiVersion":"9.9","name":"ok","version":"1"}"#;
        let m: PluginManifest = serde_json::from_str(json).unwrap();
        assert!(validate(&m).is_err());
    }

    /// La documentation écrit `label`, `id` et `type` ; le code parle de
    /// `title`, `key` et `kind`. Un manifeste écrit d'après la documentation
    /// doit se lire — sinon la documentation ment.
    #[test]
    fn la_forme_documentee_se_lit() {
        let json = r#"{
            "schema": "x", "apiVersion": "0.1", "name": "dictee", "version": "1",
            "ui_contributions": {
                "composer_actions": [
                    { "id": "dictate", "label": "Dicter", "icon": "mic",
                      "action": "tool", "value": "transcribe_audio" }
                ],
                "settings_sections": [{
                    "id": "dictee", "label": "Dictée",
                    "fields": [
                        { "id": "model", "type": "model", "label": "Modèle d'écoute" },
                        { "id": "auto_send", "type": "boolean", "label": "Envoyer après" }
                    ]
                }]
            }
        }"#;
        let m: PluginManifest = serde_json::from_str(json).unwrap();
        assert!(validate(&m).is_ok());

        let bouton = &m.ui.composer_actions[0];
        assert_eq!(bouton.id, "dictate");
        assert_eq!(bouton.action, "tool");
        assert_eq!(bouton.value, "transcribe_audio");

        let section = &m.ui.settings_sections[0];
        assert_eq!(section.title, "Dictée", "`label` vaut `title`");
        assert_eq!(section.fields[0].key, "model", "`id` vaut `key`");
        assert_eq!(section.fields[0].kind, "model", "`type` vaut `kind`");
        assert_eq!(section.fields[1].kind, "boolean");
    }

    /// Un bouton sans `action` ne doit pas appeler un outil par surprise.
    #[test]
    fn un_bouton_sans_action_se_contente_d_inserer() {
        let json = r#"{
            "schema": "x", "apiVersion": "0.1", "name": "modeles", "version": "1",
            "ui_contributions": {
                "composer_actions": [{ "id": "revue", "label": "Revue", "value": "Relis ce code" }]
            }
        }"#;
        let m: PluginManifest = serde_json::from_str(json).unwrap();
        assert_eq!(m.ui.composer_actions[0].action, "insert");
    }

    /// La section `cloud_provider` : ce qu'il faut pour qu'un catalogue
    /// distant existe, et rien de plus.
    #[test]
    fn une_section_cloud_provider_se_lit() {
        let json = r#"{
            "schema": "x", "apiVersion": "0.1", "name": "morph-passerelle", "version": "1",
            "cloud_provider": {
                "id": "passerelle",
                "label": "Passerelle d'exemple",
                "api_url": "http://localhost:8899",
                "keys_url": "http://localhost:8899",
                "key_hint": "Clé émise par la passerelle",
                "headers": { "X-Title": "Locaryn" },
                "refresh_hours": 6
            }
        }"#;
        let m: PluginManifest = serde_json::from_str(json).unwrap();
        assert!(validate(&m).is_ok());
        let p = m.cloud_provider.expect("la section doit être lue");
        assert_eq!(p.effective_id("morph-passerelle"), "passerelle");
        assert_eq!(p.label, "Passerelle d'exemple");
        assert_eq!(p.refresh_hours, 6);
        assert_eq!(
            p.headers.get("X-Title").map(String::as_str),
            Some("Locaryn")
        );
    }

    /// Les manifestes des morphs présents dans `plugins/` se lisent, et ceux
    /// qui apportent un fournisseur respectent ce que l'application attend :
    /// une base sans `/v1`, une passerelle locale qui écoute la boucle locale,
    /// démarre, s'installe dans son dossier avec une version épinglée.
    ///
    /// Générique : aucun morph n'est nommé ici. Ce que chacun a de propre se
    /// vérifie dans son propre dépôt.
    #[test]
    fn les_manifestes_des_morphs_presents_se_lisent() {
        let racine = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../../plugins");
        let Ok(dossiers) = std::fs::read_dir(&racine) else {
            // Les morphs sont publiés à part : leur absence n'est pas un échec.
            return;
        };
        for dossier in dossiers.flatten() {
            let chemin = dossier.path().join("morph.json");
            let Ok(texte) = std::fs::read_to_string(&chemin) else {
                continue;
            };
            let m: PluginManifest = serde_json::from_str(&texte)
                .unwrap_or_else(|e| panic!("{} illisible : {e}", chemin.display()));
            assert!(validate(&m).is_ok(), "{} invalide", chemin.display());
            let Some(p) = m.cloud_provider.clone() else {
                continue;
            };
            assert!(
                !p.api_url.trim_end_matches('/').ends_with("/v1"),
                "{} : la base ne porte pas /v1, la boucle de conversation l'ajoute",
                m.name
            );
            let Some(local) = p.local else {
                continue;
            };
            assert!(
                p.api_url.contains("://127.0.0.1") || p.api_url.contains("://localhost"),
                "{} : une passerelle locale n'écoute que la boucle locale",
                m.name
            );
            assert!(!local.start.is_empty(), "{} : de quoi la démarrer", m.name);
            if let Some(install) = local.install.filter(|i| i.is_runnable()) {
                assert!(
                    install.version.as_deref().is_some_and(|v| !v.is_empty()),
                    "{} : une version épinglée",
                    m.name
                );
                let cmd = install
                    .command_line(std::path::Path::new("D:/g/passerelle"))
                    .unwrap();
                assert!(
                    !cmd.iter().any(|a| a == "-g"),
                    "{} : jamais d'installation globale",
                    m.name
                );
                // Démarrer un programme au nom de l'utilisateur se demande.
                assert!(
                    requested_permissions(&m)
                        .iter()
                        .any(|(perm, _)| *perm == Permission::Shell),
                    "{} : la permission shell doit être demandée",
                    m.name
                );
            }
        }
    }

    /// Une passerelle qui tourne sur la machine déclare comment la démarrer
    /// et où est son tableau de bord. Sans ce bloc, le fournisseur est
    /// purement distant — et il ne doit alors rien y avoir à lancer.
    #[test]
    fn une_passerelle_locale_se_lit() {
        let json = r#"{
            "schema": "x", "apiVersion": "0.1", "name": "morph-passerelle", "version": "1",
            "cloud_provider": {
                "id": "passerelle",
                "label": "Passerelle d'exemple",
                "api_url": "http://localhost:8899",
                "local": {
                    "start": ["passerelle"],
                    "health_url": "http://localhost:8899/v1/models",
                    "dashboard_url": "http://localhost:8899",
                    "install_hint": "npm install -g ma-passerelle"
                }
            }
        }"#;
        let m: PluginManifest = serde_json::from_str(json).unwrap();
        let p = m.cloud_provider.expect("section lue");
        let local = p.local.clone().expect("le bloc local doit être lu");
        assert_eq!(local.start, vec!["passerelle".to_string()]);
        assert_eq!(
            local.dashboard_url.as_deref(),
            Some("http://localhost:8899")
        );
        assert!(local.install_hint.is_some());
        // La base ne porte pas « /v1 » : c'est la boucle de conversation qui
        // l'ajoute pour atteindre /v1/chat/completions.
        assert!(!p.api_url.ends_with("/v1"));
        assert_eq!(p.effective_models_url(), "http://localhost:8899/v1/models");
    }

    /// Un service purement distant n'a rien à démarrer : le bloc local doit
    /// rester absent plutôt que d'exister vide.
    #[test]
    fn un_service_distant_na_rien_a_demarrer() {
        let json = r#"{
            "schema": "x", "apiVersion": "0.1", "name": "morph-x", "version": "1",
            "cloud_provider": { "api_url": "https://exemple.test/api" }
        }"#;
        let m: PluginManifest = serde_json::from_str(json).unwrap();
        assert!(m.cloud_provider.expect("section lue").local.is_none());
    }

    /// L'URL des modèles se déduit de la base : un manifeste qui ne la
    /// déclare pas ne doit pas être un manifeste incomplet. Et la base ne
    /// porte pas `/v1` — c'est la boucle de conversation qui l'ajoute.
    #[test]
    fn lurl_des_modeles_se_deduit_de_la_base() {
        let json = r#"{
            "schema": "x", "apiVersion": "0.1", "name": "morph-truc", "version": "1",
            "cloud_provider": { "api_url": "https://exemple.test/api/" }
        }"#;
        let m: PluginManifest = serde_json::from_str(json).unwrap();
        let p = m.cloud_provider.expect("section lue");
        assert_eq!(
            p.effective_models_url(),
            "https://exemple.test/api/v1/models"
        );
        assert_eq!(
            p.effective_id("morph-truc"),
            "morph-truc",
            "sans id déclaré, le nom de l'extension fait foi"
        );
        assert_eq!(p.refresh_hours, 12, "une fraîcheur par défaut, pas zéro");
    }

    /// La section `core` d'un noyau : tools et session ont des défauts
    /// sûrs — pas d'outils client déclarés (D1), approbation Locaryn,
    /// routage `user`.
    #[test]
    fn une_section_core_avec_tools_et_session_se_lit() {
        let json = r#"{
            "schema": "x", "apiVersion": "0.1", "name": "noyau", "version": "1",
            "core": {
                "driver": "runs",
                "api_url": "http://127.0.0.1:8642",
                "port": 8642,
                "tools": { "client_tools": false, "approval": "core" },
                "session": { "routing": "conversation", "max_sessions": 20 }
            }
        }"#;
        let m: PluginManifest = serde_json::from_str(json).unwrap();
        let c = m.core.expect("la section core doit être lue");
        assert_eq!(c.driver, "runs");
        assert!(!c.tools.client_tools);
        assert_eq!(c.tools.approval, "core");
        assert_eq!(c.session.routing, "conversation");
        assert_eq!(c.session.max_sessions, 20);
    }

    #[test]
    fn les_defauts_d_une_section_core_sont_surs() {
        let json = r#"{
            "schema": "x", "apiVersion": "0.1", "name": "noyau", "version": "1",
            "core": { "driver": "responses", "api_url": "http://127.0.0.1:1", "port": 1 }
        }"#;
        let m: PluginManifest = serde_json::from_str(json).unwrap();
        let c = m.core.unwrap();
        assert!(
            !c.tools.client_tools,
            "D1 : pas d'outils Locaryn par défaut"
        );
        assert_eq!(c.tools.approval, "locaryn");
        assert_eq!(c.session.routing, "user");
        assert_eq!(c.session.max_sessions, 0);
    }
}
