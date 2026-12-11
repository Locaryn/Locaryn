"""Relais local OpenAI -> NVIDIA NIM. Le proxy de l'environnement ajoute la clé.
Force le modèle, journalise requêtes et tokens (usage) dans relais.jsonl."""
import http.server, json, os, sys, time, urllib.request, threading
CIBLE = "https://integrate.api.nvidia.com"
MODELE = os.environ.get("MODELE", "nvidia/nemotron-3.5-lightning-30b-a3b")
JOURNAL = os.path.join(os.path.dirname(os.path.abspath(__file__)), "relais.jsonl")
verrou = threading.Lock()

def noter(d):
    with verrou, open(JOURNAL, "a") as f:
        f.write(json.dumps(d) + "\n")

class H(http.server.BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    def log_message(self, *a): pass
    def _chemin(self):
        p = self.path
        if not p.startswith("/v1"): p = "/v1" + p
        return p
    def do_GET(self):
        if self.path.rstrip("/").endswith("/models"):
            corps = json.dumps({"object": "list", "data": [{"id": MODELE, "object": "model", "owned_by": "nim"}]}).encode()
            self.send_response(200); self.send_header("content-type", "application/json")
            self.send_header("content-length", str(len(corps))); self.end_headers(); self.wfile.write(corps); return
        self.send_response(404); self.send_header("content-length", "0"); self.end_headers()
    def do_POST(self):
        n = int(self.headers.get("content-length", 0)); brut = self.rfile.read(n)
        try: d = json.loads(brut)
        except Exception: d = {}
        d["model"] = MODELE
        flux = bool(d.get("stream"))
        if flux: d.setdefault("stream_options", {})["include_usage"] = True
        harness = os.environ.get("HARNESS", "?")
        t0 = time.time()
        req = urllib.request.Request(CIBLE + self._chemin(), data=json.dumps(d).encode(), method="POST",
            headers={"content-type": "application/json", "authorization": "Bearer proxy-injected",
                     "accept": self.headers.get("accept", "*/*")})
        try:
            r = urllib.request.urlopen(req, timeout=600)
        except urllib.error.HTTPError as e:
            corps = e.read()
            noter({"h": harness, "t": t0, "s": e.code, "err": corps[:300].decode("utf8", "replace")})
            self.send_response(e.code); self.send_header("content-type", "application/json")
            self.send_header("content-length", str(len(corps))); self.end_headers(); self.wfile.write(corps); return
        self.send_response(r.status)
        for k, v in r.getheaders():
            if k.lower() in ("content-type",): self.send_header(k, v)
        usage = None
        if flux:
            self.send_header("transfer-encoding", "chunked"); self.end_headers()
            tampon = b""
            while True:
                bloc = r.read1(65536) if hasattr(r, "read1") else r.read(4096)
                if not bloc: break
                tampon += bloc
                for ligne in bloc.split(b"\n"):
                    if ligne.startswith(b"data: {") and b'"usage"' in ligne:
                        try:
                            u = json.loads(ligne[6:]).get("usage")
                            if u: usage = u
                        except Exception: pass
                self.wfile.write(b"%x\r\n" % len(bloc) + bloc + b"\r\n"); self.wfile.flush()
            self.wfile.write(b"0\r\n\r\n")
        else:
            corps = r.read()
            try: usage = json.loads(corps).get("usage")
            except Exception: pass
            self.send_header("content-length", str(len(corps))); self.end_headers(); self.wfile.write(corps)
        noter({"h": harness, "t": t0, "dur": round(time.time() - t0, 2), "s": r.status, "usage": usage,
               "outils": len(d.get("tools") or []), "msgs": len(d.get("messages") or [])})

class S(http.server.ThreadingHTTPServer):
    daemon_threads = True

S(("127.0.0.1", int(sys.argv[1]) if len(sys.argv) > 1 else 8099), H).serve_forever()
