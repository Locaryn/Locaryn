#!/bin/bash
# banc-modes.sh MODE — Locaryn seul, pour comparer ses deux réglages.
#   MODE=apercu  : réglages par défaut (instantané du projet joint au message)
#   MODE=econome : « Alléger les outils » activé (pas d'instantané)
# Le réglage est écrit dans $BD/home-locaryn/.locaryn/config.toml (en JSON, le
# format que l'application écrit) ; le démon le relit à chaque message, inutile
# de le relancer. Lancer le relais avec
# HARNESS=$MODE pour que relais.jsonl distingue les deux séries.
BD=${BD:-$(cd "$(dirname "$0")" && pwd)}
MODE=${1:?MODE attendu : apercu ou econome}; N=${N:-3}
export NO_PROXY=127.0.0.1,localhost no_proxy=127.0.0.1,localhost
[ "$MODE" = econome ] && T=true || T=false
mkdir -p "$BD/home-locaryn/.locaryn"
printf '{"assistance":{"trim_tools":%s}}\n' $T > "$BD/home-locaryn/.locaryn/config.toml"
for essai in $(seq 1 $N); do
 for t in t1 t2 t3 t4; do
    R=$BD/runs/$MODE-$t-$essai; rm -rf $R; cp -r $BD/taches/$t $R; cd $R
    # L'instantané n'est joint que si lire est permis sans demander : on crée
    # le projet en « Confiance » avant que la CLI n'en crée un en « Prudent ».
    curl -s -o /dev/null http://127.0.0.1:7488/v1/projects \
      -H "Authorization: Bearer $(cat $BD/home-locaryn/.locaryn/data/host.token)" \
      -H 'Content-Type: application/json' \
      -d "{\"path\":\"$R\",\"name\":\"$MODE-$t-$essai\",\"trust_level\":\"trusted\"}"
    debut=$(date +%s.%N)
    HOME=$BD/home-locaryn timeout 600 ${LOCARYN_BIN:-locaryn} --server http://127.0.0.1:7488 -p "$(cat PROMPT)" --yes < /dev/null > out.txt 2> err.txt
    code=$?; fin=$(date +%s.%N)
    # Vérification indépendante : les tests d'origine, pas ceux que l'agent aurait pu réécrire.
    cp $BD/taches/$t/test_*.py . 2>/dev/null
    res=$(python3 -m pytest -q -p no:cacheprovider 2>&1 | tail -1)
    python3 - "$MODE" "$t" "$essai" "$debut" "$fin" "$code" "$res" >> $BD/resultats.jsonl <<'PY'
import json,sys
h,t,e,d,f,c,res=sys.argv[1:]
print(json.dumps({"h":h,"t":t,"essai":int(e),"debut":float(d),"fin":float(f),"duree":round(float(f)-float(d),1),"code":int(c),"tests":res,"ok":(" failed" not in res and " error" not in res and "passed" in res)}))
PY
    echo "$MODE $t #$essai : $(tail -1 $BD/resultats.jsonl)"
 done
done
