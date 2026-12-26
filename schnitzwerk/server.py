"""Schnitzwerk – Schaukasten für eigene Modelle als Web-App (Proxmox-NUC).

Holt die Oberfläche aus dem Werke-Repo (schnitzwerk/index.html, direkt von GitHub, fest auf den
neuesten Commit), dazu die Modelle und Druckdateien aus schnitzwerk/modelle/, und liefert alles
aus dem Heimnetz aus. Modelle werden einmal geladen und danach nur bei neuer Prüfsumme erneuert.
"""
import hashlib, json, os, re, shutil, threading, time, urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

REPO = os.environ.get("REPO", "MitKIprogrammieren/Werke")
DATEI = "schnitzwerk/index.html"
PORT = int(os.environ.get("PORT", "8145"))
DATEN = os.environ.get("DATEN", "/daten")
CACHE = os.path.join(DATEN, "schnitzwerk.html")
MODELLE = os.path.join(DATEN, "modelle")
BUCH = {}  # Dateiname -> Prüfsumme
STAND = {"html": None, "sha": "", "zeit": 0}
CDN = os.path.join(DATEN, "cdn")  # Bibliotheken und Schriften einmal holen, danach aus dem Heimnetz ausliefern
TYPEN = {".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8", ".wasm": "application/wasm",
         ".woff": "font/woff", ".woff2": "font/woff2", ".json": "application/json", ".css": "text/css"}
CDN_SPERRE = threading.Lock()


def holen(url, timeout=20):
    req = urllib.request.Request(url, headers={"User-Agent": "schnitzwerk-nuc", "Accept": "application/vnd.github.sha"})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read()


def aktualisieren():
    try:
        sha = holen(f"https://api.github.com/repos/{REPO}/commits/main").decode().strip()
        if not re.fullmatch(r"[0-9a-f]{40}", sha):
            sha = "main"
    except Exception:
        sha = "main"
    if sha != "main" and sha == STAND["sha"] and STAND["html"]:
        return
    try:
        html = holen(f"https://raw.githubusercontent.com/{REPO}/{sha}/{DATEI}", 30)
        if b"Schnitzwerk" not in html:
            raise ValueError("unerwarteter Inhalt")
        modelle_laden(sha)
        STAND.update(html=html, sha=sha, zeit=time.time())
        try:
            with open(CACHE, "wb") as f:
                f.write(html)
        except OSError:
            pass
        print(f"Schnitzwerk-Stand {sha[:7]} geladen ({len(html)} Bytes)", flush=True)
    except Exception as e:
        print("Aktualisieren fehlgeschlagen:", e, flush=True)


def buch_lesen(roh):
    neu = {}
    for m in json.loads(roh):
        neu[m["id"] + ".json.gz"] = m["h"]
        for d in m.get("druck", []):
            neu[d["d"]] = d["h"]
    if not all(re.fullmatch(r"[a-z0-9-]+\.(json\.gz|3mf)", n) for n in neu):
        raise ValueError("unerwarteter Dateiname")
    return neu


def modelle_laden(sha):
    """Holt modelle.json und jede Datei, deren Prüfsumme neu ist. Erst wenn alles da ist, wird umgestellt."""
    basis = f"https://raw.githubusercontent.com/{REPO}/{sha}/schnitzwerk/modelle/"
    roh = holen(basis + "modelle.json", 30)
    neu = buch_lesen(roh)
    os.makedirs(MODELLE, exist_ok=True)
    for name, h in neu.items():
        ziel = os.path.join(MODELLE, h + "-" + name)
        if os.path.exists(ziel):
            continue
        daten = holen(basis + name, 180)
        if hashlib.sha256(daten).hexdigest()[:16] != h:
            raise ValueError("Prüfsumme passt nicht: " + name)
        with open(ziel + ".tmp", "wb") as f:
            f.write(daten)
        os.replace(ziel + ".tmp", ziel)
    pfad = os.path.join(MODELLE, "modelle.json")
    with open(pfad + ".tmp", "wb") as f:
        f.write(roh)
    os.replace(pfad + ".tmp", pfad)
    BUCH.clear()
    BUCH.update(neu)
    da = {h + "-" + n for n, h in neu.items()} | {"modelle.json"}
    for n in os.listdir(MODELLE):
        if n not in da:
            os.remove(os.path.join(MODELLE, n))


def schleife():
    while True:
        aktualisieren()
        time.sleep(600)


def cdn_datei(pfad):
    """Datei aus jsDelivr (nur feste Versionen) – einmal laden, dann vom NUC."""
    if ".." in pfad or not re.fullmatch(r"npm/(@[a-z0-9-]+/)?[a-z0-9.-]+@\d[\w.-]*/[\w@./+-]+", pfad, re.I):
        return None
    ziel = os.path.join(CDN, hashlib.sha1(pfad.encode()).hexdigest())
    if not os.path.exists(ziel):
        with CDN_SPERRE:
            if not os.path.exists(ziel):
                daten = holen("https://cdn.jsdelivr.net/" + pfad, 60)
                if len(daten) > 25 * 1024 * 1024:
                    return None
                os.makedirs(CDN, exist_ok=True)
                with open(ziel + ".tmp", "wb") as f:
                    f.write(daten)
                os.replace(ziel + ".tmp", ziel)
    with open(ziel, "rb") as f:
        return f.read()



class H(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    timeout = 60

    def log_message(self, *a):
        pass

    def senden(self, code, body, typ="application/json; charset=utf-8", kopf=None, cache="no-store"):
        if isinstance(body, str):
            body = body.encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", typ)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", cache)
        for k, v in (kopf or {}).items():
            self.send_header(k, v)
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        p = self.path.split("?")[0]
        pl = p.lower()
        if pl in ("/", "/index.html"):
            if not STAND["html"]:
                return self.senden(503, "Schnitzwerk wird geladen – gleich neu laden.", "text/plain; charset=utf-8")
            return self.senden(200, STAND["html"], "text/html; charset=utf-8")
        if pl == "/gesund":
            return self.senden(200 if STAND["html"] else 503, json.dumps({"ok": bool(STAND["html"]), "stand": STAND["sha"][:7]}))
        if p == "/modelle/modelle.json":
            try:
                with open(os.path.join(MODELLE, "modelle.json"), "rb") as f:
                    return self.senden(200, f.read())
            except OSError:
                return self.senden(503, "[]")
        if p.startswith("/modelle/"):
            name = p[9:]
            if name not in BUCH:
                return self.senden(404, '{"ok":false}')
            try:
                with open(os.path.join(MODELLE, BUCH[name] + "-" + name), "rb") as f:
                    daten = f.read()
            except OSError:
                return self.senden(503, '{"ok":false}')
            if name.endswith(".gz"):
                return self.senden(200, daten, "application/json; charset=utf-8", {"Content-Encoding": "gzip"}, "public, max-age=31536000, immutable")
            return self.senden(200, daten, "model/3mf", {"Content-Disposition": f'attachment; filename="{name}"'}, "public, max-age=31536000, immutable")
        if p.startswith("/cdn/"):
            pfad = p[5:]
            try:
                daten = cdn_datei(pfad)
            except Exception as e:
                return self.senden(502, f"Bibliothek nicht ladbar: {e}", "text/plain; charset=utf-8")
            if daten is None:
                return self.senden(404, "nicht erlaubt", "text/plain; charset=utf-8")
            typ = TYPEN.get(os.path.splitext(pfad)[1].lower(), "application/octet-stream")
            return self.senden(200, daten, typ, cache="public, max-age=31536000, immutable")
        self.senden(404, '{"ok":false}')


if __name__ == "__main__":
    os.makedirs(DATEN, exist_ok=True)
    try:
        with open(CACHE, "rb") as f:
            STAND["html"] = f.read()
            print("Zwischenstand aus", CACHE, flush=True)
        with open(os.path.join(MODELLE, "modelle.json"), "rb") as f:
            BUCH.update(buch_lesen(f.read()))
    except (OSError, ValueError, KeyError):
        pass
    threading.Thread(target=schleife, daemon=True).start()
    print(f"Schnitzwerk läuft auf Port {PORT}", flush=True)
    ThreadingHTTPServer(("0.0.0.0", PORT), H).serve_forever()
