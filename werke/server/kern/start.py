"""Startet Schaltwerk mit Proxmox-Erweiterung. Schlägt die Erweiterung fehl, läuft Schaltwerk trotzdem."""
import importlib.util
import os
import sys
import threading

sys.path.insert(0, "/app")

# ------------------------------------------------------------------ Start
spec = importlib.util.spec_from_file_location("schaltwerk", "/app/schaltwerk.py")
sw = importlib.util.module_from_spec(spec)
sys.modules["schaltwerk"] = sw
spec.loader.exec_module(sw)

try:
    import pve_werkzeuge
    zusatz = "Proxmox-Werkzeuge: " + str(pve_werkzeuge.erweitern(sw))
except Exception as e:
    zusatz = "Proxmox-Werkzeuge NICHT geladen: " + repr(e)

# ------------------------------------------------------------------ Heimnetz ohne Passwort
# nginx (Werke) setzt X-Real-IP. Der Server ist nur über nginx erreichbar (kein eigener Port).
import ipaddress
HEIMNETZ = [ipaddress.ip_network(n.strip()) for n in os.environ.get("HEIMNETZ", "192.168.1.0/24").split(",") if n.strip()]
_alt_angemeldet = sw.Handler._angemeldet


def _angemeldet_heimnetz(self):
    ip = (self.headers.get("X-Real-IP") or "").strip()
    try:
        if ip and any(ipaddress.ip_address(ip) in n for n in HEIMNETZ):
            return True
    except ValueError:
        pass
    return _alt_angemeldet(self)


sw.Handler._angemeldet = _angemeldet_heimnetz

if not sw.PASSWORT:
    print("Hinweis: PASSWORT ist nicht gesetzt – Anmeldung nicht möglich.", flush=True)
threading.Thread(target=sw.update_pruefung, daemon=True).start()
print(sw.APP_NAME + " " + sw.VERSION + " · Port " + str(sw.PORT) + " · " + zusatz + " · Claude " + ("an" if sw.MCP_SCHLUESSEL else "aus"), flush=True)
sw.ThreadingHTTPServer(("0.0.0.0", sw.PORT), sw.Handler).serve_forever()
