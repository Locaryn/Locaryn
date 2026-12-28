# Résultats du 11/12/2026 (modèle nemotron-3.5-lightning sur NVIDIA NIM, 3 essais par tâche)

```
locaryn  t1 #1 ok=True    13.2s req= 11 in=  20400 out=  1585 err=0
opencode t1 #1 ok=True    12.8s req=  5 in=  40842 out=  1268 err=0
locaryn  t2 #1 ok=True    21.6s req= 11 in=  19518 out=  2008 err=0
opencode t2 #1 ok=True    12.1s req=  5 in=  40039 out=   931 err=0
locaryn  t3 #1 ok=True    18.2s req= 10 in=  19355 out=  1943 err=0
opencode t3 #1 ok=True    22.5s req=  5 in=  45477 out=  2046 err=0
locaryn  t4 #1 ok=True    42.7s req= 17 in=  52672 out=  3897 err=0
opencode t4 #1 ok=True    18.8s req=  6 in=  51359 out=  1996 err=0
locaryn  t1 #2 ok=False    1.6s req=  4 in=   1862 out=   197 err=1
opencode t1 #2 ok=True    15.1s req=  6 in=  49284 out=  1123 err=0
locaryn  t2 #2 ok=True    65.7s req=  9 in=  14297 out=  6904 err=0
opencode t2 #2 ok=True    41.2s req=  8 in=  65445 out=  8104 err=0
locaryn  t3 #2 ok=True    16.0s req= 13 in=  30741 out=  1644 err=0
opencode t3 #2 ok=True    41.9s req= 15 in=  94860 out=  7603 err=0
locaryn  t4 #2 ok=True    26.1s req= 21 in=  74338 out=  3064 err=0
locaryn  t1 #3 ok=True    10.3s req=  8 in=  14365 out=  1226 err=0
opencode t1 #3 ok=True    13.0s req=  5 in=  40722 out=  1186 err=0
locaryn  t2 #3 ok=True    56.9s req=  7 in=  10550 out=  6358 err=0
opencode t2 #3 ok=True    48.2s req=  5 in=  47972 out=  4931 err=0
locaryn  t3 #3 ok=True    18.4s req= 12 in=  27026 out=  1955 err=0
opencode t3 #3 ok=True    22.2s req=  7 in=  58157 out=  2587 err=0
opencode t4 #2 ok=True    44.4s req=  9 in=  88179 out=  3346 err=0
locaryn  t4 #3 ok=True    21.9s req= 11 in=  24672 out=  2287 err=0
opencode t4 #3 ok=False   49.6s req= 17 in= 182875 out=  9713 err=0

locaryn réussite 11/12 durée médiane 20.0s requêtes moy 11.2 jetons entrée moy 25816 sortie moy 2756
   t1: 2/3  méd 10.3s  req 7.7  in 12209
   t2: 3/3  méd 56.9s  req 9.0  in 14788
   t3: 3/3  méd 18.2s  req 11.7  in 25707
   t4: 3/3  méd 26.1s  req 16.3  in 50561
opencode réussite 11/12 durée médiane 22.4s requêtes moy 7.8 jetons entrée moy 67101 sortie moy 3736
   t1: 3/3  méd 13.0s  req 5.3  in 43616
   t2: 3/3  méd 41.2s  req 6.0  in 51152
   t3: 3/3  méd 22.5s  req 9.0  in 66165
   t4: 2/3  méd 44.4s  req 10.7  in 107471
```

# Résultats du 16/12/2026 : les deux modes de Locaryn (même modèle, 3 essais par tâche)

Fichiers : `resultats-modes-2026-12-16.jsonl` et `relais-modes-2026-12-16.jsonl`. Pour relancer l'analyse : `python3 analyse.py resultats-modes-2026-12-16.jsonl relais-modes-2026-12-16.jsonl`.

- `apercu-v1` : instantané du projet joint au message (première version de la consigne).
- `econome-v1` : « Alléger les outils » activé, donc pas d'instantané.
- `apercu-v2` : instantané avec une consigne plus ferme (« ne relis pas ce qui est montré »), et le modèle invité à grouper les appels indépendants. C'est le défaut de l'application.
- `econome-v2` : mode économe avec la même consigne sur les appels groupés.

Ces séries ont tourné en « Prudent » avec `--yes`, avant que l'instantané soit réservé aux projets où lire est permis sans demander. Dans un projet en « Confiance », le modèle reçoit le même contenu : 3 393 jetons à la première requête de t1, contre 3 037 sans instantané. `banc-modes.sh` crée donc chaque projet en « Confiance ».

En v1, le modèle relisait quand même les fichiers montrés dans l'instantané. L'essai `apercu-v1 t4 #3` est une boucle de 62 requêtes, ce qui fausse la moyenne de cette série.

Les requêtes comptées incluent les petites requêtes annexes, sans outils : titre de la conversation et suggestions, environ 2,8 par tâche. Sans elles, on compte 11,1 requêtes d'agent par tâche (`apercu-v1`), 10,2 (`econome-v1`), **5,8** (`apercu-v2`) et 9,8 (`econome-v2`).

```
apercu-v1t1 #1 ok=True    11.5s req=  8 in=  19648 out=  1348 err=0
apercu-v1t2 #1 ok=True    70.8s req=  9 in=  24474 out=  7777 err=0
apercu-v1t3 #1 ok=True    30.4s req= 12 in=  41018 out=  2826 err=0
apercu-v1t4 #1 ok=True    46.1s req= 13 in=  70881 out=  4564 err=0
apercu-v1t1 #2 ok=True    12.3s req=  8 in=  19671 out=  1233 err=0
apercu-v1t2 #2 ok=True    96.2s req= 10 in=  28114 out=  7945 err=0
apercu-v1t3 #2 ok=True    18.6s req= 10 in=  31612 out=  2529 err=0
apercu-v1t4 #2 ok=True    20.7s req=  6 in=  18114 out=  1881 err=0
apercu-v1t1 #3 ok=True    18.6s req=  9 in=  24924 out=  1983 err=0
apercu-v1t2 #3 ok=True    13.4s req=  8 in=  19835 out=  1902 err=0
apercu-v1t3 #3 ok=True    41.2s req= 10 in=  31781 out=  3808 err=0
apercu-v1t4 #3 ok=True   202.6s req= 62 in= 894969 out= 16877 err=0
econome-v1t1 #1 ok=True    19.2s req= 12 in=  32975 out=  1944 err=0
econome-v1t2 #1 ok=True   110.8s req= 20 in=  81738 out=  8372 err=0
econome-v1t3 #1 ok=True    33.7s req= 14 in=  46745 out=  2340 err=0
econome-v1t4 #1 ok=True    35.3s req= 12 in=  39928 out=  2549 err=0
econome-v1t1 #2 ok=True    11.9s req= 10 in=  24968 out=  1232 err=0
econome-v1t2 #2 ok=True    29.0s req= 11 in=  30895 out=  3056 err=0
econome-v1t3 #2 ok=True    20.1s req= 15 in=  46790 out=  2345 err=0
econome-v1t4 #2 ok=True    18.1s req= 15 in=  51262 out=  1907 err=0
econome-v1t1 #3 ok=True    13.7s req= 10 in=  25295 out=  1495 err=0
econome-v1t2 #3 ok=True    47.7s req= 11 in=  30719 out=  4458 err=0
econome-v1t3 #3 ok=True    23.0s req= 15 in=  46708 out=  2005 err=0
econome-v1t4 #3 ok=True    28.5s req= 12 in=  57533 out=  2952 err=0
apercu-v2t1 #1 ok=True    18.5s req=  8 in=  20733 out=  8233 err=0
apercu-v2t2 #1 ok=True   108.6s req= 10 in=  28560 out= 12642 err=0
apercu-v2t3 #1 ok=True    17.7s req=  9 in=  25991 out=  2547 err=0
apercu-v2t4 #1 ok=True    29.7s req=  8 in=  28155 out=  1479 err=0
apercu-v2t1 #2 ok=True    10.8s req=  8 in=  20136 out=  3723 err=0
apercu-v2t2 #2 ok=True    43.8s req= 10 in=  30833 out=  5242 err=0
apercu-v2t3 #2 ok=True    21.7s req= 10 in=  31870 out=  3860 err=0
apercu-v2t4 #2 ok=True    21.3s req=  5 in=  13358 out=  2333 err=0
apercu-v2t1 #3 ok=True    14.0s req=  8 in=  20110 out=  2504 err=0
apercu-v2t2 #3 ok=True    48.9s req= 10 in=  35052 out=  5050 err=0
apercu-v2t3 #3 ok=True    24.8s req= 10 in=  32029 out=  3645 err=0
apercu-v2t4 #3 ok=True    19.5s req=  6 in=  22827 out=  1738 err=0
econome-v2t1 #1 ok=True    14.4s req= 10 in=  25448 out=  1500 err=0
econome-v2t2 #1 ok=True    30.4s req= 13 in=  42402 out=  3316 err=0
econome-v2t3 #1 ok=True    25.5s req= 16 in=  52924 out=  2594 err=0
econome-v2t4 #1 ok=True    15.3s req= 10 in=  26881 out=  1480 err=0
econome-v2t1 #2 ok=True    13.7s req= 10 in=  25434 out=  1423 err=0
econome-v2t2 #2 ok=True    50.2s req=  9 in=  22041 out=  5229 err=0
econome-v2t3 #2 ok=True    29.4s req= 18 in=  70305 out=  2739 err=0
econome-v2t4 #2 ok=True    44.8s req= 21 in= 103596 out=  2992 err=0
econome-v2t1 #3 ok=True    14.0s req= 10 in=  25525 out=  1455 err=0
econome-v2t2 #3 ok=True     9.7s req=  9 in=  21520 out=  1181 err=0
econome-v2t3 #3 ok=True    66.8s req= 17 in=  62292 out=  2753 err=1
econome-v2t4 #3 ok=True    16.5s req=  9 in=  32946 out=  1517 err=0

apercu-v1 réussite 12/12 durée médiane 25.5s requêtes moy 13.8 jetons entrée moy 102087 sortie moy 4556
   t1: 3/3  méd 12.3s  req 8.3  in 21414
   t2: 3/3  méd 70.8s  req 9.0  in 24141
   t3: 3/3  méd 30.4s  req 10.7  in 34804
   t4: 3/3  méd 46.1s  req 27.0  in 327988
econome-v1 réussite 12/12 durée médiane 25.8s requêtes moy 13.1 jetons entrée moy 42963 sortie moy 2888
   t1: 3/3  méd 13.7s  req 10.7  in 27746
   t2: 3/3  méd 47.7s  req 14.0  in 47784
   t3: 3/3  méd 23.0s  req 14.7  in 46748
   t4: 3/3  méd 28.5s  req 13.0  in 49574
apercu-v2 réussite 12/12 durée médiane 21.5s requêtes moy 8.5 jetons entrée moy 25804 sortie moy 4416
   t1: 3/3  méd 14.0s  req 8.0  in 20326
   t2: 3/3  méd 48.9s  req 10.0  in 31482
   t3: 3/3  méd 21.7s  req 9.7  in 29963
   t4: 3/3  méd 21.3s  req 6.3  in 21447
econome-v2 réussite 12/12 durée médiane 21.0s requêtes moy 12.7 jetons entrée moy 42610 sortie moy 2348
   t1: 3/3  méd 14.0s  req 10.0  in 25469
   t2: 3/3  méd 30.4s  req 10.3  in 28654
   t3: 3/3  méd 29.4s  req 17.0  in 61840
   t4: 3/3  méd 16.5s  req 13.3  in 54474
```
