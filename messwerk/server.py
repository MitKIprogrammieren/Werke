"""Messwerk – Teile auf Fotos messen, als Web-App (Proxmox-NUC).

Holt die Oberfläche aus dem Werke-Repo (messwerk/index.html, über jsDelivr, fest auf den
neuesten Commit) und liefert sie aus dem Heimnetz aus.
"""
import json, os, re, threading, time, urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

REPO = os.environ.get("REPO", "MitKIprogrammieren/Werke")
DATEI = "messwerk/index.html"
PORT = int(os.environ.get("PORT", "8148"))
DATEN = os.environ.get("DATEN", "/daten")
CACHE = os.path.join(DATEN, "messwerk.html")
STAND = {"html": None, "sha": "", "zeit": 0}


def holen(url, timeout=20):
    req = urllib.request.Request(url, headers={"User-Agent": "messwerk-nuc", "Accept": "application/vnd.github.sha"})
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
        try:
            html = holen(f"https://cdn.jsdelivr.net/gh/{REPO}@{sha}/{DATEI}", 30)
        except Exception:  # jsDelivr kennt frische Dateien manchmal noch nicht
            html = holen(f"https://raw.githubusercontent.com/{REPO}/{sha}/{DATEI}", 30)
        if b"Messwerk" not in html:
            raise ValueError("unerwarteter Inhalt")
        STAND.update(html=html, sha=sha, zeit=time.time())
        try:
            with open(CACHE, "wb") as f:
                f.write(html)
        except OSError:
            pass
        print(f"Messwerk-Stand {sha[:7]} geladen ({len(html)} Bytes)", flush=True)
    except Exception as e:
        print("Aktualisieren fehlgeschlagen:", e, flush=True)


def schleife():
    while True:
        aktualisieren()
        time.sleep(600 if STAND["html"] else 30)


class H(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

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
                return self.senden(503, "Messwerk wird geladen – gleich neu laden.", "text/plain; charset=utf-8")
            return self.senden(200, STAND["html"], "text/html; charset=utf-8")
        if pl == "/gesund":
            return self.senden(200 if STAND["html"] else 503, json.dumps({"ok": bool(STAND["html"]), "stand": STAND["sha"][:7]}))
        self.senden(404, '{"ok":false}')


if __name__ == "__main__":
    os.makedirs(DATEN, exist_ok=True)
    try:
        with open(CACHE, "rb") as f:
            STAND["html"] = f.read()
            print("Zwischenstand aus", CACHE, flush=True)
    except OSError:
        pass
    threading.Thread(target=schleife, daemon=True).start()
    print(f"Messwerk läuft auf Port {PORT}", flush=True)
    ThreadingHTTPServer(("0.0.0.0", PORT), H).serve_forever()
