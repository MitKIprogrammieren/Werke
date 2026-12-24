"""Werke-Erweiterung für Pulswerk: Stand der Proxmox-Sicherungen und Neustart eines Gasts.

GET  /api/sicherungen            – letzte Sicherung je Gast, letzter Lauf, Plan (nur lesend, höchstens alle 5 Minuten neu)
POST /api/gast/<vmid>/neustart   – startet einen Container/eine VM neu (läuft er nicht, wird er gestartet)
"""
import json
import re
import ssl
import threading
import time
import urllib.parse
import urllib.request

_stand = {"zeit": 0, "daten": None}
_schloss = threading.Lock()


def _post(sw, pfad):
    req = urllib.request.Request(sw.PVE_URL + "/api2/json" + pfad, data=b"", method="POST",
                                 headers={"Authorization": "PVEAPIToken=" + sw.PVE_TOKEN})
    ctx = ssl.create_default_context()
    ctx.check_hostname = False
    ctx.verify_mode = ssl.CERT_NONE
    with urllib.request.urlopen(req, timeout=15, context=ctx) as r:
        return json.loads(r.read().decode())["data"]


def _gaeste(sw):
    erg = []
    for art in ("lxc", "qemu"):
        for g in sw.pve(f"/nodes/{sw.PVE_NODE}/{art}") or []:
            erg.append({"id": int(g["vmid"]), "name": g.get("name") or str(g["vmid"]), "art": art, "zustand": g.get("status"), "ram": g.get("mem")})
    return sorted(erg, key=lambda g: g["id"])


def _lesen(sw):
    n, fehler = sw.PVE_NODE, []
    gaeste = _gaeste(sw)
    letzte = {}
    for s in sw.pve(f"/nodes/{n}/storage?content=backup") or []:
        try:
            for b in sw.pve(f"/nodes/{n}/storage/{s['storage']}/content?content=backup") or []:
                v = int(b.get("vmid") or 0)
                if v and b.get("ctime", 0) > letzte.get(v, {}).get("zeit", 0):
                    letzte[v] = {"zeit": b["ctime"], "groesse": b.get("size"), "speicher": s["storage"]}
        except Exception as e:
            fehler.append(f"{s['storage']}: {str(e)[:120]}")
    laeufe = {}
    try:
        for a in sw.pve(f"/nodes/{n}/tasks?typefilter=vzdump&limit=60") or []:
            v = str(a.get("id") or "alle")
            if a.get("starttime", 0) > laeufe.get(v, {}).get("start", 0):
                laeufe[v] = {"start": a["starttime"], "ende": a.get("endtime"), "status": a.get("status") or "läuft"}
    except Exception as e:
        fehler.append("Aufgaben: " + str(e)[:120])
    plan = []
    try:
        for p in sw.pve("/cluster/backup") or []:
            plan.append({"zeit": p.get("schedule"), "an": p.get("enabled", 1) not in (0, "0"), "speicher": p.get("storage"),
                         "alle": bool(p.get("all")), "gaeste": p.get("vmid") or "", "ohne": p.get("exclude") or "", "naechste": p.get("next-run")})
    except Exception as e:
        fehler.append("Plan: " + str(e)[:120])
    for g in gaeste:
        g["sicherung"] = letzte.get(g["id"])
        g["lauf"] = laeufe.get(str(g["id"]))
    return {"zeit": round(time.time()), "gaeste": gaeste, "sammellauf": laeufe.get("alle"), "plan": plan, "fehler": fehler}


def erweitern(sw):
    H = sw.Handler
    alt_get, alt_post = H.do_GET, H.do_POST

    def do_GET(self):
        if urllib.parse.urlparse(self.path).path != "/api/sicherungen":
            return alt_get(self)
        if not self._angemeldet():
            return self._antwort(401, {"fehler": "anmelden"})
        try:
            with _schloss:
                if time.time() - _stand["zeit"] > 300 or _stand["daten"] is None:
                    _stand["daten"], _stand["zeit"] = _lesen(sw), time.time()
            return self._antwort(200, _stand["daten"])
        except Exception as e:
            return self._antwort(500, {"fehler": str(e)[:300]})

    def do_POST(self):
        m = re.fullmatch(r"/api/gast/(\d{3,6})/neustart", urllib.parse.urlparse(self.path).path)
        if not m:
            return alt_post(self)
        self.rfile.read(min(int(self.headers.get("Content-Length") or 0), 10000))
        if not self._angemeldet():
            return self._antwort(401, {"fehler": "anmelden"})
        try:
            g = next((g for g in _gaeste(sw) if g["id"] == int(m.group(1))), None)
            if not g:
                return self._antwort(404, {"fehler": "Gast nicht gefunden"})
            was = "reboot" if g["zustand"] == "running" else "start"
            _post(sw, f"/nodes/{sw.PVE_NODE}/{g['art']}/{g['id']}/status/{was}")
            return self._antwort(200, {"ok": True, "aktion": was, "name": g["name"]})
        except Exception as e:
            return self._antwort(500, {"fehler": str(e)[:300]})

    H.do_GET, H.do_POST = do_GET, do_POST
    return "an"
