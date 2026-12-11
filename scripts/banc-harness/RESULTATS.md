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
