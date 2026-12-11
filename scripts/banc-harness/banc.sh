#!/bin/bash
# banc.sh — chaque harness, chaque tâche, N essais ; résultat dans resultats.jsonl
BD=${BD:-$(cd "$(dirname "$0")" && pwd)}
N=${N:-3}
export NO_PROXY=127.0.0.1,localhost no_proxy=127.0.0.1,localhost
for essai in $(seq 1 $N); do
 for t in t1 t2 t3 t4; do
  for h in locaryn opencode; do
    R=$BD/runs/$h-$t-$essai; rm -rf $R; cp -r $BD/taches/$t $R; cd $R
    debut=$(date +%s.%N)
    if [ $h = locaryn ]; then
      HOME=$BD/home-locaryn timeout 600 ${LOCARYN_BIN:-locaryn} --server http://127.0.0.1:7488 -p "$(cat PROMPT)" --yes < /dev/null > out.txt 2> err.txt
    else
      HOME=$BD/home-opencode timeout 600 opencode run "$(cat PROMPT)" < /dev/null > out.txt 2> err.txt
    fi
    code=$?
    fin=$(date +%s.%N)
    # Vérification indépendante : les tests d'origine, pas ceux que l'agent aurait pu réécrire.
    cp $BD/taches/$t/test_*.py . 2>/dev/null
    res=$(python3 -m pytest -q -p no:cacheprovider 2>&1 | tail -1)
    python3 - "$h" "$t" "$essai" "$debut" "$fin" "$code" "$res" >> $BD/resultats.jsonl <<'PY'
import json,sys
h,t,e,d,f,c,res=sys.argv[1:]
print(json.dumps({"h":h,"t":t,"essai":int(e),"debut":float(d),"fin":float(f),"duree":round(float(f)-float(d),1),"code":int(c),"tests":res,"ok":(" failed" not in res and " error" not in res and "passed" in res)}))
PY
    echo "$h $t #$essai : $(tail -1 $BD/resultats.jsonl)"
  done
 done
done
