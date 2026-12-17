import json,statistics as st,collections,sys
# analyse.py [resultats.jsonl] [relais.jsonl]
R=[json.loads(l) for l in open(sys.argv[1] if len(sys.argv)>1 else 'resultats.jsonl')]
L=[json.loads(l) for l in open(sys.argv[2] if len(sys.argv)>2 else 'relais.jsonl')]
def req(r):
    x=[l for l in L if l['h']==r['h'] and r['debut']<=l['t']<=r['fin']+0.5]
    tok_in=sum(l.get('usage',{}).get('prompt_tokens',0) for l in x)
    tok_out=sum(l.get('usage',{}).get('completion_tokens',0) for l in x)
    err=sum(1 for l in x if l.get('s')!=200)
    return len(x),tok_in,tok_out,err
agg=collections.defaultdict(list)
for r in R:
    n,i,o,e=req(r); r.update(n=n,i=i,o=o,e=e); agg[(r['h'],r['t'])].append(r)
    print(f"{r['h']:9}{r['t']} #{r['essai']} ok={r['ok']!s:5} {r['duree']:6.1f}s req={n:3} in={i:7} out={o:6} err={e}")
print()
for h in dict.fromkeys(r['h'] for r in R):
    rs=[r for r in R if r['h']==h]
    print(h, f"réussite {sum(r['ok'] for r in rs)}/{len(rs)}", f"durée médiane {st.median(r['duree'] for r in rs):.1f}s",
      f"requêtes moy {st.mean(r['n'] for r in rs):.1f}", f"jetons entrée moy {st.mean(r['i'] for r in rs):.0f}", f"sortie moy {st.mean(r['o'] for r in rs):.0f}")
    for t in ['t1','t2','t3','t4']:
        x=agg[(h,t)]
        if x: print(f"   {t}: {sum(r['ok'] for r in x)}/{len(x)}  méd {st.median(r['duree'] for r in x):.1f}s  req {st.mean(r['n'] for r in x):.1f}  in {st.mean(r['i'] for r in x):.0f}")
