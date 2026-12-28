<div align="center">

# 🌟 LOCARYN

**The Universal Open-Core AI Development, Agentic Platform & Model Studio**

*Fast, Private, Native, and Deeply Extensible — Powered by a Single Shared Rust Core.*

[![GitHub Release](https://img.shields.io/github/v/release/Locaryn/locaryn?color=10b981&label=release&logo=github)](https://github.com/Locaryn/Locaryn/releases)
[![License](https://img.shields.io/badge/license-Apache--2.0-blue.svg)](LICENSE)
[![Rust](https://img.shields.io/badge/rust-1.94%2B-orange.svg?logo=rust)](https://www.rust-lang.org)
[![Tauri v2](https://img.shields.io/badge/tauri-v2-24c8db.svg?logo=tauri)](https://tauri.app)
[![Platform](https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux%20%7C%20Android%20%7C%20Web-purple.svg)](https://github.com/Locaryn/locaryn/releases)
[![Stars](https://img.shields.io/github/stars/Locaryn/locaryn?style=flat&color=yellow)](https://github.com/Locaryn/locaryn)

https://github.com/user-attachments/assets/c02c28f7-7c5a-418f-b36f-e29d7850744b

[✨ Points Forts](#-pourquoi-locaryn--points-forts-et-avantages-clés) •
[🏛 Architecture](#-architecture-unifiée) •
[🧩 Extensions & Noyau](#-écosystème-dextensions--plugins-qui-modifient-le-noyau) •
[🧠 Modèles & Oblitération](#-studio-de-modèles-entraînement--oblitération-repe) •
[🚀 Démarrage Rapide](#-démarrage-rapide) •
[📥 Téléchargements](#-téléchargements--releases)

</div>

---

## 📖 Présentation

**Locaryn** est une plateforme complète d'intelligence artificielle locale et distribuée, conçue pour unifier le développement assisté par IA, la gestion et modification de modèles (GGUF, Ollama, API distantes), l'orchestration multi-agents et la collaboration multi-appareils.

Bâtie autour d'un **noyau partagé 100% Rust**, Locaryn combine une application de bureau native ultra-rapide (Tauri v2 + React), une CLI ergonomique, un serveur sécurisé (daemon headless) et une application mobile compagne (Android/iOS).

---

## ⚡ Pourquoi Locaryn ? — Points Forts et Avantages Clés

Contrairement aux solutions cloisonnées ou dépendantes du cloud propriétaire, Locaryn apporte une flexibilité inédite :

### 1. 🔄 Rôle Dual Client ⇄ Serveur Universel
- **Chaque client peut être serveur, et chaque serveur peut être client** : Utilisez votre PC fixe équipé d'un GPU comme serveur local ou distant, et pilotez-le en toute transparence depuis votre PC portable, votre tablette ou votre smartphone.
- **Appairage Instantané et Sécurisé** : Rejoignez une machine en scannant un QR code ou via le **Mode Découverte** sur le réseau local Wi-Fi, avec chiffrement de bout en bout (mTLS avec certificats auto-générés ou tunnels distants chiffrés).
- **Mode Éphémère & Vie Privée** : Vos échanges et sessions peuvent être basculés en mode éphémère d'un clic pour garantir une confidentialité totale sans enregistrement résiduel.

### 2. 🧩 Extensibilité Totale du Noyau (Core Extensibility)
- Les plugins dans Locaryn ne sont pas de simples gadgets : ils ont la capacité de **modifier le comportement même du noyau (core runtime)**, d'enregistrer des serveurs MCP natifs, d'intercepter les événements du système (hooks) et d'injecter des **vues et menus complets dans l'interface graphique** (ex: *Figures Académiques*, *Studio de Création*, *Fine-tuning & Oblitération*).
- **Compatibilité Universelle Cross-Écosystème** : Locaryn exécute et adapte nativement les extensions et skills provenant de **Locaryn**, **Claude Code**, **Gemini CLI**, **OpenCode** et du **Model Context Protocol (MCP)**. Un simple lien GitHub (`github:owner/repo`) installe n'importe quel plugin ou skill en un clic.

### 3. 🧠 Du Débutant au Chercheur / Power-User
- **Pour tous les utilisateurs** : Une interface moderne, épurée et réactive avec auto-détection des modèles locaux (GGUF, Ollama, vLLM, LM Studio) et des clés API (Claude, OpenAI, Gemini, DeepSeek, Mistral, OpenRouter).
- **Pour les créateurs et chercheurs** :
  - **Fine-Tuning & LoRA** : Entraînement et adaptation de modèles locaux.
  - **Oblitération RepE (Representation Engineering)** : Analyse et ablation directionnelle des couches de refus pour tester et dé-aligner les modèles de recherche en toute souveraineté (avec avertissement explicite de responsabilité).
  - **Figures & Visualisation** : Génération de diagrammes académiques et figures scientifiques de haute qualité.
  - **Espaces de travail distants (SSH)** : Connexion à des clusters et serveurs distants directement depuis vos conversations.

### 4. 🚀 Performance & Sobriété
- **100% Rust** : Zéro surcharge Electron, empreinte mémoire minimale, démarrage instantané et zéro télémétrie non sollicitée.

---

## 📊 Matrice Comparative

| Fonctionnalité | Locaryn | LM Studio / Ollama | Claude Desktop | Cursor / OpenCode |
| :--- | :---: | :---: | :---: | :---: |
| **Noyau Natif Rust ultra-léger** | ✅ Oui | ❌ Non / Partiel | ❌ Non (Electron) | ❌ Non |
| **Client ⇄ Serveur Interchangeable** | ✅ Oui (Desktop/Mobile/CLI) | ⚠️ Serveur local seul | ❌ Non | ❌ Non |
| **Appairage Mobile (QR / Découverte Wi-Fi)** | ✅ Oui | ❌ Non | ❌ Non | ❌ Non |
| **Plugins modifiant l'UI & le Noyau** | ✅ Oui (Deep Extensibility) | ❌ Non | ⚠️ MCP seul | ⚠️ Extensions limitées |
| **Compatibilité Claude / Gemini / MCP / OpenCode** | ✅ 100% universel | ❌ Non | ⚠️ MCP seul | ⚠️ Partiel |
| **Fine-Tuning & Oblitération RepE intégrée** | ✅ Oui (via plugin) | ❌ Non | ❌ Non | ❌ Non |
| **Génération Multimédia (Image, TTS, 3D, Figures)** | ✅ Oui (Plugins dédiés) | ❌ Non | ❌ Non | ❌ Non |
| **Mode Éphémère instantané** | ✅ Oui | ❌ Non | ❌ Non | ❌ Non |

---

## 📈 Banc d'essai du harness

Le harness, c'est la boucle qui fait travailler le modèle : ce qu'on lui envoie, les outils qu'il peut appeler, et la façon dont il enchaîne les étapes. On le mesure avec un banc reproductible, dans [`scripts/banc-harness/`](scripts/banc-harness/) :

- 4 petites tâches Python : corriger un bug, écrire une fonction, renommer dans tout un paquet, créer un module à partir de rien ;
- 3 essais par tâche, avec le même modèle (`nemotron-3.5-lightning-30b-a3b` sur NVIDIA NIM) ;
- les tests d'origine sont remis en place après chaque essai : un agent qui réécrit les tests ne compte pas comme une réussite.

### Locaryn face à OpenCode (11/12/2026)

| | Locaryn | OpenCode |
| :--- | :---: | :---: |
| Réussite | 11/12 | 11/12 |
| Durée médiane par tâche | **20,0 s** | 22,4 s |
| Requêtes par tâche | 11,2 | **7,8** |
| Jetons en entrée par tâche | **25 816** | 67 101 |
| Jetons en sortie par tâche | **2 756** | 3 736 |

Locaryn envoyait déjà 2,6 fois moins de contexte, mais faisait plus d'allers-retours. Son seul échec est une erreur 502 de l'API au bout de 1,6 s, pas une erreur du modèle.

### Les deux modes de Locaryn (16/12/2026)

Depuis, Locaryn a deux modes :

- **Par défaut**, chaque message part avec un instantané du projet : la liste des fichiers, puis le contenu des petits fichiers. Sa taille est bornée à un huitième de la fenêtre du modèle, et à 8 000 jetons au plus. L'instantané n'est envoyé que si le projet permet de lire sans demander (Confiance, Autonome ou Sans limite) : en « Prudent », chaque lecture attend l'accord de la personne, et l'instantané passerait par-dessus. Le modèle est aussi invité à grouper dans une même réponse les appels qui ne dépendent pas les uns des autres.
- **Le mode économe** (réglage « Alléger les outils ») n'envoie pas l'instantané : le modèle découvre le projet lui-même avec `search` et `read_file`.

| | Par défaut | Mode économe |
| :--- | :---: | :---: |
| Réussite | 12/12 | 12/12 |
| Allers-retours de l'agent par tâche | **5,8** | 9,8 |
| Jetons en entrée par tâche | **25 804** | 42 610 |
| Jetons en sortie par tâche | 4 416 | **2 348** |
| Durée médiane par tâche | 21,5 s | 21,0 s |

Le mode par défaut fait 41 % d'allers-retours en moins, et consomme aussi 39 % de jetons en moins : chaque requête évitée est une relecture de l'historique en moins. Sur ces petits projets, l'instantané pèse quelques centaines de jetons. Le mode économe ne devient intéressant que sur un gros projet, où l'instantané atteint son plafond et repartirait à chaque requête.

Ce que ces chiffres ne disent pas : l'échantillon est petit (12 essais par série), et la durée dépend surtout de la latence de l'API. Les deux tableaux ne viennent pas de la même version de Locaryn, ils ne se comparent donc pas ligne à ligne. Le détail de chaque essai est dans [`scripts/banc-harness/RESULTATS.md`](scripts/banc-harness/RESULTATS.md).

---

## 🏛 Architecture Unifiée

```
┌─────────────────────────────────────────────────────────────────────────┐
│                           INTERFACES LOCARYN                            │
│   Desktop (Tauri v2 / React) │ Mobile App (Android/iOS) │ CLI │ Web UI  │
└────────────────────────────────────┬────────────────────────────────────┘
                                     │ (mTLS / HTTP / SSE / WebSocket)
┌────────────────────────────────────▼────────────────────────────────────┐
│                        NOYAU PARTAGÉ (RUST CORE)                        │
│ ┌──────────────────────┐ ┌─────────────────────┐ ┌───────────────────┐  │
│ │ locaryn-agent-runtime│ │ locaryn-extensions  │ │  locaryn-mcp      │  │
│ └──────────────────────┘ └─────────────────────┘ └───────────────────┘  │
│ ┌──────────────────────┐ ┌─────────────────────┐ ┌───────────────────┐  │
│ │ locaryn-skill-runtime│ │ locaryn-hook-runtime│ │ locaryn-travel    │  │
│ └──────────────────────┘ └─────────────────────┘ └───────────────────┘  │
└────────────────────────────────────┬────────────────────────────────────┘
                                     │
┌────────────────────────────────────▼────────────────────────────────────┐
│                      MOTEURS & FOURNISSEURS IA                          │
│   GGUF / Llama.cpp │ Ollama │ LM Studio │ Claude │ OpenAI │ Gemini │ SSH │
└─────────────────────────────────────────────────────────────────────────┘
```

---

## 🧩 Écosystème d'Extensions (Morphs)

L'application ne connaît aucune extension à l'avance : tout ce qu'un morph
apporte — studio, catégories et modèles du Marketplace, outils, réglages —
n'existe que s'il est installé et activé, et disparaît avec lui.

Les morphs officiels sont les dépôts
[`morph-*` de l'organisation](https://github.com/orgs/Locaryn/repositories?q=morph-) ;
le catalogue de l'application les relève tout seul, avec leurs versions.

### 🛠 Écrire la vôtre

Une extension est un **produit distinct** : votre dépôt, votre rythme, votre nom.
Rien ne se soumet nulle part — vous publiez, l'utilisateur colle l'adresse.

Le guide complet est dans **[`docs/writing-an-extension.md`](docs/writing-an-extension.md)** :
manifeste minimal, composants (skills, commandes, agents, règles, hooks, MCP,
LSP), contributions d'interface avec une forme par plateforme, panneau qui hérite
du thème de l'application, serveur MCP compilé et publié par plateforme,
catalogue de modèles qui se rafraîchit tout seul, permissions, publication et
mise à jour.

L'exemple minimal vit dans [`examples/plugins/my-plugin`](examples/plugins/my-plugin) ;
pour un exemple complet, avec binaire, panneau et catalogue, lisez n'importe
quel [morph officiel](https://github.com/orgs/Locaryn/repositories?q=morph-).

---

## 🧠 Studio de Modèles : Entraînement & Oblitération RepE

Le plugin **`plugin-model-training`** intègre une suite d'outils avancés pour les ingénieurs et chercheurs :

```
┌─────────────────────────────────────────────────────────────────────────┐
│                     ENTRAÎNEMENT & OBLITÉRATION                         │
├────────────────────────────────────┬────────────────────────────────────┤
│ 🚀 Fine-Tuning LoRA / QLoRA        │ 🔓 Oblitération de Refus (RepE)    │
│ • Datasets JSONL / Parquet         │ • Méthode RepE (Ablation vecteur)  │
│ • Taux d'apprentissage & Epochs    │ • Ciblage des couches de tenseurs  │
│ • Merge & Export GGUF immédiat     │ • Dé-alignement de recherche       │
└────────────────────────────────────┴────────────────────────────────────┘
```

> [!IMPORTANT]
> **Avertissement de responsabilité** : L'oblitération de refus est destinée aux chercheurs et praticiens en IA pour étudier l'alignement des modèles. Une modale de consentement explicite rappelle que l'utilisateur est seul responsable de l'usage des poids modifiés.

---

## 🚀 Démarrage Rapide

### Prérequis
- **Rust** 1.94+
- **Node.js** 22+ & **pnpm** 9+

### Installation & Lancement en Développement

```bash
# 1. Cloner le dépôt
git clone https://github.com/Locaryn/Locaryn.git
cd Locaryn

# 2. Installer les dépendances
pnpm install

# 3. Lancer le service local (Daemon)
cargo run -p locaryn-daemon

# 4. Dans un second terminal : lancer l'application Desktop
pnpm tauri:dev
```

### Lanceur 1-Clic sous Windows
Un script complet prêt à l'emploi est disponible dans [`scripts/dev.bat`](scripts/dev.bat) :
```cmd
scripts\dev.bat
```

---

## 📥 Téléchargements & Releases

Retrouvez tous les paquets précompilés sur la page **[GitHub Releases](https://github.com/Locaryn/Locaryn/releases)** :

| Plateforme | Format | Description |
| :--- | :--- | :--- |
| **Windows x64** | `Locaryn_<version>_x64-setup.exe` | Installeur NSIS (Recommandé avec auto-update) |
| **Linux x64** | `Locaryn_<version>_amd64.deb` / `.AppImage` | Paquets Debian, Ubuntu et exécutable autonome |
| **macOS** | `Locaryn_<version>_universal.dmg` | Binaire universel (Apple Silicon et Intel) |
| **Android** | `locaryn-<version>-android.apk` | Application mobile compagne (APK non signé sauf keystore fourni) |
| **Serveur** | `locaryn-server-<plateforme>` (`.msi`, `.deb`, `.pkg`, `.tar.gz`) | Démon, CLI `locaryn` et `locaryn-server` pour machines sans interface |

`<version>` est le numéro de la dernière release ; la liste complète figure sur la page des releases.

---

## 🤝 Contribution & Communauté

Les contributions sont les bienvenues ! Pour proposer une fonctionnalité, un plugin ou un correctif :
1. Forkez le dépôt.
2. Créez votre branche (`git checkout -b feature/ma-fonctionnalite`).
3. Vérifiez la qualité avec `pnpm format && cargo test --workspace`.
4. Ouvrez une **Pull Request**.

---

<div align="center">

Licence **Apache-2.0** • Conçu et développé avec passion par la communauté Locaryn.

</div>
