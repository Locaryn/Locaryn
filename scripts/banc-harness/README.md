# Banc d'essai des harness : Locaryn et OpenCode

Ce banc compare deux harness d'agent de code sur les mêmes petites tâches Python, avec le même modèle. Pour chaque essai, les tests d'origine sont recopiés après le passage de l'agent : un agent qui réécrit les tests ne compte pas comme une réussite.

## Contenu

- `taches/t1` à `t4` : énoncé (`PROMPT`), code de départ et tests.
  - t1 : corriger `moyenne` et `mediane`.
  - t2 : écrire `slugify`.
  - t3 : renommer `calc_ttc` en `prix_ttc(ht, taux=0.2)` dans tout un paquet.
  - t4 : écrire `todo.py` à partir de rien (une classe et une ligne de commande).
- `relais.py <port>` : relais OpenAI vers NVIDIA NIM.
  - Il impose le modèle (`MODELE`, par défaut `nvidia/nemotron-3.5-lightning-30b-a3b`).
  - Il note chaque requête et les jetons consommés dans `relais.jsonl`, avec le harness indiqué par la variable `HARNESS`.
  - La clé NIM est ajoutée par le proxy de l'environnement cloud. Ailleurs, il faut ajouter soi-même l'en-tête `Authorization`.
- `banc.sh` : lance N essais (3 par défaut) de chaque tâche avec chaque harness, et écrit les résultats dans `resultats.jsonl`.
- `banc-modes.sh MODE` : Locaryn seul, pour comparer son mode par défaut (`apercu`, avec l'instantané du projet) et son mode économe (`econome`, avec « Alléger les outils »). Lancez le relais avec `HARNESS=MODE`.
- `rejouer.sh` : relance des essais précis, par exemple `LISTE="opencode:t4:2 locaryn:t4:3" ./rejouer.sh`.
- `analyse.py [resultats.jsonl] [relais.jsonl]` : pour chaque harness (ou mode) et chaque tâche, donne le taux de réussite, la durée médiane, le nombre de requêtes et les jetons consommés.
- `opencode/opencode.json` : la configuration OpenCode, à placer dans `$BD/home-opencode/.config/opencode/`.

## Mise en place

```sh
export BD=$PWD NO_PROXY=127.0.0.1,localhost
HARNESS=locaryn  python3 relais.py 8101 &
HARNESS=opencode python3 relais.py 8102 &
HOME=$BD/home-locaryn LOCARYN_DAEMON_PORT=7488 locaryn-daemon &
```

Locaryn a besoin d'un fournisseur actif qui pointe vers le relais 8101. Le banc l'a créé directement dans la table `providers` de `home-locaryn/.locaryn/data/locaryn.db`, avec ces valeurs :

- `kind` : `local` ;
- `engine` : `open_ai_compat` ;
- `endpoint` : `http://127.0.0.1:8101` ;
- `model` : `nvidia/nemotron-3.5-lightning-30b-a3b` ;
- `is_active` : 1 ;
- `status` : `ready`.

Pour lancer le banc : `LOCARYN_BIN=/chemin/vers/locaryn ./banc.sh`, puis `python3 analyse.py`. OpenCode doit être lancé avec l'entrée standard fermée (`< /dev/null`), sinon il attend sans rien envoyer.

Attention : `run_command` n'est pas confiné au projet. Un agent peut donc écrire dans `taches/`. Vérifiez avec `find taches -newer banc.sh` après chaque série.
