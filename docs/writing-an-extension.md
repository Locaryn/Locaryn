# Écrire une extension Locaryn

Ce guide s'adresse à qui veut **fabriquer** une extension. Pour le format exact
et ce que Locaryn accepte des autres écosystèmes — Agent Skills, MCP, plugins
Claude Code — voir [`extensions-interop.md`](extensions-interop.md). Pour la
mécanique interne — cycle de vie, bac à sable, chargement runtime — voir
[`architecture/09-extension-model.md`](architecture/09-extension-model.md).

**Au programme**

- [Le principe : deux produits, deux dépôts](#le-principe--deux-produits-deux-dépôts)
- [Comment quelqu'un installe la vôtre](#comment-quelquun-installe-la-vôtre)
- [L'extension minimale](#lextension-minimale)
- [Ce qu'une extension peut apporter](#ce-quune-extension-peut-apporter)
- [Modeler l'interface](#modeler-linterface--poser-ses-boutons-son-onglet-ses-réglages) — dont [une forme par surface](#une-forme-par-surface) et [hériter du thème](#votre-panneau-hérite-du-thème)
- [Permissions](#permissions--demandez-peu-expliquez-pourquoi)
- [Le pont `window.locaryn`](#le-pont--ce-quun-panneau-peut-demander-à-lapplication)
- [Une extension qui embarque du code](#une-extension-qui-embarque-du-code) — dont [le piège du paquet publié](#le-piège-du-paquet-publié)
- [Apporter ses modèles au catalogue](#apporter-ses-modèles-au-catalogue)
- [Apporter un moteur d'inférence](#apporter-un-moteur-dinférence)
- [Publier, versionner, mettre à jour](#publier-versionner-mettre-à-jour)
- [Quand ça ne marche pas](#quand-ça-ne-marche-pas)

---

## Le principe : deux produits, deux dépôts

Locaryn est une application d'intelligence artificielle locale. Une extension
est un produit **distinct**, avec son propre dépôt, son propre rythme de
publication et son propre auteur.

L'application ne nomme aucune extension en particulier. Pas d'onglet dédié,
pas de commande spécifique, pas de type nommé d'après tel ou tel greffon.
Cette règle n'est pas cosmétique : dès qu'une application cite une extension
dans son code, elle en devient responsable — il faut la maintenir, la tester,
la livrer, et expliquer à ceux qui ne l'utilisent pas pourquoi elle est là.

Concrètement, cela veut dire qu'une extension **ne se soumet nulle part**.
Vous publiez un dépôt Git ; l'utilisateur colle son adresse. Il n'y a ni
validation, ni file d'attente, ni magasin central obligatoire.

---

## Comment quelqu'un installe la vôtre

1. **Réglages → Extensions → Ajouter**
2. Il colle l'adresse de votre dépôt.
3. L'application lit le manifeste **avant** d'installer et affiche ce que
   l'extension déclare : nom, version, auteur, écosystème, serveurs MCP et
   permissions demandées.
4. Il accepte — ou non. L'extension arrive **désactivée** : les permissions
   sont un second geste, délibéré.

Formes d'adresse acceptées :

| Forme | Exemple |
|---|---|
| `owner/repo` | `jane/my-plugin` |
| URL GitHub | `https://github.com/jane/my-plugin` |
| Sous-dossier d'un dépôt | `https://github.com/jane/monorepo/tree/main/plugins/x` |
| Version épinglée | `github:jane/my-plugin@v1.2.0` |
| Dossier local | `./mon-plugin` (pratique pendant le développement) |

---

## L'extension minimale

Un dépôt, un fichier :

```json
{
  "apiVersion": "0.1",
  "name": "mon-extension",
  "version": "1.0.0",
  "description": "Ce qu'elle fait, en une phrase",
  "components": {
    "commands": ["commands/salut.md"]
  }
}
```

et le composant qu'il annonce :

```markdown
---
name: salut
description: Dit bonjour
---

Réponds « bonjour » à l'utilisateur.
```

C'est tout. Poussez sur GitHub, l'adresse suffit.

Un exemple complet — permissions, réglages, serveur MCP, agent, règles, hooks
et LSP — vit dans [`examples/plugins/my-plugin`](../examples/plugins/my-plugin).

---

## Ce qu'une extension peut apporter

| Composant | Dossier | Ce que c'est |
|---|---|---|
| **Skills** | `skills/<nom>/SKILL.md` | Un savoir-faire que le modèle mobilise quand la situation s'y prête |
| **Commands** | `commands/<nom>.md` | Une commande `/nom` dans le chat |
| **Agents** | `agents/<nom>.md` | Un sous-agent spécialisé |
| **Rules** | `rules/<nom>.md` | Des consignes permanentes ajoutées au contexte |
| **Hooks** | `hooks/hooks.json` | Du code déclenché sur un événement de l'application |
| **MCP** | `mcp/mcp.json` | Des serveurs MCP, donc des outils réels |
| **LSP** | `lsp/lsp.json` | Un serveur de langage |
| **Interface** | `ui_contributions` du manifeste | Un onglet, un bouton, une section de réglages, un panneau entier |
| **Catalogue** | un slot `marketplace.catalogs` | Des modèles ajoutés au catalogue de l'application |
| **Moteur** | une section `engine` du manifeste | Un serveur d'inférence local que l'application installe, démarre et supervise |

Aucun n'est obligatoire. Une extension qui n'apporte qu'une commande est une
extension parfaitement valable.

---

## Modeler l'interface : poser ses boutons, son onglet, ses réglages

Une extension peut décrire ce qu'elle veut voir apparaître à l'écran, sans
qu'aucune ligne de l'application soit écrite pour elle. C'est la seule chose
que Locaryn ajoute aux formats d'ailleurs — les outils en ligne de commande
ne savent pas dire « mets un bouton ici ».

```json
{
  "ui_contributions": {
    "nav_items":     [{ "id": "mon-espace", "label": "Mon espace", "icon": "cube" }],
    "studio_tabs":   [{ "id": "mon-onglet", "label": "Mon onglet", "icon": "star" }],
    "composer_actions": [
      {
        "id": "dicter",
        "label": "Dicter",
        "icon": "mic",
        "action": "tool",
        "value": "transcribe_audio",
        "hint": "Dicter au lieu d'écrire"
      }
    ],
    "settings_sections": [
      {
        "id": "voix",
        "label": "Voix",
        "fields": [
          { "id": "modele", "type": "model", "label": "Modèle de voix" },
          { "id": "debit", "type": "select", "label": "Débit", "options": ["lent", "normal", "rapide"], "default": "normal" }
        ]
      }
    ]
  }
}
```

| Contribution | Où elle apparaît |
|---|---|
| `nav_items` | une entrée du menu principal (ordinateur) |
| `studio_tabs` | un onglet du Studio de génération (ordinateur) |
| `composer_actions` | un bouton à côté du champ de saisie, ordinateur **et** téléphone |
| `settings_sections` | une section des réglages, ordinateur **et** téléphone |

Deux comportements pour un bouton de composeur, pas plus : `insert` écrit
`value` dans le champ, `tool` appelle l'outil nommé avec ce que le champ
contient et met la réponse à la place. L'outil est cherché parmi les serveurs
MCP de toutes les extensions actives — le manifeste nomme un outil, pas un
serveur.

Les champs de réglage ont six types, dessinés à l'identique des deux côtés :
`boolean` (interrupteur), `select` (liste, à partir de `options`), `model`
(liste des modèles installés), `string` (texte), `number` (nombre), `prompt`
(zone multiligne). Les valeurs sont rangées par le serveur, dans le dossier
de l'extension : un réglage choisi sur l'ordinateur vaut sur le téléphone.

`icon` est un nom du jeu partagé `@locaryn/ui-core` — jamais une image. Un
nom inconnu tombe sur une icône de secours, donc vérifiez le vôtre dans la
liste `ICON_NAMES`.

Une extension ne recouvre jamais une entrée native : le menu et les onglets
de l'application restent le socle, vos contributions s'ajoutent à côté. Le
détail du format et son état de mise en œuvre exact sont dans
[`extensions-interop.md`](extensions-interop.md#52-contributions-dinterface).

### Dans le composeur : une case, rien ne bouge

Les slots `composer.before_send` (à côté d'Envoyer) et `composer.status` (sous
le champ) sont bornés par l'application : à côté d'Envoyer, chaque élément a une
case carrée de **32 px**. Un élément plus grand que sa case y est coupé : il ne
pousse ni ne recouvre jamais le champ de saisie et le bouton d'envoi. Un menu
en `position: absolute` dans votre élément n'agrandit pas sa boîte et s'ouvre en
entier. Gardez donc un bouton de taille fixe dans tous ses états, et montrez le détail (durée, onde, annulation) dans une
ligne posée au-dessus du champ, avec la classe `locaryn-composer-etat` : elle
est hors de la mise en page.

### Une forme par surface

`ui_contributions.slots` est la forme générale : chaque entrée nomme un slot,
un type de rendu et, si besoin, les surfaces qu'elle vise.

```json
"slots": [
  {
    "id": "atelier-large",
    "slot": "studio.tabs",
    "type": "custom-element",
    "entry": "dist/desktop.js",
    "tag": "mon-atelier",
    "platforms": ["desktop"]
  },
  {
    "id": "atelier-compact",
    "slot": "studio.tabs",
    "type": "custom-element",
    "entry": "dist/mobile.js",
    "tag": "mon-atelier-compact",
    "platforms": ["mobile"]
  }
]
```

`platforms` accepte `desktop`, `mobile` et `web`. **Absent ou vide : partout** —
c'est le cas courant, et il ne coûte rien à écrire. Déclarez deux contributions
au même slot quand un écran conçu pour une grande fenêtre n'a pas de sens tel
quel sur un téléphone : vous en donnez une autre forme, ou vous n'en donnez
aucune. L'hôte ne décide pas à votre place, il affiche ce qui vise la surface
où il tourne.

### Savoir où l'on tourne

Déclarer une contribution par plateforme convient quand les écrans n'ont rien
à voir. Mais trois panneaux séparés divergent avec le temps, et le plus souvent
un seul suffit s'il sait où il est. Deux moyens, l'un pour le style, l'autre
pour le comportement.

L'hôte pose la surface sur votre élément :

```css
mon-panneau[data-locaryn-surface="mobile"] .colonne {
  grid-template-columns: 1fr;   /* une seule colonne sur un téléphone */
}
mon-panneau[data-locaryn-surface="web"] .apercu {
  max-height: 60vh;             /* la page défile déjà, ne la doublez pas */
}
```

Et il la nomme dans le pont, pour ce que le CSS ne sait pas faire — un mode
tactile, une résolution par défaut plus basse, un envoi désactivé faute de
moteur local :

```js
var surface = (window.locaryn && window.locaryn.surface) || "desktop";
if (surface === "mobile") this.variants = 1;
```

Ces deux leviers valent partout : `desktop`, `mobile` et `web` posent le même
attribut et renseignent le même champ.

Pour le reste, laissez faire la place disponible plutôt que la plateforme. Une
grille en `auto-fit` s'arrange d'une fenêtre étroite comme d'un téléphone sans
qu'aucune taille d'écran soit devinée à l'avance :

```css
grid-template-columns: repeat(auto-fit, minmax(min(100%, 240px), 1fr));
```

Une largeur de fenêtre n'est pas une plateforme : un ordinateur en fenêtre
réduite mérite la même mise en page qu'une tablette. Réservez `platforms` et
`data-locaryn-surface` à ce qui diffère vraiment — le tactile, le défilement de
la page hôte, ce que la machine peut calculer.

### Votre panneau hérite du thème

Un `custom-element` est monté **dans le document**, sans racine fantôme. Les
classes de l'application s'appliquent donc directement à ce que vous écrivez :
n'emportez pas votre propre feuille de style, servez-vous de la leur et votre
panneau suivra le thème, les couleurs et les espacements sans rien faire.

Le vocabulaire utile : `locaryn-card` et `locaryn-box-card` (blocs),
`locaryn-btn-primary` / `locaryn-btn-ghost` (boutons), `locaryn-chip` et
`locaryn-chip-on` (filtres), `locaryn-input`, `locaryn-select`,
`locaryn-textarea`, `locaryn-tag`, `locaryn-field-hint`. Pour un panneau de
génération, la famille `locaryn-gen-*` donne la mise en page complète :
`locaryn-gen-split` (deux colonnes qui se replient en une sur petit écran),
`locaryn-gen-col`, `locaryn-gen-block`, `locaryn-gen-label`,
`locaryn-gen-tabs`, `locaryn-gen-choices`, `locaryn-gen-canvas`,
`locaryn-gen-thumbs`, `locaryn-gen-error`, `locaryn-gen-lightbox`.

Pour ouvrir un écran de l'application depuis votre panneau — le catalogue de
modèles, les réglages — appelez
`locaryn.ui.dispatchAction("navigate", { view: "models" })` plutôt que de
recopier chez vous ce que l'application sait déjà faire.

---

## Permissions : demandez peu, expliquez pourquoi

```json
"permissions": {
  "shell": { "reason": "Lancer les migrations", "scope": "project" },
  "files.read": { "reason": "Lire les sources à relire", "scope": "project" },
  "files.write": {
    "reason": "Appliquer les correctifs proposés",
    "scope": "project",
    "requireApproval": true
  },
  "network": false,
  "env": ["DB_URL"]
}
```

La `reason` est montrée **telle quelle** à l'utilisateur au moment d'accorder
la permission. Ce n'est pas une formalité : c'est le seul endroit où vous
pouvez justifier ce que vous demandez, et une justification vague coûte des
installations.

Ce qui n'est pas demandé n'est pas accessible. Une permission peut être
retirée après coup sans désinstaller l'extension.

---

## Le pont : ce qu'un panneau peut demander à l'application

Un script d'extension reçoit `window.locaryn`. C'est toute la surface : rien
d'autre de l'application n'est accessible depuis un panneau.

```js
const app = window.locaryn;

// Appeler un outil — le vôtre ou celui d'une autre extension active. L'hôte le
// cherche parmi tous les serveurs MCP démarrés : vous nommez un outil, pas un
// serveur.
const res = await app.tools.invoke("generate_image", { prompt: "a red fox" });

// Le champ de saisie et la conversation en cours.
app.chat.getText();
app.chat.insertText("texte ajouté au champ");
app.chat.submit();
await app.chat.appendAssistantMessage("![](…)"); // écrit dans la conversation

// Un chemin de l'hôte, en URL affichable dans une balise img.
const url = app.files.assetUrl("/chemin/vers/image.png");

// Faire choisir un fichier par la fenêtre du système : son chemin, ou `null`.
// Bureau seulement : tester `typeof app.files.pick === "function"`.
const chemin = await app.files.pick({ label: "Images", extensions: ["png", "jpg"] });

// Un message court, dans le style de l'application.
app.ui.showToast("Terminé", "success");

// Ouvrir un écran de l'application au lieu de le recopier chez vous.
app.ui.dispatchAction("navigate", { view: "models" });

// Événements entre vos propres composants.
const off = app.events.on("mon-evenement", (data) => { /* … */ });
app.events.emit("mon-evenement", { valeur: 1 });
// Émis par l'application à la fin de chaque réponse du modèle :
//   chat.reply     { sessionId, text }  la réponse, complète
//   chat.no_reply  { sessionId }        rien à lire (moteur en panne, arrêt)

// Le serveur Locaryn auquel ce poste est connecté.
const conn = await app.server.connection(); // { mode: "client" | "server" | "local", server_url, username }
// Un outil exécuté sur le serveur, avec le compte de la personne. Sans
// serveur, l'outil local répond.
const catalogue = await app.server.invokeTool("mon_outil", { id: 42 });
```

Le pont ne donne accès ni au disque, ni au réseau, ni aux processus. Pour cela
il faut un serveur MCP — du code à vous, hors du navigateur.

### Un poste client, un serveur : qui fait quoi

Un poste connecté à un serveur Locaryn voit **les extensions du serveur**, et
leurs outils tournent **sur le serveur**. `tools.invoke` part donc là-bas.

Une extension dont le travail se fait sur chaque machine — prêter une carte
graphique, garder une copie de fichiers — le déclare dans son manifeste :

```json
"device_companion": true
```

Le poste client propose alors de l'installer **aussi chez lui**, avec ses
autorisations. Une fois installée, c'est sa copie locale qui répond sur ce
poste : ses panneaux, et `tools.invoke`. Pour parler à son double du serveur,
le panneau appelle `server.invokeTool` — la demande part avec le compte de la
personne, le serveur sait qui demande, et aucun port n'est ouvert par
l'extension.

Un réglage qui appartient à la personne plutôt qu'à l'application se range dans
son compte : le slot `settings.account` ajoute une sous-section à Réglages →
Compte, dessinée par votre élément.

```json
{
  "id": "partage",
  "slot": "settings.account",
  "type": "custom-element",
  "label": "Partage de ressources",
  "icon": "server",
  "hint": "Ce que cette machine prête au serveur",
  "entry": "dist/ui.js",
  "tag": "mon-partage"
}
```

Un morph qui partage des ressources entre postes fait exactement cela : c'est
l'exemple complet à lire parmi les [morphs officiels](https://github.com/orgs/Locaryn/repositories?q=morph-).

---

## Une extension qui embarque du code

Une commande ou une règle sont des fichiers texte. Dès que votre extension doit
lire un disque, lancer un moteur ou télécharger quelque chose, il lui faut un
**serveur MCP** : un programme à vous que l'application démarre et interroge.

```json
// mcp/mcp.json
{
  "mcpServers": {
    "mon-moteur": {
      "command": "${LOCARYN_MORPH_ROOT}/bin/mon-serveur",
      "args": [],
      "transport": "stdio",
      "auto_start": true
    }
  }
}
```

L'application injecte dans son environnement des chemins **génériques** — elle
ne sait pas ce que vous en ferez :

| Variable | Ce qu'elle désigne |
|---|---|
| `LOCARYN_MORPH_ROOT` | le dossier de votre extension, tel qu'installé |
| `LOCARYN_PLUGIN_BIN_DIR` | son sous-dossier `bin/` |
| `LOCARYN_EXTENSION_DATA_DIR` | un dossier privé, à vous seul |
| `LOCARYN_EXTENSION_MODELS_DIR` | vos poids, dans ce dossier privé |
| `LOCARYN_EXTENSION_MEDIA_DIR` | ce que vous produisez |
| `LOCARYN_MODELS_DIR` | la bibliothèque de poids de l'utilisateur |
| `LOCARYN_DATA_DIR` | la racine de stockage choisie par l'utilisateur |
| `LOCARYN_MODEL_PREFERENCES_FILE` | les préférences de modèles du compte, telles quelles |

Lisez `LOCARYN_MODELS_DIR`. Sans lui, votre extension ne voit que son dossier
privé — vide au premier lancement — et annonce qu'aucun modèle n'est installé
alors que l'utilisateur a déjà tout téléchargé.

### Le piège du paquet publié

**`bin/` est presque toujours dans votre `.gitignore`.** L'archive des sources
d'un dépôt GitHub ne contient donc pas votre binaire, et une extension installée
depuis les sources s'active, s'affiche, et ne fait rien.

L'application cherche pour cette raison **d'abord un paquet de release**, et ne
retombe sur les sources qu'à défaut. Votre CI doit donc compiler par plateforme
et publier une archive nommée avec l'OS et l'architecture :

```
mon-extension-v1.2.0-windows-x86_64.zip
mon-extension-v1.2.0-linux-x86_64.zip
mon-extension-v1.2.0-macos-aarch64.zip
```

L'archive contient ce qui tourne chez l'utilisateur, sans vos sources :
`morph.json`, `bin/`, `dist/`, `mcp/`, `SKILL.md`, `README`, `LICENSE`.
Vérifiez la présence de `bin/` dans l'archive avant de publier — c'est une ligne
de CI, et elle vous épargne une version installable mais inerte.

Un paquet destiné à une autre plateforme n'est jamais retenu : mieux vaut
retomber sur les sources que d'installer un binaire qui ne démarrera pas.

---

## Apporter ses modèles au catalogue

Ne dressez pas la liste de vos modèles dans votre propre panneau : elle se fige
à la version du paquet, et les adresses qu'elle contient finissent par répondre
404 ou 401. Déclarez un **slot de données**, et vos modèles apparaissent dans le
catalogue de l'application, avec les autres.

```json
{
  "id": "mon-catalogue",
  "slot": "marketplace.catalogs",
  "type": "data",
  "entry": "dist/marketplace.json"
}
```

```json
// dist/marketplace.json
{
  "schemaVersion": 1,
  "refreshUrl": "https://raw.githubusercontent.com/vous/extension/main/dist/marketplace.json",
  "owns": ["mon-prefixe", "autre-motif"],
  "categories": [
    {
      "id": "ma-categorie",
      "label": "Ma catégorie",
      "icon": "image",
      "matches": ["ma-capacite"],
      "requires": ["ma-capacite"]
    }
  ],
  "models": [
    {
      "id": "mon-modele",
      "name": "Mon modèle",
      "brand": "Auteur",
      "description": "Ce qu'il fait, et pour qui.",
      "license": "Apache-2.0",
      "releaseDate": "2026-01-15",
      "releaseYear": 2026,
      "capabilities": ["ma-capacite"],
      "variants": [
        {
          "size": "Q4_K · 6B",
          "params": 6,
          "storageGb": 6.2,
          "quants": ["q4_K"],
          "tag": "https://huggingface.co/…/poids.gguf",
          "downloads": [
            {
              "url": "https://huggingface.co/…/vae.safetensors",
              "file": "vae.safetensors",
              "label": "VAE"
            }
          ]
        }
      ]
    }
  ]
}
```

**Langue d'affichage.** L'application est en français par défaut, avec un
mode anglais. Les noms (`name`, `brand`, identifiants de catégories) sont des
noms de produits : ils ne sont **jamais** traduits (caveman reste caveman).
Pour que vos descriptions suivent la langue, ajoutez les champs anglais à côté
du français — sinon le texte français s'affiche tel quel :

```json
{
  "id": "ma-categorie",
  "label": "Ma catégorie",
  "labelEn": "My category",
  "icon": "image",
  "matches": ["ma-capacite"]
}
```

```json
{
  "id": "mon-modele",
  "name": "Mon modèle",
  "brand": "Auteur",
  "description": "Ce qu'il fait, et pour qui.",
  "descriptionEn": "What it does, and for whom.",
  "license": "Apache-2.0"
}
```

Même convention pour les skills et commandes (`description` / `descriptionEn`) :
le nom ne bouge jamais, seule la description suit la langue.

Ce qu'il faut retenir :

- **`refreshUrl`** est relue au lancement. Votre catalogue continue d'évoluer
  après la publication du paquet, sans réinstallation. Hors-ligne, l'application
  reprend la dernière copie valide, puis le fichier livré — jamais rien de moins.
- **`downloads`** liste les fichiers compagnons que votre moteur exige (VAE,
  encodeurs). L'application les installe avec le modèle. Un modèle livré sans
  ses compagnons s'installe, puis échoue au premier usage.
- **`owns`** revendique les poids **déjà** présents sur le disque : des
  fragments de nom, en minuscules. C'est ce qui fait apparaître dans « Mes
  modèles installés » ce que l'utilisateur avait téléchargé avant votre
  extension, en disant qui s'en sert.
- **`requires`** ne montre votre filtre que si la capacité correspondante est
  active : votre catégorie disparaît proprement quand votre extension est
  désactivée.
- **Vérifiez chaque adresse** avant de publier. Un dépôt privé ou sous licence à
  accepter répond 401, et l'installation échoue chez l'utilisateur, pas chez
  vous. Une vérification en CI coûte dix lignes.

---

## Un outil qui charge son propre modèle sur la carte

Une extension qui fait tourner **son propre modèle** — diffusion, synthèse vocale,
transcription — partage la carte graphique avec le modèle de conversation, déjà chargé. Sur
une carte de 6 Go, les deux ne tiennent pas ensemble. Déclarez ces outils :

```json
"gpu": {
  "tools": {
    "generate_image": { "produces": "image" },
    "transcribe_audio": {}
  }
}
```

Pour chacun de ces outils, Locaryn :

1. vérifie les arguments contre le schéma de l'outil, **strictement** (une clé mal
   orthographiée est refusée avec le nom le plus proche) ;
2. appelle l'outil **à blanc**, avec `"__locaryn_preflight": true` ajouté aux arguments.
   Votre serveur vérifie tout ce qui peut faire échouer l'appel — modèle installé, moteur
   présent, fichiers source lisibles — **sans rien charger**, et répond :

   ```json
   { "ready": true, "vram_gb": 2.1, "summary": "SD 1.5, 512×512, 20 étapes",
     "media": { "kind": "image", "count": 2, "width": 512, "height": 512 } }
   ```

   ou `{ "ready": false, "problem": "aucun modèle installé" }`. Un refus revient au modèle de
   conversation tel quel : il corrige son appel tout de suite, rien n'a été déchargé ;
3. si la VRAM libre ne couvre pas `vram_gb`, met le modèle de conversation de côté ;
4. fait le vrai appel — votre outil doit **rendre sa mémoire en finissant** (un processus par
   appel qui se termine est le plus simple) ;
5. recharge le modèle de conversation avant la requête suivante.

`media` réserve la place du résultat dans le fil, avec une animation, avant que les fichiers
n'arrivent par l'enveloppe `artifacts`. Un argument `save_to` relatif est résolu par
l'application contre le projet ouvert : vous recevez un chemin absolu.

N'y déclarez pas un outil qui passe par le modèle de conversation lui-même (traduction,
description d'image) : le décharger le rendrait injoignable.

## Apporter un moteur d'inférence

Le runtime intégré charge du GGUF avec llama.cpp. Un autre moteur — un serveur
compatible OpenAI qui sait charger d'autres formats de poids, répartir un modèle
autrement, ou tirer parti d'un matériel particulier — s'ajoute par une section
`engine`. L'application l'installe, le lance, le sonde et l'arrête comme le
sien ; le moteur intégré n'est jamais remplacé, l'utilisateur choisit lequel est
actif dans **Réglages → Moteur**.

Un moteur n'est pas un noyau. Un [noyau](architecture/14-alternate-cores.md)
change l'**agent** — sa boucle, sa mémoire, ses skills — et une session choisit
le sien. Un moteur ne change que **qui calcule les jetons** : la boucle d'outils,
l'approbation, le streaming et la persistance restent ceux de Locaryn.

```json
{
  "capabilities": ["inference-engine"],
  "engine": {
    "id": "mon-moteur",
    "label": "Mon moteur",
    "driver": "openai_compat",
    "api_url": "http://127.0.0.1:9100",
    "port": 9100,
    "install": {
      "kind": "pip",
      "package": "mon-moteur",
      "version": "1.4.0",
      "extras": ["accel"],
      "probe_bin": "mon-moteur"
    },
    "lifecycle": {
      "start": [
        "{{plugin_bin_dir}}/mon-lanceur",
        "serve", "--port", "{{port}}", "--model", "{{model_path}}"
      ],
      "env": { "HF_HOME": "{{hf_cache_dir}}" },
      "health": { "method": "GET", "url": "{{endpoint}}/health", "retries": 120, "interval_ms": 5000 },
      "requires_model": true
    },
    "model_formats": {
      "files": ["safetensors"],
      "directories": true,
      "directory_markers": ["config.json"],
      "hf_repo_ids": true
    },
    "startup_timeout_secs": 1800,
    "requires": {
      "os": ["linux"],
      "gpu": "nvidia",
      "min_ram_gb": 32,
      "note": "Ce que l'utilisateur doit installer lui-même, dans vos mots."
    }
  }
}
```

Ce qu'il faut retenir :

- **`api_url` doit être en loopback.** Ce qui écoute ailleurs n'est pas un
  runtime que l'application supervise : c'est un service distant, et l'accepter
  ici enverrait les conversations à une adresse posée dans un manifeste.
  L'installation est refusée sinon.
- **`model_formats` décide de ce qui est choisissable.** Sans cette liste, un
  répertoire de shards `safetensors` reste invisible dans l'écran des modèles,
  parce que le runtime intégré ne lit que du GGUF. `directories` dit que votre
  moteur charge un **répertoire** de checkpoint, et non un fichier : c'est alors
  le nom du répertoire qui devient le modèle. `hf_repo_ids` dit que votre moteur
  télécharge lui-même quand on lui donne `propriétaire/nom`.
- **`lifecycle.start` est une liste d'arguments, jamais une ligne de shell.**
  Substitutions disponibles : `{{port}}`, `{{model}}`, `{{model_path}}` (le
  chemin résolu quand le modèle est sur le disque, le nom brut sinon),
  `{{endpoint}}`, `{{models_url}}`, `{{plugin_root}}`, `{{plugin_bin_dir}}`,
  `{{extension_data_dir}}`, `{{extension_models_dir}}`, `{{models_dir}}`,
  `{{data_dir}}`, `{{hf_cache_dir}}`, `{{temp_dir}}`. Le processus reçoit en
  plus les mêmes variables d'environnement qu'un serveur MCP de votre extension
  — donc le **même** dossier privé.
- **Livrez un lanceur, pas une ligne de commande savante.** Tout ce qui est
  propre à votre moteur — un passage par WSL2, une traduction de chemins, un
  nettoyage d'un serveur resté en place, un choix de backend — appartient à un
  programme de votre `bin/`. L'application n'en saura rien, et c'est ce qui
  permet à un autre moteur d'arriver demain sans qu'une ligne soit écrite pour
  lui.
- **`requires.note` est affichée telle quelle** quand la machine ne convient
  pas, et le bouton « Utiliser » reste inactif. C'est le seul endroit où vous
  pouvez dire quoi installer ; « moteur indisponible » n'aide personne.
- **`startup_timeout_secs`** couvre le premier chargement, pas le démarrage du
  processus. Un moteur qui convertit ses poids ou compile ses noyaux au premier
  usage met des minutes : annoncez-les, sinon l'application déclare l'échec
  pendant que le chargement se passe bien.
- **La sortie du moteur est journalisée** dans
  `engine-<id>.log`, et l'écran des réglages en montre la fin. C'est là que
  l'utilisateur lira ce qui a manqué — écrivez-y des messages qu'il puisse
  comprendre.
- **Épinglez `install.version`.** Sans elle, chacun installe autre chose selon
  le jour où il clique.

Le moteur porte le jeton `ext:<id>` partout où l'application nomme un moteur :
en base, sur le fil SSE, et dans `locaryn providers use ext:mon-moteur`.

Une extension **désactivée** n'apporte plus son moteur, et son processus est
arrêté : c'est ce que l'utilisateur attend quand il éteint une extension.

---

## Publier, versionner, mettre à jour

1. La version du manifeste fait foi. Montez-la à chaque publication.
2. Posez un tag `vX.Y.Z` ; votre CI construit et publie les archives.
3. L'application compare la version installée à celle de votre branche
   principale et propose la mise à jour.
4. Une mise à jour **conserve** l'identité de l'extension, son état actif et les
   permissions déjà accordées. Une permission que votre manifeste cesse de
   demander est retirée ; une nouvelle est soumise à l'utilisateur.

---

## Quand ça ne marche pas

Trois causes couvrent l'essentiel des extensions « installées mais inertes » :

| Symptôme | Cause probable | Vérification |
|---|---|---|
| Panneau vide, aucun outil | permission `mcp` jamais accordée | Réglages → Extensions : la fiche nomme la permission manquante |
| Serveur qui ne démarre pas | `bin/` absent du paquet installé | ouvrez le dossier de l'extension et cherchez votre binaire |
| Modèles introuvables | vous ne lisez que votre dossier privé | lisez aussi `LOCARYN_MODELS_DIR` |

L'appel d'outil qui échoue nomme la cause : l'application ne répond pas
« indisponible », elle dit ce qui manque et où le corriger.

---

## Une extension complète, à lire

[`plugin-image`](https://github.com/Locaryn/plugin-image) met tout cela
en œuvre : un serveur MCP compilé et publié par plateforme, un panneau de Studio
rendu avec les classes de l'application, un catalogue de modèles qui se
rafraîchit, une compétence qui explique au modèle comment appeler l'outil. C'est
l'exemple de référence quand ce guide reste abstrait.

---

## Vous avez déjà une extension ailleurs ? Elle marche sans doute

Locaryn lit les manifestes des écosystèmes existants **sans conversion** :

| Fichier détecté | Écosystème |
|---|---|
| `morph.json` | Locaryn |
| `.claude-plugin/plugin.json` | Claude Code |
| `gemini-extension.json` | Gemini CLI |
| `opencode.json` | OpenCode |

Un greffon Claude Code s'installe donc en collant son adresse, sans rien
réécrire. C'était le but : le format était déjà largement standardisé, et en
inventer un de plus n'aurait servi personne. La table de correspondance
précise — ce qui passe tel quel, ce qui demande un adaptateur, ce qui reste
propre à Locaryn — est dans
[`architecture/09-extension-model.md`](architecture/09-extension-model.md#compatibilité-écosystème--table-de-mapping).

---

## Pendant le développement

Installez depuis un chemin local (`./mon-extension`) plutôt que de pousser à
chaque essai. L'aperçu du manifeste s'affiche de la même façon, ce qui permet
de vérifier ce que verront vos utilisateurs avant de publier quoi que ce soit.

Épinglez une version (`github:vous/extension@v1.0.0`) dès que d'autres
personnes s'en servent : sans cela, chacun installe l'état de votre branche
principale au moment où il clique, ce qui rend tout rapport de bug ambigu.
