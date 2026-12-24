// Traductions anglaises de l'interface, générées depuis les textes français
// du code (extraction par l'arbre TypeScript) puis traduites à la main.
// Les clés sont le texte français normalisé (espaces resserrés, entités HTML
// décodées). Les noms de modèles, de marques et les termes techniques n'y
// figurent pas : ils ne se traduisent jamais.
//
// `EN_PATTERNS` couvre les textes construits avec des variables
// (`Téléchargement de ${nom}`) : chaque « {} » est une valeur gardée telle quelle,
// et « {n} » un nombre seulement, pour un gabarit trop court pour être sûr.

export const EN_EXACT: Record<string, string> = {
  Ouvre: "Opens",
  Ouvert: "Opened",
  Relit: "Rereads",
  Relu: "Reread",
  Clique: "Clicks",
  Cliqué: "Clicked",
  Remplit: "Fills in",
  Rempli: "Filled in",
  Défile: "Scrolls",
  Défilé: "Scrolled",
  Revient: "Goes back",
  Revenu: "Went back",
  "dans la page": "in the page",
  "1 autre ensuite": "1 more after this",
  "{} autres ensuite": "{} more after this",
  "Sous-agent « {} »": "Sub-agent “{}”",
  "Sous-agent « {} » arrêté, le modèle en est informé":
    "Sub-agent “{}” stopped; the model has been told",
  "Lit un fichier du projet.": "Reads a project file.",
  "Remplace le contenu d'un fichier.": "Replaces the contents of a file.",
  "Modifie une partie d'un fichier.": "Changes part of a file.",
  "Cherche du texte dans le projet, sans rien modifier.":
    "Searches the project for text, without changing anything.",
  "Exécute une commande dans le dossier du projet.": "Runs a command in the project folder.",
  "Répond à une commande qui attend une réponse.": "Answers a command that is waiting for input.",
  "Modifie la description d'un serveur SSH enregistré.":
    "Edits the description of a saved SSH server.",
  "Exécute une commande sur un serveur SSH distant.": "Runs a command on a remote SSH server.",
  "Aucun modèle n'est choisi. Ouvrez Modèles pour en télécharger ou en choisir un, puis renvoyez votre message.":
    "No model is selected. Open Models to download or pick one, then send your message again.",
  refusé: "denied",
  Outil: "Tool",
  "Renommer avec l'IA": "Rename with AI",
  "Attend votre accord": "Waiting for your approval",
  "Au travail": "Working",
  "En échec": "Failed",
  "En parallèle": "In parallel",
  "Suivre leur travail": "Follow their work",
  "Voir tous les agents de l'étape": "Show every agent in this step",
  "Ne montrer que ceux qui travaillent": "Show only the ones working",
  "Revenir à l'équipe": "Back to the team",
  "Agent précédent": "Previous agent",
  "Agent suivant": "Next agent",
  "Arrêter ce sous-agent": "Stop this sub-agent",
  "Tâches de fond": "Background tasks",
  "Équipes précédentes": "Previous teams",
  "Dans d'autres conversations": "In other conversations",
  "Effacer ce qui est terminé": "Clear what is done",
  "Rechercher une conversation": "Search conversations",
  "Fermer la recherche": "Close search",
  "Replier la colonne": "Collapse sidebar",
  "Afficher la colonne": "Show sidebar",
  "Ajouter un projet": "Add a project",
  "Aucun titre ne correspond.": "No title matches.",
  "Renommer, ranger, archiver": "Rename, move, archive",
  "Plus d'actions": "More actions",
  "Masquer le terminal": "Hide the terminal",
  "Terminal et journaux": "Terminal and logs",
  Journaux: "Logs",
  "Paramètres de génération": "Generation settings",
  "Quitter la conversation éphémère": "Leave the temporary conversation",
  "Voir les modifications": "View changes",
  Démo: "Demo",
  Activité: "Activity",
  "Annuler le téléchargement": "Cancel the download",
  Connecteurs: "Connectors",
  "Traitement par lots": "Batch processing",
  "Autoriser et démarrer": "Allow and start",
  "Réparer l'installation": "Repair the installation",
  "Redémarrer la passerelle": "Restart the gateway",
  Bloqué: "Blocked",
  "À venir": "Up next",
  Prête: "Ready",
  "Copier le diagnostic": "Copy diagnostics",
  "Mot de passe créé au premier démarrage": "Password created on first start",
  "Copie l'état de chaque étape et les derniers messages, sans aucune clé":
    "Copies the state of each step and the latest messages, without any key",
  Autorisation: "Permission",
  Installation: "Installation",
  Démarrage: "Startup",
  "Accès de Locaryn": "Locaryn's access",
  "Vos fournisseurs": "Your providers",
  "Locaryn peut installer et lancer la passerelle.": "Locaryn can install and run the gateway.",
  "Vous n'avez pas encore autorisé cette extension à lancer sa passerelle : sans cela, aucun modèle ne peut apparaître.":
    "You have not yet allowed this extension to run its gateway: without that, no model can appear.",
  "Absent de cet ordinateur : Locaryn le télécharge depuis nodejs.org (35 Mo), pour la passerelle seulement.":
    "Not on this computer: Locaryn downloads it from nodejs.org (35 MB), for the gateway only.",
  "La passerelle tourne déjà.": "The gateway is already running.",
  "Recherche de Node.js…": "Looking for Node.js…",
  "Vérification…": "Checking…",
  "La première fois, elle prépare sa base de données : quelques minutes.":
    "The first time, it prepares its database: a few minutes.",
  "L'installation a été coupée en route. La reprendre ne perd aucun réglage.":
    "The installation was cut short. Resuming it loses no settings.",
  "À faire une fois : plusieurs centaines de mégaoctets, quelques minutes.":
    "One-time step: several hundred megabytes, a few minutes.",
  "Elle est éteinte.": "It is off.",
  "Voir les étapes": "Show the steps",
  "Masquer les étapes": "Hide the steps",
  "Clé obtenue et gardée dans le trousseau.": "Key obtained and kept in the keychain.",
  "Locaryn demande sa clé à la passerelle, et recommence tant qu'elle ne l'a pas.":
    "Locaryn is asking the gateway for its key, and keeps trying until it has it.",
  "La passerelle tourne, mais n'a pas donné de clé à Locaryn. Un redémarrage suffit le plus souvent.":
    "The gateway is running but did not give Locaryn a key. A restart is usually enough.",
  "Aucun n'est connecté. Ajoutez-en un dans le tableau de bord : cette page le verra toute seule.":
    "None connected. Add one in the dashboard: this page will notice by itself.",
  "Lecture de la liste…": "Reading the list…",
  "Il n'y a plus de place sur le disque des données de Locaryn. Libérez de l'espace, ou déplacez les données dans Réglages → Stockage, puis réessayez.":
    "The disk holding Locaryn's data is full. Free some space, or move the data in Settings → Storage, then try again.",
  "La connexion sécurisée est interceptée, par un antivirus ou un proxy d'entreprise. Autorisez registry.npmjs.org dans ce programme, puis réessayez.":
    "The secure connection is being intercepted by an antivirus or a corporate proxy. Allow registry.npmjs.org in that program, then try again.",
  "Le téléchargement n'a pas abouti : la connexion est coupée, ou un pare-feu ou un proxy bloque registry.npmjs.org. Vérifiez-la, puis réessayez.":
    "The download did not complete: the connection is down, or a firewall or proxy is blocking registry.npmjs.org. Check it, then try again.",
  "Des fichiers de la passerelle manquent ou ne vont pas avec ce Node.js. Réparez l'installation : vos comptes connectés sont gardés.":
    "Some gateway files are missing or do not match this Node.js. Repair the installation: your connected accounts are kept.",
  "Un fichier est tenu par un autre programme, souvent l'antivirus, ou le dossier refuse l'écriture. Attendez un instant, puis réessayez.":
    "A file is held by another program, often the antivirus, or the folder refuses writes. Wait a moment, then try again.",
  "Locaryn n'a pas pu télécharger Node.js depuis nodejs.org. Vérifiez la connexion, le pare-feu ou le proxy, puis réessayez — ou installez Node.js vous-même : Locaryn le trouvera sans redémarrer.":
    "Locaryn could not download Node.js from nodejs.org. Check the connection, firewall or proxy, then try again — or install Node.js yourself: Locaryn will find it without restarting.",
  "Trier la mémoire maintenant": "Sort memory now",
  "Locaryn range déjà tout seul quand vous ne l'utilisez pas. Ce bouton le fait tout de suite, sur toutes vos conversations.":
    "Locaryn already tidies up by itself when you are not using it. This button does it right now, across all your conversations.",
  "Relit tout l'historique, range les fiches et prépare les phrases d'accueil, sans attendre l'inactivité du modèle. Le modèle reste chargé pendant le tri.":
    "Rereads the whole history, sorts the cards and prepares the welcome phrases, without waiting for the model to be idle. The model stays loaded during the sort.",
  Trier: "Sort",
  "Tri en cours…": "Sorting…",
  "Conversations analysées": "Conversations analysed",
  "Aucun modèle local n'est chargé. Envoyez un message pour le charger, puis relancez le tri.":
    "No local model is loaded. Send a message to load it, then start the sort again.",
  "Aide-moi à écrire un message poli": "Help me write a polite message",
  "Explique-moi un sujet simplement": "Explain a topic to me simply",
  "Donne-moi des idées pour ce week-end": "Give me ideas for this weekend",
  "Choisir, supprimer, ouvrir le dossier": "Choose, delete, open the folder",
  "Marketplace d'extensions": "Extension marketplace",
  "Ajouter des morphs et des skills": "Add morphs and skills",
  Interface: "Interface",
  "Le niveau de détail affiché. Rien n'est supprimé en mode simplifié : tout reste accessible.":
    "How much detail is shown. Nothing is removed in simplified mode: everything stays reachable.",
  Simplifiée: "Simplified",
  Complète: "Full",
  "L'essentiel seulement. Catalogues et réglages techniques rangés dans les paramètres avancés.":
    "Essentials only. Catalogues and technical settings are tucked into advanced settings.",
  "Toute l'application : modèles, extensions, terminal et réglages à portée de main.":
    "The whole app: models, extensions, terminal and settings within reach.",
  "Journaux et rapports": "Logs and reports",
  "En cas de problème, les journaux disent ce qui s'est passé. Votre dossier personnel, vos clés et vos jetons y sont masqués.":
    "When something goes wrong, the logs say what happened. Your home folder, keys and tokens are masked.",
  "Voir les journaux": "View logs",
  "Journaux copiés : collez-les dans votre message (Discord, e-mail…).":
    "Logs copied: paste them into your message (Discord, email…).",
  "Envoyer à l'équipe": "Send to the team",
  "Journaux envoyés à l'équipe Locaryn. Merci !": "Logs sent to the Locaryn team. Thank you!",
  "Un plantage, un moteur qui ne démarre pas ou une conversation qui échoue envoient le résumé de l'erreur et les journaux (masqués) à l'équipe Locaryn, pour corriger plus vite. Jamais vos conversations ni vos fichiers.":
    "A crash, an engine that won't start or a failed conversation sends the error summary and the (masked) logs to the Locaryn team so it can be fixed faster. Never your conversations or files.",
  "Distribution par défaut": "Default distribution",
  "Décisions rapides des morphs": "Fast decisions for morphs",
  "Un petit modèle local aide le contrôle du bureau et du navigateur à choisir où cliquer et à vérifier le résultat, en une fraction de seconde, sans occuper le modèle de conversation. Il s'installe tout seul avec ces morphs (environ 1,3 Go, sur le disque de vos modèles).":
    "A small local model helps desktop and browser control choose where to click and check the result in a fraction of a second, without tying up the chat model. It installs itself with those morphs (about 1.3 GB, on your models drive).",
  "Installé (processeur)": "Installed (CPU)",
  "Non installé": "Not installed",
  "Installation en cours…": "Installing…",
  Réinstaller: "Reinstall",
  "Téléchargement de l'installateur (uv)…": "Downloading the installer (uv)…",
  "Installation de Python…": "Installing Python…",
  "Installation de PyTorch (processeur)…": "Installing PyTorch (CPU)…",
  "Installation de PyTorch (CUDA)…": "Installing PyTorch (CUDA)…",
  "Installation du modèle de décision…": "Installing the decision model…",
  "Téléchargement du modèle de décision…": "Downloading the decision model…",
  "Téléchargement d'image": "Image download",
  "Charger quand même": "Load anyway",
  "Prudence actuelle :": "Current caution:",
  "Fichier créé ou modifié": "File created or modified",
  "Fichiers créés ou modifiés": "Files created or modified",
  "(1 échec)": "(1 failure)",
  "(Connecté)": "(Connected)",
  "(Installé localement)": "(Installed locally)",
  "(Installé)": "(Installed)",
  "(K-Quant adaptatif) compresse intelligemment chaque couche selon son importance, préservant la précision sur l'attention critique.":
    "(adaptive K-Quant) smartly compresses each layer according to its importance, preserving precision on critical attention.",
  "(abliteré). Les filtres de sécurité sont retirés.": "(abliterated). Safety filters are removed.",
  "(aucun outil n'a été appelé de tout l'objectif : le modèle n'a fait qu'écrire du texte)":
    "(no tool was called during the whole goal: the model only wrote text)",
  "(aucune différence de texte)": "(no text difference)",
  "(aucune sortie)": "(no output)",
  "(chargement des couches une par une — un GPU 4 Go de VRAM suffit)":
    "(layers loaded one at a time — a 4 GB VRAM GPU is enough)",
  "(installé)": "(installed)",
  "(jamais demandée)": "(never requested)",
  "(journal vide)": "(empty log)",
  "(les outils appelés ont répondu sans erreur)": "(the tools called answered without error)",
  "(nomic-embed, bge, e5) — un modèle de chat sépare mal les sens.":
    "(nomic-embed, bge, e5) — a chat model separates meanings poorly.",
  "(refusée)": "(refused)",
  "(rien — aucun message système n'est envoyé)": "(nothing — no system message is sent)",
  "(sans limite)": "(no limit)",
  "(sans message)": "(no message)",
  ") depuis GitHub. Le moteur de conversation, lui, est déjà natif ARM64 et utilise le GPU Adreno.":
    ") from GitHub. The chat engine itself is already native ARM64 and uses the Adreno GPU.",
  ") ne suit pas le dossier de stockage : elle pèse quelques mégaoctets et reste ouverte pendant que l'application tourne, la déplacer à chaud risquerait de la corrompre.":
    ") does not follow the storage folder: it weighs a few megabytes and stays open while the app runs; moving it live could corrupt it.",
  ") ou lien HTTP direct vers un fichier": ") or a direct HTTP link to a file",
  ") sur le modèle. L'entraînement se fait en Python (Unsloth/PEFT) puis":
    ") on the model. Training is done in Python (Unsloth/PEFT) then",
  ") utilisent une matrice de calibration pour préserver un maximum de cohérence tout en réduisant drastiquement le poids.":
    ") use a calibration matrix to preserve as much coherence as possible while drastically reducing size.",
  "+ Ajouter un connecteur MCP personnalisé…": "+ Add a custom MCP connector…",
  "+ Ajouter un projet": "+ Add a project",
  "+ Ajouter une variable": "+ Add a variable",
  "+ Définir un identifiant administrateur": "+ Set an administrator login",
  "+ Nouveau": "+ New",
  ", build Vulkan — GPU NVIDIA/AMD/Intel). Pas de service externe à assembler.":
    ", Vulkan build — NVIDIA/AMD/Intel GPU). No external service to set up.",
  ", et joignable depuis cette machine seulement.": ", and reachable from this machine only.",
  ", l'état se met à jour tout seul.": ", the status updates by itself.",
  ", un dossier local ou une archive": ", a local folder or an archive",
  ", une URL GitHub (y compris": ", a GitHub URL (including",
  ", ÷4 VRAM), activée avec Flash Attention. Léger impact sur la qualité aux très longs contextes.":
    ", ÷4 VRAM), enabled with Flash Attention. Slight quality impact at very long contexts.",
  ". Le format est détecté automatiquement : plugin Locaryn, plugin Claude Code, extension Gemini CLI, paquet OpenCode ou":
    ". The format is detected automatically: Locaryn plugin, Claude Code plugin, Gemini CLI extension, OpenCode package or",
  ". Les modèles ne sont jamais fournis avec l'app : vous les téléchargez, et chacun garde sa propre licence.":
    ". Models never ship with the app: you download them, and each keeps its own license.",
  ". Ouvrez son dossier dans « Mes modèles » pour la coller — sans elle, le choix sera refusé.":
    ". Open its folder in “My models” to paste it — without it, the choice will be refused.",
  ". Rien ne tourne avant que vous l'ayez relu et approuvé.":
    ". Nothing runs until you have reviewed and approved it.",
  ". Sans compression, le modèle ne verrait plus le début du fil.":
    ". Without compression, the model would no longer see the beginning of the thread.",
  ".txt .md .csv .json .html, code source… — plusieurs fichiers acceptés":
    ".txt .md .csv .json .html, source code… — several files accepted",
  "/var/www/mon-projet ou /root": "/var/www/my-project or /root",
  "0 couche sur le GPU": "0 layers on the GPU",
  "1 serveur sera ajouté.": "1 server will be added.",
  "192.168.1.100 ou srv.domaine.com": "192.168.1.100 or srv.domain.com",
  "412 étoiles": "412 stars",
  ACTIF: "ACTIVE",
  "AUCUNE EXTENSION": "NO EXTENSION",
  "AWQ / EXL2 / GPTQ (nécessite ExLlamaV2 / vLLM)": "AWQ / EXL2 / GPTQ (requires ExLlamaV2 / vLLM)",
  "Accélérer la génération avec un petit modèle draft.":
    "Speed up generation with a small draft model.",
  Actif: "Active",
  "Actif : tous les modèles deviennent exécutables — les modèles trop lourds pour ce PC tournent en local via AirLLM (chargement couche par couche, ex. Kimi K3 sur un GPU 4 Go de VRAM).":
    "On: every model becomes runnable — models too heavy for this PC run locally through AirLLM (layer by layer, e.g. Kimi K3 on a 4 GB VRAM GPU).",
  "Actions sur la sélection": "Actions on selection",
  Activer: "Enable",
  "Activer le canal de mise à jour Bêta de l'application": "Enable the app's Beta update channel",
  "Activer les garde-fous": "Enable safeguards",
  Actualiser: "Refresh",
  "Adresse copiée": "Address copied",
  "Adresse de connexion (Mobile / Web)": "Connection address (Mobile / Web)",
  "Adresse du serveur": "Server address",
  "Adresse du serveur (ex: https://192.168.1.50:7474)":
    "Server address (e.g. https://192.168.1.50:7474)",
  "Adresse ou recherche": "Address or search",
  Afficher: "Show",
  "Afficher :": "Show:",
  "Afficher le code en grand": "Show code full size",
  "Afficher les Morphs en version Bêta dans le catalogue": "Show Beta Morphs in the catalog",
  "Afficher les messages en attente": "Show queued messages",
  "Afficher les suivants": "Show next ones",
  "Afficher uniquement les modèles NSFW / sans garde-fous connus":
    "Only show NSFW / known unguarded models",
  "Afficher uniquement les modèles réentraînables via Fine-Tuning / LoRA":
    "Only show models trainable via Fine-Tuning / LoRA",
  Aide: "Help",
  "AirLLM — Gros modèles sur petit GPU": "AirLLM — Big models on a small GPU",
  Ajouter: "Add",
  "Ajouter ce PC": "Add this PC",
  "Ajouter depuis un dépôt": "Add from a repository",
  "Ajouter un PC": "Add a PC",
  "Ajouter un connecteur MCP": "Add an MCP connector",
  "Ajouter un emplacement SSH": "Add an SSH location",
  "Ajouter un emplacement de travail SSH": "Add an SSH workspace",
  "Ajouter un modèle": "Add a model",
  "Ajouter un test pour ce composant": "Add a test for this component",
  "Ajouter/retirer prend effet au prochain démarrage du serveur (changement de modèle ou premier message).":
    "Adding/removing takes effect on the next server start (model change or first message).",
  "Ajoutez ce qu'il faut savoir pour y travailler.": "Add what one needs to know to work on it.",
  "Ajustez vos composants matériels pour identifier les modèles utilisables sur votre ordinateur.":
    "Adjust your hardware to find the models usable on your computer.",
  "Alternative 5-bit équilibrée.": "Balanced 5-bit alternative.",
  "Analyse PC requise pour estimer": "PC scan required to estimate",
  "Analyse de la source…": "Analyzing source…",
  "Analyse de type précise et autocomplétion pour le code du projet.":
    "Precise type analysis and autocompletion for the project's code.",
  "Analyse du PC en cours… la compatibilité de chaque modèle s'affichera automatiquement.":
    "Scanning the PC… each model's compatibility will show automatically.",
  "Analyse visuelle et compréhension graphique multimodale.":
    "Visual analysis and multimodal image understanding.",
  "Analyser le code existant": "Analyze existing code",
  "Analyser le dossier et écrire LOCARYN.md, le contexte que le modèle relira":
    "Analyze the folder and write LOCARYN.md, the context the model will reread",
  Annuler: "Cancel",
  "Annuler (": "Cancel (",
  "Annuler le téléchargement en cours": "Cancel the current download",
  Aperçu: "Preview",
  "Aperçu HTML": "HTML preview",
  "Aperçu SVG": "SVG preview",
  "Appareil refusé. Son code ne vaut plus rien : affichez un nouveau QR pour recommencer.":
    "Device refused. Its code is no longer valid: show a new QR to start again.",
  Apparence: "Appearance",
  "Appels d'outils qui ont échoué :": "Tool calls that failed:",
  "Applique des adaptateurs LoRA (fichiers": "Applies LoRA adapters (files",
  "Applique/permute des LoRA .gguf — l'entraînement se fait en Python":
    "Applies/swaps .gguf LoRAs — training is done in Python",
  "Appliquer la modification": "Apply the change",
  "Appliquer le filtre des modèles recommandés (": "Apply the recommended models filter (",
  "Apporté par": "Provided by",
  "Approbations d'outil": "Tool approvals",
  "Approuver et ajouter": "Approve and add",
  "Après cette réponse": "After this answer",
  "Architecture MoE 47B paramètres (8 experts) tournant couche par couche sur 4 Go de VRAM.":
    "47B-parameter MoE architecture (8 experts) running layer by layer on 4 GB of VRAM.",
  Archiver: "Archive",
  "Archiver le projet": "Archive project",
  "Archiver retire le projet de la liste ; ses conversations restent sur le disque et rien n'est supprimé.":
    "Archiving removes the project from the list; its conversations stay on disk and nothing is deleted.",
  "Archiver «": "Archive “",
  Arrêter: "Stop",
  Arrêté: "Stopped",
  "Arrêté.": "Stopped.",
  "Arrêt…": "Stopping…",
  Aucun: "None",
  "Aucun catalogue en cache. Lancez « Actualiser » pour lire les marketplaces Claude Code, l'index Gemini CLI et les plugins OpenCode publiés sur npm. Les serveurs MCP sont classés dans « Connecteurs & MCP ».":
    "No cached catalog. Click “Refresh” to read the Claude Code marketplaces, the Gemini CLI index and the OpenCode plugins published on npm. MCP servers are listed under “Connectors & MCP”.",
  "Aucun certificat": "No certificate",
  "Aucun document indexé": "No indexed document",
  "Aucun dossier spécifique": "No specific folder",
  "Aucun fichier de poids standard n'a été identifié. Ce dépôt semble être un paquet multi-fichiers (par exemple un modèle TTS). Installer le dépôt complet téléchargera aussi ses fichiers de configuration.":
    "No standard weight file was found. This repository looks like a multi-file package (a TTS model for instance). Installing the whole repository will also download its configuration files.",
  "Aucun fichier temporaire à supprimer.": "No temporary file to delete.",
  "Aucun lot pour l'instant — aucune soumission réelle n'est encore câblée.":
    "No batch yet — no real submission is wired yet.",
  "Aucun modèle TTS détecté. Installez-en un depuis le Marketplace pour pouvoir le choisir.":
    "No TTS model detected. Install one from the Marketplace to choose it.",
  "Aucun modèle chargé": "No model loaded",
  "Aucun modèle chargé : ce réglage servira au prochain chargement.":
    "No model loaded: this setting will apply to the next load.",
  "Aucun modèle d'image détecté. Installez un checkpoint de diffusion depuis l'extension Génération d'images pour pouvoir le choisir.":
    "No image model detected. Install a diffusion checkpoint from the Image generation extension to choose it.",
  "Aucun modèle en mémoire": "No model in memory",
  "Aucun modèle installé localement": "No model installed locally",
  "Aucun modèle installé sur ce PC.": "No model installed on this PC.",
  "Aucun modèle installé.": "No model installed.",
  "Aucun modèle local actuellement installé :": "No local model currently installed:",
  "Aucun modèle n'est installé sur ce PC.": "No model is installed on this PC.",
  "Aucun modèle ne correspond à vos filtres.": "No model matches your filters.",
  "Aucun modèle ne correspond à votre recherche": "No model matches your search",
  "Aucun modèle ne correspond.": "No matching model.",
  "Aucun moteur n'est configuré : ouvrez Réglages → Moteur avant d'installer un modèle.":
    "No engine configured: open Settings → Engine before installing a model.",
  "Aucun outil ne correspond.": "No matching tool.",
  "Aucun paquet de cette famille ne correspond au filtre sélectionné.":
    "No package of this family matches the selected filter.",
  "Aucun projet. Ajoutez-en un depuis la barre latérale pour configurer ses autorisations.":
    "No project. Add one from the sidebar to configure its permissions.",
  "Aucun résultat pour cette recherche.": "No results for this search.",
  "Aucun résultat.": "No results.",
  "Aucun skill indexé pour ce noyau.": "No skill indexed for this core.",
  Aucune: "None",
  "Aucune archive ne correspond à «": "No archive matches “",
  "Aucune archive à rechercher pour le moment.": "No archive to search yet.",
  "Aucune clé enregistrée pour": "No key saved for",
  "Aucune clé à coller. Ouvrez pour la démarrer et choisir un modèle.":
    "No key to paste. Open it to start it and choose a model.",
  "Aucune commande de lancement déclarée : démarrez le noyau vous-même, Locaryn s'y connectera ensuite.":
    "No launch command declared: start the core yourself, Locaryn will then connect to it.",
  "Aucune conversation": "No conversation",
  "Aucune conversation active.": "No active conversation.",
  "Aucune conversation archivée. Glissez-en une sur la corbeille pour la ranger ici.":
    "No archived conversation. Drag one onto the trash to file it here.",
  "Aucune conversation ne correspond à votre recherche.": "No conversation matches your search.",
  "Aucune conversation ouverte. Envoyez un premier message : elle est créée, et ses permissions se règlent ici. Les nouvelles conversations démarrent avec le réglage de Réglages → Compte.":
    "No open conversation. Send a first message: it gets created, and its permissions are set here. New conversations start with the setting from Settings → Account.",
  "Aucune description fournie pour ce paquet.": "No description provided for this package.",
  "Aucune exception : cette conversation suit le réglage du projet, ou celui des nouvelles conversations.":
    "No exception: this conversation follows the project's setting, or the one for new conversations.",
  "Aucune extension installée ne revendique ces poids. Ils occupent de la place sans servir.":
    "No installed extension claims these weights. They take up space without being used.",
  "Aucune extension, plugin ou noyau installé. Ouvrez « Découvrir » pour parcourir les catalogues, ou installez un paquet depuis un dépôt.":
    "No extension, plugin or core installed. Open “Discover” to browse catalogs, or install a package from a repository.",
  "Aucune fiche pour ce projet.": "No note for this project.",
  "Aucune figure. Écrivez-en une : un nom, et ce que le modèle doit faire.":
    "No figure. Write one: a name, and what the model should do.",
  "Aucune mise à jour": "No update",
  "Aucune modification depuis le dernier commit.": "No change since the last commit.",
  "Aucune note de version publiée.": "No release notes published.",
  "Aucune pour l'instant.": "None yet.",
  "Aucune source enregistrée — impossible de mettre à jour.": "No saved source — cannot update.",
  "Aucune source n'a répondu — affichage de la dernière copie locale.":
    "No source answered — showing the last local copy.",
  "Aucune tâche": "No task",
  "Aucune tâche pour l'instant.": "No task yet.",
  "Authentification OAuth GitLab pour OpenCode.": "GitLab OAuth authentication for OpenCode.",
  "Automatique — premier modèle TTS installé": "Automatic — first installed TTS model",
  "Automatique — premier modèle de diffusion installé":
    "Automatic — first installed diffusion model",
  "Autorisation demandée": "Permission requested",
  "Autorisations des outils": "Tool permissions",
  "Autorise l'agent à effectuer des recherches en ligne pour la documentation du projet.":
    "Lets the agent search online for project documentation.",
  "Autoriser et activer": "Allow and enable",
  "Autoriser les notifications du système": "Allow system notifications",
  "Avancement dans la barre des tâches": "Progress in the taskbar",
  Avancé: "Advanced",
  "Avatar personnalisé": "Custom avatar",
  "Bande passante mémoire non mesurable en démonstration, 48 Go/s supposés.":
    "Memory bandwidth cannot be measured in demo, 48 GB/s assumed.",
  "Basculer le moteur AirLLM : les modèles trop lourds pour ce PC deviennent exécutables localement (chargement des couches une par une, un GPU 4 Go de VRAM suffit)":
    "Toggle the AirLLM engine: models too heavy for this PC become runnable locally (layers loaded one at a time, a 4 GB VRAM GPU is enough)",
  "Base de données": "Database",
  "Base de données PostgreSQL ou MySQL": "PostgreSQL or MySQL database",
  Bibliothèque: "Library",
  "Bientôt disponible": "Coming soon",
  "C'est déjà le dossier utilisé.": "This is already the folder in use.",
  "C'est le cœur : ce que le modèle reçoit avant chaque conversation de cette figure. Écrivez ce qu'il doit faire, et surtout ce qu'il ne doit pas faire — une consigne négative tient mieux qu'un ton demandé.":
    "This is the core: what the model receives before each conversation of this figure. Write what it must do, and above all what it must not do — a negative instruction holds better than a requested tone.",
  "C'est le réglage des conversations de ce projet, sauf exception posée sur l'une d'elles.":
    "This is the setting for this project's conversations, unless one of them has an exception.",
  "C'est le texte exact d'une conversation où des outils sont offerts. S'il est vide ou ne contient que les règles d'outillage, alors un refus vient du modèle lui-même : c'est son entraînement qui parle, et seul un autre modèle y changera quelque chose.":
    "This is the exact text of a conversation where tools are offered. If it is empty or only contains the tool rules, a refusal comes from the model itself: its training is speaking, and only another model will change that.",
  "C'est une décision du projet, pas une préférence.":
    "This is a project decision, not a preference.",
  CONVERSATIONS: "CONVERSATIONS",
  "Cache 4/8-bit pour allonger le contexte à VRAM égale.":
    "4/8-bit cache to extend the context for the same VRAM.",
  "Cache 4/8-bit pour contexte long à VRAM égale": "4/8-bit cache for long context at equal VRAM",
  "Cache Q8 (÷2 VRAM, sans perte visible)": "Q8 cache (÷2 VRAM, no visible loss)",
  "Calcule l'attention par blocs : moins de mémoire, plus rapide sur les longs contextes. Nécessaire pour compresser le cache. À laisser activé.":
    "Computes attention in blocks: less memory, faster on long contexts. Required to compress the cache. Keep it on.",
  "Calcule le vecteur de direction de refus d'un modèle **déjà installé** et applique une projection orthogonale pour neutraliser les filtres.":
    "Computes the refusal direction vector of an **already installed** model and applies an orthogonal projection to neutralize filters.",
  "Canal de mise à jour Bêta (Testeurs)": "Beta update channel (Testers)",
  "Capacité aux outils non vérifiée": "Tool support not verified",
  "Capacités :": "Capabilities:",
  "Caractère du modèle": "Model personality",
  "Catalogue de modèles": "Model catalog",
  "Catalogue des connecteurs": "Connector catalog",
  "Ce LoRA/embedding est classé NSFW / sans garde-fous. Je prends la responsabilité de son usage.":
    "This LoRA/embedding is classified NSFW / unguarded. I take responsibility for its use.",
  "Ce certificat prouve à quelle machine appartient cette installation.":
    "This certificate proves which machine this installation belongs to.",
  "Ce connecteur est arrêté : la liste de ses outils vient de lui, il faut le démarrer pour la voir.":
    "This connector is stopped: its tool list comes from it, start it to see the list.",
  "Ce dossier n'est pas un dépôt git : il n'y a pas d'historique à comparer.":
    "This folder is not a git repository: there is no history to compare.",
  "Ce dépôt Transformers complet sera supprimé définitivement, y compris tous ses shards Safetensors.":
    "This whole Transformers repository will be permanently deleted, including all its Safetensors shards.",
  "Ce modèle": "This model",
  "Ce modèle est actuellement débridé (sans filtre ni censure)":
    "This model is currently unlocked (no filter or censorship)",
  "Ce modèle est classé NSFW / sans garde-fous. Acceptez la responsabilité avant de télécharger. [demo]":
    "This model is classified NSFW / unguarded. Accept responsibility before downloading. [demo]",
  "Ce modèle est trop lourd pour les composants de ce PC (":
    "This model is too heavy for this PC's hardware (",
  "Ce nom et votre avatar sont conservés sur cette machine et restaurés au prochain démarrage.":
    "This name and your avatar are kept on this machine and restored at next startup.",
  "Ce nom préfixe les outils vus par le modèle : lettres, chiffres, « - » et « _ » uniquement.":
    "This name prefixes the tools the model sees: letters, digits, “-” and “_” only.",
  "Ce pour quoi Locaryn vous dérange": "What Locaryn interrupts you for",
  "Ce qu'il faut savoir pour travailler ici": "What to know to work here",
  "Ce que Locaryn peut appliquer à un modèle en local, et ce qui demande une pile d'entraînement séparée. Rien n'est simulé ici.":
    "What Locaryn can apply to a model locally, and what needs a separate training stack. Nothing is simulated here.",
  "Ce que Locaryn retient de vous": "What Locaryn remembers about you",
  "Ce que le modele pourra faire dans chaque nouveau chat. Les conversations deja ouvertes gardent les leurs, et chacune reste modifiable depuis son panneau de reglages.":
    "What the model may do in each new chat. Conversations already open keep theirs, and each stays editable from its settings panel.",
  "Ce que le modèle garde en tête : messages, fichiers lus, outils. Auto = toute la mémoire vidéo laissée libre par le modèle. Plus grand = plus de VRAM ; si elle manque, des couches passent sur le processeur et tout ralentit.":
    "What the model keeps in mind: messages, files read, tools. Auto = all the video memory the model leaves free. Larger = more VRAM; if it runs short, layers move to the CPU and everything slows down.",
  "Ce que le modèle peut faire": "What the model can do",
  "Ce que le modèle peut faire dans les nouveaux chats": "What the model can do in new chats",
  "Ce qui a changé dans le dépôt, fichier par fichier.":
    "What changed in the repository, file by file.",
  "Ce qui tourne en arrière-plan : sous-agents, plans, téléchargements, générations.":
    "What runs in the background: sub-agents, plans, downloads, generations.",
  "Ce réglage ne change pas le profil du moteur d'inférence.":
    "This setting does not change the inference engine profile.",
  "Ce texte ouvre chaque conversation — sauf les éphémères, qui repartent toujours de rien.":
    "This text opens every conversation — except ephemeral ones, which always start from scratch.",
  "Celle du message reçu": "The one of the received message",
  "Celui déjà chargé — le modèle de la conversation":
    "The one already loaded — the conversation's model",
  "Certains serveurs n'acceptent que les postes qu'ils ont eux-mêmes autorisés. Le fichier « .pem » transmis par votre administrateur s'installe ici.":
    "Some servers only accept machines they authorized themselves. The “.pem” file from your administrator is installed here.",
  "Certificat de connexion": "Connection certificate",
  "Certificat installé": "Certificate installed",
  "Certificat installé.": "Certificate installed.",
  "Certificat retiré.": "Certificate removed.",
  "Ces commandes modifient une demande : écrivez-la à la suite, par exemple « /plan répare le parseur ».":
    "These commands modify a request: write it after them, for example “/plan fix the parser”.",
  "Ces poids seront supprimés définitivement. L'extension qui les utilise ne les retrouvera pas.":
    "These weights will be permanently deleted. The extension using them will not find them again.",
  "Cet espace regroupe votre identité, vos réglages de compte et vos conversations archivées. Aucun compte en ligne n'est nécessaire pour utiliser Locaryn.":
    "This space gathers your identity, your account settings and your archived conversations. No online account is needed to use Locaryn.",
  "Cet identifiant (nom d'utilisateur et mot de passe) sera requis pour vous connecter depuis l'application mobile ou l'interface web.":
    "This login (username and password) will be required to connect from the mobile app or the web interface.",
  "Cette action est bloquée par le niveau de permission de la conversation":
    "This action is blocked by the conversation's permission level",
  "Cette architecture n'est pas encore supportée par AirLLM (Llama, Mistral, Qwen2…)":
    "This architecture is not yet supported by AirLLM (Llama, Mistral, Qwen2…)",
  "Cette conversation": "This conversation",
  "Cette conversation est confiée à un noyau alternatif : sa mémoire, ses skills et son fournisseur lui appartiennent.":
    "This conversation is handled by an alternative core: its memory, skills and provider belong to it.",
  "Cette extension déclare son propre appairage : son QR ne passe pas par les segments natifs du panneau de droite.":
    "This extension declares its own pairing: its QR does not go through the native segments of the right panel.",
  "Cette extension ne déclare aucun connecteur MCP modifiable.":
    "This extension declares no editable MCP connector.",
  "Cette extension ne déclare aucun réglage. Rien à configurer ici.":
    "This extension declares no setting. Nothing to configure here.",
  "Cette figure lit ce que le service retient de vous":
    "This figure reads what the service remembers about you",
  "Cette machine est ARM64 : la version x64 tourne sous émulation, plus lentement. Installez la version Windows ARM64 (":
    "This machine is ARM64: the x64 version runs under emulation, more slowly. Install the Windows ARM64 version (",
  "Change la langue des textes de l'application. Les noms de modèles, de marques et les termes techniques restent inchangés.":
    "Changes the language of the app's texts. Model names, brands and technical terms stay unchanged.",
  "Changer de modèle": "Change model",
  "Changer la portée exige l'application Locaryn, pas le navigateur.":
    "Changing the scope requires the Locaryn app, not the browser.",
  "Changer sans déplacer": "Change without moving",
  "Chargement des préférences…": "Loading preferences…",
  "Chargement du modèle en mémoire…": "Loading the model into memory…",
  "Chargement du modèle…": "Loading the model…",
  "Charger des .gguf et régler leur intensité à chaud, sans redémarrage.":
    "Load .gguf files and tune their strength live, without restart.",
  "Charger et garder en mémoire": "Load and keep in memory",
  "Charger un modèle": "Load a model",
  "Charger un modèle en mémoire": "Load a model into memory",
  "Chat / outils": "Chat / tools",
  "Chat et agent": "Chat and agent",
  "Checkpoint / modèle NSFW ou sans garde-fous": "NSFW or unguarded checkpoint / model",
  "Chemin vers le modèle draft (ex: models/gemma-2b.gguf)":
    "Path to the draft model (e.g. models/gemma-2b.gguf)",
  "Chemin vers un adaptateur .gguf": "Path to a .gguf adapter",
  "Cherche les commentaires FIXME et TODO": "Find FIXME and TODO comments",
  "Chercher sur HuggingFace Hub": "Search HuggingFace Hub",
  "Chercher un GGUF": "Search for a GGUF",
  "Choisir la précision (Q4/Q5/Q6/Q8) au téléchargement dans le marketplace.":
    "Choose the precision (Q4/Q5/Q6/Q8) when downloading from the marketplace.",
  "Choisir le modèle à installer": "Choose the model to install",
  "Choisir parmi les modèles installés": "Choose among installed models",
  "Choisir un dossier sur cette machine": "Choose a folder on this machine",
  "Choisir un modèle": "Choose a model",
  "Choisir un modèle parmi ceux installés": "Choose a model among installed ones",
  "Choisir un modèle à charger en mémoire": "Choose a model to load into memory",
  "Choisir un projet": "Choose a project",
  "Mémoire libre": "Memory free",
  "Mémoire à moitié pleine": "Memory half full",
  "Bientôt pleine": "Almost full",
  "Mémoire pleine": "Memory full",
  "Mémoire de la conversation": "Conversation memory",
  "Résumer la conversation": "Summarize the conversation",
  "Résumé en cours…": "Summarizing…",
  "Conversation résumée": "Conversation summarized",
  "Rien à résumer pour l'instant": "Nothing to summarize yet",
  "Choisissez ici les modèles utilisés par les tâches secondaires de Locaryn. Le modèle de conversation reste configurable depuis le chat.":
    "Choose here the models used by Locaryn's secondary tasks. The conversation model stays configurable from the chat.",
  "Choisissez une image PNG, JPG, WEBP ou BMP. Locaryn en conserve une copie locale, même si l'original est déplacé.":
    "Choose a PNG, JPG, WEBP or BMP image. Locaryn keeps a local copy, even if the original is moved.",
  Clair: "Light",
  "Cliquez pour reprendre les coordonnées d'une connexion passée. « Oublier » efface aussi le mot de passe mémorisé, s'il y en avait un.":
    "Click to reuse the details of a past connection. “Forget” also erases the remembered password, if any.",
  "Clé API (my.telegram.org)": "API key (my.telegram.org)",
  "Clé effacée.": "Key erased.",
  "Clé enregistrée": "Key saved",
  "Clé enregistrée dans le trousseau du système.": "Key saved in the system keychain.",
  "Clé enregistrée. Ouvrez pour choisir un modèle.": "Key saved. Open to choose a model.",
  "Clé obtenue": "Key obtained",
  "Cochez d'abord la case de confirmation": "Tick the confirmation box first",
  "Cochez des conversations": "Tick conversations",
  "Cochez les connecteurs auxquels ce projet a le droit d'accéder durant les sessions de chat.":
    "Tick the connectors this project may access during chat sessions.",
  "Code de confirmation — à saisir sur le téléphone": "Confirmation code — enter it on the phone",
  "Code de connexion": "Connection code",
  Coller: "Paste",
  "Coller du JSON": "Paste JSON",
  "Collez ici le texte à indexer…": "Paste the text to index here…",
  "Collez votre clé": "Paste your key",
  "Collez votre clé pour utiliser vos modèles payants ici.":
    "Paste your key to use your paid models here.",
  "Combien le modèle doit réfléchir avant de répondre":
    "How much the model should think before answering",
  "Commande à lancer": "Command to run",
  "Commandes pour le flux de commit git.": "Commands for the git commit flow.",
  Compatibilité: "Compatibility",
  "Comprendre les suffixes (_K_M, _0, IQ, Q6_K vs Q8_0) ▼":
    "Understand the suffixes (_K_M, _0, IQ, Q6_K vs Q8_0) ▼",
  "Compresser la conversation": "Compress the conversation",
  "Compresser maintenant ? Les anciens échanges deviennent un résumé concis, les derniers restent intacts.":
    "Compress now? Older exchanges become a concise summary, the latest stay intact.",
  "Compression de la conversation": "Conversation compression",
  "Compression du cache KV": "KV cache compression",
  Compte: "Account",
  "Compte & Profil": "Account & Profile",
  "Compte relié à un serveur Locaryn.": "Account linked to a Locaryn server.",
  "Compte rendu du sous-agent": "Sub-agent report",
  "Compte ·": "Account ·",
  "Configuration générale de votre profil, de vos Morphs, de vos compétences et du moteur d'inférence.":
    "General setup of your profile, your Morphs, your skills and the inference engine.",
  "Configure comment le modèle est exécuté sur ta machine":
    "Configure how the model runs on your machine",
  "Configurés (": "Configured (",
  "Confirmation de responsabilité": "Responsibility confirmation",
  "Confirmer le mot de passe": "Confirm password",
  "Connecteur MCP · arrêté": "MCP connector · stopped",
  "Connectez cette application à un serveur ou supercalculateur IA distant (ex: DGX Spark).":
    "Connect this app to a remote AI server or supercomputer (e.g. DGX Spark).",
  Connexion: "Connection",
  "Connexion de": "Connection from",
  "Connexions SSH, bases de données et serveurs MCP": "SSH connections, databases and MCP servers",
  "Connexion…": "Connecting…",
  "Conseillé pour votre carte": "Recommended for your card",
  "Contexte = mémoire vidéo restante (8K au moins)":
    "Context = remaining video memory (at least 8K)",
  "Contexte compressé": "Context compressed",
  "Continuez… le contexte se compresse au bout": "Keep holding… the context compresses at the end",
  "Contrôle de Home Assistant : états, scènes, automatisations.":
    "Home Assistant control: states, scenes, automations.",
  Conversation: "Conversation",
  "Conversation compressée.": "Conversation compressed.",
  "Conversation libre sans dossier assigné": "Free conversation with no assigned folder",
  "Conversation locale": "Local conversation",
  "Conversation éphémère": "Ephemeral conversation",
  "Conversation éphémère — rien n'en sera gardé : ni le fil, ni son titre.":
    "Ephemeral conversation — nothing will be kept: neither the thread nor its title.",
  Conversations: "Conversations",
  "Conversations (": "Conversations (",
  "Conversations libres": "Free conversations",
  "Conversations rangées": "Filed conversations",
  "Conversations réunies": "Merged conversations",
  Copier: "Copy",
  "Copier l'adresse": "Copy address",
  "Copier l'adresse du lien": "Copy link address",
  "Copier le chemin": "Copy path",
  "Copier le détail de l'erreur": "Copy error details",
  "Copier le lien": "Copy link",
  "Copier le message": "Copy message",
  Copié: "Copied",
  "Couches déportées sur le GPU": "Layers offloaded to the GPU",
  "Couleur personnalisée": "Custom color",
  Couper: "Cut",
  "Création…": "Creating…",
  "Créer l'identifiant": "Create login",
  "Créer l'identifiant et démarrer le serveur": "Create the login and start the server",
  "Créer la figure": "Create figure",
  "Créer une clé": "Create a key",
  "Créer, lire ou modifier un classeur Excel.": "Create, read or edit an Excel workbook.",
  "Créer, lire ou modifier un document Word (.docx).":
    "Create, read or edit a Word document (.docx).",
  "Créer, lire ou modifier une présentation PowerPoint.":
    "Create, read or edit a PowerPoint presentation.",
  "Cœurs CPU": "CPU cores",
  "Date, heure et conversions de fuseaux horaires.": "Date, time and time zone conversions.",
  "Demande de connexion à un serveur": "Server connection request",
  "Depuis l'application Locaryn du téléphone, bouton « Scanner un QR code » — pas avec l'appareil photo, qui ne sait pas le lire. Le code porte l'adresse et l'empreinte de cette machine ; le code de confirmation n'apparaît ici qu'une fois le téléphone arrivé sur ce serveur.":
    "From the Locaryn app on the phone, “Scan a QR code” button — not with the camera app, which cannot read it. The code carries this machine's address and fingerprint; the confirmation code only shows here once the phone has reached this server.",
  "Disponible dans l'application": "Available in the app",
  "Disponible dans l'application de bureau.": "Available in the desktop app.",
  "Documentation à jour des bibliothèques, servie en MCP distant.":
    "Up-to-date library documentation, served as a remote MCP.",
  "Documents indexés utilisés automatiquement dans les conversations de ce projet.":
    "Indexed documents used automatically in this project's conversations.",
  "Donnez vos documents au modèle une bonne fois pour toutes. Ensuite, à":
    "Give your documents to the model once and for all. Then, at",
  "Données déplacées. Le nouveau dossier est actif.": "Data moved. The new folder is active.",
  Dossier: "Folder",
  "Dossier de données": "Data folder",
  "Dossier de stockage": "Storage folder",
  "Dossier de travail": "Working folder",
  "Dossier vide.": "Empty folder.",
  "Durée minimale d'une tâche": "Minimum task duration",
  "Débit estimé": "Estimated speed",
  Débridé: "Unlocked",
  "Décharger le modèle et rendre la mémoire": "Unload the model and free the memory",
  "Décoché, aucune bannière ne part. Le centre de notifications de l'application continue de tout enregistrer.":
    "Unticked, no banner is sent. The app's notification center keeps recording everything.",
  "Décoché, l'assistant répond à tout sans limite ni escalade.":
    "Unticked, the assistant answers everything with no limit or escalation.",
  "Décochée, elle travaille à part : elle ne sait rien de vos préférences ni de vos projets, et ne répondra qu'à partir de ses consignes.":
    "Unticked, it works apart: it knows nothing of your preferences or projects, and answers only from its instructions.",
  "Décodage Spéculatif": "Speculative Decoding",
  "Décodage spéculatif": "Speculative decoding",
  "Découvert automatiquement sur le Hub HuggingFace":
    "Discovered automatically on the HuggingFace Hub",
  "Découverte et installation de modèles locaux & HuggingFace":
    "Discover and install local & HuggingFace models",
  "Découverte sur le réseau": "Network discovery",
  Découvrir: "Discover",
  "Décrire le projet": "Describe the project",
  "Décrivez ce qu'il faut changer dans le champ ci-dessous, ou ouvrez une fiche pour la corriger directement.":
    "Describe what to change in the field below, or open a note to fix it directly.",
  "Décrivez librement comment l'assistant doit se comporter.":
    "Describe freely how the assistant should behave.",
  "Définir un identifiant de connexion": "Set a login",
  "Définir un serveur et dossier distant pour le chat":
    "Set a remote server and folder for the chat",
  "Démarrage…": "Starting…",
  "Démarre le serveur qui expose les fonctions de Locaryn — modèles, conversations et outils — aux appareils autorisés sur votre réseau (application mobile, interface web).":
    "Starts the server that exposes Locaryn's features — models, conversations and tools — to authorized devices on your network (mobile app, web interface).",
  Démarrer: "Start",
  "Démarrer la passerelle": "Start the gateway",
  "Démarrer une conversation éphémère (rien ne sera conservé)":
    "Start an ephemeral conversation (nothing will be kept)",
  "Démarré, mais ce serveur n'annonce aucun outil.": "Started, but this server announces no tool.",
  "Dépasse la mémoire de ce PC — non recommandé": "Exceeds this PC's memory — not recommended",
  "Déplacer les données": "Move the data",
  "Déplacer vers": "Move to",
  "Déposer ici pour archiver": "Drop here to archive",
  "Déposez vos fichiers": "Drop your files",
  Désactiver: "Disable",
  "Désactivé : le modèle reçoit d'un coup toutes les commandes des connecteurs actifs. Activé : il reçoit d'abord une ligne par connecteur — son nom, ce qu'il fait, combien de commandes — et charge un connecteur entier quand la demande le désigne. Les connecteurs cités avec « @ » restent toujours chargés, et les outils intégrés aussi. Utile avec les petits modèles, qui se perdent dans des listes de commandes. Pour retirer un outil précis, utilisez « Configurer » sur son connecteur.":
    "Off: the model receives every tool of the active connectors and knows what it has. On: when tools weigh too much in its window, their descriptions are shortened and those unrelated to the request are set aside — useful for small models. In every case, tools bigger than the window itself are trimmed, and the app says so. To remove a specific tool, use “Configure” on its connector.",
  Désinstaller: "Uninstall",
  Détail: "Detail",
  "Détail de la fenêtre de contexte": "Context window details",
  Détails: "Details",
  "Détails et portée": "Details and scope",
  "Détermine ce que l'agent peut faire seul dans ce projet (lire, écrire, exécuter).":
    "Decides what the agent can do on its own in this project (read, write, run).",
  "Effacer l'index de ce projet ?": "Erase this project's index?",
  "Effacer la recherche": "Clear search",
  Emplacement: "Location",
  "Emplacement des modèles, espace disque, nettoyage": "Model location, disk space, cleanup",
  "Empreinte du certificat": "Certificate fingerprint",
  "En attente du scan…": "Waiting for the scan…",
  "En mode risqué, aucun chargement n'est refusé. Un modèle trop gros pour la mémoire fera compenser le système sur le disque : ralentissement sévère, et l'application peut être tuée par manque de mémoire.":
    "In risky mode, no load is refused. A model too big for memory will make the system swap to disk: severe slowdown, and the app may be killed for lack of memory.",
  "En mémoire, déchargement automatique": "In memory, automatic unloading",
  "En mémoire, épinglé": "In memory, pinned",
  "En pause : le modèle attend votre réponse": "Paused: the model is waiting for your answer",
  "En une ligne": "In one line",
  Enregistrer: "Save",
  "Enregistrer et démarrer": "Save and start",
  "Enregistrer les connecteurs MCP": "Save MCP connectors",
  "Enregistrer les paramètres du projet": "Save project settings",
  "Enregistrer sans activer": "Save without enabling",
  "Enregistrer sous": "Save as",
  "Enregistrer sous…": "Save as…",
  Enregistré: "Saved",
  "Enregistré.": "Saved.",
  Enregistrée: "Saved",
  "Entraînement LoRA/QLoRA, distillation, pruning (pile Python : Unsloth/PEFT)":
    "LoRA/QLoRA training, distillation, pruning (Python stack: Unsloth/PEFT)",
  "Entraînez des adaptateurs LoRA ou neutralisez les filtres de refus sur vos modèles locaux installés.":
    "Train LoRA adapters or neutralize refusal filters on your installed local models.",
  Entrée: "Enter",
  "Environnement de chat principal, exécution de code et prompts":
    "Main chat environment, code execution and prompts",
  "Environnement de travail du serveur distant": "Remote server workspace",
  Envoyer: "Send",
  "Envoyer ce message maintenant": "Send this message now",
  "Envoyer cette suite": "Send this follow-up",
  "Envoyer le message": "Send the message",
  "Envoyer maintenant": "Send now",
  Erreur: "Error",
  "Erreur copiée": "Error copied",
  "Estimation AirLLM sur ce PC — débit réel selon VRAM / RAM / disque":
    "AirLLM estimate on this PC — real speed depends on VRAM / RAM / disk",
  "Et ensuite ?": "What's next?",
  "Everything (démo)": "Everything (demo)",
  "Excellente qualité compressée par calibration.":
    "Excellent quality, compressed through calibration.",
  "Exception posée sur cette conversation ; les autres chats ne bougent pas.":
    "Exception set on this conversation; other chats are unchanged.",
  "Experts des N premières couches sur le CPU (-ncmoe N)":
    "Experts of the first N layers on the CPU (-ncmoe N)",
  "Expiré : affichez un nouveau QR.": "Expired: show a new QR.",
  "Explique la structure de ce projet": "Explain this project's structure",
  "Extension démo": "Demo extension",
  Extensions: "Extensions",
  "Extensions & Skills": "Extensions & Skills",
  "Extensions et connecteurs autorisés pour ce projet":
    "Extensions and connectors allowed for this project",
  Extrême: "Extreme",
  "Exécute du code Luau dans Studio.": "Runs Luau code in Studio.",
  "Exécuter cette action": "Run this action",
  "Exécuter des modèles plus gros que la VRAM disponible.":
    "Run models bigger than the available VRAM.",
  "Exécuter et travailler dans l'environnement du serveur distant":
    "Run and work in the remote server environment",
  "Exécutez un bloc de code depuis une réponse : la sortie du terminal ou la page rendue s'affichera ici.":
    "Run a code block from an answer: the terminal output or the rendered page will show here.",
  "Faites calculer le modèle par un PC plus puissant de votre réseau, en gardant tout le reste ici.":
    "Have a more powerful PC on your network compute the model, keeping everything else here.",
  "Famille MoE multimodale de Meta (texte + image). Scout (109B/17B actifs) et Maverick (400B/17B actifs).":
    "Meta's multimodal MoE family (text + image). Scout (109B/17B active) and Maverick (400B/17B active).",
  "Famille flagship multilingue (119+ langues), mode thinking hybride, dense et MoE. Apache 2.0.":
    "Multilingual flagship family (119+ languages), hybrid thinking mode, dense and MoE. Apache 2.0.",
  "Famille multimodale de dernière génération (texte, image, audio). Architecture encoder-free unifiée avec function calling natif.":
    "Latest-generation multimodal family (text, image, audio). Unified encoder-free architecture with native function calling.",
  "Fenêtre de contexte": "Context window",
  Fermer: "Close",
  "Fermer ce suivi": "Close this tracker",
  "Fermer l'alerte": "Close the alert",
  "Fermer l'espace de travail": "Close the workspace",
  "Fermer l'onglet": "Close tab",
  "Fermer la fenêtre la place dans la zone de notification et conserve le service actif. Utilisez":
    "Closing the window puts it in the notification area and keeps the service running. Use",
  "Fermer le détail": "Close details",
  "Fermer le détail du contexte": "Close context details",
  "Fermer les paramètres du projet": "Close project settings",
  "Fiche oubliée": "Note forgotten",
  "Fichier Batch au format JSONL (1 requête par ligne avec custom_id) :":
    "Batch file in JSONL format (1 request per line with custom_id):",
  "Fichier binaire : il ne s'affiche pas ici.": "Binary file: it is not shown here.",
  "Fichier de poids du modèle.": "Model weight file.",
  "Fichier de session": "Session file",
  Fichiers: "Files",
  "Fichiers temporaires": "Temporary files",
  "Filtrer par année de sortie": "Filter by release year",
  "Fin ou échec du téléchargement d'un modèle.": "End or failure of a model download.",
  "Flagship 70B de Meta exécutable en local sur machine modeste via le streaming de couches AirLLM.":
    "Meta's 70B flagship runnable locally on a modest machine through AirLLM layer streaming.",
  "FlexGen : streaming SSD orchestré (mmap seul = lent)":
    "FlexGen: orchestrated SSD streaming (mmap alone = slow)",
  "Fluidité Maximale": "Maximum smoothness",
  "Force une sortie JSON valide": "Forces a valid JSON output",
  "Forcer quand même": "Force anyway",
  "Forcer un workflow": "Force a workflow",
  "Format étranger, entièrement déclaratif : converti sans perte à l'installation.":
    "Foreign format, fully declarative: converted losslessly at install.",
  Français: "Français",
  "Garde les experts d'un modèle MoE (GLM, Qwen3-MoE, DeepSeek) en RAM et l'attention sur le GPU. Fait tourner d'énormes modèles sur une petite carte, bien plus vite que le streaming SSD.":
    "Keeps a MoE model's experts (GLM, Qwen3-MoE, DeepSeek) in RAM and attention on the GPU. Runs huge models on a small card, much faster than SSD streaming.",
  "Garde une petite réserve de VRAM ; accepte qu'une partie du modèle passe par la RAM si elle a de la place.":
    "Keeps a small VRAM reserve; accepts part of the model going through RAM if it has room.",
  "Glissez vos documents ici, ou cliquez pour choisir":
    "Drag your documents here, or click to choose",
  "Go. Nécessite une extension de mémoire.": "GB. Needs a memory upgrade.",
  "Guide de choix de la quantification": "Quantization selection guide",
  Génération: "Generation",
  "Génération d'images": "Image generation",
  "Génération de texte + appels d'outils (agent)": "Text generation + tool calls (agent)",
  "Gérer les modèles": "Manage models",
  "Gérer vos modèles locaux, ouvrir le dossier et sélection rapide":
    "Manage your local models, open the folder and quick selection",
  "Haute fidélité (Q5/Q6/Q8)": "High fidelity (Q5/Q6/Q8)",
  "Hauteur du panneau du bas": "Bottom panel height",
  "Historique des lots": "Batch history",
  "Hors de portée de ce moteur": "Out of this engine's reach",
  "Hybrid Mamba2-Transformer MoE (31.6B total, ~3.6B actifs) pour workflows agentiques à 1M tokens.":
    "Hybrid Mamba2-Transformer MoE (31.6B total, ~3.6B active) for 1M-token agentic workflows.",
  "Hôte / IP": "Host / IP",
  "Identifiant sur l'autre PC": "Login on the other PC",
  "Idéal pour faire tourner un gros modèle avec peu de mémoire.":
    "Ideal to run a big model with little memory.",
  "Idéal si vous avez 16-32 Go de mémoire.": "Ideal if you have 16-32 GB of memory.",
  "Idéal si vous êtes un peu juste en mémoire.": "Ideal if you are a bit short on memory.",
  "Ignorer cette notification": "Dismiss this notification",
  "Il nomme les conversations d'après leur sujet, pour qu'une liste se lise. Par défaut, c'est le modèle déjà chargé. Avec « Aucun », le titre reste la première phrase.":
    "It names conversations after their topic, so a list reads well. By default, it is the model already loaded. With “None”, the title stays the first sentence.",
  "Ils seront joints au message : images, PDF, textes, code…":
    "They will be attached to the message: images, PDFs, texts, code…",
  Image: "Image",
  "Image agrandie": "Enlarged image",
  "Image en cours de création": "Image being created",
  "Image, vidéo, audio, musique, 3D et édition multimodale":
    "Image, video, audio, music, 3D and multimodal editing",
  Images: "Images",
  "Importer ZIP…": "Import ZIP…",
  "Importer des fichiers": "Import files",
  "Importer un Morph ou un Skill directement depuis une archive ZIP":
    "Import a Morph or a Skill directly from a ZIP archive",
  "Imposer un skill ou un outil pour cette demande": "Force a skill or a tool for this request",
  "Impossible de charger cette note.": "Cannot load this note.",
  "Inactif : seuls les modèles tenant dans ce PC sont proposés en téléchargement local.":
    "Off: only models that fit this PC are offered for local download.",
  "Indexer des documents (RAG)": "Index documents (RAG)",
  "Indiquez ce qu'il faut modifier ou supprimer…": "Say what to change or delete…",
  "Inférence distribuée": "Distributed inference",
  "Installation à autoriser": "Installation to authorize",
  Installer: "Install",
  "Installer des modèles dans le Marketplace": "Install models from the Marketplace",
  "Installer et démarrer": "Install and start",
  "Installer le dépôt complet": "Install the whole repository",
  "Installer le runtime": "Install the runtime",
  "Installer sur cet appareil": "Install on this device",
  "Installer sur cet appareil demande l'application de bureau.":
    "Installing on this device requires the desktop app.",
  "Installer un Morph, un Skill ou un Noyau depuis un dépôt, un dossier ou une archive":
    "Install a Morph, a Skill or a Core from a repository, a folder or an archive",
  "Installer une extension": "Install an extension",
  "Installer une extension (dépôt, dossier ou ZIP)":
    "Install an extension (repository, folder or ZIP)",
  "Installer…": "Install…",
  Installé: "Installed",
  Installée: "Installed",
  "Intensité en direct (serveur en cours — sans redémarrage) :":
    "Live strength (server running — no restart):",
  Intermédiaire: "Balanced",
  Intégré: "Built-in",
  "J'accepte la décharge et confirme utiliser cette option pour la cybersécurité légale.":
    "I accept the waiver and confirm I use this option for lawful cybersecurity.",
  "JSON des connecteurs MCP": "MCP connectors JSON",
  "JSON invalide — attendu un objet dont les valeurs sont des chaînes.":
    "Invalid JSON — expected an object whose values are strings.",
  'JSON invalide — attendu un objet, ex. { "API_KEY": "…" }':
    'Invalid JSON — expected an object, e.g. { "API_KEY": "…" }',
  "Je certifie utiliser cette fonctionnalité dans un cadre légal de recherche ou de pentest autorisé.":
    "I certify I use this feature within a lawful research or authorized pentest framework.",
  "Je comprends que cette action est irréversible et peut modifier le système":
    "I understand this action is irreversible and may modify the system",
  "Je suis conscient·e et j'accepte la responsabilité": "I am aware and accept responsibility",
  "Je vais noter ce format dans le contexte du projet. Selon votre choix, il suivra le projet, votre compte, ou restera sur cet ordinateur.":
    "I will note this format in the project context. Depending on your choice, it will follow the project, your account, or stay on this computer.",
  "Jeton d'accès": "Access token",
  "Jetons lus d'un coup quand le modèle lit votre message, l'historique et les outils. Plus grand = lecture plus rapide des longues demandes, un peu plus de VRAM. Ne change pas la vitesse à laquelle il écrit.":
    "Tokens read at once when the model reads your message, the history and the tools. Larger = faster reading of long requests, a bit more VRAM. Does not change how fast it writes.",
  Joindre: "Attach",
  "Joindre au message": "Attach to message",
  "Joindre des fichiers au message": "Attach files to the message",
  "Joindre uniquement des fichiers. Le modèle chargé ne sait pas analyser d'images — il lui faudrait un fichier « mmproj » à côté de ses poids ; chargez un modèle multimodal pour les joindre aussi.":
    "Attach files only. The loaded model cannot analyze images — it would need an “mmproj” file next to its weights; load a multimodal model to attach them too.",
  Journal: "Log",
  "Journaux d'Entraînement": "Training logs",
  "L'agent IA aura une interdiction absolue d'accéder, de lire ou de modifier les fichiers correspondant à ces motifs.":
    "The AI agent will be strictly forbidden to access, read or modify files matching these patterns.",
  "L'application n'est qu'un outil et": "The app is only a tool and",
  "L'hôte affiche maintenant un code à 6 chiffres, avec le nom de ce poste. Saisissez-le ici : il expire après 2 minutes.":
    "The host now shows a 6-digit code, with this machine's name. Enter it here: it expires after 2 minutes.",
  "L'icône de l'application porte une barre de progression : c'est le seul moyen de suivre un téléchargement sans rouvrir la fenêtre. Indépendant des bannières.":
    "The app icon carries a progress bar: the only way to follow a download without reopening the window. Independent of banners.",
  "L'oblitération des contraintes de refus est dédiée **exclusivement au pentesting d'infrastructure encadré et à la recherche en cybersécurité**.":
    "Refusal-constraint obliteration is meant **exclusively for supervised infrastructure pentesting and cybersecurity research**.",
  "La clé est vide.": "The key is empty.",
  "La conversation utilise de nouveau le modèle de ce PC.":
    "The conversation uses this PC's model again.",
  "La fenêtre est plus petite que la conversation": "The window is smaller than the conversation",
  "La génération n'a pas abouti.": "Generation did not complete.",
  "La mémoire de la conversation, en VRAM. Q8 la divise par deux sans perte visible : deux fois plus de contexte sur la même carte. Q4 la divise par quatre, avec un peu de précision en moins sur les longs échanges. La vitesse d'écriture ne change presque pas.":
    "The conversation's memory, in VRAM. Q8 halves it with no visible loss: twice the context on the same card. Q4 divides it by four, with a bit less precision on long exchanges. Writing speed barely changes.",
  "La mémoire est vide.": "Memory is empty.",
  "La mémoire libre est vérifiée avant chaque chargement, et le moteur garde la réserve choisie libre quand il dimensionne le contexte. Un modèle qui ne la respecte pas n'est pas chargé : une fenêtre l'explique.":
    "Free memory is checked before each load, and the engine keeps the chosen reserve free when it sizes the context. A model that doesn't respect it is not loaded: a window explains why.",
  "La passerelle sur votre machine": "The gateway on your machine",
  "La quantification compresse le modèle pour tourner localement avec fluidité sans saturer votre mémoire vive (RAM) ou carte graphique (VRAM).":
    "Quantization compresses the model so it runs smoothly locally without saturating your RAM or graphics card (VRAM).",
  "La soumission réelle vers un fournisseur n'est pas encore implémentée.":
    "Real submission to a provider is not implemented yet.",
  "La version": "Version",
  "La vérification a échoué sans détail fourni par le système.":
    "The check failed with no detail from the system.",
  "Laisse le modèle décider": "Let the model decide",
  "Lancer avec AirLLM": "Run with AirLLM",
  "Lancer l'oblitération": "Start obliteration",
  Langue: "Language",
  "Langue de l'interface": "Interface language",
  "Langue des réponses": "Answer language",
  "Largeur du panneau latéral": "Side panel width",
  "Le bouton vérifie si une version plus récente existe sur GitHub.":
    "The button checks whether a newer version exists on GitHub.",
  "Le catalogue se met à jour automatiquement toutes les heures":
    "The catalog updates automatically every hour",
  "Le certificat est généré par cette machine, donc les postes clients afficheront un avertissement au premier contact. C'est attendu : cette empreinte est ce qui permet de vérifier qu'ils parlent bien à":
    "The certificate is generated by this machine, so client devices will show a warning on first contact. That's expected: this fingerprint lets them check they are really talking to",
  "Le changement de niveau depuis l'interface arrive avec le journal d'approbations ; les demandes d'outils restent confirmées au cas par cas d'ici là.":
    "Changing the level from the interface comes with the approval log; tool requests stay confirmed case by case until then.",
  "Le chargement ne respecte pas la prudence choisie dans Réglages → Performance. Choisissez une version plus légère du modèle, un contexte plus court, ou un niveau de prudence moins strict.":
    "The load does not respect the caution chosen in Settings → Performance. Pick a lighter version of the model, a shorter context, or a less strict caution level.",
  "Le dossier de la conversation, en lecture.": "The conversation folder, read-only.",
  "Le fil complet est dans l'onglet Tâches": "The full thread is in the Tasks tab",
  "Le modèle a été déchargé de la mémoire après une longue inactivité.":
    "The model was unloaded from memory after a long inactivity.",
  "Le modèle chargé ne sait pas appeler d'outils": "The loaded model cannot call tools",
  "Le modèle de code 32B spécialisé pour le développement logiciel long-horizon.":
    "The 32B code model specialized in long-horizon software development.",
  "Le modèle doit tenir entièrement dans la VRAM en laissant la réserve ci-dessous libre. Sinon, il n'est pas chargé.":
    "The model must fit entirely in VRAM while leaving the reserve below free. Otherwise, it is not loaded.",
  "Le modèle décide s'il faut un plan, et l'exécute le cas échéant":
    "The model decides whether a plan is needed, and runs it if so",
  "Le modèle enchaîne sans rendre la main jusqu'à ce que les conditions soient remplies":
    "The model keeps going without handing back until the conditions are met",
  "Le modèle joue un utilisateur qui essaie l'application, l'installation ou la page":
    "The model plays a user trying the app, the installation or the page",
  "Le modèle le lira à sa prochaine étape, sans attendre la fin":
    "The model will read it at its next step, without waiting for the end",
  "Le modèle n'aura plus à demander dans cette conversation, sauf pour installer quelque chose. La tâche continue sans interruption.":
    "The model will no longer need to ask in this conversation, except to install something. The task continues without interruption.",
  "Le modèle ne voit et n'appelle que les outils cochés. Décochez ceux qu'il ne doit pas pouvoir utiliser, par exemple ceux qui suppriment ou écrasent.":
    "The model only sees and calls the ticked tools. Untick those it must not use, for example those that delete or overwrite.",
  "Le modèle quitte la mémoire après 30 minutes sans utilisation. Un message, ou n'importe quelle action dans l'application, relance le décompte.":
    "The model leaves memory after 30 minutes without use. A message, or any action in the app, restarts the countdown.",
  "Le modèle raisonne davantage": "The model reasons more",
  "Le modèle réfléchit avant de répondre": "The model thinks before answering",
  "Le modèle répond": "The model answers",
  "Le modèle utilisé automatiquement par la synthèse vocale quand aucune voix n'est choisie dans le Studio. Le choix reste modifiable pour une génération ponctuelle.":
    "The model used automatically by speech synthesis when no voice is chosen in the Studio. The choice stays editable for a one-off generation.",
  "Le modèle utilisé par défaut pour la génération et retouche d'images (texte vers image, illustrations du chat, Studio).":
    "The default model for image generation and editing (text to image, chat illustrations, Studio).",
  "Le modèle vous demande quelque chose": "The model is asking you something",
  "Le mot de passe doit comporter au moins 8 caractères.":
    "The password must have at least 8 characters.",
  "Le mot de passe est enregistré dans ce lien — il ne sera ni affiché ni replacé ailleurs. Ne transmettez un tel lien qu'à vos propres machines.":
    "The password is stored in this link — it won't be shown or reused elsewhere. Only share such a link with your own machines.",
  "Le mot de passe est généré au premier démarrage de la passerelle.":
    "The password is generated on the gateway's first start.",
  "Le moteur choisi calcule les reponses. Le runtime integre charge du GGUF ; une extension peut en apporter un autre, avec ses propres formats de poids. Un seul est actif a la fois.":
    "The chosen engine computes the answers. The built-in runtime loads GGUF; an extension can bring another one, with its own weight formats. Only one is active at a time.",
  "Le moteur de conversation local ne charge pas ce dépôt. Gardé ici pour pouvoir libérer l'espace disque.":
    "The local chat engine does not load this repository. Kept here so you can free the disk space.",
  "Le moteur tourne avec": "The engine runs with",
  "Le moteur unique qui exécute vos modèles GGUF en local. Locaryn le télécharge et le maintient à jour (":
    "The single engine that runs your GGUF models locally. Locaryn downloads it and keeps it up to date (",
  "Le navigateur intégré s'ouvre dans l'application de bureau.":
    "The built-in browser opens in the desktop app.",
  "Le nom est celui que l'appareil se donne. Si ce n'est pas le vôtre, refusez.":
    "The name is the one the device gives itself. If it isn't yours, refuse.",
  "Le nom ne peut contenir que des lettres, des chiffres, « - » et « _ ».":
    "The name can only contain letters, digits, “-” and “_”.",
  "Le noyau décide de la mémoire, des skills et du fournisseur de cette conversation. Vous pouvez changer d'avis à chaque nouvelle conversation — le noyau Locaryn n'est jamais remplacé.":
    "The core decides this conversation's memory, skills and provider. You can change your mind with each new conversation — the Locaryn core is never replaced.",
  "Le noyau natif : vos providers Locaryn, vos règles, vos outils.":
    "The native core: your Locaryn providers, your rules, your tools.",
  "Le petit modèle relit les deux fils": "The small model rereads both threads",
  "Le plus puissant modèle Qwen 2.5 de 72B exécutable localement avec ~4 Go de VRAM.":
    "The most powerful 72B Qwen 2.5 model, runnable locally with ~4 GB of VRAM.",
  "Le plus sûr est de reprendre le même modèle que la dernière fois — ou un modèle dont le contexte est plus grand. Et si c'est le réglage de contexte qui a baissé, le remonter suffit : changer de modèle n'est pas obligatoire.":
    "The safest is to use the same model as last time — or a model with a larger context. And if the context setting went down, raising it is enough: changing models is not required.",
  "Le résultat d'un bloc de code exécuté : sortie ou page rendue.":
    "The result of a code block that ran: output or rendered page.",
  "Le script d'oblitération modifie directement les tenseurs d'activation du modèle pour supprimer le blocage des réponses. Cet outil est destiné **exclusivement à la recherche en cybersécurité, aux tests d'intrusion (pentesting encadré) et à l'audit de robustesse des LLM**.":
    "The obliteration script directly modifies the model's activation tensors to remove answer blocking. This tool is meant **exclusively for cybersecurity research, penetration testing (supervised pentesting) and LLM robustness audits**.",
  "Le serveur auquel ce poste est connecté utilise cette extension, et elle agit sur chaque machine : elle a besoin de tourner sur celle-ci pour s'en occuper.":
    "The server this machine is connected to uses this extension, and it acts on each machine: it needs to run on this one to take care of it.",
  "Le serveur n'indique pas d'où installer cette extension.":
    "The server does not say where to install this extension from.",
  "Le service n'a pas renvoyé d'image QR.": "The service did not return a QR image.",
  "Lecture d'images via projecteur mmproj": "Image reading through an mmproj projector",
  "Lecture de ses modèles…": "Reading its models…",
  "Lecture des archives…": "Reading archives…",
  "Lecture des modèles disponibles et de ce que votre PC peut faire tourner. Vos modèles déjà installés restent utilisables pendant ce temps.":
    "Reading the available models and what your PC can run. Your installed models stay usable meanwhile.",
  "Lecture des outils…": "Reading tools…",
  "Lecture du catalogue…": "Reading the catalog…",
  "Lecture et gestion d'agendas.": "Calendar reading and management.",
  "Lecture/écriture de fichiers avec contrôle d'accès configurable.":
    "File read/write with configurable access control.",
  Les: "The",
  "Les deux modèles à la fois :": "Both models at once:",
  "Les extensions (Image, Musique, Vidéo, 3D, Voix, etc.) contribuent dynamiquement leurs propres onglets et interfaces.":
    "Extensions (Image, Music, Video, 3D, Voice, etc.) dynamically add their own tabs and interfaces.",
  "Les extensions actives ajoutent leurs propres outils et interfaces multimodales.":
    "Active extensions add their own tools and multimodal interfaces.",
  "Les marketplaces Claude Code sont des dépôts contenant":
    "Claude Code marketplaces are repositories containing",
  "Les modifications s'appliquent au prochain redémarrage du moteur (nouvelle session ou reload du modèle).":
    "Changes apply at the next engine restart (new session or model reload).",
  "Les moteurs d'exécution s'adaptent automatiquement aux plugins et extensions installés. Chaque modalité (image, vidéo, voix, musique, 3D, LLM) est portée par son moteur dédié.":
    "Execution engines adapt automatically to installed plugins and extensions. Each modality (image, video, voice, music, 3D, LLM) has its dedicated engine.",
  "Les mots de passe ne correspondent pas.": "Passwords do not match.",
  "Les notices complètes sont livrées dans": "Full notices are shipped in",
  "Les outils qu'elle a le droit d'appeler, séparés par des virgules (generate_image, generate_speech, read_file…). Vide : tout ce que l'application propose.":
    "The tools it may call, comma-separated (generate_image, generate_speech, read_file…). Empty: everything the app offers.",
  "Les pièces jointes partent à la fin de la réponse":
    "Attachments are sent at the end of the answer",
  "Les poids de modèles, les moteurs et les fichiers temporaires vivent ici. Placez-le sur un disque avec de l'espace : une seule famille de modèles dépasse souvent 20 Go.":
    "Model weights, engines and temporary files live here. Put it on a disk with space: a single model family often exceeds 20 GB.",
  "Les sous-agents que le modèle lance, les plans et les téléchargements apparaissent ici pendant qu'ils tournent.":
    "Sub-agents the model launches, plans and downloads show here while they run.",
  "Les vieux échanges deviennent un résumé, les derniers restent":
    "Old exchanges become a summary, the latest stay",
  "Licences open-source": "Open-source licenses",
  "Lien copié": "Link copied",
  "Lier le bouton à une fonction": "Bind the button to a function",
  "Lire ce message en entier": "Read this message in full",
  "Lire, chercher et manipuler des dépôts Git.": "Read, search and manipulate Git repositories.",
  "Lire, extraire, créer, fusionner ou remplir des PDF.":
    "Read, extract, create, merge or fill PDFs.",
  "Listé pour la recherche : rien dans ce paquet ne peut tourner dans Locaryn.":
    "Listed for search: nothing in this package can run in Locaryn.",
  "Lit le code d'un script.": "Reads a script's code.",
  "Llama 3.1 70B customisé par NVIDIA pour des réponses plus utiles et performantes.":
    "Llama 3.1 70B customized by NVIDIA for more helpful and capable answers.",
  "Locaryn (cœur)": "Locaryn (core)",
  "Locaryn est à jour": "Locaryn is up to date",
  "Longueur maximale d'une réponse": "Maximum answer length",
  "Lu pendant la tâche": "Read during the task",
  "En attente de votre choix…": "Waiting for your choice…",
  "Légèrement plus lourd que Q4_K_M pour un gain subtil.":
    "Slightly heavier than Q4_K_M for a subtle gain.",
  "Légères (Q2/Q3/IQ)": "Light (Q2/Q3/IQ)",
  "Mac Apple Silicon (32 Go unifiés)": "Apple Silicon Mac (32 GB unified)",
  "Maintenir la jauge pour compresser la conversation.":
    "Hold the gauge to compress the conversation.",
  "Maintenir pour compresser le contexte": "Hold to compress the context",
  "Marketplace ajoutée. Lancez « Actualiser » pour la lire.":
    "Marketplace added. Click “Refresh” to read it.",
  "Marketplace des morphs, skills et extensions": "Marketplace for morphs, skills and extensions",
  Masquer: "Hide",
  "Masquer les détails": "Hide details",
  "Masquer les détails ▲": "Hide details ▲",
  Maturité: "Maturity",
  "Maximum inconnu tant qu'aucun modèle n'est chargé : la place dépend du modèle qui sera chargé. Les jetons utilisés restent comptés, ~":
    "Maximum unknown while no model is loaded: the room depends on the model that will be loaded. Used tokens are still counted, ~",
  "Maximum — toutes les couches sur GPU": "Maximum — all layers on GPU",
  "Mes modèles installés": "My installed models",
  "Mettre à jour": "Update",
  "Mettre à jour le runtime": "Update the runtime",
  "Mise à jour": "Update",
  "Mise à jour dispo · v": "Update available · v",
  "Mise à jour disponible, espace disque bas dans le dossier des modèles.":
    "Update available, low disk space in the models folder.",
  "Mise à jour en cours…": "Updating…",
  "Mise à jour en lot annulée": "Batch update cancelled",
  "Mise à jour en lot terminée": "Batch update finished",
  "Mise à jour…": "Updating…",
  "Mises à jour": "Updates",
  "MoE 1T paramètres, architecture frontier pour orchestration multi-agents. Cloud uniquement via Ollama.":
    "1T-parameter MoE, frontier architecture for multi-agent orchestration. Cloud only via Ollama.",
  "MoE 2,8T paramètres, fenêtre de contexte 1M tokens, multimodal natif. Nécessite un compte Ollama cloud (Pro/Max).":
    "2.8T-parameter MoE, 1M-token context window, native multimodal. Needs an Ollama cloud account (Pro/Max).",
  "MoE 30B-A3B ultra-rapide avec contexte 198k pour raisonnement efficient.":
    "Ultra-fast 30B-A3B MoE with 198k context for efficient reasoning.",
  "MoE flagship 671B (37B actifs/token) pour le raisonnement général de pointe.":
    "671B flagship MoE (37B active/token) for cutting-edge general reasoning.",
  "MoE spécialisé pour le code et l'ingénierie logicielle (16B Lite & 236B Full).":
    "MoE specialized in code and software engineering (16B Lite & 236B Full).",
  "Mode aperçu navigateur : l'updater natif est désactivé.":
    "Browser preview mode: the native updater is disabled.",
  "Mode aperçu navigateur : la mise à jour automatique est désactivée.":
    "Browser preview mode: automatic update is disabled.",
  "Mode de connexion": "Connection mode",
  "Mode sans limite — responsabilité": "Unlimited mode — responsibility",
  "Modifications non enregistrées.": "Unsaved changes.",
  "Module sans interface personnalisée.": "Module without custom interface.",
  Modèle: "Model",
  "Modèle 12B développé avec NVIDIA pour contexte long.":
    "12B model developed with NVIDIA for long context.",
  "Modèle 22B spécialisé pour 80+ langages de programmation.":
    "22B model specialized in 80+ programming languages.",
  "Modèle 7B officiel iconique de Mistral AI.": "Mistral AI's iconic official 7B model.",
  "Modèle Local": "Local model",
  "Modèle TTS par défaut pour les notes vocales et le Studio audio.":
    "Default TTS model for voice notes and the audio Studio.",
  "Modèle agentic-coding MoE optimisé pour les workflows de développement (256k contexte natif).":
    "Agentic-coding MoE model optimized for development workflows (256k native context).",
  "Modèle compact et rapide 24B pour le code et le chat, ultra-fluide avec AirLLM sur GPU 2-4 Go.":
    "Compact and fast 24B model for code and chat, very smooth with AirLLM on a 2-4 GB GPU.",
  "Modèle conversationnel 9B chinois/anglais avec contexte 128k.":
    "9B Chinese/English chat model with 128k context.",
  "Modèle d'image par défaut": "Default image model",
  "Modèle d'un autre PC": "Model from another PC",
  "Modèle de diffusion par défaut pour le Studio et les illustrations du chat.":
    "Default diffusion model for the Studio and chat illustrations.",
  "Modèle de raisonnement 70B exécutable sur petit GPU (4 Go VRAM) grâce au chargement couche par couche AirLLM.":
    "70B reasoning model runnable on a small GPU (4 GB VRAM) thanks to AirLLM layer-by-layer loading.",
  "Modèle de raisonnement profond spécialisé mathématiques, logique et résolution de problèmes complexes.":
    "Deep reasoning model specialized in maths, logic and complex problem solving.",
  "Modèle des petites tâches": "Small tasks model",
  "Modèle draft pour accélérer la génération": "Draft model to speed up generation",
  "Modèle local": "Local model",
  "Modèle local haute vitesse de Google pour la programmation, l'analyse multimodale et l'exécution d'outils (function calling).":
    "Google's high-speed local model for programming, multimodal analysis and tool execution (function calling).",
  "Modèle multimodal 5.6B (texte + vision + audio/parole).":
    "5.6B multimodal model (text + vision + audio/speech).",
  "Modèle multimodal local optimisé pour l'exécution directe sur appareil (desktop/edge). Prise en charge du résumé, de la vision et du raisonnement rapide.":
    "Local multimodal model optimized for on-device execution (desktop/edge). Supports summarization, vision and fast reasoning.",
  "Modèle ouvert 14B de Microsoft aux performances de raisonnement exceptionnelles.":
    "Microsoft's open 14B model with exceptional reasoning performance.",
  "Modèle phare open-weight officiel 70B de Meta.":
    "Meta's official 70B open-weight flagship model.",
  "Modèle prêt pour le fine-tuning LoRA": "Model ready for LoRA fine-tuning",
  "Modèle trop lourd": "Model too heavy",
  "Modèle trop lourd pour être chargé": "Model too heavy to load",
  "Modèle vision-langage 3B dédié à l'OCR haute précision et token-efficient.":
    "3B vision-language model dedicated to high-precision, token-efficient OCR.",
  "Modèles (poids)": "Models (weights)",
  "Modèles en mémoire": "Models in memory",
  "Modèles généraux officiels de la suite Qwen 2.5 (0.5B à 72B).":
    "Official general models of the Qwen 2.5 suite (0.5B to 72B).",
  "Modèles légers ultra-performants de Google (variantes officielles 2B, 9B et 27B).":
    "Google's high-performance light models (official 2B, 9B and 27B variants).",
  "Modèles officiels Google spécialisés pour la complétion et la génération de code.":
    "Official Google models specialized in code completion and generation.",
  "Modèles officiels ultra-rapides et légers pour inférence locale.":
    "Official ultra-fast and light models for local inference.",
  "Modèles open-weight polyvalents de Meta (8B, 70B, 405B).":
    "Meta's versatile open-weight models (8B, 70B, 405B).",
  "Modèles raisonneurs officiels capables de réflexion logique étape par étape (1.5B à 671B).":
    "Official reasoning models capable of step-by-step logical thinking (1.5B to 671B).",
  "Mon compte": "My account",
  "Morph · ses connecteurs et skills, imposés au modèle":
    "Morph · its connectors and skills, forced on the model",
  "Morphs du catalogue :": "Catalog Morphs:",
  "Morphs, Skills, MCP, configuration moteurs, thèmes et sécurité":
    "Morphs, Skills, MCP, engine setup, themes and security",
  "Morphs, skills et connecteurs": "Morphs, skills and connectors",
  "Mot de passe (8 caractères minimum)": "Password (8 characters minimum)",
  "Mot de passe du tableau de bord": "Dashboard password",
  "Mot de passe sur l'autre PC": "Password on the other PC",
  "Moteur AirLLM : exécuter localement des modèles trop lourds pour ce PC":
    "AirLLM engine: run models too heavy for this PC locally",
  "Moteur d'IA local unifié — chat, agents, vision, RAG et génération d'images, sans dépendre du cloud.":
    "Unified local AI engine — chat, agents, vision, RAG and image generation, without relying on the cloud.",
  "Moteur d'Inférence": "Inference Engine",
  "Moteur d'inférence open-source : les gros modèles tournent sur un GPU 4 Go de VRAM en chargeant les couches une par une.":
    "Open-source inference engine: big models run on a 4 GB VRAM GPU by loading layers one at a time.",
  "Moteur de composition musicale et génération audio par diffusion sonore temporelle.":
    "Music composition and audio generation engine using temporal audio diffusion.",
  "Moteur de diffusion locale pour modèles SD 1.5, SDXL, Flux et retouche inpaint/outpaint sans dépendance cloud.":
    "Local diffusion engine for SD 1.5, SDXL, Flux models and inpaint/outpaint editing with no cloud dependency.",
  "Moteur de diffusion spatio-temporelle pour la génération et l'animation de vidéos locales.":
    "Spatio-temporal diffusion engine for local video generation and animation.",
  "Moteur de reconstruction et génération de maillages 3D et textures volumétriques.":
    "3D mesh and volumetric texture reconstruction and generation engine.",
  "Moteur de streaming couche par couche permettant d'exécuter des modèles géants sur GPU modeste (4 Go VRAM).":
    "Layer-by-layer streaming engine to run giant models on a modest GPU (4 GB VRAM).",
  "Moteur de synthèse vocale temps réel haute fidélité (80M/100M) et clonage vocal hors-ligne.":
    "High-fidelity real-time speech synthesis engine (80M/100M) and offline voice cloning.",
  "Moteur principal d'inférence GGUF local pour le chat, la programmation assistée, l'agentique et les modèles multimodaux.":
    "Main local GGUF inference engine for chat, assisted coding, agents and multimodal models.",
  "Moteurs de conversation (": "Chat engines (",
  "Mots déclenchant une escalade": "Words that trigger an escalation",
  "Multimodal officiel : analyse conjointe d'images et de textes.":
    "Official multimodal: joint analysis of images and texts.",
  Mémoire: "Memory",
  "Mémoire modifiée par instruction": "Memory changed by instruction",
  "Mémoire persistante sous forme de graphe de connaissances.":
    "Persistent memory as a knowledge graph.",
  "Mémoire vidée": "Memory cleared",
  "Mémoriser le mot de passe (trousseau du système)": "Remember the password (system keychain)",
  "Méthode d'Ablation": "Ablation method",
  "Ne pas ranger": "Don't file",
  "Ne refuse jamais. Prévient, puis charge — au prix d'un ralentissement sévère, voire d'un plantage.":
    "Never refuses. Warns, then loads — at the cost of a severe slowdown, or even a crash.",
  "Ne rien poser": "Set nothing",
  "Nettoyer les fichiers temporaires": "Clean up temporary files",
  "Remise à zéro": "Reset",
  "Cochez ce que vous voulez effacer. Le reste est gardé. L'application redémarre ensuite.":
    "Tick what you want to erase. Everything else is kept. The app then restarts.",
  "Réglages et conversations": "Settings and conversations",
  "Modèles téléchargés": "Downloaded models",
  "Moteurs et outils": "Engines and tools",
  "Images, voix et pièces jointes": "Images, voices and attachments",
  "Effacer la sélection…": "Erase selection…",
  "Effacer définitivement ?": "Erase permanently?",
  "Effacer et redémarrer": "Erase and restart",
  "Neutralisez les filtres de refus de n'importe quel modèle local via représentation vectorielle (Open Source Script).":
    "Neutralize the refusal filters of any local model through vector representation (Open Source Script).",
  "Nom (seulement si le JSON n'en contient pas)": "Name (only if the JSON has none)",
  "Nom de la source": "Source name",
  "Nom de la source (ex: notes-archi.md)": "Source name (e.g. notes-archi.md)",
  "Nom du connecteur MCP": "MCP connector name",
  "Nom du lot (ex: Indexation de 80 fichiers / Audit de sécurité)...":
    "Batch name (e.g. Indexing 80 files / Security audit)...",
  "Nommage, rangement et résumés courts sans interrompre le modèle principal.":
    "Naming, filing and short summaries without interrupting the main model.",
  "Non Recommandé": "Not recommended",
  "Non couvert par ce moteur (nécessiterait une pile séparée) :":
    "Not covered by this engine (would need a separate stack):",
  "Non exécutable": "Not runnable",
  "Non installé — requis pour discuter avec un modèle local":
    "Not installed — required to chat with a local model",
  "Non revendiqué": "Unclaimed",
  "Nouveau dossier enregistré. Les anciens fichiers sont restés sur place — les modèles déjà téléchargés n'apparaîtront plus tant qu'ils ne sont pas déplacés.":
    "New folder saved. Old files stayed in place — already downloaded models won't show until they are moved.",
  "Nouvelle conversation": "New conversation",
  "Nouvelle figure": "New figure",
  "Noyau alternatif installé.": "Alternative core installed.",
  "Noyau de la conversation": "Conversation core",
  "Objectif à atteindre": "Goal to reach",
  "Travail en équipe": "Team work",
  "Plusieurs sous-agents en parallèle, chacun sur le modèle qui convient ; la conversation relit et assemble":
    "Several sub-agents in parallel, each on the right model; the conversation reviews and assembles",
  "Options de la note vocale": "Voice note options",
  "Orchestration imposée, même si le modèle la juge inutile":
    "Forced orchestration, even if the model deems it useless",
  "Ou coller du texte": "Or paste text",
  "Outil en cours": "Tool running",
  Outils: "Tools",
  "Outils Flutter et Dart pour l'agent.": "Flutter and Dart tools for the agent.",
  "Outils de cette machine": "This machine's tools",
  "Ouvrez une conversation pour voir ses modifications.": "Open a conversation to see its changes.",
  "Ouvrez une conversation pour voir son dossier.": "Open a conversation to see its folder.",
  "Ouvrir dans l'espace de travail": "Open in the workspace",
  "Ouvrir dans le navigateur intégré": "Open in the built-in browser",
  "Ouvrir l'emplacement": "Open location",
  "Ouvrir l'espace de travail : navigateur, fichiers, terminal, modifications":
    "Open the workspace: browser, files, terminal, changes",
  "Ouvrir la version GGUF compatible": "Open the compatible GGUF version",
  "Ouvrir le dossier": "Open folder",
  "Ouvrir le dossier des modèles": "Open the models folder",
  "Ouvrir le studio d'oblitération de modèle dans le menu Entraînement":
    "Open the model obliteration studio in the Training menu",
  "Ouvrir le tableau de bord": "Open the dashboard",
  "Ouvrir le tableau de bord dans le navigateur": "Open the dashboard in the browser",
  "Ouvrir le terminal et les journaux": "Open the terminal and logs",
  "Ouvrir les paramètres de génération du modèle actif":
    "Open the active model's generation settings",
  "Ouvrir les réglages": "Open settings",
  "Ouvrir les réglages de l'application": "Open the app settings",
  "Ouvrir les réglages de performance et de permissions":
    "Open performance and permission settings",
  "Ouvrir un dossier local": "Open a local folder",
  "Ouvrir une conversation": "Open a conversation",
  "Page précédente": "Previous page",
  "Page web": "Web page",
  "PagedAttention / vLLM (serveur GPU séparé)": "PagedAttention / vLLM (separate GPU server)",
  "Paire de clés": "Key pair",
  "Par défaut l'application ne pose rien devant le modèle : il répond avec son propre caractère, exactement comme lancé hors d'elle. Écrivez ici ce que vous voulez qu'il soit — un compagnon, un correcteur, un spécialiste d'un domaine — et ce texte ouvrira chaque conversation.":
    "By default the app sets nothing before the model: it answers with its own personality, exactly as if run outside it. Write here what you want it to be — a companion, a proofreader, a domain specialist — and this text will open every conversation.",
  Paramètres: "Settings",
  "Paramètres & Profil": "Settings & Profile",
  "Paramètres de génération du modèle": "Model generation settings",
  "Paramètres du chat": "Chat Settings",
  "Paramètres du projet": "Project settings",
  Parcourir: "Browse",
  "Pas de LaTeX sur ce poste.": "No LaTeX on this machine.",
  "Pas de clé": "No key",
  "Pas de description fournie.": "No description provided.",
  "Passer cette conversation en Autonome": "Switch this conversation to Autonomous",
  "Passerelle de démonstration": "Demo gateway",
  "Passerelle technique d'outils pour les modèles de langage":
    "Technical tool gateway for language models",
  "Performance et permissions": "Performance and permissions",
  "Permet d'inspecter les tables et schémas SQL pour ce projet.":
    "Lets you inspect SQL tables and schemas for this project.",
  "Permet de tester de grands modèles sur très petit matériel.":
    "Lets you test big models on very small hardware.",
  "Permissions de la conversation": "Conversation permissions",
  "Permissions des nouvelles conversations": "Permissions for new conversations",
  Personnalisé: "Custom",
  "Personnalité et ton": "Personality and tone",
  "Petites tâches": "Small tasks",
  "Petites tâches, voix et images": "Small tasks, voice and images",
  "Pièces jointes des chats": "Chat attachments",
  "Plan par étapes": "Step-by-step plan",
  "Plein écran": "Full screen",
  "Plugin de démonstration — aperçu avant installation.":
    "Demo plugin — preview before installing.",
  "Plus récents": "Newest",
  Portée: "Scope",
  "Posez votre question à Locaryn…": "Ask Locaryn…",
  "Posée par": "Asked by",
  "Pour PC modestes ou cartes 4-8 Go.": "For modest PCs or 4-8 GB cards.",
  "Pour PC portables ou configurations 8 Go.": "For laptops or 8 GB setups.",
  "Pour pouvoir appliquer le script d'oblitération, vous devez au préalable **télécharger et installer un modèle local** (depuis le Marketplace de Modèles).":
    "To apply the obliteration script, you must first **download and install a local model** (from the Model Marketplace).",
  "Pour un téléphone sur le même Wi‑Fi. Le QR porte l'adresse locale et l'empreinte du certificat ; mDNS évite la saisie.":
    "For a phone on the same Wi‑Fi. The QR carries the local address and the certificate fingerprint; mDNS avoids typing.",
  "Pour éviter toute configuration à vos collègues, faites-leur scanner le QR du panneau d'appairage : il porte l'adresse et cette empreinte. Il n'y a aucun code à saisir.":
    "To spare your colleagues any setup, have them scan the QR of the pairing panel: it carries the address and this fingerprint. There is no code to type.",
  "Première phrase": "First sentence",
  "Presse-papiers illisible (permission refusée) — collez le lien à la main (Ctrl+V).":
    "Clipboard unreadable (permission denied) — paste the link by hand (Ctrl+V).",
  "Presse-papiers inaccessible — collez le lien à la main (Ctrl+V).":
    "Clipboard inaccessible — paste the link by hand (Ctrl+V).",
  "Privilégiez Q6_K face à Q8_0 pour économiser 20% d'espace sans perte perceptible.":
    "Prefer Q6_K over Q8_0 to save 20% of space with no noticeable loss.",
  "Profil en cours": "Current profile",
  "Profil enregistré": "Profile saved",
  "Profil local": "Local profile",
  Projets: "Projects",
  "Projets de code personnels et scolaires.": "Personal and school code projects.",
  "Proposée à l'ouverture d'une conversation. Laissez vide pour commencer sur une page blanche.":
    "Offered when opening a conversation. Leave empty to start on a blank page.",
  "Prudence au chargement d'un modèle": "Caution when loading a model",
  "Préparation de l'écoute…": "Preparing playback…",
  "Préparation du code…": "Preparing the code…",
  "Préparation…": "Preparing…",
  "Prépare un fichier de requêtes au format JSONL pour un traitement par lots. La soumission réelle vers un fournisseur (OpenAI, Anthropic, DeepSeek) ou vers le moteur local n'est pas encore implémentée.":
    "Prepares a JSONL request file for batch processing. Real submission to a provider (OpenAI, Anthropic, DeepSeek) or to the local engine is not implemented yet.",
  "Préparer un lot de traitement (JSONL)": "Prepare a processing batch (JSONL)",
  "Prête à être écoutée": "Ready to play",
  "Publication du point d'accès": "Publishing the access point",
  "Python 3.12 et Node 22 sont installés ici.": "Python 3.12 and Node 22 are installed here.",
  "Python introuvable — installez Python 3.10+ (Paramètres → Système).":
    "Python not found — install Python 3.10+ (Settings → System).",
  "Q3_K / IQ (Ultra léger)": "Q3_K / IQ (Ultra light)",
  "Q4_K_M (Recommandé)": "Q4_K_M (Recommended)",
  "Q6_K / Q8_0 (Qualité max)": "Q6_K / Q8_0 (Max quality)",
  "QR de connexion": "Connection QR",
  "Quand prévenir": "When to notify",
  "Quelque chose est cassé": "Something is broken",
  "Quelque chose est cassé dans cette conversation": "Something is broken in this conversation",
  "Qui doit le voir": "Who should see it",
  "Qui la voit": "Who sees it",
  "Quitter Locaryn": "Quit Locaryn",
  "Quitter le mode éphémère et ouvrir une conversation normale":
    "Leave ephemeral mode and open a normal conversation",
  "Ranger cette conversation dans": "File this conversation in",
  "Ranger dans": "File in",
  "Rangez d'un geste": "File in one move",
  "Recevoir les pré-versions expérimentales de l'application Locaryn pour tester les nouvelles fonctionnalités avant leur sortie officielle.":
    "Receive experimental pre-releases of the Locaryn app to test new features before their official release.",
  "Recharger le modèle maintenant": "Reload the model now",
  "Recherche d'images": "Image search",
  "Recherche en cours…": "Searching…",
  "Recherche sur le web et extraction de contenu.": "Web search and content extraction.",
  "Recherche web": "Web search",
  "Rechercher dans les archives": "Search the archives",
  "Rechercher parmi les modèles (Gemma 4, Kimi K3, MiMo, GLM 5.2, DeepSeek-R1, Qwen2.5...)":
    "Search models (Gemma 4, Kimi K3, MiMo, GLM 5.2, DeepSeek-R1, Qwen2.5...)",
  "Rechercher parmi vos modèles installés…": "Search your installed models…",
  "Rechercher une conversation ou un projet…": "Search a conversation or a project…",
  "Rechercher une conversation par titre ou projet…": "Search a conversation by title or project…",
  "Recommandées (": "Recommended (",
  "Refusez ce qui n'est pas nécessaire : l'extension se charge quand même, sans la fonctionnalité concernée.":
    "Refuse what isn't needed: the extension still loads, without the feature concerned.",
  "Rejoue la demande jusqu'à ce qu'elle se vérifie (2 à 5 fois)":
    "Replays the request until it checks out (2 to 5 times)",
  "Relais actif": "Relay active",
  "Relancé après échec de la vérification": "Restarted after the check failed",
  "Reliez ce profil à un serveur privé uniquement si vous souhaitez synchroniser ou exécuter des tâches à distance. Sinon, le mode local reste actif.":
    "Link this profile to a private server only if you want to sync or run tasks remotely. Otherwise, local mode stays active.",
  "Relire la liste chez le fournisseur": "Reload the list from the provider",
  "Relire le diff": "Review the diff",
  "Relire les changements du projet : bugs, sécurité, simplifications":
    "Review the project's changes: bugs, security, simplifications",
  "Relisez ce qui sera lancé sur cet ordinateur : rien ne tourne avant votre accord.":
    "Review what will run on this computer: nothing runs before you agree.",
  "Relit un diff et signale ce qui casse.": "Reviews a diff and reports what breaks.",
  "Remettre la conversation dans sa liste": "Put the conversation back in its list",
  "Remis — lu à la prochaine étape": "Delivered — read at the next step",
  Renommer: "Rename",
  "Renseignez votre identifiant et votre mot de passe.": "Enter your login and password.",
  "Repartir de zéro": "Start over",
  "Repli gratuit tant que le quota tient.": "Free fallback while the quota lasts.",
  Reprendre: "Resume",
  "Reprendre l'envoi": "Resume sending",
  "Requis seulement si votre administrateur vous en a fourni un. Choisissez le fichier « .pem » qu'il vous a transmis.":
    "Only required if your administrator gave you one. Choose the “.pem” file they sent you.",
  "Requêtes en parallèle": "Parallel requests",
  Retirer: "Remove",
  "Retirer ce détail": "Remove this detail",
  "Retirer cet emplacement": "Remove this location",
  "Retirer de la file": "Remove from queue",
  "Retirer l'avatar": "Remove avatar",
  "Retirer l'image": "Remove image",
  "Retirer le document": "Remove document",
  "Retirer le fichier": "Remove file",
  Retour: "Back",
  "Retour au dossier": "Back to folder",
  "Retrouvez et reprenez l'ensemble de vos échanges récents par espace de travail. Cliquez sur une conversation pour l'ouvrir directement dans le Chat. Les conversations archivées sont rangées dans":
    "Find and resume all your recent exchanges by workspace. Click a conversation to open it directly in the Chat. Archived conversations are filed in",
  "Revenir au modèle de ce PC": "Back to this PC's model",
  "Revenir aux modèles installés": "Back to installed models",
  "Revenir aux réglages recommandés": "Back to recommended settings",
  "Rien n'est chargé ni déchargé : la petite tâche passe par le modèle déjà en mémoire. C'est le choix le plus rapide, et le seul qui ne prenne pas de VRAM.":
    "Nothing is loaded or unloaded: the small task goes through the model already in memory. It's the fastest choice, and the only one that takes no VRAM.",
  "Rien n'est perdu ici. Une conversation en ressort telle qu'elle était ; la supprimer est un geste séparé, et définitif.":
    "Nothing is lost here. A conversation comes back out as it was; deleting it is a separate, permanent action.",
  "Rien n'est posé. Quand des outils sont offerts, l'assistant reçoit seulement de quoi s'en servir correctement : aller lire un fichier plutôt qu'en deviner le contenu.":
    "Nothing is set. When tools are offered, the assistant only receives what it needs to use them properly: read a file rather than guess its content.",
  "Rien pour l'instant.": "Nothing yet.",
  "Rien à afficher": "Nothing to show",
  "Rien à compresser pour l'instant": "Nothing to compress yet",
  "Rien à compresser pour l'instant.": "Nothing to compress yet.",
  "Rien à saisir sur le téléphone : le code porte l'adresse et l'empreinte du certificat.":
    "Nothing to type on the phone: the code carries the address and the certificate fingerprint.",
  Risqué: "Risky",
  "Routé vers Anthropic, avec repli automatique.": "Routed to Anthropic, with automatic fallback.",
  "Routé vers OpenAI.": "Routed to OpenAI.",
  "Runtime installé": "Runtime installed",
  "Runtime llama.cpp, capacités, adaptateurs LoRA":
    "llama.cpp runtime, capabilities, LoRA adapters",
  "Rust + Tauri v2 + React (cœur in-process)": "Rust + Tauri v2 + React (in-process core)",
  "Récupère une page web et la convertit pour le modèle.":
    "Fetches a web page and converts it for the model.",
  "Réduire la file": "Collapse the queue",
  Réflexion: "Reasoning",
  "Réflexion courte": "Short reasoning",
  "Réflexion désactivée": "Reasoning off",
  "Réflexion illimitée, très lent": "Unlimited reasoning, very slow",
  "Réflexion élevée": "High reasoning",
  "Réflexion…": "Thinking…",
  "Réfléchit longuement": "Thinks at length",
  "Réfléchit…": "Thinking…",
  Réglages: "Settings",
  "Réglages avancés": "Advanced settings",
  Régler: "Configure",
  Réinitialiser: "Reset",
  "Réinitialiser l'apparence": "Reset appearance",
  "Réinstalle depuis la même source (github:…, dossier ou zip)":
    "Reinstalls from the same source (github:…, folder or zip)",
  "Réinstalle depuis sa source chaque extension non à jour — installée ou vue dans le catalogue.":
    "Reinstalls from its source each out-of-date extension — installed or seen in the catalog.",
  "Répartit les couches du modèle sur plusieurs machines exécutant":
    "Spreads the model's layers across several machines running",
  "Répartit les couches sur plusieurs machines (RPC)":
    "Spreads layers across several machines (RPC)",
  "Répertoire distant cible": "Target remote directory",
  Répondre: "Reply",
  "Réponse JSON": "JSON answer",
  "Réponse directe, le plus rapide": "Direct answer, fastest",
  "Réponses directes, plus rapides": "Direct answers, faster",
  "Répéter jusqu'à ce que ça passe": "Repeat until it passes",
  "Réseau local": "Local network",
  "Résolution de problèmes par séquences de raisonnement.":
    "Problem solving through reasoning sequences.",
  Résumé: "Summary",
  "Rétablir le réglage par défaut": "Restore the default setting",
  "S'installe et fonctionne tel quel.": "Installs and works as is.",
  "SLM 3.8B edge-ready avec function calling natif, raisonnement et multilingue.":
    "Edge-ready 3.8B SLM with native function calling, reasoning and multilingual.",
  "Saisissez le code à 6 chiffres affiché sous le QR de l'hôte.":
    "Enter the 6-digit code shown under the host's QR.",
  "Sans cette bannière, un outil peut attendre votre accord sans que rien ne le signale.":
    "Without this banner, a tool may wait for your approval with nothing signalling it.",
  "Sans identifiant ni mot de passe": "Without login or password",
  "Sans limite": "No limit",
  "Sans titre": "Untitled",
  Sauvegardé: "Saved",
  "Scannez avec le téléphone": "Scan with the phone",
  "Se connecter": "Sign in",
  "Se connecter au serveur": "Connect to the server",
  "Se connecter à ce serveur ?": "Connect to this server?",
  "Se connecter à un serveur": "Connect to a server",
  Serveur: "Server",
  "Serveur & fonctions": "Server & features",
  "Serveur SSH": "SSH server",
  "Serveur actif": "Server running",
  "Serveur arrêté": "Server stopped",
  "Serveur de référence exposant prompts, ressources et outils.":
    "Reference server exposing prompts, resources and tools.",
  "Serveur distant": "Remote server",
  "Service & Mode Serveur": "Service & Server Mode",
  "Ses conversations": "Its conversations",
  "Seulement le calcul du modèle": "Only the model computation",
  "Seulement quand la fenêtre n'est pas au premier plan": "Only when the window is not in front",
  "Seuls les messages sont estimés : la mesure complète arrive au prochain message.":
    "Only messages are estimated: the full measurement comes with the next message.",
  "Signature du certificat": "Certificate signature",
  "Skills, connecteurs et extensions": "Skills, connectors and extensions",
  Sombre: "Dark",
  "Sombre par défaut. En clair, l'accent s'assombrit tout seul pour rester lisible.":
    "Dark by default. In light mode, the accent darkens by itself to stay readable.",
  "Soumettre le lot": "Submit the batch",
  "Spécialisation locale de Google pour la programmation, l'analyse syntaxique et le refactoring d'architectures complètes.":
    "Google's local specialization for programming, parsing and refactoring whole architectures.",
  "Spécialiste mondial officiel du code et du refactoring.":
    "Official world-class code and refactoring specialist.",
  Spéculatif: "Speculative",
  "Standard universel pour 90% des usages.": "Universal standard for 90% of uses.",
  "Station / Serveur (64 Go RAM, 24 Go VRAM)": "Workstation / Server (64 GB RAM, 24 GB VRAM)",
  Stockage: "Storage",
  Stocké: "Stored",
  "Stocké uniquement sur cette machine (localStorage de l'application) : le token persiste entre les ouvertures, n'est écrit dans aucun fichier du projet et ne peut donc jamais être poussé sur GitHub. Une réinstallation depuis le dépôt ne le fera pas réapparaître.":
    "Stored only on this machine (the app's localStorage): the token persists between launches, is written to no project file and so can never be pushed to GitHub. A reinstall from the repository won't bring it back.",
  "Studio de génération": "Generation studio",
  "Suivre la réponse": "Follow the answer",
  "Supprime un objet et ses enfants.": "Deletes an object and its children.",
  Supprimer: "Delete",
  "Supprimer ce modèle du disque dur local": "Delete this model from the local disk",
  "Supprimer définitivement": "Delete permanently",
  "Sur Linux, l'application ne se met pas à jour toute seule : téléchargez la dernière version depuis GitHub.":
    "On Linux, the app doesn't update by itself: download the latest version from GitHub.",
  "Sur l'autre PC": "On the other PC",
  "Sur l'autre PC : activez le mode serveur et créez un identifiant (Réglages → Serveur & fonctions). Son adresse s'y affiche.":
    "On the other PC: enable server mode and create a login (Settings → Server & features). Its address shows there.",
  "Sur le téléphone, ouvrez Locaryn et touchez « Scanner un QR code » : la session de":
    "On the phone, open Locaryn and tap “Scan a QR code”: the session of",
  "Sur le téléphone, ouvrez Locaryn et touchez « Scanner un QR code ». L'appareil photo du téléphone seul ne sait pas lire ce code.":
    "On the phone, open Locaryn and tap “Scan a QR code”. The phone's camera app alone can't read this code.",
  "Sur quoi repose cette estimation": "What this estimate is based on",
  "Sur tous mes appareils.": "On all my devices.",
  "Synthèse vocale": "Speech synthesis",
  Système: "System",
  Sécurité: "Safe",
  Sélectionner: "Select",
  "Sélectionner cet emplacement": "Select this location",
  "Sélectionnez ou créez une conversation": "Select or create a conversation",
  'Sélectionnez un modèle et cliquez sur "Lancer l\'Oblitération".':
    'Select a model and click "Start obliteration".',
  "Sélectionnez un modèle installé et validez la décharge pour démarrer...":
    "Select an installed model and accept the waiver to start...",
  "Sélection…": "Selection…",
  "Taille jusqu'à": "Size up to",
  "Tapez une adresse ou une recherche. Le modèle peut aussi ouvrir, lire et remplir des pages ici.":
    "Type an address or a search. The model can also open, read and fill pages here.",
  Terminer: "Finish",
  Terminé: "Done",
  "Terminées ·": "Finished ·",
  "Tester comme un humain": "Test like a human",
  "Tester la recherche": "Test the search",
  Thème: "Theme",
  "Tient dans votre VRAM — fluide sur GPU": "Fits in your VRAM — smooth on GPU",
  "Token pour les dépôts restreints (modèles gated)": "Token for gated repositories (gated models)",
  "Toujours demander la confirmation de l'utilisateur avant d'exécuter une commande terminal":
    "Always ask the user before running a terminal command",
  "Toujours demander la confirmation de l'utilisateur avant d'écrire ou modifier un fichier":
    "Always ask the user before writing or modifying a file",
  Tous: "All",
  "Tous (": "All (",
  "Tous les experts sur le CPU (-cmoe)": "All experts on the CPU (-cmoe)",
  "Tous les paramètres →": "All settings →",
  "Tous les réglages": "All settings",
  "Tous les shards de cette variante seront supprimés définitivement.":
    "All shards of this variant will be permanently deleted.",
  "Tout GPU": "All GPU",
  "Tout activer": "Enable all",
  "Tout ce qui est stocké localement : les modèles de conversation et ceux qu'une extension utilise.":
    "Everything stored locally: chat models and those an extension uses.",
  "Tout désactiver": "Disable all",
  "Tout effacer": "Erase all",
  "Tout le projet": "Whole project",
  "Tout oublier": "Forget everything",
  "Tout passe alors par l'autre machine : conversations, projets, fichiers, et les outils (terminal, MCP). Pour n'emprunter que son modèle en gardant les outils ici, utilisez « Modèle d'un autre PC » ci-dessus.":
    "Everything then goes through the other machine: conversations, projects, files, and tools (terminal, MCP). To borrow only its model while keeping the tools here, use “Model from another PC” above.",
  "Tout reste en local (aucun envoi vers Internet). La première indexation démarre un petit serveur d'embeddings : comptez quelques secondes.":
    "Everything stays local (nothing sent to the Internet). The first indexing starts a small embeddings server: allow a few seconds.",
  "Tout sélectionner": "Select all",
  "Tout à gauche, Auto : le moteur prend la mémoire vidéo que le modèle laisse libre.":
    "Far left, Auto: the engine takes the video memory the model leaves free.",
  Toutes: "All",
  "Toutes (": "All (",
  "Toutes les années": "All years",
  "Toutes les couches sur le GPU quand elles tiennent": "All layers on the GPU when they fit",
  "Toutes les marques": "All brands",
  "Toutes tailles": "All sizes",
  "Traitement par lots asynchrone à moitié prix": "Asynchronous batch processing at half price",
  "Transmises au processus du serveur — c'est ici qu'une clé d'API se passe, pas dans la commande.":
    "Passed to the server process — this is where an API key goes, not in the command.",
  "Trier les modèles": "Sort models",
  "Trop gros pour la VRAM, mais tourne via la RAM (offload CPU, plus lent)":
    "Too big for VRAM, but runs through RAM (CPU offload, slower)",
  "Trop lourd pour la VRAM/RAM de ce PC, mais exécutable localement via AirLLM":
    "Too heavy for this PC's VRAM/RAM, but runnable locally through AirLLM",
  "Très faible mémoire mais perte de précision possible.":
    "Very low memory but possible precision loss.",
  "Très longue fenêtre de contexte.": "Very long context window.",
  "Très économe en RAM.": "Very light on RAM.",
  "Tu es… (laissez vide pour ne rien poser devant le modèle)":
    "You are… (leave empty to set nothing before the model)",
  "Tunnel actif": "Tunnel active",
  "Tunnel arrêté": "Tunnel stopped",
  "TurboQuant KV 3-bit (papier Google réel, mais non mergé dans llama.cpp)":
    "TurboQuant 3-bit KV (real Google paper, but not merged in llama.cpp)",
  Tâches: "Tasks",
  "Tâches longues": "Long tasks",
  Téléchargement: "Download",
  "Téléchargement du runtime…": "Downloading the runtime…",
  "Téléchargement en cours…": "Downloading…",
  Téléchargements: "Downloads",
  Télécharger: "Download",
  "Télécharger un modèle": "Download a model",
  "Téléchargez n'importe quel modèle depuis HuggingFace, Ollama ou une URL directe.":
    "Download any model from HuggingFace, Ollama or a direct URL.",
  "URL du serveur Locaryn": "Locaryn server URL",
  "Un QR à scanner depuis l'app mobile : la session de ce compte s'ouvre sans mot de passe":
    "A QR to scan from the mobile app: this account's session opens without a password",
  "Un appareil": "A device",
  "Un appareil tente de s'appairer, ou vient de se connecter au mode serveur.":
    "A device is trying to pair, or has just connected to server mode.",
  "Un artefact naît d'un appel d'outil, et le gabarit de":
    "An artifact comes from a tool call, and the template of",
  "Un dossier de travail par conversation": "One working folder per conversation",
  "Un lien de connexion demande à cette application de dialoguer avec le serveur suivant. Vos conversations et vos modèles passeront par lui tant que la connexion sera active.":
    "A connection link asks this app to talk to the following server. Your conversations and models will go through it while the connection is active.",
  "Un modèle dédié — un Qwen 1,5 à 3 milliards, un Gemma compact — répond mieux à ces questions courtes, mais le moteur n'en tient qu'un à la fois : chaque titre sort le modèle de conversation de la mémoire, charge celui-ci, puis recharge l'autre.":
    "A dedicated model — a 1.5 to 3 billion Qwen, a compact Gemma — answers these short questions better, but the engine holds only one at a time: each title unloads the chat model, loads this one, then reloads the other.",
  "Un morph fictif en pre-release, pour montrer le choix de version.":
    "A fictional pre-release morph, to show version choice.",
  "Un morph fictif, pour montrer une fiche du catalogue.":
    "A fictional morph, to show a catalog entry.",
  "Un noyau change le cerveau de l'agent (mémoire, skills, Home Assistant…) pour les conversations qui l'utilisent — le noyau Locaryn n'est jamais remplacé. Les messages d'une session à noyau partent chez":
    "A core changes the agent's brain (memory, skills, Home Assistant…) for the conversations that use it — the Locaryn core is never replaced. Messages of a core session go to",
  "Un ou plusieurs adaptateurs LoRA sont classés NSFW / sans garde-fous. Acceptez la responsabilité avant de sauvegarder. [demo]":
    "One or more LoRA adapters are classified NSFW / unguarded. Accept responsibility before saving. [demo]",
  "Un outil attend votre accord. C'est le seul cas où ne pas être prévenu arrête le travail : l'agent reste en attente tant que personne ne répond.":
    "A tool is waiting for your approval. It's the only case where not being notified stops the work: the agent waits as long as nobody answers.",
  'Un petit modèle "draft" génère des tokens, le grand modèle les valide. ×2 vitesse de génération.':
    'A small "draft" model generates tokens, the big model validates them. ×2 generation speed.',
  "Un rôle, ses consignes, ses conversations": "A role, its instructions, its conversations",
  "Un serveur porte déjà ce nom : retirez-le d'abord, ou renommez-le dans le JSON.":
    "A server already has this name: remove it first, or rename it in the JSON.",
  "Un seul moteur couvre toutes ces fonctions. Chaque capacité active dépend du runtime et des modèles installés.":
    "A single engine covers all these features. Each active capability depends on the runtime and installed models.",
  "Un titre que vous écrivez vous-même n'est jamais remplacé.":
    "A title you write yourself is never replaced.",
  "Une bannière du système arrive par-dessus ce que vous faites. Elle est utile pour ce qui se termine hors de l'écran, et pesante pour le reste — d'où ces réglages.":
    "A system banner appears over what you're doing. It's useful for what finishes off screen, and annoying for the rest — hence these settings.",
  "Une carte du catalogue décrit une possibilité ; elle n'est comptée ici qu'après l'enregistrement d'un connecteur MCP.":
    "A catalog card describes a possibility; it only counts here once an MCP connector is saved.",
  "Une erreur technique s'est produite lors de l'exécution : réessaye l'étape.":
    "A technical error happened during execution: retry the step.",
  "Une fiche par chose décidée — un format de rendu, une contrainte de mesure, une exigence de relecture, une commande à lancer. Locaryn les relit avant de répondre, et la portée dit qui les voit.":
    "One note per decision — an output format, a measurement constraint, a review requirement, a command to run. Locaryn rereads them before answering, and the scope says who sees them.",
  "Une fiche par sujet — vous, vos centres d'intérêt, vos projets, les personnes que vous mentionnez. Cliquez une fiche pour voir ce qu'elle contient en entier.":
    "One note per topic — you, your interests, your projects, the people you mention. Click a note to see all it contains.",
  "Une figure a besoin d'un nom et de consignes. Le reste est facultatif.":
    "A figure needs a name and instructions. The rest is optional.",
  "Une ligne de commande dans le dossier de la conversation.":
    "A command line in the conversation's folder.",
  "Une par ligne.": "One per line.",
  "Une partie du paquet ne peut pas fonctionner ici. Le détail est indiqué après l'installation.":
    "Part of the package cannot work here. Details are shown after installation.",
  "Une question pour voir ce qui remonte…": "A question to see what comes up…",
  "Une réponse, un workflow ou une génération s'achève alors que vous êtes ailleurs.":
    "An answer, a workflow or a generation finishes while you're elsewhere.",
  "Une tâche finie en trois secondes ne mérite pas de bannière : seule celle qu'on a eu le temps d'oublier la mérite. Un échec passe outre ce seuil — c'est ce qu'on veut savoir tout de suite.":
    "A task finished in three seconds doesn't deserve a banner: only one you had time to forget does. A failure bypasses this threshold — that's what you want to know right away.",
  "Une vraie page web, que le modèle peut aussi lire et utiliser.":
    "A real web page, which the model can also read and use.",
  "Utiliser ce modèle dans le Chat": "Use this model in the Chat",
  "Utiliser dans le chat": "Use in chat",
  "Utiliser pour la conversation": "Use for the conversation",
  "Utilisez cette machine depuis n'importe où. Le plugin Remote ouvre un tunnel sortant vers un relais : rien n'est ouvert sur votre box.":
    "Use this machine from anywhere. The Remote plugin opens an outgoing tunnel to a relay: nothing is opened on your router.",
  "Variables d'environnement : les valeurs restent masquées, ce sont souvent des clés d'API":
    "Environment variables: values stay hidden, they are often API keys",
  "Variables d'environnement et démarrage automatique de chaque serveur déclaré par l'extension. La commande, l'URL et le transport viennent du fichier du plugin et ne sont pas modifiables ici.":
    "Environment variables and automatic start of each server declared by the extension. The command, URL and transport come from the plugin file and can't be edited here.",
  "Vecteurs pour la recherche augmentée": "Vectors for augmented retrieval",
  "Veuillez renseigner l'adresse du serveur, l'identifiant et le mot de passe.":
    "Please fill in the server address, login and password.",
  "Veuillez saisir un nom d'utilisateur.": "Please enter a username.",
  "Vide la vue (l'historique est conservé)": "Clears the view (history is kept)",
  Vidéo: "Video",
  "Vision (images)": "Vision (images)",
  "Vitesse Modérée": "Moderate speed",
  "Vitesse déduite de la bande passante mémoire, cache à moitié plein.":
    "Speed derived from memory bandwidth, cache half full.",
  "Voir ce qui est envoyé au modèle": "See what is sent to the model",
  "Voir le code source": "View source code",
  "Voir le journal complet des modifications": "See the full changelog",
  "Voir les outils que le modèle peut appeler, et en interdire certains":
    "See the tools the model can call, and forbid some",
  "Voir les versions": "See versions",
  "Voir les versions sur GitHub": "See versions on GitHub",
  "Voir toutes les variantes du dépôt avant de choisir":
    "See all the repository's variants before choosing",
  "Votre IA tourne sur cet ordinateur": "Your AI runs on this computer",
  "Votre clé": "Your key",
  "Votre espace de compte et de profil. En mode local, vos conversations, modèles et réglages restent sur cette machine.":
    "Your account and profile space. In local mode, your conversations, models and settings stay on this machine.",
  "Votre téléphone, en un scan": "Your phone, in one scan",
  "Voulez-vous vraiment supprimer cette conversation ?":
    "Do you really want to delete this conversation?",
  Vous: "You",
  "Vous activez": "You are enabling",
  "Vous décidez de ce qu'il peut faire": "You decide what it can do",
  "Vous regardez déjà : la fenêtre montre la même chose. Décochez si vous travaillez sur plusieurs écrans.":
    "You're already watching: the window shows the same thing. Untick if you work on several screens.",
  "Vous utilisez la version": "You are using version",
  "Vous vous engagez à respecter": "You commit to respecting",
  "Vous êtes": "You are",
  "Vérification de la mémoire…": "Checking memory…",
  "Vérification de mise à jour impossible :": "Update check failed:",
  "Vérification du port 7443": "Checking port 7443",
  Vérifier: "Check",
  "Vérifier le CSS associé": "Check the related CSS",
  "Vérifier les mises à jour": "Check for updates",
  "Vérifier que tout fonctionne": "Check that everything works",
  "ZONE COMPTE": "ACCOUNT AREA",
  activés: "enabled",
  ajouté: "added",
  "applique une compression 4-bit uniforme (plus ancienne et un peu moins précise).":
    "applies uniform 4-bit compression (older and a bit less precise).",
  arrêté: "stopped",
  "aucun composant": "no component",
  "aucun — le moteur tourne sur le processeur. Mettez à jour le pilote graphique (Vulkan), puis relancez Locaryn.":
    "none — the engine runs on the CPU. Update the graphics driver (Vulkan), then restart Locaryn.",
  "avec un modèle": "with a model",
  "branche détachée": "detached branch",
  bêta: "beta",
  "ce modèle": "this model",
  "ce projet": "this project",
  "cette conversation": "this conversation",
  "checkpoint(s) Transformers et ne sera pas installé. Locaryn peut ouvrir automatiquement":
    "Transformers checkpoint(s) and will not be installed. Locaryn can automatically open",
  cœurs: "cores",
  "dans la colonne de gauche. Le code apparaîtra dès que le service sera en écoute.":
    "in the left column. The code will appear as soon as the service is listening.",
  "des instructions du serveur. Il est enregistré dans": "server instructions. It is saved in",
  "deux tentatives au plus": "two attempts at most",
  "doit aussi être installé ici": "must also be installed here",
  "dossier par défaut": "default folder",
  "du contenu généré et de son usage.": "for the generated content and its use.",
  "décline toute responsabilité": "declines all responsibility",
  défaut: "default",
  déjà: "already",
  "emplacement par défaut": "default location",
  "en écoute": "listening",
  enregistré: "saved",
  "est disponible.": "is available.",
  "est prête. Redémarrez pour l'appliquer.": "is ready. Restart to apply it.",
  "est souvent le meilleur choix pragmatique.": "is often the best pragmatic choice.",
  "et les droits des tiers.": "and the rights of third parties.",
  "ex. Ticket #1234, maintenance planifiée…": "e.g. Ticket #1234, scheduled maintenance…",
  "ex: Serveur Prod": "e.g. Prod Server",
  "existe déjà": "already exists",
  "extension introuvable": "extension not found",
  "fournissent des compétences et consignes compatibles (Claude Code, Gemini CLI, OpenCode). Les":
    "provide compatible skills and instructions (Claude Code, Gemini CLI, OpenCode). The",
  "fournissent un moteur d'agent et une mémoire persistante alternatifs. Les serveurs et outils de données se gèrent dans « Connecteurs & MCP ».":
    "provide an alternative agent engine and persistent memory. Data servers and tools are managed in “Connectors & MCP”.",
  "gardez le modèle de ce PC pour la conversation, et demandez-lui de lancer un sous-agent sur l'autre (« lance un sous-agent sur":
    "keep this PC's model for the conversation, and ask it to launch a sub-agent on the other (“launch a sub-agent on",
  génération: "generation",
  "hors dossier": "outside folder",
  "infos, sans que vous ayez à les recoller à chaque fois.":
    "info, without you pasting it each time.",
  "installé avec ce lien": "installed with this link",
  "installé avec ce lien (client + autorité)": "installed with this link (client + authority)",
  installée: "installed",
  "jusqu'au bout": "to the end",
  "l'application ou l'installation en cours": "the current app or installation",
  "le dossier de travail": "the working folder",
  "le défaut": "the default",
  "le moteur n'a pas répondu": "the engine did not answer",
  "le service n'a pas répondu en 20 secondes — un modèle est peut-être en cours de chargement":
    "the service didn't answer within 20 seconds — a model may be loading",
  "les créateurs du modèle": "the model's creators",
  "les lois applicables": "applicable laws",
  "llama.cpp exécute des modèles, il ne les entraîne pas. Ces opérations demandent PyTorch et un GPU adapté ; le résultat (GGUF) se charge ensuite ici.":
    "llama.cpp runs models, it doesn't train them. These operations need PyTorch and a suitable GPU; the result (GGUF) is then loaded here.",
  "longue réflexion": "long reasoning",
  "message de ce projet, Locaryn retrouve automatiquement les passages utiles et les glisse dans la question — le modèle répond avec":
    "message in this project, Locaryn automatically finds the useful passages and slips them into the question — the model answers with",
  modifié: "modified",
  modèle: "model",
  "modèle de chat actif": "active chat model",
  "modèle inconnu": "unknown model",
  modèles: "models",
  "modèles affichés": "models shown",
  "modèles trop lourds": "models too heavy",
  "modèles via la RAM": "models via RAM",
  "n'en prévoit aucun : il répondra en prose sans rien produire ici. Ce panneau reste utilisable pour exécuter un bloc de code à la main.":
    "provides none: it will answer in prose without producing anything here. This panel stays usable to run a code block by hand.",
  "n'est pas ouvert : ses outils ne répondront pas. Ouvrez":
    "is not open: its tools won't answer. Open",
  "ne déclare pas de gabarit de conversation dans son fichier : impossible de dire d'ici s'il gère les outils. Chargez-le et la réponse deviendra certaine — le moteur dira alors quel gabarit il a retenu.":
    "declares no chat template in its file: impossible to tell from here whether it handles tools. Load it and the answer will become certain — the engine will then say which template it used.",
  "non installé": "not installed",
  "non revendiqué": "unclaimed",
  "non vérifié": "not verified",
  "offre 99.5% de la qualité de": "offers 99.5% of the quality of",
  "ordinateur et pas à un autre.": "computer and not another one.",
  paramètres: "parameters",
  "pas de progrès": "no progress",
  personnalisé: "custom",
  "pièces jointes": "attachments",
  "pour ce qui résiste": "for what resists",
  "pour confirmer :": "to confirm:",
  "pour les usages qui en sont faits.": "for the uses made of it.",
  "pour… »). Le sous-agent calcule là-bas, mais ses outils, et donc les MCP, travaillent ici.":
    "for…”). The sub-agent computes there, but its tools, and so the MCPs, work here.",
  "presse-papier image indisponible": "image clipboard unavailable",
  "qui produit les embeddings (zéro configuration). Pour une récupération nettement plus fine, installez un vrai modèle d'":
    "which produces the embeddings (zero setup). For much finer retrieval, install a real model of",
  renommé: "renamed",
  "réflexion courte": "short reasoning",
  réfléchir: "think",
  répète: "repeats",
  résultat: "result",
  résumé: "summary",
  "s ; chaque code ne sert qu'une fois.": "s; each code is single-use.",
  "s'appliquera au prochain chargement.": "will apply at the next load.",
  "sans garde-fous": "unguarded",
  "sans pénalité de répétition": "no repetition penalty",
  "son dossier": "its folder",
  supprimé: "deleted",
  "sur disque": "on disk",
  "tente de se connecter": "is trying to connect",
  terminé: "finished",
  "toujours prévenir": "always notify",
  "tout en économisant ~20% d'espace mémoire. Si vous voulez la qualité maximale,":
    "while saving ~20% of memory. If you want maximum quality,",
  "transforment la structure de l'application (injection d'espaces Studio, barres d'outils, slots et moteurs IA dédiés). Les":
    "transform the app's structure (Studio spaces, toolbars, slots and dedicated AI engines). The",
  "une adresse inconnue": "an unknown address",
  utilisé: "used",
  '{ "API_KEY": "votre-clé" }': '{ "API_KEY": "your-key" }',
  "· début seulement": "· beginning only",
  "· moteur à mettre à niveau (au prochain démarrage)": "· engine to upgrade (at next start)",
  "À choisir uniquement si votre machine dispose d'une grande marge de mémoire.":
    "Choose only if your machine has a large memory margin.",
  "À installer sur cet appareil": "To install on this device",
  "À propos": "About",
  "À quoi ça sert ?": "What is it for?",
  "À éviter sauf besoin spécifique d'archivage ou conversion.":
    "Avoid unless you specifically need archiving or conversion.",
  "Écarter sans répondre — le modèle continuera avec l'option la plus prudente":
    "Dismiss without answering — the model will continue with the most cautious option",
  "Échantillon de voix à cloner": "Voice sample to clone",
  "Échantillonnage, fenêtre de contexte, permissions de la conversation.":
    "Sampling, context window, conversation permissions.",
  Échap: "Esc",
  Échec: "Failed",
  Économe: "Frugal",
  Écosystème: "Ecosystem",
  "Écouter la note vocale": "Listen to the voice note",
  "Écris des tests unitaires pour la logique principale": "Write unit tests for the main logic",
  "Édition modèle": "Model editing",
  Éjecter: "Eject",
  Élevé: "High",
  Éphémère: "Ephemeral",
  "Époques (Epochs)": "Epochs",
  "Équilibre vitesse / qualité": "Speed / quality balance",
  Éteinte: "Off",
  "à l'instant": "just now",
  "à transférer. Sur le même disque c'est instantané ; vers un autre disque, comptez plusieurs minutes.":
    "to transfer. On the same disk it's instant; to another disk, allow several minutes.",
  échec: "failure",
  "échec d'une étape": "a step failed",
  "éjection dans": "ejecting in",
  étapes: "steps",
  "état inconnu": "unknown state",
  "÷4 VRAM (max réel)": "÷4 VRAM (real max)",
  "— AirLLM actif : chaque modèle est exécutable en local": "— AirLLM on: every model runs locally",
  "— choisissez la qualité": "— choose the quality",
  "— compte requis": "— account required",
  "— le certificat peut aussi s'installer à la main dans Réglages → Connexion.":
    "— the certificate can also be installed by hand in Settings → Connection.",
  "— noms de produits et termes techniques :": "— product names and technical terms:",
  "— non installé": "— not installed",
  "— réglages fournis par l'extension elle-même.": "— settings provided by the extension itself.",
  "— triés du plus adapté au plus lourd": "— sorted from best fit to heaviest",
  "— une seule variante sera téléchargée, pas tout le dépôt.":
    "— a single variant will be downloaded, not the whole repository.",
  "ⓘ Par défaut, c'est votre": "ⓘ By default, it's your",
  "(facultative)": "(optional)",
  ") comme": ") as",
  "0 Go (CPU Seul)": "0 GB (CPU only)",
  Absente: "Missing",
  Accepte: "Accepts",
  Activez: "Enable",
  "Actualisation…": "Refreshing…",
  "Adaptateurs LoRA": "LoRA adapters",
  Administrateur: "Administrator",
  "Adresse HTTP": "HTTP address",
  "Adresse de l'autre PC": "Other PC's address",
  "Adresse, par ex. 192.168.0.57:7474": "Address, e.g. 192.168.0.57:7474",
  "Ajout…": "Adding…",
  "Analyser mon PC": "Scan my PC",
  "Apache-2.0 · module entreprise BSL-1.1": "Apache-2.0 · enterprise module BSL-1.1",
  Appairage: "Pairing",
  "Appairage…": "Pairing…",
  Appliquer: "Apply",
  "Apporte par": "Provided by",
  Archives: "Archives",
  Arguments: "Arguments",
  Arrete: "Stopped",
  Arreter: "Stop",
  "Arret…": "Stopping…",
  Autoriser: "Allow",
  Autre: "Other",
  "Base SQLite": "SQLite database",
  "Base de connaissances (RAG)": "Knowledge base (RAG)",
  "Calcul…": "Computing…",
  Catalogue: "Catalog",
  "Ce qu'il faut savoir": "What to know",
  "Ce que Locaryn retient": "What Locaryn remembers",
  "Ce que fait ce moteur": "What this engine does",
  Certificat: "Certificate",
  "Changer l'avatar": "Change avatar",
  "Chargement par mmap": "mmap loading",
  "Chargement…": "Loading…",
  Chercher: "Search",
  "Code d'appairage": "Pairing code",
  Commande: "Command",
  Commandes: "Commands",
  Commencer: "Start",
  "Compatibles d'abord": "Compatible first",
  "Compression…": "Compressing…",
  Compris: "Got it",
  "Comptes actifs": "Active accounts",
  Configurer: "Configure",
  Connecteur: "Connector",
  "Connecteur MCP": "MCP connector",
  "Connecteurs MCP": "MCP connectors",
  Connexions: "Connections",
  Consignes: "Instructions",
  Contexte: "Context",
  "Couches GPU": "GPU layers",
  "Couches cibles": "Target layers",
  "Couleur d'accentuation": "Accent color",
  "Dernier message": "Last message",
  Disques: "Disks",
  Distant: "Remote",
  "Documents (RAG)": "Documents (RAG)",
  "Dossiers locaux": "Local folders",
  "Droits Administrateur": "Administrator rights",
  Effacer: "Clear",
  "Effacer l'index": "Erase index",
  "Emplacements SSH (": "SSH locations (",
  "En cours": "In progress",
  "En marche": "Running",
  "En pause": "Paused",
  "Enregistrement…": "Saving…",
  "Envoi…": "Sending…",
  "Espace de travail": "Workspace",
  "File d'attente locale (llama-server)": "Local queue (llama-server)",
  "Filtrer par marque": "Filter by brand",
  "Filtrer…": "Filter…",
  "Format de rendu, Contraintes de mesure, Relecture…":
    "Output format, Measurement constraints, Review…",
  Formulaire: "Form",
  Go: "GB",
  "Go RAM": "GB RAM",
  "Go VRAM": "GB VRAM",
  "Go.": "GB.",
  Grille: "Grid",
  Identifiant: "Login",
  Ignorer: "Ignore",
  "Indexation de": "Indexing",
  "Indexation…": "Indexing…",
  Indexer: "Index",
  "Installation :": "Installation:",
  "Installation…": "Installing…",
  "Jamais traduits": "Never translated",
  "Largeur de l'espace de travail": "Workspace width",
  "Lecture indisponible": "Playback unavailable",
  "Lecture…": "Reading…",
  Libre: "Free",
  Liste: "List",
  "Manifeste :": "Manifest:",
  Membre: "Member",
  "Messages en attente": "Queued messages",
  "Mode d'ajout": "Add mode",
  "Modele :": "Model:",
  Modifications: "Changes",
  "N couches": "N layers",
  Navigation: "Navigation",
  Nom: "Name",
  "Nom (A → Z)": "Name (A → Z)",
  "Note d'audit (optionnel)": "Audit note (optional)",
  "Note vocale": "Voice note",
  "Nouvel onglet": "New tab",
  Noyau: "Core",
  "Noyau :": "Core:",
  "Noyaux (Cores)": "Cores",
  "Noyaux alternatifs": "Alternative cores",
  Objectif: "Goal",
  Occupation: "Usage",
  "Onglets de l'espace de travail": "Workspace tabs",
  Oublier: "Forget",
  "Ouverture…": "Opening…",
  "PC Portable (8 Go RAM, CPU 4c)": "Laptop (8 GB RAM, 4-core CPU)",
  "PC de jeu (16 Go RAM, 8 Go VRAM)": "Gaming PC (16 GB RAM, 8 GB VRAM)",
  "Page suivante": "Next page",
  Passer: "Skip",
  "Permissions :": "Permissions:",
  "Plus populaires": "Most popular",
  "Plus tard": "Later",
  Poids: "Weights",
  Processeur: "CPU",
  "Protocole Transport": "Transport protocol",
  Précédent: "Previous",
  "Présentation de Locaryn": "Locaryn introduction",
  Raisonnement: "Reasoning",
  "Raisonnement (": "Reasoning (",
  Ranger: "File",
  "Rechargement…": "Reloading…",
  Recharger: "Reload",
  Redemarrer: "Restart",
  Refuser: "Refuse",
  "Relais Remote": "Remote relay",
  Relecteur: "Reviewer",
  Relire: "Review",
  "Replier ce message": "Collapse this message",
  Ressortir: "Restore",
  Retoucher: "Edit",
  Revenir: "Back",
  "Runtime IA": "AI runtime",
  "S'appairer": "Pair",
  "Sauvegarde…": "Saving…",
  Sortie: "Output",
  Sujet: "Topic",
  "Tailles disponibles": "Available sizes",
  Tapez: "Type",
  "Threads CPU": "CPU threads",
  Utilisateur: "User",
  Utiliser: "Use",
  "Versions disponibles": "Available versions",
  Vider: "Empty",
  "Zone dangereuse": "Danger zone",
  "adresse HTTP": "HTTP address",
  "commande locale": "local command",
  "commande…": "command…",
  "disponibles)": "available)",
  "en attente…": "waiting…",
  "en cours": "in progress",
  "en cours…": "in progress…",
  "en ligne": "online",
  "ex: gemma4:e2b, qwen3:8b, hf.co/user/repo, https://huggingface.co/...":
    "e.g. gemma4:e2b, qwen3:8b, hf.co/user/repo, https://huggingface.co/...",
  "fluides GPU": "smooth on GPU",
  "lecture seule": "read-only",
  "par M": "by M",
  "reste en place": "stays in place",
  "seul responsable": "solely responsible",
  "trop lourds": "too heavy",
  "version inconnue": "unknown version",
  Étapes: "Steps",
  "2-bit Extrême": "2-bit Extreme",
  "4-bit ARM (format retiré)": "4-bit ARM (retired format)",
  "Ancien réarrangement de Q4_0 pour les processeurs ARM. Les versions récentes de llama.cpp ne le chargent plus : prenez Q4_0, réarrangé automatiquement au chargement.":
    "Old Q4_0 repacking for ARM processors. Recent llama.cpp versions no longer load it: pick Q4_0, repacked automatically at load time.",
  "Format obsolète.": "Obsolete format.",
  "4-bit uniforme avec offset pour une fidélité légèrement supérieure à Q4_0.":
    "Uniform 4-bit with offset for slightly higher fidelity than Q4_0.",
  "6-bit K-Quant (Qualité / RAM)": "6-bit K-Quant (Quality / RAM)",
  "8-bit Pleine Fidélité (Sans perte)": "8-bit Full Fidelity (Lossless)",
  "99.5% de la qualité de Q8_0 tout en économisant ~20% de RAM. Souvent le meilleur choix haut de gamme.":
    "99.5% of Q8_0's quality while saving ~20% RAM. Often the best high-end choice.",
  "Accéder au réseau": "Access the network",
  "Activez le mode serveur dans les réglages et scannez le code avec l'application mobile : vous retrouvez vos modèles et vos conversations sur le même Wi-Fi.":
    "Enable server mode in settings and scan the code with the mobile app: you get your models and conversations on the same Wi-Fi.",
  "Ajoutez des capacités : image, voix, contrôle de l'ordinateur, ou le serveur MCP d'un logiciel. Le modèle peut les installer lui-même — avec votre accord, sauf au niveau « Tout autoriser ».":
    "Add capabilities: image, voice, computer control, or a software's MCP server. The model can install them itself — with your consent, except at the “Allow everything” level.",
  "Aucun compte n'existe.": "No account exists.",
  "Autre réponse": "Other answer",
  "Cet outil écrit dans un fichier du projet": "This tool writes to a project file",
  "Chemin du dossier projet:": "Project folder path:",
  "Choisissez le dossier avant d'envoyer le premier message : le modèle y lit et y écrit. Sans dossier, la conversation est libre et range ses fichiers à part.":
    "Choose the folder before sending the first message: the model reads and writes there. Without a folder, the conversation is free and keeps its files apart.",
  "Compression 4-bit guidée par matrice d'importance (imatrix) pour une précision supérieure à Q4_0.":
    "4-bit compression guided by an importance matrix (imatrix) for better precision than Q4_0.",
  "Compression extrême (1 à 2 bits) calibrée par imatrix pour faire tourner de gros modèles sur 4-6 Go de RAM.":
    "Extreme compression (1 to 2 bits) calibrated by imatrix to run big models on 4-6 GB of RAM.",
  "Compression maximale en 2-bit (dégradation possible, réservé aux tests sur matériel très limité).":
    "Maximum 2-bit compression (possible degradation, for tests on very limited hardware).",
  "Compromis pour réduire l'empreinte mémoire sous les 8 Go tout en gardant des phrases bien structurées.":
    "Trade-off to keep the memory footprint under 8 GB while keeping well-structured sentences.",
  "Connecteurs et MCP": "Connectors and MCP",
  "De « Aperçu seul » à « Tout autoriser », cinq niveaux. Quand il doit demander, un bandeau apparaît au-dessus du champ : autorisez une fois, pour la session ou pour toujours.":
    "From “Preview only” to “Allow everything”, five levels. When it must ask, a banner shows above the field: allow once, for the session or forever.",
  "Déploiement en un clic de vos applications et suivi des logs de production.":
    "One-click deployment of your apps and production log tracking.",
  "Enregistrer des serveurs LSP": "Register LSP servers",
  "Entraînement & Oblitération": "Training & Obliteration",
  "Excellente fidélité avec ~15% de mémoire en moins que Q6_K.":
    "Excellent fidelity with ~15% less memory than Q6_K.",
  "Exécuter des commandes": "Run commands",
  "Exécution sécurisée de scripts Python, calculs scientifiques et génération de graphiques en bac à sable.":
    "Safe execution of Python scripts, scientific computing and chart generation in a sandbox.",
  "Gestion des conteneurs locaux/distants, inspection des logs et commandes kubectl assistées.":
    "Local/remote container management, log inspection and assisted kubectl commands.",
  "Graphe de Mémoire & RAG": "Memory Graph & RAG",
  Général: "General",
  "Génération musicale": "Music generation",
  "Gérer d'autres extensions": "Manage other extensions",
  "I-Matrix 3-bit Calibré": "Calibrated 3-bit I-Matrix",
  "I-Matrix 4-bit Calibré": "Calibrated 4-bit I-Matrix",
  "Image copiée": "Image copied",
  "Image enregistrée": "Image saved",
  "Inférence Très Grands Modèles (70B+)": "Very Large Model Inference (70B+)",
  "Installation du moteur AirLLM (pip install airllm)…":
    "Installing the AirLLM engine (pip install airllm)…",
  "Installez cloudflared (winget install Cloudflare.cloudflared). Aucun compte requis.":
    "Install cloudflared (winget install Cloudflare.cloudflared). No account required.",
  "Interrompu avant la fin.": "Interrupted before the end.",
  "Intégration Merge Requests, pipelines CI/CD et parcours de projets sur votre instance GitLab.":
    "Merge Requests, CI/CD pipelines and project browsing on your GitLab instance.",
  "Intégration Pyright, rust-analyzer, tsserver et gopls pour l'analyse de type et autocomplétion exacte.":
    "Pyright, rust-analyzer, tsserver and gopls integration for type analysis and exact autocompletion.",
  "K-Quant renforcé en précision sur les couches d'attention critiques.":
    "K-Quant with higher precision on critical attention layers.",
  "Le contexte du compte et le contexte partagé passent par un serveur : activez le mode serveur, ou connectez-vous à un serveur existant.":
    "Account context and shared context go through a server: enable server mode, or connect to an existing server.",
  "Le modèle entier sur la carte, le reste en contexte":
    "The whole model on the card, the rest as context",
  "Lecture des spécifications de projet, tickets Jira, tâches et documentation d'équipe.":
    "Reading project specs, Jira tickets, tasks and team documentation.",
  "Les modèles s'exécutent ici, vos conversations restent ici. Le premier message charge le modèle en mémoire : c'est plus long la première fois, puis instantané.":
    "Models run here, your conversations stay here. The first message loads the model into memory: it takes longer the first time, then it's instant.",
  "Lire des variables d'environnement": "Read environment variables",
  "Lire le projet": "Read the project",
  "Lire les fichiers du projet": "Read the project's files",
  "Locaryn attend votre accord": "Locaryn is waiting for your approval",
  "Locaryn installe la passerelle lui-même. Il faut Node.js 22 ou 24.":
    "Locaryn installs the gateway itself. Node.js 22 or 24 is required.",
  "MCP communauté": "Community MCP",
  "Me suit sur mes autres appareils, et reste invisible aux autres personnes du projet. Pour mes exigences à moi.":
    "Follows me on my other devices, and stays invisible to other people on the project. For my own requirements.",
  "Mes Modèles Installés": "My Installed Models",
  "Modifier les fichiers du projet": "Modify the project's files",
  "Modèle 16/32-bit d'origine. Très lourd et inutilement gourmand pour une exécution locale standard.":
    "Original 16/32-bit model. Very heavy and needlessly hungry for standard local execution.",
  Modèles: "Models",
  "Modèles installés": "Installed models",
  "Modélisation 3D": "3D modeling",
  "Mémoire vectorielle persistante entre les sessions de chat pour conserver le contexte du projet.":
    "Persistent vector memory across chat sessions to keep the project's context.",
  "Ne part jamais d'ici. Pour ce qui n'a de sens que sur ce poste : outils installés, chemins, versions.":
    "Never leaves here. For what only makes sense on this machine: installed tools, paths, versions.",
  "Notifications en direct et import d'extraits de discussions d'équipe dans l'agent.":
    "Live notifications and import of team discussion excerpts into the agent.",
  "Oblitération terminée": "Obliteration finished",
  "Obtenue automatiquement au premier démarrage": "Obtained automatically at first start",
  "Outils des connecteurs": "Connector tools",
  "Outils intégrés": "Built-in tools",
  "Ouvrir des aperçus": "Open previews",
  "Paramètres Système": "System Settings",
  "Partout, sans limite de durée. Engagement fort — à réserver aux outils sûrs.":
    "Everywhere, with no time limit. Strong commitment — keep it for safe tools.",
  "Passer en 100 % local": "Go 100 % local",
  Personnalité: "Personality",
  "Poids bruts (Non compressé)": "Raw weights (Uncompressed)",
  "Pour cet appel seulement — la question reviendra la prochaine fois.":
    "For this call only — the question will come back next time.",
  "Pour tous les appels de cet outil, jusqu'à la fermeture de Locaryn.":
    "For every call of this tool, until Locaryn is closed.",
  "Prenez une conversation dans la liste et déposez-la sur la corbeille pour l'archiver, sur un projet pour l'y ranger, ou sur une autre pour les réunir. Lâchée ailleurs, elle reprend sa place.":
    "Take a conversation from the list and drop it on the trash to archive it, on a project to file it there, or on another to merge them. Dropped elsewhere, it goes back to its place.",
  "Processeur seul, la carte reste libre": "CPU only, the card stays free",
  "Prompt système": "System prompt",
  Préférences: "Preferences",
  "Quantification 3-bit calibrée par imatrix : préserve la cohérence textuelle bien mieux que Q3_K classique.":
    "3-bit quantization calibrated by imatrix: keeps text coherence much better than classic Q3_K.",
  "Quantification 3-bit ultra-légère pour machines très contraintes en mémoire.":
    "Ultra-light 3-bit quantization for very memory-constrained machines.",
  "Quantification 4-bit uniforme simple. Très rapide et universelle, mais un peu moins fine que Q4_K_M.":
    "Simple uniform 4-bit quantization. Very fast and universal, but a bit less precise than Q4_K_M.",
  "Quelque chose est cassé dans une conversation": "Something is broken in a conversation",
  "Qui doit voir que le rendu final est en A2 ?": "Who should see that the final output is A2?",
  "Raisonnement accru (logique, code, maths). Qualité quasi indiscernable du modèle complet.":
    "Stronger reasoning (logic, code, maths). Quality nearly indistinguishable from the full model.",
  "Recherche de dépôts, gestion des issues, Pull Requests et suivi des workflows GitHub Actions.":
    "Repository search, issue management, Pull Requests and GitHub Actions workflow tracking.",
  "Recherche web en direct et extraction automatique de documentation technique à jour.":
    "Live web search and automatic extraction of up-to-date technical documentation.",
  "Recherche web et locale via l'API Brave (remplace le serveur de référence archivé).":
    "Web and local search through the Brave API (replaces the archived reference server).",
  "Recommandé (K-Quant Medium)": "Recommended (K-Quant Medium)",
  "Reproduction parfaite et sans aucune altération du modèle original. Exige beaucoup de RAM/VRAM.":
    "Perfect reproduction of the original model without any alteration. Needs a lot of RAM/VRAM.",
  "Retenu : tout appel de cet outil dans ce projet passera sans question.":
    "Remembered: every call of this tool in this project will go through without asking.",
  "Risque élevé": "High risk",
  "Sa réflexion s'affiche en direct puis se replie au-dessus de la réponse. Ouvrez-la pour voir comment il est arrivé à sa conclusion.":
    "Its reasoning shows live then folds above the answer. Open it to see how it reached its conclusion.",
  "Serveur MCP Personnalisé": "Custom MCP Server",
  "Standard d'or recommandé : compresse intelligemment chaque couche selon son importance. Meilleur équilibre vitesse / mémoire / qualité.":
    "Recommended gold standard: smartly compresses each layer according to its importance. Best balance of speed / memory / quality.",
  "Studio d'entraînement": "Training studio",
  "Tests E2E, captures d'écran et automation de navigateurs web directement depuis l'agent.":
    "E2E tests, screenshots and web browser automation directly from the agent.",
  "Tâche :": "Task:",
  "Téléchargement terminé": "Download finished",
  "Une conversation attend votre réponse": "A conversation is waiting for your answer",
  "Variante 4-bit plus légère que Q4_K_M : gagne ~10% de RAM avec une qualité quasi identique.":
    "4-bit variant lighter than Q4_K_M: saves ~10% RAM with nearly identical quality.",
  "Variante standard disponible dans le dépôt.": "Standard variant available in the repository.",
  "Veuillez sélectionner un module dans la liste ci-dessus.":
    "Please select a module in the list above.",
  "Visible de tous ceux qui travaillent sur ce projet. Pour ce que le projet a décidé, pas pour une préférence personnelle.":
    "Visible to everyone working on this project. For what the project decided, not for a personal preference.",
  "le modèle chargé ne sait pas analyser d'images": "the loaded model cannot analyze images",
  "sans limite": "no limit",
  "vérifier le résultat": "check the result",
  Équilibré: "Balanced",
  "2 fois": "2 times",
  "3 fois": "3 times",
  "5 fois": "5 times",
  "Aperçu seul": "Preview only",
  Argile: "Clay",
  "Aucune question, jamais : installations et machines distantes comprises. Dangereux — le modèle peut tout faire, y compris installer un logiciel inconnu ou effacer des fichiers. À réserver à une machine ou une tâche où une erreur ne coûte rien.":
    "No questions, ever: installations and remote machines included. Dangerous — the model can do anything, including installing unknown software or deleting files. Keep it for a machine or a task where a mistake costs nothing.",
  Automatique: "Automatic",
  Autonome: "Autonomous",
  Bas: "Low",
  "Base de connaissances": "Knowledge base",
  Calendrier: "Calendar",
  "Ce que fait chaque commande": "What each command does",
  "Cet ordinateur": "This computer",
  "Chargement en cours": "Loading",
  "Compression KV": "KV compression",
  Confiance: "Trusted",
  "Connecteurs & MCP": "Connectors & MCP",
  Converti: "Converted",
  "Diffusion locale (stable-diffusion.cpp)": "Local diffusion (stable-diffusion.cpp)",
  "Effacer l'affichage": "Clear display",
  Entretien: "Maintenance",
  "Fluide GPU": "Smooth GPU",
  "Format classique universel.": "Classic universal format.",
  "Identifiant API (my.telegram.org)": "API ID (my.telegram.org)",
  "Lecture seule : toute écriture et toute commande sont refusées, sans exception.":
    "Read-only: every write and every command is refused, without exception.",
  "Les lectures et les outils annoncés en lecture seule passent sans question. Écrire un fichier, lancer une commande ou appeler un autre outil demande toujours.":
    "Reads and tools declared read-only go through without asking. Writing a file, running a command or calling another tool always asks.",
  "LoRA (adaptateurs)": "LoRA (adapters)",
  "Moi seulement": "Only me",
  "Moteur IA": "AI Engine",
  "Moteurs (llama.cpp, sd.cpp)": "Engines (llama.cpp, sd.cpp)",
  Mousse: "Moss",
  Moyen: "Medium",
  Navigateur: "Browser",
  "OK via RAM": "OK via RAM",
  Océan: "Ocean",
  Partiel: "Partial",
  Personnes: "People",
  Pierre: "Stone",
  Prudent: "Cautious",
  "Revue de code": "Code review",
  Sauge: "Sage",
  "Sous-agent": "Sub-agent",
  Sujets: "Topics",
  "Sécurité maximale : chaque accès aux fichiers, chaque commande et chaque outil demande votre accord. C'est le réglage par défaut.":
    "Maximum safety: every file access, every command and every tool asks for your approval. This is the default setting.",
  "Tout autoriser": "Allow everything",
  "Tout ce qui se passe sur cet ordinateur passe sans question : lectures, écritures, commandes, outils. Deux choses demandent encore : installer quelque chose (un morph, un skill, un connecteur, un logiciel ou un script venu du web, dont rien ne garantit la provenance) et agir sur une autre machine.":
    "Everything happening on this computer goes through without asking: reads, writes, commands, tools. Two things still ask: installing something (a morph, a skill, a connector, a software or a script from the web, whose origin nothing guarantees) and acting on another machine.",
  "Trop lourd": "Too heavy",
  "Tunnels Microsoft": "Microsoft Tunnels",
  "Variante de Q4_0.": "Q4_0 variant.",
  Zones: "Areas",
  "libéré dans": "freed in",
  Prudence: "Caution",
  "Grande réserve : idéal si la carte affiche aussi le bureau, un navigateur ou un logiciel 3D.":
    "Large reserve: best if the card also drives the desktop, a browser or 3D software.",
  "Réserve moyenne : le bon compromis pour un PC qui fait surtout tourner Locaryn.":
    "Medium reserve: the right trade-off for a PC that mostly runs Locaryn.",
  "Réserve minimale : presque toute la VRAM libre va au modèle. À éviter si d'autres applications utilisent la carte.":
    "Minimal reserve: almost all free VRAM goes to the model. Avoid if other apps use the card.",
  "En mode risqué, si une autre application réclame de la VRAM pendant que le modèle tourne, Windows déplace une partie du modèle en mémoire système : les réponses ralentissent fortement.":
    "In risky mode, if another app claims VRAM while the model runs, Windows moves part of the model to system memory: answers slow down a lot.",
  "Au moment du chargement, Locaryn regarde la VRAM libre à cet instant — pas la VRAM totale de la carte — et la réserve se calcule sur elle : elle grandit avec la mémoire libre, mais de moins en moins vite. Le modèle doit y tenir en laissant libre cette réserve ; sinon il n'est pas chargé, à tous les niveaux, et une fenêtre explique pourquoi (un jeu ouvert, par exemple). Le contexte s'ajuste ensuite à la VRAM qui reste.":
    "When loading, Locaryn looks at the VRAM free at that moment — not the card's total VRAM — and the reserve is computed from it: it grows with free memory, but more and more slowly. The model must fit in it while leaving that reserve free; otherwise it is not loaded, at every level, and a window explains why (a game running, for example). The context then adjusts to the VRAM left.",
  "Au moment du chargement, Locaryn regarde la VRAM libre à cet instant — pas la VRAM totale de la carte. Le modèle doit y tenir en laissant libre la réserve du niveau choisi ; sinon il n'est pas chargé, à tous les niveaux, et une fenêtre explique pourquoi (un jeu ouvert, par exemple). Le contexte s'ajuste ensuite à la VRAM qui reste.":
    "When loading, Locaryn looks at the VRAM free at that moment — not the card's total VRAM. The model must fit in it while leaving the chosen level's reserve free; otherwise it is not loaded, at every level, and a window explains why (a game running, for example). The context then adjusts to the VRAM left.",
  Texte: "Text",
  taille: "size",
  tailles: "sizes",
  Licence: "License",
  famille: "family",
  familles: "families",
  "Multimodal encoder-free (texte, image, audio) avec function calling natif.":
    "Encoder-free multimodal (text, image, audio) with native function calling.",
  "Modèles légers ultra-performants (2B, 9B, 27B).":
    "Ultra-efficient lightweight models (2B, 9B, 27B).",
  "Génération d'août 2026 : agentique, appels d'outils, vision (images), contexte de 262 144 jetons. GGUF llama.cpp (unsloth) ; le projecteur d'images est proposé à part.":
    "August 2026 generation: agentic, tool calls, vision (images), 262,144-token context. llama.cpp GGUF (unsloth); the image projector is offered separately.",
  "Génération d'avril 2026 : agentique, appels d'outils fiables, vision (images), contexte de 262 144 jetons. Architecture hybride (une couche d'attention pleine sur quatre) : le cache de contexte reste petit.":
    "April 2026 generation: agentic, reliable tool calls, vision (images), 262,144-token context. Hybrid architecture (one full attention layer out of four): the context cache stays small.",
  "Génération de février 2026, multimodale (texte et images), contexte de 262 144 jetons, appels d'outils. Le 9B tient entièrement dans une carte de 6 Go en IQ4.":
    "February 2026 generation, multimodal (text and images), 262,144-token context, tool calls. The 9B fits entirely on a 6GB card in IQ4.",
  "Flagship multilingue (119+ langues), mode thinking hybride, dense et MoE.":
    "Multilingual flagship (119+ languages), hybrid thinking mode, dense and MoE.",
  "MoE agentic-coding 256k contexte.": "Agentic-coding MoE, 256k context.",
  "Raisonnement profond : maths, logique, problèmes complexes.":
    "Deep reasoning: maths, logic, complex problems.",
  "Spécialiste code et refactoring (0.5B à 32B).": "Code and refactoring specialist (0.5B to 32B).",
  "Raisonnement étape par étape (1.5B à 671B).": "Step-by-step reasoning (1.5B to 671B).",
  "MoE code (16B Lite & 236B Full).": "Code MoE (16B Lite & 236B Full).",
  "MoE multimodal (Scout 109B, Maverick 400B).": "Multimodal MoE (Scout 109B, Maverick 400B).",
  "Ultra-rapides et légers (1B, 3B).": "Ultra-fast and lightweight (1B, 3B).",
  "Modèle 7B iconique.": "Iconic 7B model.",
  "22B pour 80+ langages.": "22B for 80+ languages.",
  "14B raisonnement exceptionnel.": "14B with outstanding reasoning.",
  "SLM 3.8B edge-ready avec function calling.": "Edge-ready 3.8B SLM with function calling.",
  "9B conversationnel chinois/anglais 128k.": "9B Chinese/English conversational model, 128k.",
  "Hybrid MoE 30B (3.6B actifs) pour workflows agentiques 1M tokens.":
    "Hybrid 30B MoE (3.6B active) for 1M-token agentic workflows.",
  "Versions GGUF vérifiées de Qwen3 pour llama.cpp. Le 4B privilégie la vitesse, le 8B est le meilleur compromis sur un GPU 6 Go et le 14B utilise aussi la RAM pour gagner en qualité.":
    "Verified Qwen3 GGUF builds for llama.cpp. The 4B favours speed, the 8B is the sweet spot on a 6GB GPU, and the 14B also uses RAM for extra quality.",
  "Modèles multimodaux GGUF avec projecteur vision installé automatiquement. Le 4B tient confortablement sur une configuration 6 Go, le 12B fonctionne en mode hybride RAM + GPU.":
    "Multimodal GGUF models with the vision projector installed automatically. The 4B fits comfortably on a 6GB setup, the 12B runs in hybrid RAM + GPU mode.",
  "Qwen3.8 27B multimodal et raisonnant, proposé dans le format GGUF compatible avec le moteur local llama.cpp. Le projecteur vision adapté est installé automatiquement.":
    "Multimodal, reasoning Qwen3.8 27B in GGUF format compatible with the local llama.cpp engine. The matching vision projector is installed automatically.",
  "Raisonnement étape par étape dans un distillat Llama 70B prêt pour GPU haut de gamme. Format GGUF local.":
    "Step-by-step reasoning in a Llama 70B distillate ready for high-end GPUs. Local GGUF format.",
  "Le plus grand modèle de la famille Qwen2.5 Instruct, optimisé pour le dialogue et le travail long en GGUF local.":
    "The largest model in the Qwen2.5 Instruct family, optimised for dialogue and long-form work in local GGUF.",
  "Générer l'image": "Generate image",
  "Texte → Image": "Text → Image",
  "Image → Image": "Image → Image",
  Retouche: "Retouch",
  Format: "Format",
  "Modèle de diffusion": "Diffusion model",
  Studio: "Studio",
  "Non commité": "Uncommitted",
  Historique: "History",
  "Extension installée": "Extension installed",
  "Installation de l'extension": "Installing extension",
  "Que voulez-vous voir ?": "What do you want to see?",
  Carré: "Square",
  Paysage: "Landscape",
  Portrait: "Portrait",
  Rapide: "Fast",
  "Plus beau": "Finest",
  "Choisissez un modèle pour commencer": "Pick a model to get started",
  "Catalogue complet": "Full catalogue",
  Coffre: "Vault",
  "Téléchargement du modèle": "Downloading model",
  "Modèle prêt": "Model ready",
  binaire: "binary",
  "Aucun installé": "None installed",
  "Aucun modèle de diffusion installé.": "No diffusion model installed.",
  "Image générée": "Generated image",
  "Téléchargement…": "Downloading…",
  "Traitement en cours…": "Processing…",
  "Le plus léger. Idéal pour essayer : une image en une à deux minutes.":
    "The lightest. Perfect to try: one image in a minute or two.",
  "Les plus belles images. Plus lourd et plus lent.":
    "The most beautiful images. Heavier and slower.",
  "Plus de détails, toujours raisonnable sur une carte graphique moyenne.":
    "More detail, still comfortable on an average graphics card.",
  "Un modèle est le « cerveau » qui dessine. Il se télécharge une fois, puis tout se fait sur votre ordinateur.":
    "A model is the “brain” that draws. It downloads once, then everything happens on your computer.",
  "Une photo d'un chat qui dort au soleil…": "A photo of a cat sleeping in the sun…",
  "Votre ordinateur dessine l'image… cela peut prendre une à deux minutes.":
    "Your computer is drawing the image… this can take a minute or two.",
  "Décrivez une image à gauche, puis lancez la génération. Le résultat s'affichera ici.":
    "Describe an image on the left, then generate. The result will appear here.",
  "Diffusion en cours sur votre machine : de quelques secondes à plusieurs minutes selon le modèle.":
    "Diffusion running on your machine: from a few seconds to several minutes depending on the model.",
  "Installez un modèle à gauche pour commencer.": "Install a model on the left to get started.",
  "Décrivez l'image à produire…": "Describe the image to create…",
  Description: "Description",
  "Génération d'image": "Image generation",
  "Chercher à nouveau": "Search again",
  Affiche: "Poster",
  "Images de cette session": "Images from this session",
  "Tout mettre à jour": "Update all",
  Noyaux: "Cores",
  "Une dernière étape": "One last step",
  "Choisissez comment dessiner": "Choose how to draw",
  "Aucun modèle proposé pour l'instant.": "No model suggested yet.",
  // Rapports anonymes : pouces, erreurs, « J'ai un problème ».
  "Bonne réponse": "Good answer",
  "Mauvaise réponse": "Bad answer",
  "Merci, note envoyée": "Thanks, rating sent",
  "Non envoyée": "Not sent",
  "Qu'est-ce qui ne va pas ?": "What's wrong?",
  "Bug critique": "Critical bug",
  "Plantage, outil cassé, rien ne marche": "Crash, broken tool, nothing works",
  "Réponse juste mauvaise": "Just a bad answer",
  "Fausse, à côté ou inutile": "Wrong, off-topic or useless",
  "Envoi anonyme : cet échange et les journaux, nettoyés.":
    "Anonymous: this exchange and the logs, cleaned up.",
  "Journaux envoyés, merci": "Logs sent, thanks",
  "Réessayer l'envoi": "Retry sending",
  "Envoyer les journaux": "Send logs",
  "Anonyme, sans vos conversations": "Anonymous, without your conversations",
  "J'ai un problème": "I have a problem",
  "Signaler un problème": "Report a problem",
  "Envoyé, merci. On s'en occupe.": "Sent, thanks. We're on it.",
  "Décrivez ce qui s'est passé": "Describe what happened",
  "Ce que vous faisiez, ce que vous attendiez, ce qui est arrivé…":
    "What you were doing, what you expected, what happened…",
  Gravité: "Severity",
  "Gêne ou mauvaise réponse": "Annoyance or bad answer",
  "Joindre le dernier échange de la conversation": "Attach the last exchange of the conversation",
  "Envoi anonyme : votre description, les journaux du service et du modèle, la version, les morphs et le modèle utilisé. Chemins, e-mails, clés et adresses sont retirés.":
    "Anonymous: your description, service and model logs, version, morphs and the model in use. Paths, e-mails, keys and addresses are stripped.",
  "Envoi anonyme à chaque erreur : les journaux du service et du modèle, la version, les morphs installés et le modèle utilisé. Jamais vos conversations, vos fichiers, votre nom, vos chemins, votre adresse IP ni vos clés. Coupé, le bouton « Envoyer les journaux » reste sous les erreurs ; un pouce sur une réponse envoie seulement l'échange noté.":
    "Anonymous sending on every error: service and model logs, version, installed morphs and the model in use. Never your conversations, files, name, paths, IP address or keys. When off, the “Send logs” button stays under errors; a thumb on an answer sends only the rated exchange.",
  "Que voulez-vous faire ?": "What would you like to do?",
  "Arrêt en cours…": "Stopping…",
  "Arrêter la réponse": "Stop the reply",
  "Création de la conversation…": "Creating the conversation…",
  "Mettre en attente, après cette réponse": "Queue it, after this reply",
  "Envoyer (Entrée). Maj+Entrée va à la ligne": "Send (Enter). Shift+Enter starts a new line",
  Réfléchit: "Thinking",
  "Chargement en mémoire": "Loading into memory",
  "Lecture de la conversation": "Reading the conversation",
  "Premiers mots": "First words",
  "Ouverture de la conversation": "Opening the conversation",
  "Résumé des anciens échanges": "Summarizing earlier messages",
  "Copier la réponse": "Copy the reply",
  "Copier le texte": "Copy the text",
  "Copier tout": "Copy everything",
  Modifier: "Edit",
  "Voir en grand": "View full size",
  "Création de l'image": "Creating the image",
  "Création de la voix": "Creating the voice",
  "Image en grand": "Full-size image",
  "Fermer l'image": "Close the image",
  Lit: "Reading",
  Lu: "Read",
  Rédige: "Writing",
  Rédigé: "Wrote",
  Prépare: "Preparing",
  Modifie: "Editing",
  Modifié: "Edited",
  Cherche: "Searching",
  Cherché: "Searched",
  Parcourt: "Browsing",
  Parcouru: "Browsed",
  Consulte: "Opening",
  Consulté: "Opened",
  Récupère: "Fetching",
  Récupéré: "Fetched",
  Exécute: "Running",
  Exécuté: "Ran",
  Utilise: "Using",
  Utilisé: "Used",
  Crée: "Creating",
  Créé: "Created",
  "Tout voir": "Show all",
  Replier: "Collapse",
  Demande: "Request",
  Réponse: "Response",
  Suggestions: "Suggestions",
  "Vitesse de la dernière réponse, mesurée par le moteur":
    "Speed of the last reply, measured by the engine",
  Présentation: "Introduction",
  "Refaire le tour de l'application.": "Take the app tour again.",
  "Moteur, carte graphique et dossiers.": "Engine, graphics card and folders.",
  "Les logiciels libres embarqués.": "The open-source software included.",
  "Les notices complètes sont dans": "Full notices are in",
  ". Les modèles ne sont jamais fournis avec l'application : chacun garde sa propre licence.":
    ". Models never ship with the app: each one keeps its own licence.",
  "Aperçu dans le navigateur : pas de mise à jour ici.": "Browser preview: no updates here.",
  "Sur Linux, téléchargez la dernière version depuis GitHub.":
    "On Linux, download the latest version from GitHub.",
  "Versions sur GitHub": "Releases on GitHub",
  "depuis GitHub. Le moteur de conversation, lui, est déjà natif.":
    "from GitHub. The chat engine is already native.",
  "Versions bêta": "Beta versions",
  "Recevoir les pré-versions de l'application avant tout le monde.":
    "Get pre-releases of the app before everyone else.",
  "Morphs en bêta": "Morphs in beta",
  "Montrer dans le catalogue ceux qui ne sont pas encore vérifiés.":
    "Show those not yet verified in the catalogue.",
  "L'application et les morphs, quand vous ne vous en servez pas.":
    "The app and the morphs, while you are not using them.",
  "Versions d'essai": "Trial versions",
  "aucune : mettez à jour le pilote graphique (Vulkan), puis relancez Locaryn":
    "none: update the graphics driver (Vulkan), then restart Locaryn",
  "· à mettre à niveau au prochain démarrage": "· upgrades at the next start",
  "Carte du moteur": "Engine graphics card",
  "jamais utilisée": "never used",
  "sans expiration": "no expiry",
  "Une clé par application. Elle ne donne accès qu'aux modèles.":
    "One key per app. It only gives access to the models.",
  "L'API fournisseur est désactivée : allumez-la dans la rubrique Serveur pour créer une clé.":
    "The provider API is off: turn it on under Server to create a key.",
  "C'est fait": "Done",
  "Durée de la clé": "Key lifetime",
  "Au moment du chargement, Locaryn regarde la mémoire vidéo libre à cet instant, pas celle de la carte entière. Le modèle doit y tenir en laissant cette réserve ; sinon il n'est pas chargé, et une fenêtre explique pourquoi. Le contexte s'ajuste ensuite à la mémoire qui reste.":
    "When loading, Locaryn looks at the video memory free at that moment, not the whole card. The model must fit and leave this reserve; otherwise it is not loaded, and a window explains why. The context then adjusts to the memory left.",
  "Si une autre application réclame de la mémoire vidéo pendant que le modèle tourne, Windows en déplace une partie en mémoire système : les réponses ralentissent fortement.":
    "If another app asks for video memory while the model runs, Windows moves part of it to system memory: answers slow down a lot.",
  "Connexion à un serveur": "Connect to a server",
  "Conversations, projets, fichiers et outils passent alors par l'autre machine.":
    "Conversations, projects, files and tools then go through the other machine.",
  "Revenir en local": "Back to local",
  "Garder le mot de passe dans le trousseau du système": "Keep the password in the system keychain",
  "mot de passe gardé": "password saved",
  "Oublier ce serveur": "Forget this server",
  "Le fichier .pem de votre administrateur, si le serveur en demande un.":
    "Your administrator's .pem file, if the server requires one.",
  "Des outils et des données de l'extérieur, mis à la disposition du modèle.":
    "Outside tools and data, made available to the model.",
  "Aucun connecteur pour l'instant.": "No connectors yet.",
  "Choisir ses outils": "Choose its tools",
  "Catalogue allégé": "Light catalogue",
  "Pour les petits modèles, qui se perdent dans une longue liste de commandes.":
    "For small models, which get lost in a long list of commands.",
  "Le modèle reçoit d'abord une ligne par connecteur : son nom, ce qu'il fait, combien de commandes. Il charge un connecteur entier quand la demande le désigne. Ceux que vous citez avec « @ » et les outils intégrés restent toujours chargés.":
    "The model first gets one line per connector: its name, what it does, how many commands. It loads a whole connector when the request calls for it. Those you mention with “@” and the built-in tools always stay loaded.",
  "Idées de connecteurs": "Connector ideas",
  "Ce qui existe, et la commande à reprendre.": "What exists, and the command to reuse.",
  "Variables d'environnement, en JSON : la place d'une clé d'API":
    "Environment variables, as JSON: the place for an API key",
  Récentes: "Recent",
  "Aucune conversation à ce nom.": "No conversation by that name.",
  "Aucune conversation pour l'instant.": "No conversations yet.",
  "Installé, sur la carte NVIDIA": "Installed, on the NVIDIA card",
  "Installé, sur le processeur": "Installed, on the processor",
  "Un petit modèle local choisit où cliquer quand l'agent pilote le bureau ou le navigateur.":
    "A small local model picks where to click when the agent drives the desktop or the browser.",
  "Il répond en une fraction de seconde, sans occuper le modèle de conversation. Il s'installe tout seul quand une extension en a besoin : environ 1,3 Go, sur le disque de vos modèles.":
    "It answers in a fraction of a second, without tying up the chat model. It installs itself when an extension needs it: about 1.3 GB, on your models' drive.",
  "Nouvelles conversations": "New conversations",
  "Les conversations déjà ouvertes gardent leurs permissions ; chacune se règle depuis son panneau de réglages. Un projet a les siennes.":
    "Conversations already open keep their permissions; each has its own settings panel. A project has its own.",
  "À installer aussi sur cet appareil": "Also install on this device",
  "Le serveur auquel ce poste est connecté utilise cette extension, et elle agit sur chaque machine.":
    "The server this computer is connected to uses this extension, and it acts on each machine.",
  "Mot de passe changé.": "Password changed.",
  "Les appareils déjà connectés le restent.": "Devices already connected stay connected.",
  "Un code à scanner depuis l'application mobile : la session s'ouvre sans mot de passe.":
    "A code to scan from the mobile app: the session opens without a password.",
  "Ouvrez d'abord l'accès dans la rubrique Serveur.": "Open access under Server first.",
  "Situer les connexions": "Locate connections",
  "Ville et pays de chaque adresse, sans jamais envoyer d'adresse à personne.":
    "City and country of each address, without ever sending an address to anyone.",
  "Locaryn installe une base de géolocalisation sur ce PC (DB-IP Lite, environ 130 Mo). Seul ce fichier est téléchargé, depuis db-ip.com.":
    "Locaryn installs a geolocation database on this PC (DB-IP Lite, about 130 MB). Only that file is downloaded, from db-ip.com.",
  "Il garde sa mémoire vidéo jusqu'à ce que vous l'éjectiez.":
    "It keeps its video memory until you eject it.",
  "Sans conversation pendant ce temps, il quitte la mémoire.":
    "With no conversation for that long, it leaves memory.",
  Redémarrer: "Restart",
  "Moteur de conversation": "Chat engine",
  "Mettre à niveau": "Upgrade",
  "Pas encore installé. Il faut l'installer pour discuter avec un modèle local.":
    "Not installed yet. You need it to chat with a local model.",
  "Ce que le moteur sait faire avec vos modèles.": "What the engine can do with your models.",
  "De petits fichiers qui orientent le modèle. Ajout et retrait au prochain chargement.":
    "Small files that steer the model. Added and removed at the next load.",
  "Intensité, sans redémarrer.": "Strength, without restarting.",
  "L'entraînement se fait en Python (Unsloth, PEFT), puis":
    "Training happens in Python (Unsloth, PEFT), then",
  "produit le fichier à charger ici.": "produces the file to load here.",
  "Chemin d'un adaptateur .gguf": "Path to a .gguf adapter",
  "Cet adaptateur est classé NSFW ou sans garde-fous. Je prends la responsabilité de son usage.":
    "This adapter is rated NSFW or without safeguards. I take responsibility for its use.",
  "Rien à régler pour cette extension.": "Nothing to set for this extension.",
  "Presse-papiers inaccessible : collez le lien à la main (Ctrl+V).":
    "Clipboard unavailable: paste the link yourself (Ctrl+V).",
  "Presse-papiers illisible : collez le lien à la main (Ctrl+V).":
    "Clipboard unreadable: paste the link yourself (Ctrl+V).",
  "Ajouter une source": "Add a source",
  "Dépôt, dossier ou archive": "Repository, folder or archive",
  "Prendre dans le catalogue": "Pick from the catalogue",
  ", une adresse GitHub,": ", a GitHub address,",
  ", un dossier ou un": ", a folder or a",
  ". Plugins Locaryn et Claude Code, extensions Gemini CLI, paquets OpenCode et":
    ". Locaryn and Claude Code plugins, Gemini CLI extensions, OpenCode packages and",
  "sont reconnus seuls.": "are detected automatically.",
  "Lecture de la source…": "Reading the source…",
  "En cours…": "In progress…",
  "Refusez ce qui ne vous sert pas : l'extension marchera sans cette partie.":
    "Turn down what you do not need: the extension works without that part.",
  "Rangés dans le coffre du système. Le modèle s'en sert sans jamais les voir.":
    "Kept in the system vault. The model uses them without ever seeing them.",
  "Tous les écosystèmes": "All ecosystems",
  "Réinstaller depuis sa source": "Reinstall from its source",
  "Des modules qui ajoutent des écrans, des outils ou des savoir-faire.":
    "Modules that add screens, tools or know-how.",
  "Autres façons d'ajouter": "Other ways to add",
  "Importer un ZIP": "Import a ZIP",
  "Tout est à jour": "Everything is up to date",
  "Morphs et skills": "Morphs and skills",
  "Rien d'installé pour l'instant. « Découvrir » montre ce qui existe.":
    "Nothing installed yet. “Discover” shows what exists.",
  "Un autre cerveau pour les conversations qui le choisissent : leurs messages partent chez son fournisseur.":
    "Another brain for the conversations that choose it: their messages go to its provider.",
  "Rechercher un paquet": "Search packages",
  "Le catalogue n'a pas encore été lu.": "The catalogue has not been read yet.",
  "Source ajoutée. « Actualiser » la lira.": "Source added. “Refresh” will read it.",
  "Les commits de l'agent portent « Co-Authored-By: Locaryn ». Les vôtres ne changent pas.":
    "The agent's commits carry “Co-Authored-By: Locaryn”. Yours do not change.",
  "Portable simple": "Basic laptop",
  "Station de travail": "Workstation",
  "Ce que ce PC fait tourner": "What this PC can run",
  "Celle-ci": "This one",
  "Mémoire vive": "RAM",
  "Mémoire de la carte graphique": "Graphics card memory",
  "Cœurs du processeur": "Processor cores",
  "Voir tous les modèles": "See all models",
  "Voir ceux qui conviennent": "See the ones that fit",
  "Jeton HuggingFace": "HuggingFace token",
  "Pour télécharger les modèles à accès restreint.": "To download restricted-access models.",
  "Créez-le sur huggingface.co, dans Settings puis Access Tokens, avec le type":
    "Create it on huggingface.co, under Settings then Access Tokens, with the type",
  ". Il part uniquement vers huggingface.co, pendant un téléchargement, et reste sur cette machine : aucun fichier de projet ne le contient.":
    ". It is only sent to huggingface.co, during a download, and stays on this machine: no project file contains it.",
  "Aucun modèle d'image installé.": "No image model installed.",
  "Pour les illustrations du chat et le Studio.": "For chat illustrations and the Studio.",
  Experte: "Expert",
  "L'essentiel seulement. Le reste attend dans « Autres réglages ».":
    "Just the essentials. The rest waits under “Other settings”.",
  "Ce qui s'est passé, en cas de problème. Dossier personnel, clés et jetons masqués.":
    "What happened, if something goes wrong. Home folder, keys and tokens hidden.",
  "Rapports d'erreur": "Error reports",
  "Envoi anonyme et automatique à chaque erreur.":
    "Sent anonymously and automatically on each error.",
  "Partent : les journaux du service et du modèle, la version, les morphs installés et le modèle utilisé. Jamais vos conversations, vos fichiers, votre nom, vos chemins, votre adresse IP ni vos clés. Éteint, le bouton « Envoyer les journaux » reste sous les erreurs ; un pouce sur une réponse envoie seulement l'échange noté.":
    "Sent: the service and model logs, the version, the installed morphs and the model used. Never your conversations, files, name, paths, IP address or keys. When off, “Send logs” stays under errors; a thumb on an answer only sends the rated exchange.",
  "Relisez ce qui sera lancé sur cet ordinateur. Rien ne tourne avant votre accord.":
    "Review what will run on this computer. Nothing starts before you agree.",
  "Démarrer dès l'ajout": "Start once added",
  "Un connecteur porte déjà ce nom : retirez-le, ou changez le nom dans le JSON.":
    "A connector already has this name: remove it, or change the name in the JSON.",
  "Bloc mcpServers, copié des instructions du serveur":
    "mcpServers block, copied from the server's instructions",
  "Nom, seulement si le JSON n'en contient pas": "Name, only if the JSON has none",
  "Existe déjà": "Already exists",
  "Le modèle ne peut appeler que ceux qui sont allumés.":
    "The model can only call the ones turned on.",
  "Ce connecteur est arrêté. Sa liste d'outils vient de lui.":
    "This connector is stopped. Its tool list comes from it.",
  "Chercher un outil": "Search tools",
  "Tout couper": "Turn all off",
  "Peut effacer ou écraser": "Can delete or overwrite",
  "Lecture seule": "Read only",
  "Oublier toutes les fiches de la mémoire ?": "Forget every memory card?",
  "Locaryn ne retient encore rien de vous.": "Locaryn does not remember anything about you yet.",
  "Dites ce qu'il faut corriger ou oublier": "Say what to correct or forget",
  Corriger: "Correct",
  "Toutes les fiches": "All cards",
  "Oublier cette fiche": "Forget this card",
  "Locaryn la range déjà tout seul au repos. Ici, tout de suite.":
    "Locaryn already tidies it when idle. Here, right away.",
  "Tri de la mémoire": "Sorting memory",
  "Il donne leur titre aux conversations. Un titre écrit par vous n'est jamais remplacé.":
    "It gives conversations their title. A title you wrote is never replaced.",
  "Celui de la conversation": "The chat one",
  "Tout public": "All audiences",
  "Voir toutes les versions": "See all versions",
  "Chercher un modèle": "Search models",
  "Filtrer par taille": "Filter by size",
  "Toutes les tailles": "All sizes",
  "Les plus fournies": "Most models",
  "Filtrer par appareil": "Filter by device",
  "Tous les appareils": "All devices",
  "Ajouter par lien": "Add by link",
  "Le moteur ne publie encore aucun modèle pour cet appareil : seuls ceux qu'il accélère en partie s'affichent. « Vérifier », dans ses réglages, dit pourquoi.":
    "The engine does not publish any model for this device yet: only those it partly speeds up are shown. “Check”, in its settings, says why.",
  "Plus de filtres": "More filters",
  "Usage, contenus, année, ordre et outils.": "Use, content, year, order and tools.",
  Contenus: "Content",
  "Année de sortie": "Release year",
  Ordre: "Order",
  "Seulement ce que mon PC fait tourner": "Only what my PC can run",
  "Seulement les modèles réentraînables": "Only retrainable models",
  "Ceux qui acceptent un adaptateur LoRA.": "Those that accept a LoRA adapter.",
  "Fait tourner les modèles trop lourds, couche par couche. C'est lent.":
    "Runs models that are too heavy, layer by layer. It is slow.",
  "Relu toutes les heures.": "Reread every hour.",
  "Recherche…": "Searching…",
  "Retirer les refus d'un modèle": "Remove a model's refusals",
  "Le studio d'oblitération modifie une copie du modèle.":
    "The obliteration studio changes a copy of the model.",
  "Préparation du catalogue. Vos modèles installés restent utilisables pendant ce temps.":
    "Preparing the catalogue. Your installed models stay usable meanwhile.",
  "Analyse de ce PC en cours": "Checking this PC",
  "Autres modèles": "Other models",
  "Titres des conversations, voix et images.": "Conversation titles, voice and images.",
  "Un PC plus puissant calcule les réponses. Conversations, fichiers et outils restent ici.":
    "A more powerful PC computes the answers. Conversations, files and tools stay here.",
  "Sur l'autre PC, ouvrez l'accès et créez un identifiant : son adresse s'y affiche.":
    "On the other PC, open access and create a login: its address shows there.",
  "Retirer ce PC": "Remove this PC",
  "Une réponse, un workflow ou une génération s'achève.":
    "An answer, a workflow or a generation finishes.",
  "Le modèle a été déchargé après une longue inactivité.":
    "The model was unloaded after a long idle time.",
  "Un appareil s'appaire, ou se connecte au mode serveur.":
    "A device pairs, or connects to server mode.",
  "Mise à jour disponible, espace disque bas.": "Update available, low disk space.",
  "Notifications du système": "System notifications",
  "Éteintes, aucune bannière ne part ; la cloche de l'application garde tout.":
    "When off, no banner is sent; the app's bell keeps everything.",
  "Une réponse terminée, une question ou un accord demandé, même fenêtre ouverte.":
    "A finished answer, a question or an approval request, even with the window open.",
  "Me prévenir pour": "Notify me about",
  "Seulement en arrière-plan": "Only in the background",
  "Rien ne part quand la fenêtre est devant vous.":
    "Nothing is sent while the window is in front of you.",
  "Un échec prévient toujours, quelle que soit la durée.":
    "A failure always notifies, whatever the duration.",
  "Barre des tâches": "Taskbar",
  "L'icône montre l'avancement d'un téléchargement.": "The icon shows download progress.",
  "La croix ferme Locaryn": "The close button quits Locaryn",
  "Sinon, la fenêtre se range près de l'horloge et les tâches continuent.":
    "Otherwise, the window goes next to the clock and tasks keep running.",
  "Relier un appareil": "Connect a device",
  "Choisissez d'abord un accès ci-dessus : le code à scanner apparaît aussitôt.":
    "Choose an access above first: the code to scan appears right away.",
  "Un code à scanner, rien à taper.": "A code to scan, nothing to type.",
  "Appareil refusé. Affichez un nouveau code pour recommencer.":
    "Device refused. Show a new code to start again.",
  Agrandir: "Enlarge",
  "Code à scanner": "Code to scan",
  "En attente du scan": "Waiting for the scan",
  "Code à taper sur le téléphone": "Code to type on the phone",
  "Expiré : affichez un nouveau code.": "Expired: show a new code.",
  "Refuser cet appareil": "Refuse this device",
  "Le modèle entier sur la carte s'il y tient, le contexte dans la mémoire vidéo qui reste.":
    "The whole model on the card if it fits, the context in the video memory left.",
  "Processeur seul : la carte graphique reste libre. Bien plus lent.":
    "Processor only: the graphics card stays free. Much slower.",
  "FP16, standard": "FP16, standard",
  "Q8 : deux fois moins de mémoire vidéo": "Q8: half the video memory",
  Quart: "Quarter",
  "Q4 : quatre fois moins de mémoire vidéo": "Q4: a quarter of the video memory",
  "Enregistré. S'applique au prochain chargement du modèle.":
    "Saved. Applies the next time the model loads.",
  "Les changements s'appliquent au prochain chargement du modèle.":
    "Changes apply the next time the model loads.",
  "Machine en cours de lecture…": "Reading this machine…",
  "Auto prend toute la mémoire vidéo laissée libre par le modèle. Plus grand demande plus de mémoire vidéo ; si elle manque, des couches passent sur le processeur et tout ralentit.":
    "Auto takes all the video memory the model leaves free. Larger needs more video memory; if it runs short, layers move to the processor and everything slows down.",
  "Ce qui n'y tient pas tourne sur le processeur.": "What does not fit runs on the processor.",
  "Réduit la place de la conversation en mémoire vidéo.":
    "Reduces the room the conversation takes in video memory.",
  "Moitié (Q8) : sans perte visible, deux fois plus de contexte sur la même carte. Quart (Q4) : un peu de précision en moins sur les longs échanges. La vitesse d'écriture ne change presque pas.":
    "Half (Q8): no visible loss, twice the context on the same card. Quarter (Q4): slightly less precise on long exchanges. Writing speed barely changes.",
  "Moins de mémoire, plus rapide sur les longs contextes. À laisser activé.":
    "Less memory, faster on long contexts. Best left on.",
  "Ouvre le modèle plus vite, avec moins de copies en mémoire vive.":
    "Opens the model faster, with fewer copies in RAM.",
  "Taille de lot": "Batch size",
  "Plus grand : longues demandes lues plus vite, un peu plus de mémoire vidéo.":
    "Larger: long requests read faster, slightly more video memory.",
  "Utile quand plusieurs agents travaillent.": "Useful when several agents work.",
  "Un petit modèle propose les mots, le grand les valide : jusqu'à deux fois plus vite.":
    "A small model suggests the words, the large one checks them: up to twice as fast.",
  "Chemin du petit modèle (.gguf)": "Path to the small model (.gguf)",
  "Experts MoE sur le processeur": "MoE experts on the processor",
  "Fait tourner un très grand modèle à experts sur une petite carte.":
    "Runs a very large mixture-of-experts model on a small card.",
  "Les experts d'un modèle MoE (GLM, Qwen3-MoE, DeepSeek) restent en mémoire vive et l'attention sur la carte : bien plus rapide que de lire le modèle depuis le disque.":
    "The experts of a MoE model (GLM, Qwen3-MoE, DeepSeek) stay in RAM and attention on the card: much faster than reading the model from disk.",
  "Nombre de couches": "Number of layers",
  "Calcul sur plusieurs machines": "Computing across several machines",
  "Les machines qui exécutent": "The machines running",
  ". Vide : tout reste ici.": ". Empty: everything stays here.",
  "Le téléphone se sert des modèles de cet ordinateur et retrouve vos conversations. Rien ne passe par Internet.":
    "The phone uses this computer's models and finds your conversations. Nothing goes through the Internet.",
  "Ouvrir le lien ici": "Open the link here",
  "Choisissez un nom et un mot de passe : ils protègent votre ordinateur des autres personnes sur le Wi‑Fi.":
    "Choose a name and a password: they protect your computer from other people on the Wi‑Fi.",
  "Si Windows le demande, autorisez Locaryn sur les réseaux privés.":
    "If Windows asks, allow Locaryn on private networks.",
  "Visez ce code avec l'appareil photo, ou touchez « Scanner un QR code » dans l'app Locaryn.":
    "Point the camera at this code, or tap “Scan a QR code” in the Locaryn app.",
  "Le code apparaît ici dès que l'accès est ouvert.": "The code appears here once access is open.",
  "Pour ouvrir la session sans taper le mot de passe":
    "To open the session without typing the password",
  "Contexte du projet": "Project context",
  "Ce qui a déjà été décidé ici. Locaryn relit ces fiches avant de répondre.":
    "What has already been decided here. Locaryn rereads these notes before answering.",
  "Format de rendu, relecture…": "Output format, review…",
  "Ajouter la fiche": "Add the note",
  "Réglages du projet": "Project settings",
  "Ce que l'agent peut faire seul": "What the agent can do on its own",
  "Presse-papiers indisponible.": "Clipboard unavailable.",
  "Prêter les modèles à d'autres applications": "Lend the models to other apps",
  "Cursor, VS Code, scripts : chacune avec sa clé, et rien d'autre.":
    "Cursor, VS Code, scripts: each with its key, and nothing else.",
  "La plus simple : aucun certificat à accepter.": "The simplest: no certificate to accept.",
  "Une par application, révocable à tout moment.": "One per app, revocable at any time.",
  "Cursor, VS Code, tout client OpenAI": "Cursor, VS Code, any OpenAI client",
  "Fournisseur « OpenAI compatible » : l'adresse ci-dessus, votre clé, et le nom d'un modèle installé. La liste est sur":
    "“OpenAI compatible” provider: the address above, your key, and the name of an installed model. The list is at",
  "Mots de passe et jetons gardés dans le trousseau du système. Le modèle s'en sert par leur nom,":
    "Passwords and tokens kept in the system keychain. The model uses them by name,",
  ", sans jamais en lire la valeur.": ", without ever reading their value.",
  "Nom du secret": "Secret name",
  "Administrateur du serveur Locaryn de cette machine.":
    "Administrator of this machine's Locaryn server.",
  "Membre du serveur Locaryn de cette machine.": "Member of this machine's Locaryn server.",
  "Accès depuis vos appareils": "Access from your devices",
  "Créer un identifiant administrateur": "Create an admin login",
  "Chacun ouvre sa session depuis un autre appareil.": "Each person signs in from another device.",
  "Aucun identifiant.": "No login.",
  Copiée: "Copied",
  "Utiliser sur cette machine": "Use on this machine",
  "Mot de passe, 8 caractères au moins": "Password, at least 8 characters",
  "Le même, une seconde fois": "The same, once more",
  "Administrateur : le premier compte l'est toujours": "Administrator: the first account always is",
  "Administrateur : gère les comptes et les clés d'API":
    "Administrator: manages accounts and API keys",
  "Créer et démarrer": "Create and start",
  "Détails du service": "Service details",
  "Port, écoute et empreinte du certificat.":
    "Port, listening address and certificate fingerprint.",
  "Le téléphone la vérifie seul, avec le QR.": "The phone checks it by itself, with the QR.",
  "Autorisations de la conversation": "Conversation permissions",
  "Ne vaut qu'ici. Revenir au réglage habituel": "Only applies here. Go back to the usual setting",
  "Suit le réglage du projet, ou celui des nouvelles conversations.":
    "Follows the project setting, or the one for new conversations.",
  "Réglages de la conversation": "Conversation settings",
  "Envoyez un premier message : ses droits se règlent ensuite ici.":
    "Send a first message: its permissions can then be set here.",
  "Il quitte la liste ; ses conversations restent sur le disque.":
    "It leaves the list; its conversations stay on disk.",
  "Les modèles, les moteurs et les fichiers temporaires vivent ici. Choisissez un disque avec de la place : une famille de modèles dépasse souvent 20 Go.":
    "Models, engines and temporary files live here. Choose a drive with room: a model family often exceeds 20 GB.",
  "Autres actions sur le stockage": "More storage actions",
  "Ce qui prend de la place": "What takes up space",
  "Locaryn est ici.": "Locaryn is here.",
  "Conversations et réglages": "Conversations and settings",
  "Cette base reste en place : elle est ouverte tant que l'application tourne, la déplacer risquerait de l'abîmer.":
    "This database stays put: it is open while the app runs, and moving it could damage it.",
  "Restes de téléchargements et de générations.": "Leftovers from downloads and generations.",
  "Ce texte ouvre chaque conversation, sauf les éphémères.":
    "This text opens every conversation, except temporary ones.",
  "Rien n'est posé : le modèle répond avec son propre caractère. Écrivez ce que vous voulez qu'il soit.":
    "Nothing is set: the model answers with its own character. Write what you want it to be.",
  "Aucun modèle de voix installé : le catalogue en propose.":
    "No voice model installed: the catalogue has some.",
  "Utilisé quand aucune voix n'est choisie dans le Studio.":
    "Used when no voice is chosen in the Studio.",
  "Adresse portée par le code": "Address carried by the code",
  "Vos réponses retenues. En oublier une fait reposer la question.":
    "Your remembered answers. Forgetting one asks the question again.",
  "Gardé sur cet ordinateur.": "Kept on this computer.",
  Photo: "Photo",
  "Choisir une image": "Choose an image",
  "Facultatif. Sans serveur, tout reste sur cet ordinateur.":
    "Optional. Without a server, everything stays on this computer.",
  "Relier un serveur": "Connect a server",
  "La seule teinte de l'interface.": "The interface's only colour.",
  "Apparence d'origine": "Original look",
  "Thème sombre et vert Locaryn.": "Dark theme and Locaryn green.",
  "Aucune archive à ce nom.": "No archive by that name.",
  "Autres actions": "More actions",
  "Consignes : ce qu'elle doit faire, et surtout ne pas faire":
    "Instructions: what it must do, and above all not do",
  "Tu relis du code. Tu ne signales que ce qui peut casser.":
    "You review code. You only report what can break.",
  "Première phrase, si vous en voulez une": "First sentence, if you want one",
  "Outils permis, tous si vide": "Allowed tools, all if empty",
  "Elle lit ce que Locaryn retient de vous": "It reads what Locaryn remembers about you",
  "Sinon, elle ne connaît que ses consignes.": "Otherwise, it only knows its instructions.",
  Discuter: "Chat",
  "Tous les contenus": "All content",
  "Sans clé": "No key",
  "Sans usage connu": "No known use",
  "Aucune extension ne s'en sert : il occupe de la place pour rien.":
    "No extension uses it: it takes up space for nothing.",
  "Le moteur local ne sait pas le charger. Supprimez-le pour rendre la place.":
    "The local engine cannot load it. Delete it to free the space.",
  "Retirer le débridage": "Remove the unlock",
  Débrider: "Unlock",
  Libérer: "Unload",
  "Il répond sans filtre ni censure": "It answers without filter or censorship",
  "Tous les usages": "All uses",
  "Aucun modèle sur cet ordinateur.": "No models on this computer.",
  "Aucun modèle ne correspond à votre recherche.": "No model matches your search.",
  "Les noms de modèles, de marques et les termes techniques restent inchangés :":
    "Model names, brands and technical terms stay unchanged:",
  Ici: "Here",
  Ailleurs: "Elsewhere",
  Gérer: "Manage",
  "Charger des .gguf et régler leur intensité, sans redémarrer.":
    "Load .gguf files and set their strength, without restarting.",
  Précision: "Precision",
  "Choisir Q4, Q5, Q6 ou Q8 au téléchargement.": "Choose Q4, Q5, Q6 or Q8 when downloading.",
  "Un contexte plus long, à mémoire vidéo égale.": "A longer context for the same video memory.",
  "Partage avec la mémoire vive": "Sharing with RAM",
  "Des modèles plus gros que la carte graphique.": "Models larger than the graphics card.",
  "Un petit modèle accélère les réponses d'un grand.":
    "A small model speeds up a large one's answers.",
  "Entraînement LoRA ou QLoRA": "LoRA or QLoRA training",
  "En Python, avec Unsloth ou PEFT.": "In Python, with Unsloth or PEFT.",
  "Un petit modèle apprend d'un grand, en Python.":
    "A small model learns from a large one, in Python.",
  "Retrait des refus": "Removing refusals",
  "Une chirurgie des poids, en Python.": "Surgery on the weights, in Python.",
  "Adapter un modèle": "Adapt a model",
  "Ce que Locaryn sait faire, et ce qui se prépare ailleurs.":
    "What Locaryn can do, and what is prepared elsewhere.",
  "Trouver un modèle": "Find a model",
  "Adaptateurs chargés": "Loaded adapters",
  "Ce moteur exécute les modèles, il ne les entraîne pas. Le résultat, en GGUF, se charge ensuite ici.":
    "This engine runs models, it does not train them. The result, as GGUF, then loads here.",
  "Aucun projet. Ajoutez-en un depuis la barre latérale.": "No projects. Add one from the sidebar.",
  "Effacement impossible": "Could not erase",
  "Choisissez un module dans la liste ci-dessus.": "Choose a module in the list above.",
  "Rien ici pour l'instant. Chaque extension de création installée y ajoute son atelier.":
    "Nothing here yet. Each creative extension you install adds its workshop.",
  "Conversations, comptes, clés, mémoire et morphs installés. Irrécupérable.":
    "Conversations, accounts, keys, memory and installed morphs. Cannot be recovered.",
  "Il faudra les retélécharger pour s'en servir à nouveau.":
    "You will have to download them again to use them.",
  "Réinstallés automatiquement quand vous en avez besoin.":
    "Reinstalled automatically when you need them.",
  "Ce que vous avez produit dans Locaryn. Irrécupérable.":
    "What you made in Locaryn. Cannot be recovered.",
  "Effacer ce que vous choisissez, garder le reste. L'application redémarre.":
    "Erase what you choose, keep the rest. The app restarts.",
  "Mesure des dossiers…": "Measuring folders…",
  "Confirmer la remise à zéro": "Confirm the reset",
  "Locaryn se ferme, efface ces données, puis se rouvre. Cette action ne s'annule pas.":
    "Locaryn closes, erases this data, then reopens. This cannot be undone.",
  "Fermeture…": "Closing…",
  "Démarrer avec l'application": "Start with the app",
  "Enregistrer les connecteurs": "Save the connectors",
  "Nom de la variable": "Variable name",
  "Ajouter un modèle par son lien": "Add a model by its link",
  "Nom, dépôt HuggingFace ou lien .gguf": "Name, HuggingFace repository or .gguf link",
  Conseillées: "Recommended",
  Légères: "Light",
  Fidèles: "Faithful",
  "Choisir la version à installer": "Choose the version to install",
  "Lecture du dépôt…": "Reading the repository…",
  "Locaryn peut ouvrir une version prête à l'emploi :": "Locaryn can open a ready-to-use version:",
  "Aucune version séparée dans ce dépôt : il s'installe en entier, réglages compris.":
    "No separate version in this repository: it installs whole, settings included.",
  "Filtrer les versions": "Filter versions",
  "Comprendre les lettres et les chiffres": "What the letters and numbers mean",
  "Q4_K_M : le bon équilibre entre vitesse, mémoire et qualité.":
    "Q4_K_M: the right balance of speed, memory and quality.",
  "Q3 et IQ : pour une machine modeste ou une carte de 4 à 8 Go.":
    "Q3 and IQ: for a modest machine or a 4 to 8 GB card.",
  "Q6_K : presque la qualité de Q8_0, avec 20 % de mémoire en moins.":
    "Q6_K: almost Q8_0 quality, with 20% less memory.",
  "Q4_0 : une compression plus ancienne, un peu moins fine que Q4_K_M.":
    "Q4_0: an older compression, slightly coarser than Q4_K_M.",
  "S, M, L : la même compression, légère, moyenne ou plus fidèle.":
    "S, M, L: the same compression, light, medium or more faithful.",
  "Ouvrir la version prête": "Open the ready version",
  "Installer tout le dépôt": "Install the whole repository",
  "Ce modèle n'est pas encore pris en charge par AirLLM": "AirLLM does not support this model yet",
  "AirLLM charge les couches une par une : un modèle trop lourd tourne quand même, lentement, sur une carte de 4 Go. Il connaît pour l'instant Llama 2 et 3, Mistral, Mixtral et Qwen.":
    "AirLLM loads layers one at a time: a model that is too heavy still runs, slowly, on a 4 GB card. For now it knows Llama 2 and 3, Mistral, Mixtral and Qwen.",
  "Les modèles compatibles se téléchargent en pleine précision, environ deux fois la taille indiquée ici, puis se lancent d'un clic.":
    "Compatible models download in full precision, about twice the size shown here, then start in one click.",
  "Estimation pour ce PC": "Estimate for this PC",
  "Plus le chiffre est haut, plus il est fidèle et lourd":
    "The higher the number, the more faithful and heavy it is",
  "Aucun réglage à ce nom.": "No setting by that name.",
  "Rubriques des réglages": "Settings sections",
  "Chercher un réglage": "Search settings",
  "Autres réglages": "Other settings",
  "Passer en mode expert": "Switch to expert mode",
  "Passer en mode simple": "Switch to simple mode",
  "En savoir plus": "Learn more",
  "Chercher une conversation": "Search conversations",
  "Bêta, non testée": "Beta, untested",
  "Démarré ailleurs": "Started elsewhere",
  "Démarrez-le vous-même : Locaryn s'y connectera ensuite.":
    "Start it yourself: Locaryn will then connect to it.",
  "Masquer ses skills": "Hide its skills",
  "Voir ses skills": "See its skills",
  "Aucun skill connu pour ce noyau.": "No known skill for this core.",
  "jamais demandée": "never requested",
  "Les catalogues lus pour remplir cette liste.": "The catalogues read to fill this list.",
  Réponses: "Answers",
  Autorisations: "Permissions",
  "Espace disque": "Disk space",
  Choisir: "Choose",
  Lancer: "Run",
  Téléphone: "Phone",
  "Nom affiché": "Display name",
  Rétablir: "Restore",
  "Accent Océan": "Ocean accent",
  "Garder le modèle en mémoire": "Keep the model in memory",
  "Micro, caméra et autres accès": "Microphone, camera and other access",
  "Aucune réponse retenue pour l'instant.": "No answer remembered yet.",
  "Un outil attend votre accord.": "A tool is waiting for your approval.",
  "Trier la mémoire": "Sort memory",
  "Aucun modèle local n'est chargé : le tri se fera avec un modèle distant de votre choix.":
    "No local model is loaded: sorting will use a remote model of your choice.",
  "Choisir un modèle…": "Choose a model…",
  "Installer l'app sur le téléphone": "Install the app on the phone",
  "Scannez ce code avec l'appareil photo du téléphone Android, puis ouvrez le fichier téléchargé.":
    "Scan this code with the Android phone's camera, then open the downloaded file.",
  "Ouvrir l'accès au téléphone": "Open access for the phone",
  "Ouvrir l'accès": "Open access",
  "Relier le téléphone": "Connect the phone",
  "Bon à savoir": "Good to know",
  "Cet ordinateur fait le travail : il doit rester allumé, avec Locaryn ouvert ou réduit.":
    "This computer does the work: it must stay on, with Locaryn open or minimised.",
  "Le téléphone doit être sur le même Wi‑Fi que l'ordinateur. Hors de chez vous, il ne le trouvera pas.":
    "The phone must be on the same Wi‑Fi as the computer. Away from home, it will not find it.",
  "Les réponses ne vont pas plus vite que sur l'ordinateur.":
    "Answers are no faster than on the computer.",
  "Installer des modèles et changer les réglages se fait sur l'ordinateur.":
    "Installing models and changing settings is done on the computer.",
  "L'app existe pour Android. Sur iPhone, elle n'est pas encore disponible.":
    "The app exists for Android. It is not available on iPhone yet.",
  Déplacer: "Move",
  Capacités: "Capabilities",
  "Cette machine": "This machine",
  "Ce que le modèle garde en tête : messages, fichiers lus, outils.":
    "What the model keeps in mind: messages, files read, tools.",
  "Couches sur la carte": "Layers on the card",
  "Compression du cache": "Cache compression",
  Moitié: "Half",
  "Fils du processeur": "Processor threads",
  "Une page sans adresse": "A page without an address",
  "Une partie": "Some",
  "Décisions rapides": "Quick decisions",
  "Pour tous les projets.": "For all projects.",
  "Créer un dépôt Git": "Create a Git repository",
  "Dans un projet qui n'en a pas, dès que l'agent écrit : chaque modification se suit et s'annule.":
    "In a project without one, as soon as the agent writes: every change can be tracked and undone.",
  "Jamais à la racine d'un disque ni dans votre dossier personnel.":
    "Never at the root of a drive or in your home folder.",
  "Signer les commits": "Sign commits",
  Connecté: "Connected",
  "Aucun secret enregistré.": "No secret saved.",
  Libellé: "Label",
  "Personne : le serveur est arrêté, Locaryn reste sur cette machine.":
    "No one: the server is stopped, Locaryn stays on this machine.",
  Désactivé: "Off",
  "Fermer la fenêtre garde le service actif ; « Quitter Locaryn », près de l'horloge, arrête les deux.":
    "Closing the window keeps the service running; “Quit Locaryn”, next to the clock, stops both.",
  "Disponible dès que le code QR du mode choisi est affiché":
    "Available once the QR code of the chosen mode is shown",
  "Mises à jour automatiques": "Automatic updates",
  "Ouvrez pour choisir un modèle.": "Open to choose a model.",
  Prêt: "Ready",
  "Chargement du modèle": "Loading the model",
  "Couches sur la carte graphique": "Layers on the graphics card",
  "Appliquer et recharger le modèle": "Apply and reload the model",
  "Enregistrer pour le prochain chargement": "Save for the next load",
  Machine: "Machine",
  Usage: "Use",
  Tailles: "Sizes",
  Réentraînable: "Retrainable",
  Recevoir: "Receive",
  "Archive ZIP": "ZIP archive",
  "Formats acceptés": "Accepted formats",
  "Dépôt GitHub": "GitHub repository",
  "Commande locale": "Local command",
  "Mes modèles": "My models",
  Moteur: "Engine",
  Revoir: "View again",
  Licences: "Licenses",
  Changer: "Change",
  "Nom de l'application (ex : Cursor du portable)": "Application name (e.g. Cursor on the laptop)",
  "Nom de l'application": "Application name",
  "Sans expiration": "No expiry",
  "Aucune clé pour l'instant.": "No key yet.",
  "Clé sans nom": "Unnamed key",
  Révoquer: "Revoke",
  "Copiez cette clé maintenant : elle ne sera plus affichée.":
    "Copy this key now: it will not be shown again.",
  Valider: "Confirm",
  Confirmer: "Confirm",
  "Ranger dans le coffre": "Store in the vault",
  "Prudence au chargement": "Loading caution",
  fichier: "file",
  navigateur: "browser",
  "Navigateur intégré de Locaryn, visible dans l'espace de travail":
    "Locaryn's built-in browser, visible in the workspace",
  "Afficher les messages précédents": "Show earlier messages",
  choisir: "choose",
  valider: "confirm",
  fermer: "close",
  "sur votre machine": "on your machine",
  "Vérification de": "Checking",
  "modèles utilisables": "usable models",
  "modèle utilisable": "usable model",
  "Votre compte": "Your account",
  "Lecture de l'état de votre compte…": "Reading your account status…",
  "Non connecté": "Not signed in",
  "Connecté : vos modèles utilisent votre abonnement.":
    "Signed in: your models use your subscription.",
  "Connectez votre abonnement pour utiliser ses modèles. La page de connexion officielle s'ouvre dans votre navigateur.":
    "Connect your subscription to use its models. The official sign-in page opens in your browser.",
  "Si la page ne s'est pas ouverte": "If the page did not open",
  "Ouvrir la page de connexion": "Open the sign-in page",
  "Se déconnecter": "Sign out",
  "Collez le code affiché après la connexion": "Paste the code shown after signing in",
  "Les modèles que le compte refuse ou qui n'ont pas répondu à la vérification":
    "Models the account refuses or that did not answer the check",
  "Masquer les modèles en échec": "Hide failing models",
  "Afficher les modèles masqués": "Show hidden models",
  jetons: "tokens",
  gratuit: "free",
  outils: "tools",
  "ne répond pas": "not responding",
  "non servi par le compte": "not served by the account",
  "Mot de passe": "Password",
  Adresse: "Address",
  Bientôt: "Soon",
  "Ajouter un connecteur": "Add a connector",
  "Mot de passe actuel": "Current password",
  "Nouveau mot de passe": "New password",
  "Modification…": "Changing…",
  "Changer le mot de passe": "Change password",
  "Connecter un appareil": "Connect a device",
  "Afficher le code": "Show the code",
  "Application mobile": "Mobile app",
  "Interface web": "Web interface",
  "Application PC": "Desktop app",
  Application: "Application",
  "Appareils connectés": "Connected devices",
  "Aucun appareil n'est connecté à ce compte.": "No device is connected to this account.",
  "Sessions terminées": "Ended sessions",
  Déconnecter: "Disconnect",
  Toujours: "Always",
  "Voir le journal": "View the log",
  Disponible: "Available",
  Absent: "Missing",
  Intensité: "Strength",
  "Invite de commandes": "Command prompt",
  prévu: "planned",
  "Réglages non enregistrés : action annulée.": "Settings not saved: action cancelled.",
  "Mots de passe": "Passwords",
  "Rien à configurer pour l'instant.": "Nothing to configure for now.",
  Contenu: "Contents",
  "Ouvrir l'aperçu": "Open the preview",
  Projet: "Project",
  "Application web · serveur de dev": "Web app · dev server",
  "Aucune figure.": "No figure.",
  "Colle le diff à relire.": "Paste the diff to review.",
  Affichage: "View",
  "Afficher la page dans le navigateur": "Show the page in the browser",
  "Lancer le serveur de développement et afficher l'aperçu":
    "Start the dev server and show the preview",
  "Exécuter dans le terminal du panneau": "Run in the panel's terminal",
  Exécuter: "Run",
  "Ouvrir dans VS Code": "Open in VS Code",
  "Autres façons d'ouvrir": "Other ways to open",
  "Ouvrir dans le terminal": "Open in the terminal",
  "PC de jeu": "Gaming PC",
  "Modèle d'image": "Image model",
  Identifiants: "Credentials",
  Simple: "Simple",
  Voir: "View",
  "En mémoire": "In memory",
  accordée: "granted",
  refusée: "denied",
  "-1 : autant que la mémoire vidéo le permet. 0 : processeur seul.":
    "-1: as many as video memory allows. 0: processor only.",
  "Lot d'évaluation": "Evaluation batch",
  "Jetons lus d'un coup. Plus grand : lecture plus rapide, plus de mémoire.":
    "Tokens read at once. Larger: faster reading, more memory.",
  "Lot physique": "Physical batch",
  "0 : choisi pour votre carte.": "0: chosen for your card.",
  "Réponses simultanées": "Simultaneous replies",
  "Chaque emplacement se partage la fenêtre de contexte.": "The slots share the context window.",
  "Points de reprise du contexte": "Context checkpoints",
  "0 : valeur du moteur.": "0: engine default.",
  "Moins de mémoire vidéo ; nécessaire pour un cache KV compressé.":
    "Less video memory; required for a compressed KV cache.",
  "Cache KV": "KV cache",
  "Cache KV unifié": "Unified KV cache",
  "Un seul cache partagé entre les réponses simultanées.":
    "One cache shared by simultaneous replies.",
  "Cache KV sur la carte graphique": "KV cache on the graphics card",
  "Le système ne le déplace pas vers le disque.": "The system does not move it to disk.",
  "MTP (tête intégrée au modèle)": "MTP (head built into the model)",
  "Modèle brouillon": "Draft model",
  "N-grammes (sans second modèle)": "N-grams (no second model)",
  "F16 — précision complète": "F16 — full precision",
  "Q8 — moitié moins de mémoire": "Q8 — half the memory",
  "Q4 — le plus léger": "Q4 — the lightest",
  "Jetons proposés, au plus": "Proposed tokens, at most",
  "Jetons proposés, au moins": "Proposed tokens, at least",
  "Probabilité minimale": "Minimum probability",
  Groupe: "Group",
  Titre: "Title",
  "Aucun modèle de conversation": "No chat model",
  "Trier avec ce modèle": "Sort with this model",
  "Pour ce tri seulement : la conversation garde son modèle. Toute la mémoire part chez ce fournisseur, et le tri consomme son quota.":
    "For this sort only: the conversation keeps its model. The whole memory goes to this provider, and the sort uses its quota.",
  "Aucun modèle distant n'est disponible. Chargez un modèle local en lui envoyant un message, ou ajoutez un fournisseur depuis les extensions, puis relancez le tri.":
    "No remote model is available. Load a local model by sending it a message, or add a provider from the extensions, then sort again.",
  Fournisseur: "Provider",
  "Image jointe": "Attached image",
  "Image créée": "Created image",
  "Chercher sur HuggingFace": "Search HuggingFace",
  "Info AirLLM": "AirLLM info",
  Température: "Temperature",
  "Pénalité de répétition": "Repeat penalty",
  "Longueur maximale de la réponse": "Maximum reply length",
  Graine: "Seed",
  "Au hasard": "Random",
  "Figer la graine": "Fix the seed",
  "Tirer la graine au hasard": "Use a random seed",
  Sons: "Sounds",
  Essayer: "Try it",
  "Nom non vérifié : refusez si ce n'est pas le vôtre.":
    "Unverified name: refuse it if it is not yours.",
  "ne peut pas démarrer son moteur : la permission « Exécuter des commandes » n'est pas accordée. Ses modèles et ses filtres n'apparaîtront pas tant qu'elle manque.":
    "cannot start its engine: the “Run commands” permission is not granted. Its models and filters will not appear until it is.",
  "Accorder et démarrer": "Grant and start",
  Profil: "Profile",
  Sans: "None",
  "L'accès est ouvert. Vous pouvez le fermer à tout moment.":
    "Access is open. You can close it at any time.",
  "veut se relier. Tapez ce code sur le téléphone :":
    "wants to connect. Type this code on the phone:",
  "Ce n'est pas mon téléphone": "This is not my phone",
  "Le rendu final est en A2 sur papier grain torchon.":
    "The final print is A2 on rough-grain paper.",
  "Sur cette machine": "On this machine",
  "Clés d'API": "API keys",
  "Gérer les clés": "Manage keys",
  "Configurer une application": "Set up an application",
  "API fournisseur": "Provider API",
  "Le shell s'est terminé": "The shell has ended",
  Relancer: "Restart",
  "Arrêter le processus": "Stop the process",
  "Nom (ex. wsl-sudo-Ubuntu)": "Name (e.g. wsl-sudo-Ubuntu)",
  Valeur: "Value",
  valeur: "value",
  "Revenir au profil local": "Back to the local profile",
  "Un instant…": "One moment…",
  "Adresse de connexion": "Connection address",
  "Ouvre la session de ce compte sur un téléphone, sans mot de passe":
    "Signs this account in on a phone, without a password",
  "Nom d'utilisateur": "Username",
  Port: "Port",
  Écoute: "Listening on",
  "Ajouter une variable": "Add a variable",
  "Nommage…": "Naming…",
  "Hors du dossier de stockage :": "Outside the storage folder:",
  Nettoyer: "Clean up",
  "Soutenir Locaryn": "Support Locaryn",
  "Locaryn vous plaît ?": "Do you like Locaryn?",
  "Vous êtes sûr ?": "Are you sure?",
  "Je maintiens Locaryn bénévolement, sur mon temps libre. Savoir que le projet plaît aux gens compte énormément pour continuer à l'améliorer — une étoile, c'est un clic, et c'est gratuit.":
    "I maintain Locaryn as a volunteer, in my spare time. Knowing that people like the project matters a lot for improving it — a star is one click, and it is free.",
  "Non, merci": "No, thanks",
  "Merci !": "Thank you!",
  "Copie impossible": "Copy failed",
  "Voir toutes les étapes": "Show every step",
  "Rien d'affiché pour l'instant…": "Nothing displayed yet…",
  "attend votre accord": "waiting for your approval",
  "Votre réponse": "Your answer",
  "Répondre à la commande": "Answer the command",
  "attend une réponse": "waiting for an answer",
  "a posé une question": "asked a question",
  "laissée en cours": "left running",
  "Attend la suite": "Waiting for more",
  "Suite lue": "Read more",
  "Arrête la commande": "Stopping the command",
  "Commande arrêtée": "Command stopped",
  Répond: "Answering",
  Répondu: "Answered",
  Monter: "Up",
  Descendre: "Down",
  Cocher: "Tick",
  terminée: "finished",
  délai: "timeout",
  "Les appareils sur le même Wi‑Fi que cette machine, après avoir scanné le code.":
    "Devices on the same Wi‑Fi as this machine, once they have scanned the code.",
  "Demande d'autorisation": "Permission request",
  veut: "wants to",
  "Retenir ma réponse": "Remember my answer",
  Autorisé: "Allowed",
  Refusé: "Denied",
  "en attente": "waiting",
  "Installer un morph ou un skill": "Install a morph or a skill",
  Ouvrir: "Open",
  "Rechercher un modèle": "Search for a model",
  "Type de modèle": "Model type",
  "Ouvrir le catalogue": "Open the catalog",
  "Aucun modèle installé ne correspond.": "No installed model matches.",
  "Hors de sa portée": "Out of its reach",
  "Inspection du schéma de base de données, requêtes SQL sécurisées en lecture seule et assistance à la migration.":
    "Database schema inspection, safe read-only SQL queries and migration help.",
  Oui: "Yes",
  Non: "No",
  "Je soutiens à fond": "I fully support it",
  "Bon, d'accord": "All right then",
  "« Oui » met une étoile à Locaryn. « Je soutiens à fond » en met une à tous les dépôts du projet Locaryn.":
    "“Yes” stars Locaryn. “I fully support it” stars every repository of the Locaryn project.",
  "Cette machine est ARM64 : la version x64 tourne sous émulation, plus lentement. Installez":
    "This machine is ARM64: the x64 version runs under emulation, more slowly. Install",
  "(Réglages → Performance). Choisissez une version plus légère du modèle, un contexte plus court, ou un niveau de prudence moins strict.":
    "(Settings → Performance). Choose a lighter version of the model, a shorter context, or a less strict caution level.",
  "quelques secondes": "a few seconds",
  "0 : choisi automatiquement.": "0: chosen automatically.",
  "aujourd'hui": "today",
  hier: "yesterday",
  Pin: "Pine",
  "En ligne": "Online",
  "Actualisation des extensions": "Refreshing extensions",
  "Actualisation du catalogue": "Refreshing the catalog",
  "Ajout du projet": "Adding the project",
  "Annulation du téléchargement": "Cancelling the download",
  Archivage: "Archiving",
  "Arrêt du sous-agent": "Stopping the sub-agent",
  "Changement des autorisations": "Changing the permissions",
  "Choix du fichier": "Choosing the file",
  "Choix du modèle": "Choosing the model",
  "Copie du chemin": "Copying the path",
  "Copie du diagnostic": "Copying the diagnostics",
  "Copie du message": "Copying the message",
  "Copie du mot de passe": "Copying the password",
  Débridage: "Unlocking",
  "Enregistrement de la réponse": "Saving the reply",
  "Enregistrement des performances": "Saving the performance settings",
  "Enregistrement du projet": "Saving the project",
  "Envoi de la réponse": "Sending the reply",
  "Fermeture de la question": "Closing the question",
  "Lecture du mot de passe": "Reading the password",
  "Libérer la mémoire": "Freeing the memory",
  "Ouverture du dossier des modèles": "Opening the models folder",
  "Ouverture du dossier du projet": "Opening the project folder",
  "Ouverture du dossier": "Opening the folder",
  "Ouverture du lien": "Opening the link",
  "Ouverture du projet": "Opening the project",
  "Ouverture du tableau de bord": "Opening the dashboard",
  Rangement: "Filing",
  "Recherche sur HuggingFace": "Searching HuggingFace",
  Renommage: "Renaming",
  "Source de catalogue": "Catalog source",
  "Archivage impossible": "Could not archive",
  "Suppression impossible": "Could not delete",
  "Retouche impossible": "Could not edit",
  "Enregistrement impossible": "Could not save",
  "Adresse de modèle refusée : seules les adresses https passent.":
    "Model address refused: only https addresses are accepted.",
  "La conversation est encore vide.": "The conversation is still empty.",
  "La conversation n'a pas pu être créée": "The conversation could not be created",
  "Nom du projet": "Project name",
  "Réglage des mises à jour non enregistré.": "Update setting not saved.",
  "Il décide de la mémoire, des skills et du fournisseur de cette conversation seulement.":
    "It decides the memory, skills and provider of this conversation only.",
  "Noyau Locaryn": "Locaryn core",
  "Celui de l'application : vos modèles, vos règles, vos outils.":
    "The application's own: your models, your rules, your tools.",
  "Non abouti": "Not completed",
  Plan: "Plan",
  Temporaire: "Temporary",
  Fait: "Done",
  "La connexion n'a pas démarré.": "The sign-in did not start.",
  "Code refusé.": "Code refused.",
  "Connecté.": "Signed in.",
  Documentation: "Documentation",
  Type: "Type",
  Destinations: "Destinations",
  "la carte NVIDIA": "the NVIDIA card",
  "le processeur": "the processor",
  Terminal: "Terminal",
  "Connexion par mot de passe": "Password sign-in",
  "Connexion par QR code": "QR code sign-in",
  "Nouvelle adresse": "New address",
  "8 caractères minimum.": "At least 8 characters.",
  "Les deux mots de passe diffèrent.": "The two passwords differ.",
  "Génération et retouche d'images": "Image creation and editing",
  Voix: "Voice",
  Musique: "Music",
  "Modèles 3D": "3D models",
  "Très grands modèles sur petite carte": "Very large models on a small card",
  Entraînement: "Training",
  "Embeddings / RAG": "Embeddings / RAG",
  "Modèle de voix": "Voice model",
  Fichier: "File",
  "la variable": "the variable",
  "Morphs Locaryn": "Locaryn morphs",
  "l'installation d'un modèle classé NSFW / sans garde-fous":
    "the installation of a model rated NSFW / unguarded",
  Source: "Source",
  "Avec l'appareil photo du téléphone, ou dans l'app Locaryn : « Scanner un QR code ».":
    "With the phone's camera, or in the Locaryn app: “Scan a QR code”.",
  "Aucune page officielle pour ce relais.": "No official page for this relay.",
  "Nouveau code": "New code",
  Signature: "Signature",
  "Contexte long": "Long context",
  "Choisissez un nom.": "Choose a name.",
  "Le mot de passe doit faire au moins 8 caractères.":
    "The password must have at least 8 characters.",
  Secrets: "Secrets",
  Stable: "Stable",
  Bêta: "Beta",
  Versions: "Versions",
  Compatible: "Compatible",
  Sources: "Sources",
  Notifications: "Notifications",
  "Revenir au profil local ? Le compte reste sur le serveur.":
    "Go back to the local profile? The account stays on the server.",
  Créer: "Create",
  "Le modèle travaille dans cette conversation": "The model is working in this conversation",
  "Une réponse est arrivée pendant que vous étiez ailleurs":
    "A reply arrived while you were elsewhere",
  "Merci ! Les étoiles n'ont pas pu être posées — GitHub n'a pas répondu.":
    "Thank you! The stars could not be added — GitHub did not answer.",
  "Merci énormément ! Les étoiles se posent sur GitHub…":
    "Thank you so much! The stars are being added on GitHub…",
  Lecture: "Read",
  Modification: "Change",
  Critique: "Critical",
  "Cette fois": "This time",
  Session: "Session",
  "Ce projet": "This project",
  "Mise à jour de Locaryn disponible": "Locaryn update available",
  "utiliser votre micro": "use your microphone",
  "Le son n'est capté que pendant un enregistrement, et il reste sur cet ordinateur.":
    "Sound is captured only during a recording, and it stays on this computer.",
  "utiliser votre caméra": "use your camera",
  "L'image n'est prise que tant que la page s'en sert.":
    "The image is taken only while the page uses it.",
  "connaître votre position": "know your location",
  "La page reçoit l'endroit approximatif où se trouve cet ordinateur.":
    "The page receives the approximate place where this computer is.",
  "vous envoyer des notifications": "send you notifications",
  "Des messages pourront s'afficher dans le coin de l'écran.":
    "Messages may appear in the corner of the screen.",
  "lire ce que vous avez copié": "read what you copied",
  "La page verra le dernier texte ou la dernière image copiés.":
    "The page will see the last text or image you copied.",
  "lire les capteurs de l'appareil": "read the device's sensors",
  "Mouvement, orientation ou lumière, selon l'appareil.":
    "Motion, orientation or light, depending on the device.",
  "télécharger plusieurs fichiers d'affilée": "download several files in a row",
  "Les fichiers arrivent dans votre dossier de téléchargements.":
    "The files go to your downloads folder.",
  "modifier des fichiers que vous choisissez": "edit files you choose",
  "Seuls les fichiers ou dossiers que vous lui ouvrez sont concernés.":
    "Only the files or folders you open for it are concerned.",
  "voir les polices installées": "see the installed fonts",
  "La liste des polices de cet ordinateur.": "The list of fonts on this computer.",
  "piloter vos appareils MIDI": "control your MIDI devices",
  "Claviers et contrôleurs de musique branchés à cet ordinateur.":
    "Keyboards and music controllers plugged into this computer.",
  "placer des fenêtres sur vos écrans": "place windows on your screens",
  "La page connaîtra la disposition de vos écrans.":
    "The page will know how your screens are arranged.",
  "accéder à une fonction de l'appareil": "access a device feature",
  "Refusez si vous ne savez pas pourquoi elle le demande.":
    "Refuse if you do not know why it is asking.",
  "Une extension de Locaryn": "A Locaryn extension",
  "pour ce site": "for this site",
  "pour Locaryn": "for Locaryn",
  Micro: "Microphone",
  Caméra: "Camera",
  Position: "Location",
  "Presse-papiers": "Clipboard",
  Capteurs: "Sensors",
  "Téléchargements multiples": "Multiple downloads",
  Polices: "Fonts",
  "Appareils MIDI": "MIDI devices",
  "Placement des fenêtres": "Window placement",
  "en conflit": "conflicting",
  "Chemin copié": "Path copied",
  "Confirmer ?": "Confirm?",
  "Chemin du dossier projet": "Project folder path",
  "Chemin de l'image": "Image path",
  "accélération déclarée par le moteur.": "acceleration declared by the engine.",
  "déclaré par le moteur": "declared by the engine",
  "variante que le moteur a servie à la dernière réponse":
    "variant the engine served for the last reply",
  "Ouvrez une conversation pour exécuter ses fichiers.": "Open a conversation to run its files.",
  "L'installation n'a pas abouti.": "The installation did not complete.",
  "L'extension de cette passerelle n'est plus installée.":
    "This gateway's extension is no longer installed.",
  "Aucune conversation affichée.": "No conversation shown.",
  "Envoi possible seulement dans l'application.": "Sending is only possible in the application.",
  "Aucun sous-agent n'a abouti": "No sub-agent completed",
  "Espace disque bas": "Low disk space",
  "Un appareil demande à s'appairer": "A device is asking to pair",
  "Appareil sans nom": "Unnamed device",
  "Nouvelle connexion au compte": "New sign-in to the account",
  "Modèle déchargé": "Model unloaded",
  "le presse-papiers a refusé": "the clipboard refused",
  "Locaryn veut afficher un secret de la conversation.":
    "Locaryn wants to show a secret from the conversation.",
  "Locaryn veut copier un texte qui contient un secret.":
    "Locaryn wants to copy text that contains a secret.",
  Masqué: "Hidden",
  "Texte masqué — cliquer pour l'afficher": "Hidden text — click to show",
  "Cliquer pour masquer": "Click to hide",
  "Vérification refusée.": "Verification refused.",
  "Copié.": "Copied.",
  "Repérés dans la conversation": "Spotted in the conversation",
  "Les secrets trouvés dans vos messages, gardés dans le trousseau du système. Afficher ou copier demande de prouver que c'est vous.":
    "Secrets found in your messages, kept in the system keychain. Showing or copying them requires proving it is you.",
  "Aucun secret pour l'instant.": "No secrets yet.",
  "Vérifier ce serveur": "Verify this server",
  "Sur l'ordinateur serveur, ouvrez Réglages, Serveur, Détails du service : l'empreinte de l'autorité doit être identique.":
    "On the server computer, open Settings, Server, Service details: the authority fingerprint must be identical.",
  "Différente, annuler": "Different, cancel",
  "Identique, continuer": "Identical, continue",
  "Empreinte de l'autorité": "Authority fingerprint",
  "Un autre PC qui ajoute celui-ci affiche cette empreinte avant d'envoyer le mot de passe : elle doit être identique.":
    "Another PC adding this one shows this fingerprint before sending the password: it must be identical.",
  "Le moteur d'Apple, optimisé pour votre Mac.": "Apple's engine, optimised for your Mac.",
  "Moteur MLX": "MLX engine",
  "Pas encore installé.": "Not installed yet.",
  "· conseillé": "· recommended",
  "Pas assez de mémoire pour un modèle MLX.": "Not enough memory for an MLX model.",
  Carte: "GPU",
  "Tout sur la carte graphique : le plus rapide.": "Everything on the graphics card: fastest.",
  "Carte + RAM": "GPU + RAM",
  "Pour un modèle plus gros que la carte : le reste va en mémoire vive.":
    "For a model larger than the card: the rest goes to RAM.",
  "La carte graphique reste libre. Bien plus lent.": "The graphics card stays free. Much slower.",
  "Pour un modèle énorme, plus gros que toute la mémoire. Très lent.":
    "For a huge model, larger than all memory. Very slow.",
  "Où tourne le modèle": "Where the model runs",
  Réparties: "Split",
  "Commande hors du projet": "Command outside the project",
  "Hors projet": "Outside project",
  "Cette tâche va enchaîner fichiers et commandes pendant longtemps. Passer cette conversation en Autonome, pour qu'elle ne s'arrête pas à chaque outil en attendant votre accord ? (Installer quelque chose demandera toujours votre accord.)":
    "This task will chain files and commands for a long time. Switch this conversation to Autonomous, so it does not stop at every tool waiting for your approval? (Installing something will always ask for your approval.)",
  "Compression en cours…": "Compressing…",
  "Compression déjà en cours.": "Compression already running.",
  "Attendez la fin de la réponse pour compresser.":
    "Wait for the reply to finish before compressing.",
  "Exécution impossible": "Cannot run",
  "Réponse introuvable dans le fil.": "Reply not found in the thread.",
  "Sélection impossible": "Cannot select",
  "Supprimer ce modèle ?": "Delete this model?",
  "Module introuvable": "Module not found",
  "Temps écoulé": "Time elapsed",
  Personne: "Person",
  "Clé privée": "Private key",
  "Clé Anthropic": "Anthropic key",
  "Clé OpenRouter": "OpenRouter key",
  "Clé d'API": "API key",
  "Jeton GitHub": "GitHub token",
  "Jeton GitLab": "GitLab token",
  "Jeton Slack": "Slack token",
  "Clé AWS": "AWS key",
  "Clé Google": "Google key",
  "Jeton Hugging Face": "Hugging Face token",
  "Clé NVIDIA": "NVIDIA key",
  "Jeton npm": "npm token",
  "Jeton Locaryn": "Locaryn token",
  "Jeton JWT": "JWT token",
  Jeton: "Token",
  "[échec]": "[failed]",
  "Lecture de la commande": "Reading the command",
  "Réponse à la commande": "Replying to the command",
  "Arrêt de la commande": "Stopping the command",
  "outils utilisés": "tools used",
  "Installer ici": "Install here",
  "Ajout annulé : l'autre PC n'a pas été reconnu.":
    "Adding cancelled: the other PC was not recognised.",
  "Les dépendances seront d'abord installées.": "Dependencies will be installed first.",
  "distribution par défaut": "default distribution",
  "Distribution par défaut · en marche": "Default distribution · running",
  "Distribution par défaut · arrêtée": "Default distribution · stopped",
  "Distribution · en marche": "Distribution · running",
  "Distribution · arrêtée": "Distribution · stopped",
  Demandé: "Asked",
  Confié: "Delegated",
  "Interrompu avant la fin": "Interrupted before the end",
  "Page des versions": "Releases page",
  "l'application": "the application",
  "Trop lourd pour la VRAM/RAM de ce PC, mais exécutable localement via AirLLM (chargement des couches une par une — un GPU 4 Go de VRAM suffit)":
    "Too heavy for this PC's VRAM/RAM, but it can run locally with AirLLM (layers loaded one by one — a GPU with 4 GB of VRAM is enough)",
  chaque: "every",
  vos: "your",
  "arrêtée sur demande": "stopped on request",
  règle: "rule",
  "Connexion annulée : l'empreinte n'a pas été confirmée.":
    "Connection cancelled: the fingerprint was not confirmed.",
  "Il ne reste presque plus de place.": "There is almost no room left.",
  "Le modèle va se perdre : réponses coupées, répétitions en boucle, consignes oubliées. Résumez la conversation ou commencez-en une nouvelle.":
    "The model is about to get lost: cut-off answers, looping repetitions, forgotten instructions. Summarise the conversation or start a new one.",
  aucune: "none",
  "ce poste": "this computer",
  "1 autre demande en attente": "1 more request waiting",
  "ici.": "here.",
  "Fournisseurs distants illisibles": "Remote providers unreadable",
  "Branche non lue": "Branch not read",
  "Lancer ses serveurs MCP": "Start its MCP servers",
  "Lancer son serveur MCP": "Start its MCP server",
  "Ajoutez n'importe quel serveur Model Context Protocol (STDIO ou SSE) via sa commande ou son URL HTTP.":
    "Add any Model Context Protocol server (STDIO or SSE) by its command or HTTP URL.",
  "Accordée.": "Granted.",
  "À faire une fois : quelques minutes.": "To do once: a few minutes.",
  "Elle répond.": "It responds.",
  "Après l'étape précédente.": "After the previous step.",
  "L'aperçu d'une page s'ouvre dans l'application de bureau.":
    "Page preview opens in the desktop app.",
  "L'aperçu d'un bloc s'ouvre dans l'application de bureau.":
    "Block preview opens in the desktop app.",
  "Pas de terminal dans l'aperçu navigateur.": "No terminal in the browser preview.",
  "+ Disque": "+ Disk",
};

export const EN_PATTERNS: Record<string, string> = {
  "Activité : {n} tâche en cours": "Activity: {n} task running",
  "Activité : {n} tâches en cours": "Activity: {n} tasks running",
  "{}, Terminé": "{}, done",
  "{}, Au travail": "{}, working",
  "{}, Arrêté": "{}, stopped",
  "{}, En échec": "{}, failed",
  "{}, Attend votre accord": "{}, waiting for your approval",
  "reste {n} s": "{n} s left",
  "reste {n} min": "{n} min left",
  "{n} sous-agents": "{n} sub-agents",
  "{n} comptes rendus de sous-agents": "{n} sub-agent reports",
  "Étape {n}, {}": "Step {n}, {}",
  "{n} terminé": "{n} done",
  "{n} terminés": "{n} done",
  "{n} arrêté": "{n} stopped",
  "{n} arrêtés": "{n} stopped",
  "{n} en échec": "{n} failed",
  "{n} en cours": "{n} running",
  "{n} sur {n}": "{n} of {n}",
  "{n} au travail": "{n} working",
  "{n} attend votre accord": "{n} waiting for your approval",
  "{n} attendent votre accord": "{n} waiting for your approval",
  "et {n} autre en cours": "and {n} more running",
  "et {n} autres en cours": "and {n} more running",
  "Lot {n}": "Batch {n}",
  "Sous-agents de l'étape {}": "Sub-agents in step {}",
  "Conversation de {}": "{}'s conversation",
  "Actions sur « {} »": "Actions on “{}”",
  "Activité : {}": "Activity: {}",
  "{} sur votre machine": "{} on your machine",
  "Vérification de {}…": "Checking {}…",
  "Version {}, posé par Locaryn.": "Version {}, installed by Locaryn.",
  "Version {}.": "Version {}.",
  "Cet ordinateur a la version {}, il faut la {}. Locaryn en posera une à part, sans toucher à la vôtre.":
    "This computer has version {}, but {} is needed. Locaryn will install a separate one, without touching yours.",
  "Téléchargement de Node.js : {} Mo sur {}": "Downloading Node.js: {} MB of {}",
  "Installation de {} : quelques minutes…": "Installing {}: a few minutes…",
  "Elle répond sur {}.": "It is answering on {}.",
  "Le port {}, celui de {}, est déjà pris par {}. Fermez ce programme : la passerelle démarrera ensuite toute seule.":
    "Port {}, used by {}, is already taken by {}. Close that program: the gateway will then start by itself.",
  "{} modèles utilisables, dont {} gratuits.": "{} usable models, {} of them free.",
  "Vérification en cours : {} encore à essayer. Vous pouvez déjà choisir parmi {}.":
    "Still checking: {} left to try. You can already choose from {}.",
  "Chargé : {}": "Loaded: {}",
  "WSL · {}": "WSL · {}",
  "Distribution par défaut · {}": "Default distribution · {}",
  "Distribution · {}": "Distribution · {}",
  "Exécuter ce code ({}) dans WSL ({}) ?": "Run this code ({}) in WSL ({})?",
  "Raison : {}": "Reason: {}",
  "Écriture de {}…": "Writing {}…",
  "Préparation de {}…": "Preparing {}…",
  "{} caractères": "{} characters",
  "{} k caractères": "{} k characters",
  "Ouvrir {} dans le panneau Fichiers": "Open {} in the Files panel",
  "Réunion dans « {} »": "Merged into “{}”",
  "Impossible de créer la conversation : {}": "Cannot create the conversation: {}",
  "La conversation n'a pas pu être créée, votre message n'a donc pas été envoyé. {}":
    "The conversation could not be created, so your message was not sent. {}",
  "Téléchargement : {}{}": "Download: {}{}",
  "Téléchargement de {}": "Downloading {}",
  "Téléchargement de {} — {} %": "Downloading {} — {} %",
  "Rechercher « {} »": "Search “{}”",
  "Laisse {} de VRAM libres sur {} ({} %)": "Keeps {} of VRAM free out of {} ({} %)",
  "Laisse {} de mémoire libres sur {}": "Keeps {} of memory free out of {}",
  "Garde {} des {} de VRAM libres pendant la génération, et {} des {} de RAM libres pour le système et vos applications":
    "Keeps {} of the {} of free VRAM while generating, and {} of the {} of free RAM for the system and your apps",
  "Garde {} des {} de mémoire libres pour le système et vos applications":
    "Keeps {} of the {} of free memory for the system and your apps",
  "Outils différés ({})": "Deferred tools ({})",
  "▶ Exécuter ({})": "▶ Run ({})",
  "{} jetons écrits à {} par seconde ; le prompt a été lu à {} par seconde. Mesuré par le moteur.":
    "{} tokens written at {} per second; the prompt was read at {} per second. Measured by the engine.",
  " ({} échecs)": " ({} failures)",
  "Serveur ({})": "Server ({})",
  "Serveur de dev · {} run {}": "Dev server · {} run {}",
  "Serveur {}": "Server {}",
  "Ouvrir le dossier {}": "Open folder {}",
  "Modèle actif : {}": "Active model: {}",
  "Vérification de {} sur {}…": "Checking {} on {}…",
  "Installer avec AirLLM ({} Go)": "Install with AirLLM ({} GB)",
  "Installer {}": "Install {}",
  "{} est maintenant le modèle de la conversation.": "{} is now the conversation's model.",
  "Rechercher parmi {} modèles…": "Search among {} models…",
  "Retirer « {} » ?": "Remove “{}”?",
  "Certificat de « {} » installé.": "Certificate of “{}” installed.",
  "Extension {}": "Extension {}",
  "Installé et à jour ({})": "Installed and up to date ({})",
  "Installé ({}) — mise à jour {} disponible": "Installed ({}) — update {} available",
  "{} — une par ligne.": "{} — one per line.",
  "Réglages de {}": "Settings of {}",
  "Autorisations demandées par {}": "Permissions requested by {}",
  "Écran apporté par {}.": "Screen provided by {}.",
  "{} installée et activée — {}.": "{} installed and enabled — {}.",
  "{} installée, désactivée pour l'instant.": "{} installed, disabled for now.",
  "Permissions de {} enregistrées.": "Permissions of {} saved.",
  "{} mise à jour — v{}.": "{} updated — v{}.",
  "Désinstaller « {} » et supprimer ses fichiers ?": "Uninstall “{}” and delete its files?",
  "Tout mettre à jour{}": "Update all{}",
  "Tout ({})": "All ({})",
  "{} entrées": "{} entries",
  "v{} disponible sur la branche par défaut du dépôt":
    "v{} available on the repository's default branch",
  "Détail de {}": "Details of {}",
  "Installer v{}": "Install v{}",
  "Détection impossible : {}": "Detection failed: {}",
  "{} serveurs seront ajoutés.": "{} servers will be added.",
  "Outils de {}": "Tools of {}",
  "Autoriser l'outil {}": "Allow tool {}",
  "mis à jour le {}": "updated on {}",
  'Voulez-vous vraiment supprimer le modèle local "{}" pour libérer de l\'espace disque ?':
    'Do you really want to delete the local model "{}" to free disk space?',
  "Installer (({}))": "Install ({})",
  "Installer ({})": "Install ({})",
  "Installer la quantisation {}": "Install quantization {}",
  "Choisir la quantisation {}": "Choose quantization {}",
  "{} est ajouté. Choisissez son modèle ci-dessous.": "{} is added. Choose its model below.",
  "La conversation utilise maintenant {} sur {}.": "The conversation now uses {} on {}.",
  "Modèle de {}": "Model of {}",
  "Apporté par {}": "Provided by {}",
  "au-delà de {} s": "beyond {} s",
  "au-delà de {} min": "beyond {} min",
  "Encore {} s, à usage unique.": "{} s left, single-use.",
  "Profil indisponible : {}": "Profile unavailable: {}",
  "{} couches sur GPU, reste en RAM": "{} layers on GPU, the rest in RAM",
  "Auto — {} cœurs détectés": "Auto — {} cores detected",
  "Modèles servis par {}, facturés sur votre clé.": "Models served by {}, billed to your key.",
  "Voir les modèles {}": "See {} models",
  "{} modèles distants": "{} remote models",
  "Supprimer l'identifiant « {} » ?": "Delete login “{}”?",
  "Sélectionner « {} »": "Select “{}”",
  "Archiver « {} » ? Le projet disparaît de la liste. Ses conversations restent sur le disque.":
    "Archive “{}”? The project leaves the list. Its conversations stay on disk.",
  "Outil : {}": "Tool: {}",
  " · dernière mesure le {}": " · last measured on {}",
  "{} libérés.": "{} freed.",
  "Hors du dossier de stockage : {}": "Outside the storage folder: {}",
  "Tapez « {} » pour confirmer": "Type “{}” to confirm",
  "QR de connexion de {}": "Connection QR of {}",
  "{} fichier(s)": "{} file(s)",
  " · {}/{} étapes": " · {}/{} steps",
  " · {} outil(s)": " · {} tool(s)",
  "commande dans {}": "command in {}",
  "{} Go entièrement sur le GPU ({} Go libres), contexte de {} jetons. Environ {} jetons/s.":
    "{} GB entirely on the GPU ({} GB free), {}-token context. About {} tokens/s.",
  "{} couches sur {} tiennent dans les {} Go de VRAM libres, le reste passe par la RAM. Environ {} jetons/s.":
    "{} of {} layers fit in the {} GB of free VRAM, the rest goes through RAM. About {} tokens/s.",
  "{} répond sur {}.": "{} answers on {}.",
  "{} est installée mais ne répond pas. Démarrez-la depuis ce dossier.":
    "{} is installed but not answering. Start it from this folder.",
  "{} est installée.": "{} is installed.",
  "Enregistrer {} sous :": "Save {} as:",
  "pas atteint en {} tours": "not reached in {} rounds",
  "Fichier vide ou illisible : {}": "Empty or unreadable file: {}",
  "L'outil « {} » ne s'exécutera pas sans votre réponse.":
    "The tool “{}” won't run without your answer.",
  "Enregistrement de la note vocale impossible : {}": "Cannot record the voice note: {}",
  "« {} » non joint : {}.": "“{}” not attached: {}.",
  "La conversation n'a pas pu être créée, votre message n'est pas parti : {}. Il est resté dans le champ.":
    "The conversation could not be created, your message wasn't sent: {}. It stayed in the field.",
  "Exécuter ce code ({}) sur votre machine ? {}": "Run this code ({}) on your machine? {}",
  "La commande /{} n'a produit aucun texte.": "The /{} command produced no text.",
  "Connecteur MCP · {} n'est pas ouvert": "MCP connector · {} is not open",
  "{} pièce(s) jointe(s)": "{} attachment(s)",
  "~{} jetons utilisés — maximum inconnu tant qu'aucun modèle n'est chargé (maintenir pour compresser)":
    "~{} tokens used — maximum unknown while no model is loaded (hold to compress)",
  "~{} / {} tokens utilisés — maintenir pour compresser": "~{} / {} tokens used — hold to compress",
  "Contexte : ~{} jetons utilisés, maximum inconnu tant qu'aucun modèle n'est chargé. Maintenir pour compresser la conversation.":
    "Context: ~{} tokens used, maximum unknown while no model is loaded. Hold to compress the conversation.",
  "Contexte : ~{} sur {} jetons. Maintenir pour compresser la conversation.":
    "Context: ~{} of {} tokens. Hold to compress the conversation.",
  "Archiver {} conversations ? Elles quittent la liste mais restent dans les archives.":
    "Archive {} conversations? They leave the list but stay in the archives.",
  "Actions sur {}": "Actions on {}",
  "Chargée dans le moteur : {}. ": "Loaded in the engine: {}. ",
  "Plafond du modèle : {}. ": "Model ceiling: {}. ",
  "température {}": "temperature {}",
  "pénalité {}": "penalty {}",
  "Réglages recommandés par {} : ": "Settings recommended by {}: ",
  "Dans {}": "In {}",
  "Fermer {}": "Close {}",
  " · archivée le {}": " · archived on {}",
  "Débridage activé pour « {} ». Le modèle répondra sans restriction ni censure.":
    "Unlock enabled for “{}”. The model will answer without restriction or censorship.",
  "Débridage retiré pour « {} » (Mode éthique standard rétabli).":
    "Unlock removed for “{}” (standard ethical mode restored).",
  "Supprimer « {} » ? {}": "Delete “{}”? {}",
  "{} extraits · {} source(s)": "{} chunks · {} source(s)",
  "Chargement de {}": "Loading {}",
  "éjection dans {}": "ejecting in {}",
  "Charger {}": "Load {}",
  "{} jetons/s": "{} tokens/s",
  "Cache {} jetons": "Cache {} tokens",
  "Trop lourd pour la VRAM au niveau « prudent » : {} Go à poser sur la carte, {} Go libres dont {} Go restent réservés au système. Le modèle déborderait sur la RAM.{}":
    "Too heavy for VRAM at the “safe” level: {} GB to put on the card, {} GB free of which {} GB stay reserved for the system. The model would spill into RAM.{}",
  "Garde {} de VRAM libres pour le système (carte de {})":
    "Keeps {} of VRAM free for the system ({} card)",
  "Trop de VRAM déjà utilisée pour charger ce modèle : {} Go à poser sur la carte, {} Go libres en ce moment, dont {} Go restent réservés au système par la prudence choisie. Fermez une application qui utilise la carte graphique (jeu, logiciel 3D…), ou choisissez une version plus légère.{}":
    "Too much VRAM already in use to load this model: {} GB to put on the card, {} GB free right now, of which {} GB stay reserved for the system by the chosen caution. Close an app using the graphics card (game, 3D software…), or pick a lighter version.{}",
  "Trop de mémoire déjà utilisée pour charger ce modèle : {} Go nécessaires, {} Go libres en ce moment, dont {} Go restent réservés au système par la prudence choisie. Fermez une application gourmande, ou choisissez une version plus légère.{}":
    "Too much memory already in use to load this model: {} GB needed, {} GB free right now, of which {} GB stay reserved for the system by the chosen caution. Close a memory-hungry app, or pick a lighter version.{}",
  "Fluide GPU — ~{}": "Smooth GPU — ~{}",
  "{} couches GPU — ~{}": "{} GPU layers — ~{}",
  "{} couches GPU": "{} GPU layers",
  "Sortie {}": "Released {}",
  "▼ {} variantes ({})": "▼ {} variants ({})",
  "Annuler ({}%)": "Cancel ({}%)",
  // La ligne repliée des appels d'outils (ToolRun) : l'état « en cours » dit
  // la recherche web quand le modèle est sur le net.
  "Exécute {} commande…": "Running {} command…",
  "Exécute {} commandes…": "Running {} commands…",
  "Exécute {} commande… et {} recherche web": "Running {} command… and {} web search",
  "Exécute {} commandes… et {} recherche web": "Running {} commands… and {} web search",
  "Exécute {} commande… et {} recherches web": "Running {} command… and {} web searches",
  "Exécute {} commandes… et {} recherches web": "Running {} commands… and {} web searches",
  "Image {} sur {}": "Image {} of {}",
  "Image créée {}": "Created image {}",
  "Image jointe {}": "Attached image {}",
  "Copie impossible : {}": "Could not copy: {}",
  "Enregistrement impossible : {}": "Could not save: {}",
  "{n} ligne": "{n} line",
  "{} lignes": "{} lines",
  "{} résultat": "{} result",
  "{} résultats": "{} results",
  "{} outils utilisés": "{} tools used",
  "{} outils utilisés, {} en échec": "{} tools used, {} failed",
  "{} recherches web": "{} web searches",
  "{} recherches web, {} en échec": "{} web searches, {} failed",
  "Noyau : {}": "Core: {}",
  "Emplacements SSH ({})": "SSH locations ({})",
  "Conversation illisible : {}": "Could not read the conversation: {}",
  "Permissions illisibles : {}": "Could not read the permissions: {}",
  "Changement impossible : {}": "Could not change it: {}",
  "utilisée le {}": "used on {}",
  "expire le {}": "expires on {}",
  "Une clé par application. Elle ne donne accès qu'aux modèles. Compte administrateur : {}.":
    "One key per app. It only gives access to the models. Admin account: {}.",
  "Garde libres {} de mémoire vidéo et {} de mémoire vive.":
    "Keeps {} of video memory and {} of RAM free.",
  "Garde libres {} de mémoire.": "Keeps {} of memory free.",
  "Autres actions pour {}": "More actions for {}",
  "Ouvrez {} : ses outils répondront aussitôt.": "Open {}: its tools will answer right away.",
  "Afficher les {n} conversations": "Show all {n} conversations",
  "{n} appareils déconnectés": "{n} devices disconnected",
  "{} (cet appareil)": "{} (this device)",
  "Historique ({n})": "History ({n})",
  "llama.cpp {}, à jour. Locaryn s'en occupe seul.":
    "llama.cpp {}, up to date. Locaryn takes care of it.",
  "llama.cpp {}. La version {} est disponible.": "llama.cpp {}. Version {} is available.",
  "Aperçu indisponible : {}": "Preview unavailable: {}",
  "Autorisations de {}": "Permissions of {}",
  "Installés ({n})": "Installed ({n})",
  "{n} rapides": "{n} fast",
  "{n} plus lents, jusqu'à {n} Go": "{n} slower, up to {n} GB",
  "{n} trop lourds": "{n} too heavy",
  "Variables : {}": "Variables: {}",
  "En-têtes : {}": "Headers: {}",
  "{n} sur {n} activés": "{n} of {n} on",
  "{n} fiches en mémoire.": "{n} cards in memory.",
  "Le modèle quittera la mémoire dans {n} minutes sans utilisation.":
    "The model leaves memory after {n} minutes unused.",
  "Compatible {}": "{} compatible",
  "Relu toutes les heures, la dernière fois à {}.": "Reread every hour, last time at {}.",
  "{n} rapides sur ce PC": "{n} fast on this PC",
  "{n} plus lents": "{n} slower",
  "{n} avec AirLLM": "{n} with AirLLM",
  "{n} modèles affichés sur {n}": "{n} of {n} models shown",
  "{} est ajouté. Choisissez son modèle.": "{} added. Choose its model.",
  "Les deux à la fois : gardez le modèle de ce PC et demandez-lui un sous-agent sur {}. Il calcule là-bas, ses outils travaillent ici.":
    "Both at once: keep this PC's model and ask it for a sub-agent on {}. It computes there, its tools work here.",
  "{} veut se connecter": "{} wants to connect",
  "{} Go de mémoire vidéo, {} Go de mémoire vive, {n} cœurs.":
    "{} GB of video memory, {} GB of RAM, {n} cores.",
  "Posée par {}.": "Added by {}.",
  "Effacer le secret « {} » ?": "Delete the secret “{}”?",
  "{} à transférer. Sur le même disque c'est instantané ; vers un autre, comptez plusieurs minutes.":
    "{} to move. On the same drive it is instant; to another, allow several minutes.",
  "Connexion de {}": "Sign-in for {}",
  "{} n'est pas encore prêt : ce code vaut sur le réseau local.":
    "{} is not ready yet: this code works on the local network.",
  "Scannez avec le téléphone, puis tapez ce code. Il change dans {n} s.":
    "Scan with the phone, then type this code. It changes in {n} s.",
  "Supprimer définitivement « {} » ?": "Delete “{}” for good?",
  "Débridage activé pour « {} » : il répondra sans restriction.":
    "Unlocked “{}”: it will answer without restriction.",
  "Débridage retiré pour « {} ».": "Unlock removed for “{}”.",
  "{n} modèle": "{n} model",
  "{n} modèles": "{n} models",
  "{} sur le disque": "{} on disk",
  "{n} sans usage connu": "{n} with no known use",
  "{n} extraits de {n} documents indexés": "{n} excerpts from {n} indexed documents",
  "plus de {}": "more than {}",
  "Valeur de {}": "Value of {}",
  "{n} fichiers": "{n} files",
  "{n} fichier joint": "{n} companion file",
  "{n} fichiers joints": "{n} companion files",
  "Précision de {}": "Precision of {}",
  "{n} Go de mémoire au moins": "At least {n} GB of memory",
  "{} Go de mémoire au moins": "At least {} GB of memory",
  "{n} composants illisibles : {}": "{n} unreadable components: {}",
  "Vérification de mise à jour impossible : {}": "Could not check for updates: {}",
  "Mise à jour {n} sur {n}": "Update {n} of {n}",
  "{n} paquet": "{n} package",
  "{n} paquets": "{n} packages",
  "Retirer {}": "Remove {}",
  "Depuis {}": "From {}",
  ", il y a {n} s": ", {n} s ago",
  "{} libres": "{} free",
  "Conseillé ici : {}.": "Recommended here: {}.",
  "Profil en cours : {}, réglé à la main.": "Current profile: {}, set by hand.",
  "Profil en cours : {}, réglé à la main. Conseillé ici : {}.":
    "Current profile: {}, set by hand. Recommended here: {}.",
  "{} · {n}/{n} conversations · {n}/{n} tâches": "{} · {n}/{n} conversations · {n}/{n} tasks",
  "{n} outil, {n} interdits": "{n} tool, {n} blocked",
  "{n} outils, {n} interdits": "{n} tools, {n} blocked",
  "{n} outils": "{n} tools",
  "Avatar de {}": "Avatar of {}",
  "La conversation n'a pas pu être créée, votre message n'est pas parti : {}. Il est remis dans le champ.":
    "The conversation could not be created and your message was not sent: {}. It is back in the field.",
  "Commande de {}": "Command from {}",
  "Connecteur MCP · {n} outil": "MCP connector · {n} tool",
  "Connecteur MCP · {n} outils": "MCP connector · {n} tools",
  "Résumé des échanges précédents — {}": "Summary of earlier messages — {}",
  "Connecté{} : vos modèles utilisent votre abonnement.":
    "Signed in{}: your models use your subscription.",
  "Elle est gardée dans le trousseau du système et n'en ressort jamais — ni vers cette extension, ni vers un fichier de configuration. Vous payez vos jetons directement chez {}.":
    "It is kept in the system keychain and never leaves it — neither to this extension nor to a configuration file. You pay for your tokens directly with {}.",
  "{} fermé": "{} closed",
  "{} : {} % de la mémoire utilisée": "{}: {}% of memory used",
  "Interface indisponible — {}": "Interface unavailable — {}",
  "Publié par {}, qui ne précise pas l'appareil.": "Published by {}, who does not name the device.",
  "Variante {} choisie ; le moteur ne l'a pas encore servie. Envoyez un message pour la charger.":
    "Variant {} selected; the engine has not served it yet. Send a message to load it.",
  "Voir le code de {}": "View the code of {}",
  "{}B à {}B": "{}B to {}B",
  "Chargée dans le moteur : {}.": "Loaded in the engine: {}.",
  "Plafond du modèle : {}.": "Model limit: {}.",
  "Réglages recommandés par {} :": "Settings recommended by {}:",
  "Poids GGUF publiés sur HuggingFace par {}, {} téléchargements.":
    "GGUF weights published on HuggingFace by {}, {} downloads.",
  "Poids GGUF publiés sur HuggingFace par {}.": "GGUF weights published on HuggingFace by {}.",
  "{} essai(s) manqué(s).": "{} failed attempt(s).",
  "Rechercher parmi {} modèles {}…": "Search {} {} models…",
  "{} modèles utilisables": "{} usable models",
  "Modèle Local — {}": "Local model — {}",
  "Terminal · {}": "Terminal · {}",
  "étape {n}/{n}": "step {n}/{n}",
  "· étape {n}/{n}": "· step {n}/{n}",
  "tour {n}": "round {n}",
  "Autoriser ({})": "Allow ({})",
  "en version {}": "in version {}",
  "Compte rendu du sous-agent « {} », envoyé au modèle":
    "Report from sub-agent “{}”, sent to the model",
  "Le sous-agent « {} » a échoué, le modèle en est informé":
    "Sub-agent “{}” failed; the model has been told",
  "Moyenne sur {n} génération sur cette machine": "Average over {n} generation on this machine",
  "Moyenne sur {n} générations sur cette machine": "Average over {n} generations on this machine",
  "Moyenne sur {n} génération sur cette machine · dernière mesure le {}":
    "Average over {n} generation on this machine · last measured {}",
  "Moyenne sur {n} générations sur cette machine · dernière mesure le {}":
    "Average over {n} generations on this machine · last measured {}",
  "Enregistrement du projet impossible : {}": "The project could not be saved: {}",
  "Tous ({n})": "All ({n})",
  "Texte ({n})": "Text ({n})",
  "Code ({n})": "Code ({n})",
  "Raisonnement ({n})": "Reasoning ({n})",
  "Vision ({n})": "Vision ({n})",
  "« Oui » met une étoile à Locaryn et aux morphs que vous utilisez ({}). « Je soutiens à fond » en met une à tous les dépôts du projet Locaryn.":
    "“Yes” stars Locaryn and the morphs you use ({}). “I fully support it” stars every repository of the Locaryn project.",
  "Locaryn est développé bénévolement. Une étoile sur GitHub, depuis votre compte @{}, aide le projet à se faire connaître et montre qu'il est utile.":
    "Locaryn is developed by volunteers. A GitHub star from your account @{} helps people discover the project and shows it is useful.",
  "Exécuter ({})": "Run ({})",
  "il y a {n} jours": "{n} days ago",
  "{n} outils, {n} interdits : {}": "{n} tools, {n} blocked: {}",
  "{n} outils : {}": "{n} tools: {}",
  "Accent {}": "{} accent",
  "Skill · {} — {}": "Skill · {} — {}",
  "{n} Go": "{n} GB",
  "{n} Mo": "{n} MB",
  "{n} Go libres": "{n} GB free",
  "{} impossible : {}": "{} failed: {}",
  "Votre message n'a donc pas été envoyé. {}": "Your message was therefore not sent. {}",
  "Révoquer la clé {} ? L'application qui l'utilise perd l'accès.":
    "Revoke the key {}? The application using it loses access.",
  "{} Annoncé {} : le moteur s'est replié.": "{} Announced {}: the engine fell back.",
  "(pas {})": "(not {})",
  "Connecté, mais le mot de passe n'a pas pu être mémorisé ({}).":
    "Connected, but the password could not be remembered ({}).",
  'JSON invalide — attendu un objet, ex. { "API_KEY": "…" } ({})':
    'Invalid JSON — expected an object, e.g. { "API_KEY": "…" } ({})',
  "Installé, sur {}": "Installed, on {}",
  "Déconnecter « {} » ? Il devra se reconnecter.":
    "Disconnect “{}”? It will have to sign in again.",
  "{} de fiches": "{} of notes",
  "Terminé : {}, {} de fiches, {} d'accueil.": "Done: {}, {} of notes, {} for the home screen.",
  "{} AirLLM charge les couches une par une : le modèle tourne quand même, beaucoup plus lentement.":
    "{} AirLLM loads the layers one at a time: the model still runs, much more slowly.",
  "Ignoré (format non lisible en texte) : {}. Copiez-collez leur contenu, ou convertissez-les en .txt/.md.":
    "Skipped (format not readable as text): {}. Copy and paste their content, or convert them to .txt/.md.",
  "{} mise à jour": "{} updated",
  "{} mises à jour": "{} updated",
  "Conversation du {} à {}": "Conversation of {} at {}",
  "{n} tâche en cours": "{n} task running",
  "{n} tâches en cours": "{n} tasks running",
  "{n} récente": "{n} recent",
  "{n} récentes": "{n} recent",
  "Merci ! Les étoiles n'ont pas pu être posées : {}":
    "Thank you! The stars could not be added: {}",
  "La version {} est prête. Ouvrez Locaryn pour l'installer.":
    "Version {} is ready. Open Locaryn to install it.",
  "Le manifeste GitHub est accessible, mais sa signature n'est pas acceptée. Installez la dernière version depuis GitHub, puis réessayez. ({})":
    "The GitHub manifest is reachable, but its signature is not accepted. Install the latest version from GitHub, then try again. ({})",
  "GitHub est inaccessible depuis cette machine. Vérifiez la connexion, le proxy ou le pare-feu, puis réessayez. ({})":
    "GitHub cannot be reached from this machine. Check the connection, proxy or firewall, then try again. ({})",
  "Le manifeste de mise à jour est introuvable sur GitHub. La release doit publier « latest.json ». ({})":
    "The update manifest was not found on GitHub. The release must publish “latest.json”. ({})",
  "{} fichier(s) en attente": "{} pending file(s)",
  "Aperçu impossible : {}": "Preview failed: {}",
  "Chemin du fichier ({})": "File path ({})",
  "Jusqu'à {} milliards de paramètres.": "Up to {} billion parameters.",
  "Arrêt impossible : {}": "Could not stop: {}",
  "{} est illisible.": "{} cannot be read.",
  "{} n'est pas un JSON valide : {}": "{} is not valid JSON: {}",
  "Lancer le serveur de développement ? {}": "Start the development server? {}",
  "Aperçu impossible sur {} : {}": "Preview failed on {}: {}",
  "{} ne s'exécute pas ici.": "{} cannot run here.",
  "Exécuter ce script ({}) ? {}": "Run this script ({})? {}",
  "Locaryn ne sait pas exécuter « {} ». Il exécute les pages HTML, les projets node (package.json) et les scripts Python, Node, shell ou PowerShell.":
    "Locaryn cannot run “{}”. It runs HTML pages, node projects (package.json) and Python, Node, shell or PowerShell scripts.",
  "Étape {}/{} terminée": "Step {}/{} done",
  "Il reste {} sur {}, le disque des modèles.": "{} left on {}, the models drive.",
  "{} a libéré la mémoire après une longue inactivité. Le prochain message le recharge.":
    "{} freed the memory after a long idle time. The next message reloads it.",
  "{} de la fenêtre utilisés": "{} of the window used",
  "{} — cliquer pour l'afficher": "{} — click to show",
  "Merci énormément ! {} étoile{} posée{}{}.": "Thank you so much! {} star{} added{}{}.",
  "L'outil « {} » ne s'exécutera pas sans votre réponse, dans une autre conversation.":
    "The tool “{}” will not run without your answer, in another conversation.",
  "{} sélectionnée{}": "{} selected",
  "{} sera retiré du disque. Vous pourrez le télécharger à nouveau.":
    "{} will be removed from disk. You can download it again.",
  "{} déclare cet onglet mais ne fournit pas d'interface custom-element.":
    "{} declares this tab but provides no custom-element interface.",
  "l'extension ne fournit pas {}": "the extension does not provide {}",
  "l'extension n'a pas défini l'élément « {} »": "the extension did not define the element “{}”",
  "Extension « {} » non installée.": "Extension “{}” not installed.",
  "et {} autre{} en cours": "and {} more running",
  "{} terminé{}": "{} finished",
  "{} arrêté{}": "{} stopped",
  "{} attend{} votre accord": "{} waiting for your approval",
  "· dernière mesure le {}": "· last measured on {}",
  "{} tâche{} en cours": "{} task{} running",
  "{} récente{}": "{} recent",
  "Terminé : {}, {} de fiches, {} d'accueil. Le modèle quittera la mémoire dans {} minutes sans utilisation.":
    "Done: {}, {} of cards, {} for the home screen. The model will leave memory after {} minutes without use.",
  "(application {} émulée)": "(emulated {} application)",
  "Téléchargement des poids {} (~{} Go fp16)…": "Downloading the weights {} (~{} GB fp16)…",
  "{} prêt — démarrage du moteur AirLLM…": "{} ready — starting the AirLLM engine…",
  "{} : pas de réponse en {} ms": "{}: no response in {} ms",
  "{} publie une variante {} de ce modèle : il tourne entièrement sur le {}.":
    "{} publishes a {} variant of this model: it runs entirely on the {}.",
  "{} publie ce modèle : une partie des calculs seulement sur le {}, le reste ailleurs.":
    "{} publishes this model: only part of the computation runs on the {}, the rest elsewhere.",
  "{} n'a ni script {}, ni index.html à afficher.":
    "{} has no {} script and no index.html to show.",
  "{}. Le code est dans Réglages > Serveur & fonctions.":
    "{}. The code is in Settings > Server & features.",
  "Joindre des images ou des fichiers. Le modèle chargé sait analyser les images, grâce au projecteur {} qui accompagne ses poids.":
    "Attach images or files. The loaded model can analyse images, thanks to the {} projector that comes with its weights.",
  "dans WSL ({})": "in WSL ({})",
  "Exécuter ce code ({}) {} ?": "Run this code ({}) {}?",
  "Supprimer « {} » ?": "Delete “{}”?",
  "Étape {}": "Step {}",
  ", {} en échec": ", {} failed",
  "« {} » est trop lourd ({} Mo, 40 Mo au plus).": "“{}” is too large ({} MB, 40 MB at most).",
  "La soumission réelle vers {} n'est pas encore implémentée. Aucune requête n'a été envoyée, aucun lot n'a été créé.":
    "Real submission to {} is not implemented yet. No request was sent and no batch was created.",
  "en tant que {}": "as {}",
  "{} / {} par M": "{} / {} per M",
  "{n} mise à jour": "{} update",
  "{n} mises à jour": "{} updates",
  "{n} déjà à jour": "{} already up to date",
  "{n} échec": "{} failure",
  "{n} échecs": "{} failures",
  "Moyenne sur {n} génération sur cette machine{}": "Average over {} generation on this machine{}",
  "Moyenne sur {n} générations sur cette machine{}":
    "Average over {} generations on this machine{}",
  "Merci énormément ! {n} étoile posée.": "Thank you so much! {} star given.",
  "Merci énormément ! {n} étoiles posées.": "Thank you so much! {} stars given.",
  "Merci énormément ! {n} étoile posée ({n} n'ont pas pu l'être).":
    "Thank you so much! {} star given ({} could not be).",
  "Merci énormément ! {n} étoiles posées ({n} n'ont pas pu l'être).":
    "Thank you so much! {} stars given ({} could not be).",
  "il y a {n} min": "{} min ago",
  "il y a {n} h": "{} h ago",
  "il y a {n} j": "{} d ago",
  "{} : pas de réponse en {n} ms": "{}: no answer in {} ms",
  "{} publie une variante {}{} de ce modèle : il tourne entièrement sur le {}.":
    "{} publishes a {} variant{} of this model: it runs entirely on the {}.",
  "{} publie ce modèle{} : une partie des calculs seulement sur le {}, le reste ailleurs.":
    "{} publishes this model{}: only part of the computation runs on the {}, the rest elsewhere.",
  "Tourne sur : {} ({}{}). Variante {} — déclaré par le moteur.":
    "Runs on: {} ({}{}). Variant {} — declared by the engine.",
  "Tourne sur : {} ({}{}). Variante {} — variante que le moteur a servie à la dernière réponse.":
    "Runs on: {} ({}{}). Variant {} — the variant the engine served for the last answer.",
  "atteint en {n} tour(s)": "reached in {} turn(s)",
  "Il reste la place d'environ {n} page de texte.": "There is room for about {} page of text.",
  "Il reste la place d'environ {n} pages de texte.": "There is room for about {} pages of text.",
  "{} Le modèle se souvient de toute la conversation.":
    "{} The model remembers the whole conversation.",
  "{} Tout va bien ; pour un long document, mieux vaut commencer une nouvelle conversation.":
    "{} All is well; for a long document, better start a new conversation.",
  "{} Le modèle commence à oublier le début et peut se répéter. Résumez la conversation ou commencez-en une nouvelle.":
    "{} The model is starting to forget the beginning and may repeat itself. Summarise the conversation or start a new one.",
  "{n} sélectionnée": "{} selected",
  "{n} sélectionnées": "{} selected",
  "en cours, {n} s": "running, {} s",
  "{n} outils utilisés": "{} tools used",
  "{n} outils utilisés, {n} en échec": "{} tools used, {} failed",
  "{n} recherches web": "{} web searches",
  "{n} recherches web, {n} en échec": "{} web searches, {} failed",
  "« {} » est trop lourd ({n} Mo, 40 Mo au plus).": "“{}” is too large ({} MB, 40 MB at most).",
  "Étape {n}": "Step {}",
  "essai {n}": "attempt {}",
  "appel {}": "call {}",
  "{n} autres demandes en attente": "{} more requests waiting",
  "{n} commit": "{} commit",
  "{n} commits": "{} commits",
  "Trousseau indisponible : {}": "Keychain unavailable: {}",
  "Presse-papiers indisponible : {}": "Clipboard unavailable: {}",
  "Skills illisibles : {}": "Skills unreadable: {}",
  "Sources injoignables : {}": "Sources unreachable: {}",
  "Enregistrer {} sous": "Save {} as",
  "Lecture impossible ({}) : {}": "Cannot read ({}): {}",
  "Commande /{} : {}": "Command /{}: {}",
  "Objectif : {}": "Goal: {}",
  "Plan : {}": "Plan: {}",
  "{n} souvenir": "{} memory",
  "{n} souvenirs": "{} memories",
  "{n} fusion": "{} merge",
  "{n} fusions": "{} merges",
  "{n} suggestion": "{} suggestion",
  "{n} suggestions": "{} suggestions",
  "{} n'est pas installée. Locaryn peut l'installer dans {} — plusieurs centaines de mégaoctets, et quelques minutes.":
    "{} is not installed. Locaryn can install it in {} — several hundred megabytes and a few minutes.",
  "{} Conseillé ici : {}.": "{} Recommended here: {}.",
  "{n} minutes": "{} minutes",
};
