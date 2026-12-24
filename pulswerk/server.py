"""Pulswerk – Echtzeit-Auslastung des Proxmox-NUC.

Liefert index.html aus und unter /api/werte die Werte des Host-Messdiensts (sensor.py auf dem
Proxmox-Host), ergänzt um CPU und RAM jedes Docker-Containers in CT 100. Nur lesend."""
import glob
import http.client
import json
import os
import re
import socket
import ssl
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

PORT = int(os.environ.get("PORT", "8088"))
SENSOR = os.environ.get("SENSOR", "http://192.168.1.5:9105/werte")
HTML = os.environ.get("HTML", os.path.join(os.path.dirname(os.path.abspath(__file__)), "index.html"))
CG = os.environ.get("CG", "/cg")
SOCK = "/var/run/docker.sock"
NETZ = os.environ.get("NETZ", "http://127.0.0.1:8098").rstrip("/")
PIWERK = os.environ.get("PIWERK", "http://127.0.0.1:8085").rstrip("/")
NAMEN = {"zeit": 0, "namen": {}}
ALT = {}
SPERRE = threading.Lock()


class UnixVerbindung(http.client.HTTPConnection):
    def __init__(self):
        super().__init__("localhost", timeout=3)

    def connect(self):
        self.sock = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
        self.sock.settimeout(self.timeout)
        self.sock.connect(SOCK)


def docker_namen():
    if time.time() - NAMEN["zeit"] < 30:
        return NAMEN["namen"]
    try:
        c = UnixVerbindung()
        c.request("GET", "/containers/json")
        liste = json.loads(c.getresponse().read())
        NAMEN["namen"] = {x["Id"]: x["Names"][0].lstrip("/") for x in liste}
    except Exception:
        pass
    NAMEN["zeit"] = time.time()
    return NAMEN["namen"]


def lesen(pfad):
    try:
        with open(pfad) as f:
            return f.read()
    except OSError:
        return ""


def container():
    """CPU (in % des ganzen NUC) und RAM je Docker-Container aus den cgroups."""
    namen = docker_namen()
    jetzt = time.time()
    kerne = os.cpu_count() or 1
    erg = []
    with SPERRE:
        for cid, name in namen.items():
            pfade = glob.glob(f"{CG}/**/docker-{cid}.scope", recursive=True) or glob.glob(f"{CG}/**/{cid}", recursive=True)
            if not pfade:
                continue
            p = pfade[0]
            u = re.search(r"usage_usec (\d+)", lesen(p + "/cpu.stat"))
            usec = int(u.group(1)) if u else 0
            alt = ALT.get(cid)
            cpu = None
            if alt and jetzt > alt[0]:
                cpu = round(max(0, usec - alt[1]) / ((jetzt - alt[0]) * 1e6 * kerne) * 100, 1)
            ALT[cid] = (jetzt, usec)
            ram = lesen(p + "/memory.current").strip()
            erg.append({"name": name, "cpu": cpu, "ram": int(ram) if ram.isdigit() else 0})
    return sorted(erg, key=lambda x: -(x["cpu"] or 0))


# ---------- Verlauf: läuft immer mit, auch wenn keine Seite offen ist ----------
DATEN = os.environ.get("DATEN", "/daten")
VERLAUF_DATEI = os.path.join(DATEN, "verlauf.json")
KURZ = []          # alle 5 s, letzte Stunde: [zeit, cpu, temp, rx, tx]
LANG = []          # je Minute, 30 Tage:     [zeit, cpu, temp, rx, tx, temp_max]
MINUTE = []


def prozessor_temp(t):
    t = [x for x in (t or []) if -20 < x.get("grad", -999) < 130]
    for x in t:
        if "package" in x.get("name", "").lower():
            return x["grad"]
    kerne = [x["grad"] for x in t if x.get("quelle") == "coretemp"]
    return max(kerne) if kerne else None


def verlauf_laden():
    try:
        with open(VERLAUF_DATEI) as f:
            LANG.extend(json.load(f)[-43200:])
    except (OSError, ValueError):
        pass


def verlauf_sichern():
    try:
        os.makedirs(DATEN, exist_ok=True)
        with open(VERLAUF_DATEI + ".tmp", "w") as f:
            json.dump(LANG, f, separators=(",", ":"))
        os.replace(VERLAUF_DATEI + ".tmp", VERLAUF_DATEI)
    except OSError:
        pass


def verlauf_schleife():
    gesichert = time.time()
    while True:
        try:
            with urllib.request.urlopen(SENSOR, timeout=3) as r:
                d = json.loads(r.read())
            p = [round(time.time()), d.get("cpu"), prozessor_temp(d.get("temperaturen")), d.get("netz_rx"), d.get("netz_tx")]
            # kurze Logzeile alle 10 s (zum Nachsehen per Container-Log)
            if p[0] % 10 < 5:
                top = ", ".join(f'{x["name"]}@{x["gast"]} {x["cpu"]}%' for x in (d.get("prozesse") or [])[:4])
                print(f'{time.strftime("%H:%M:%S")} cpu {p[1]}% temp {p[2]} kerne {d.get("kerne_last")} | {top or "keine Programmliste (alter Messdienst)"}', flush=True)
            with SPERRE:
                KURZ.append(p)
                del KURZ[:-720]
                MINUTE.append(p)
                if p[0] // 60 != MINUTE[0][0] // 60:
                    alt = MINUTE[:-1]
                    del MINUTE[:-1]
                    if alt:
                        mittel = lambda i: round(sum(x[i] or 0 for x in alt) / len(alt), 1)
                        temps = [x[2] for x in alt if x[2] is not None]
                        LANG.append([alt[0][0] // 60 * 60, mittel(1), round(sum(temps) / len(temps), 1) if temps else None,
                                     round(mittel(3)), round(mittel(4)), max(temps) if temps else None])
                        del LANG[:-43200]
        except Exception:
            pass
        if time.time() - gesichert > 300:
            verlauf_sichern()
            gesichert = time.time()
        time.sleep(5)


def verlauf(bereich):
    jetzt = time.time()
    with SPERRE:
        if bereich == "1h":
            return {"punkte": list(KURZ), "schritt": 5}
        sek = {"6h": 6 * 3600, "24h": 86400, "7t": 7 * 86400, "30t": 30 * 86400}.get(bereich, 86400)
        daten = [x for x in LANG if x[0] >= jetzt - sek]
    # auf höchstens ~400 Punkte zusammenfassen (Mittel, Temperatur-Spitze bleibt erhalten)
    n = max(1, len(daten) // 400)
    erg = []
    for i in range(0, len(daten), n):
        g = daten[i:i + n]
        temps = [x[2] for x in g if x[2] is not None]
        spitzen = [x[5] for x in g if x[5] is not None]
        erg.append([g[0][0], round(sum(x[1] or 0 for x in g) / len(g), 1), round(sum(temps) / len(temps), 1) if temps else None,
                    round(sum(x[3] or 0 for x in g) / len(g)), round(sum(x[4] or 0 for x in g) / len(g)), max(spitzen) if spitzen else None])
    return {"punkte": erg, "schritt": 60 * n}


# ---------- Plan: Heimnetz-Übersicht mit Live-Erreichbarkeit ----------
# Feste Beschreibung des Heimnetzes. Überschreibbar mit /daten/plan.json (gleiches Format).
# Feste Beschreibung des Heimnetzes (nur lokale Adressen). Private Adressen für unterwegs
# (Tailscale, Nabu Casa) kommen aus /plan.json bzw. /daten/plan.json und stehen nicht im Repo.
PLAN = {
    "geraete": [
        {
            "id": "fritz",
            "name": "FritzBox",
            "rolle": "Router · verteilt Adressen",
            "ip": "192.168.1.1",
            "ports": [
                80,
                443
            ],
            "art": "router",
            "url": "http://192.168.1.1"
        },
        {
            "id": "dscloud",
            "name": "DsCLoud",
            "rolle": "Synology DS718+ · Dateien & Backups",
            "ip": "192.168.1.4",
            "ports": [
                4001,
                5000,
                5001,
                443
            ],
            "art": "nas",
            "url": "https://192.168.1.4:4001"
        },
        {
            "id": "ds2",
            "name": "DS1819+",
            "rolle": "Synology · Filme & Serien",
            "ip": "192.168.1.2",
            "ports": [
                5000,
                5001,
                4001,
                443
            ],
            "art": "nas",
            "url": "http://192.168.1.2:5000"
        },
        {
            "id": "pve",
            "name": "NUC · Proxmox",
            "rolle": "Server für alle Werke",
            "ip": "192.168.1.5",
            "ports": [
                8006
            ],
            "art": "server",
            "url": "https://192.168.1.5:8006"
        },
        {
            "id": "ha",
            "name": "Home Assistant",
            "rolle": "Smart Home",
            "ip": "192.168.1.66",
            "ports": [
                8123
            ],
            "art": "ha",
            "url": "http://192.168.1.66:8123"
        },
        {
            "id": "usv",
            "name": "USV Zinto 1000",
            "rolle": "Notstrom",
            "ip": "192.168.1.3",
            "ports": [
                80,
                443,
                3493
            ],
            "art": "usv",
            "url": "http://192.168.1.3"
        },
        {
            "id": "adguard-pi",
            "name": "AdGuard-Pi",
            "rolle": "Raspberry Pi 4 · Werbeblocker & DNS",
            "ip": "192.168.1.250",
            "ports": [
                80,
                53
            ],
            "art": "pi",
            "url": "http://192.168.1.250"
        },
        {
            "id": "kind",
            "name": "Kinder-Gerät",
            "rolle": "sperrbar über Home Assistant",
            "ip": "192.168.1.31",
            "ports": [],
            "art": "handy"
        }
    ],
    "gaeste": {
        "100": {
            "rolle": "Docker · alle Werke",
            "ip": "192.168.1.30",
            "url": "http://192.168.1.30:8090"
        },
        "101": {
            "rolle": "AdGuard · Werbeblocker & DNS",
            "ip": "192.168.1.34",
            "url": "http://192.168.1.34"
        },
        "102": {
            "rolle": "JDownloader · Downloads",
            "ip": "192.168.1.37"
        },
        "103": {
            "rolle": "Plex · Filme & Serien",
            "ip": "192.168.1.21",
            "url": "http://192.168.1.21:32400/web"
        }
    },
    "werke_host": {
        "lokal": "192.168.1.30"
    },
    "unterwegs": []
}
PLAN_CACHE = {"zeit": 0, "daten": None}


def plan_laden():
    for pfad in ("/plan.json", os.path.join(DATEN, "plan.json")):
        try:
            with open(pfad) as f:
                return json.load(f)
        except (OSError, ValueError):
            continue
    return PLAN


def erreichbar(ip, ports):
    for p in ports:
        try:
            with socket.create_connection((ip, p), timeout=0.8):
                return True, p
        except OSError:
            continue
    return False, None


def docker_alle():
    try:
        c = UnixVerbindung()
        c.request("GET", "/containers/json?all=1")
        liste = json.loads(c.getresponse().read())
    except Exception:
        return []
    erg = []
    for x in liste:
        ports = sorted({p.get("PublicPort") or p.get("PrivatePort") for p in x.get("Ports") or [] if p.get("PublicPort") or p.get("PrivatePort")})
        erg.append({"name": x["Names"][0].lstrip("/"), "zustand": x.get("State"), "status": x.get("Status"),
                    "projekt": (x.get("Labels") or {}).get("com.docker.compose.project", ""), "ports": ports,
                    "offen": sorted({p["PublicPort"] for p in x.get("Ports") or [] if p.get("PublicPort") and p.get("Type") == "tcp"})})
    return erg


# ---------- FritzBox-Geräteliste (TR-064): LAN/WLAN, Port, Tempo ----------
FBT = os.environ.get("FB_TR064", "http://192.168.1.1:49000").rstrip("/")
FB_ENV = os.environ.get("FB_ENV", "/fritz.env")
FRITZ = {"zeit": 0, "daten": None}


def fb_zugang():
    u, p = os.environ.get("FB_USER", ""), os.environ.get("FB_PASS", "")
    if u:
        return u, p
    for z in lesen(FB_ENV).splitlines():
        k, _, v = z.partition("=")
        if k.strip() == "FB_USER":
            u = v.strip()
        elif k.strip() == "FB_PASS":
            p = v.strip()
    return u, p


def soap(pfad, service, aktion, zugang):
    body = ('<?xml version="1.0"?><s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/" '
            's:encodingStyle="http://schemas.xmlsoap.org/soap/encoding/"><s:Body><u:' + aktion +
            ' xmlns:u="' + service + '"/></s:Body></s:Envelope>')
    mgr = urllib.request.HTTPPasswordMgrWithDefaultRealm()
    mgr.add_password(None, FBT, zugang[0], zugang[1])
    op = urllib.request.build_opener(urllib.request.HTTPDigestAuthHandler(mgr))
    req = urllib.request.Request(FBT + pfad, data=body.encode(), headers={
        "Content-Type": 'text/xml; charset="utf-8"', "SOAPAction": service + "#" + aktion})
    return op.open(req, timeout=10).read().decode("utf-8", "replace")


def fritz():
    import xml.etree.ElementTree as ET
    if FRITZ["daten"] and time.time() - FRITZ["zeit"] < 30:
        return FRITZ["daten"]
    zugang = fb_zugang()
    if not zugang[0]:
        return {"ok": False, "fehler": "Keine FritzBox-Zugangsdaten"}
    try:
        x = soap("/upnp/control/hosts", "urn:dslforum-org:service:Hosts:1", "X_AVM-DE_GetHostListPath", zugang)
        pfad = re.search(r"<NewX_AVM-DE_HostListPath>(.*?)</", x).group(1)
        with urllib.request.urlopen(FBT + pfad, timeout=10) as r:
            root = ET.fromstring(r.read())
    except Exception as e:
        d = {"ok": False, "fehler": "FritzBox-Geräteliste: " + str(e)}
        FRITZ.update(zeit=time.time() - 20, daten=d)
        return d
    namen = {}
    try:
        with urllib.request.urlopen(NETZ + "/api/stand", timeout=8) as r:
            namen = {g["ip"]: g["name"] for g in json.loads(r.read()).get("geraete", []) if g.get("name")}
    except Exception:
        pass
    geraete = []
    for item in root.iter("Item"):
        d = {k.tag: (k.text or "") for k in item}
        ip, typ = d.get("IPAddress", ""), d.get("InterfaceType", "")
        try:
            tempo = int(d.get("X_AVM-DE_Speed") or 0)
        except ValueError:
            tempo = 0
        geraete.append({"ip": ip, "mac": d.get("MACAddress", ""), "name": namen.get(ip) or d.get("HostName") or ip,
                        "fritzname": d.get("HostName", ""), "aktiv": d.get("Active") == "1",
                        "art": "wlan" if "802.11" in typ else "lan" if typ == "Ethernet" else "sonst",
                        "port": d.get("X_AVM-DE_Port", ""), "tempo": tempo, "gast": d.get("X_AVM-DE_Guest") == "1",
                        "modell": d.get("X_AVM-DE_Model", "")})
    wlan = []
    for i in range(1, 5):
        try:
            x = soap(f"/upnp/control/wlanconfig{i}", f"urn:dslforum-org:service:WLANConfiguration:{i}", "GetInfo", zugang)
            g = lambda k: (re.search(f"<New{k}>(.*?)</", x) or [None, ""])[1]
            wlan.append({"nr": i, "ssid": g("SSID"), "an": g("Enable") == "1", "kanal": g("Channel"),
                         "standard": g("Standard"), "band": g("X_AVM-DE_FrequencyBand")})
        except Exception:
            pass
    daten = {"ok": True, "zeit": int(time.time()), "geraete": geraete, "wlan": wlan}
    FRITZ.update(zeit=time.time(), daten=daten)
    return daten


def plan():
    if PLAN_CACHE["daten"] and time.time() - PLAN_CACHE["zeit"] < 15:
        return PLAN_CACHE["daten"]
    p = plan_laden()
    geraete = [dict(g) for g in p.get("geraete", [])]
    ergebnisse = {}

    def pruefen(g):
        if g.get("ports"):
            ergebnisse[g["id"]] = erreichbar(g["ip"], g["ports"])

    faeden = [threading.Thread(target=pruefen, args=(g,)) for g in geraete]
    for t in faeden:
        t.start()
    for t in faeden:
        t.join(4)
    for g in geraete:
        ok, port = ergebnisse.get(g["id"], (None, None))
        g["online"] = ok
        g["port"] = port
    try:
        with urllib.request.urlopen(SENSOR, timeout=2) as r:
            s = json.loads(r.read())
    except Exception:
        s = {}
    gaeste = []
    for x in s.get("gaeste") or []:
        info = p.get("gaeste", {}).get(str(x["id"]), {})
        gaeste.append({"id": x["id"], "name": x["name"], "ram": x.get("ram"), "cpu": x.get("cpu"), **info})
    daten = {"zeit": round(time.time()), "geraete": geraete, "gaeste": sorted(gaeste, key=lambda x: x["id"]),
             "container": docker_alle(), "unterwegs": p.get("unterwegs", []), "werke_host": p.get("werke_host", {}), "switches": p.get("switches", []), "adressen": p.get("adressen", {}), "sensor": bool(s), "fritz": fritz()}
    PLAN_CACHE.update(zeit=time.time(), daten=daten)
    return daten


def werte():
    try:
        with urllib.request.urlopen(SENSOR, timeout=2) as r:
            d = json.loads(r.read())
        d["sensor"] = True
    except Exception as e:
        d = {"sensor": False, "fehler": str(e)}
    d["container"] = container()
    return d


# ---------- Strom: USVs, Steckdosen, Verbrauch aus Home Assistant, Verlauf ----------
STROM_DATEI = os.path.join(DATEN, "strom.json")
STROM_VERLAUF_DATEI = os.path.join(DATEN, "strom-verlauf.json")
STROM_STANDARD = {
    "mqtt_host": "192.168.1.66", "mqtt_port": 1883, "mqtt_user": "", "mqtt_pass": "", "mqtt_basis": "zigbee2mqtt",
    "ha_url": "http://192.168.1.66:8123", "ha_token": "", "preis_ct": 30,
    "usv": [{"id": "zinto", "name": "Zinto 1000", "dosen": 8, "akku": 8, "daten": "nut"},
            {"id": "es400", "name": "APC Back-UPS ES 400", "dosen": 8, "akku": 4, "daten": "keine"}],
    "geraete": [
        {"id": "btproxy", "name": "BT-Proxy", "ort": "wand", "sensor": "", "fuehler": True},
        {"id": "h2c", "name": "H2C", "ort": "wand", "sensor": "sensor.h2c_power", "gruppe": "drucker"},
        {"id": "h2s", "name": "H2S", "ort": "wand", "sensor": "sensor.h2s_power", "gruppe": "drucker"},
        {"id": "x1c", "name": "X1C", "ort": "wand", "sensor": "sensor.x1c_power", "gruppe": "drucker"},
        {"id": "a1", "name": "A1 mini", "ort": "wand", "sensor": "sensor.a1_power", "z2m": "A1", "gruppe": "drucker"}]}
STROM_VERLAUF = []   # alle 5 Minuten: [zeit, zinto_watt, {geraet_id: watt}]
STROM_EIMER = []     # Messungen der laufenden 5 Minuten
STROM_LIVE = {"zeit": 0, "zinto": None, "waechter": None, "watt": {}, "fehler": {}}
SENSOR_STROM = SENSOR.rsplit("/", 1)[0] + "/strom"


# Steckdosen, die nicht über Zigbee laufen – direkt abgefragt, ohne Home Assistant.
# Kommen von selbst dazu, solange sie nicht im Pulswerk entfernt wurden.
STROM_FEST = [
    {"id": "h2c-ams", "name": "H2C AMS", "ort": "wand", "sensor": "", "z2m": "", "shelly": "192.168.1.20", "gruppe": "drucker"},
    {"id": "x1c-fritz", "name": "X1C 2", "ort": "wand", "sensor": "", "z2m": "", "fritz": "116300133385", "gruppe": "drucker"}]

DRUCKER_NAME = re.compile(r"^(h2[cds]|x1c?e?|x2d|p1[ps]|p2s|a1( ?mini)?|k2( ?plus)?)(\b.*)?$", re.I)


def _strom_auto(k):
    """Jede Messsteckdose, die Zigbee2MQTT meldet, kommt von selbst dazu (iMacWin, Fenster, neue Dosen …).
    Druckernamen (H2C, X1C, A1 …) landen in der Gruppe „drucker“. Im Pulswerk entfernte Dosen bleiben weg.
    Dazu die festen WLAN-/DECT-Dosen aus STROM_FEST (Shelly, FRITZ!)."""
    weg = {str(n).lower() for n in k.get("ausgeblendet", [])}
    da = {(g.get("shelly") or g.get("fritz") or "").lower() for g in k["geraete"]} - {""}
    namen_da = {str(g.get("name", "")).lower() for g in k["geraete"]}
    for f in STROM_FEST:
        schl = (f.get("shelly") or f.get("fritz")).lower()
        if schl in da or f["name"].lower() in weg or f["name"].lower() in namen_da:
            continue
        g = dict(f, fuehler=False, auto=True)
        while g["id"] in {x["id"] for x in k["geraete"]}:
            g["id"] += "x"
        k["geraete"].append(g)
    try:
        with SPERRE:
            namen = sorted(MQTT["geraete"])
    except NameError:
        return k
    bekannt = {str(g.get("z2m") or g.get("name") or "").lower() for g in k["geraete"]}
    weg = {str(n).lower() for n in k.get("ausgeblendet", [])}
    ids = {g["id"] for g in k["geraete"]}
    for n in namen:
        if n.lower() in bekannt or n.lower() in weg:
            continue
        gid = re.sub(r"[^a-z0-9]+", "-", n.lower()).strip("-")[:30] or "geraet"
        while gid in ids:
            gid += "x"
        ids.add(gid)
        k["geraete"].append({"id": gid, "name": n[:40], "ort": "wand", "sensor": "", "z2m": n, "fuehler": False,
                             "gruppe": "drucker" if DRUCKER_NAME.match(n.strip()) else "", "auto": True})
    return k


def strom_konfig():
    try:
        with open(STROM_DATEI) as f:
            k = json.load(f)
        k = {**STROM_STANDARD, **k}
    except (OSError, ValueError):
        k = json.loads(json.dumps(STROM_STANDARD))
    k["geraete"] = list(k["geraete"])
    # ohne eigenen Eintrag: MQTT-Zugang aus dem Stack (derselbe wie beim Fernwerk)
    if not k.get("mqtt_user") and os.environ.get("MQTT_USER"):
        k["mqtt_user"], k["mqtt_pass"] = os.environ["MQTT_USER"], os.environ.get("MQTT_PASS", "")
    return _strom_auto(k)


def strom_speichern(neu):
    k = strom_konfig()
    if "ha_url" in neu:
        u = str(neu["ha_url"]).strip().rstrip("/")
        if u and not re.match(r"^https?://[\w.\-:]+$", u):
            raise ValueError("Home-Assistant-Adresse sieht falsch aus")
        k["ha_url"] = u
    if neu.get("ha_token"):
        k["ha_token"] = str(neu["ha_token"]).strip()
    if "mqtt_host" in neu:
        h = str(neu["mqtt_host"]).strip()
        if h and not re.fullmatch(r"[\w.\-]{1,64}", h):
            raise ValueError("MQTT-Adresse sieht falsch aus")
        k["mqtt_host"] = h
    if "mqtt_port" in neu:
        k["mqtt_port"] = max(1, min(65535, int(neu["mqtt_port"] or 1883)))
    if "mqtt_user" in neu:
        k["mqtt_user"] = str(neu["mqtt_user"]).strip()[:80]
    if neu.get("mqtt_pass"):
        k["mqtt_pass"] = str(neu["mqtt_pass"])[:200]
    if "mqtt_basis" in neu:
        b = str(neu["mqtt_basis"]).strip().strip("/") or "zigbee2mqtt"
        if not re.fullmatch(r"[\w\-/]{1,60}", b):
            raise ValueError("MQTT-Basisthema sieht falsch aus")
        k["mqtt_basis"] = b
    if any(x in neu for x in ("mqtt_host", "mqtt_port", "mqtt_user", "mqtt_pass", "mqtt_basis")):
        MQTT_NEU.set()
    if neu.get("ha_token_loeschen"):
        k["ha_token"] = ""
    if "preis_ct" in neu:
        k["preis_ct"] = max(0.0, min(200.0, float(neu["preis_ct"])))
    if "geraete" in neu:
        orte = {"wand"} | {f'{u["id"]}:{n}' for u in k["usv"] for n in range(1, u["dosen"] + 1)}
        liste, ids, belegt = [], set(), set()
        for g in neu["geraete"][:80]:
            name = str(g.get("name", "")).strip()[:40]
            if not name:
                continue
            gid = re.sub(r"[^a-z0-9]+", "-", str(g.get("id") or name).lower()).strip("-")[:30] or "geraet"
            while gid in ids:
                gid += "x"
            ort = g.get("ort") if g.get("ort") in orte else "wand"
            if ort != "wand" and ort in belegt:
                raise ValueError(f"Dose {ort} ist doppelt belegt")
            belegt.add(ort)
            sensor = str(g.get("sensor") or "").strip()
            if sensor and not re.fullmatch(r"sensor\.[a-z0-9_]+", sensor):
                raise ValueError("Messsteckdose muss eine sensor.…-Entität sein: " + sensor)
            ids.add(gid)
            z2m = str(g.get("z2m") or "").strip()[:60]
            if z2m and ("#" in z2m or "+" in z2m):
                raise ValueError("Zigbee2MQTT-Name darf kein # oder + enthalten")
            shelly = str(g.get("shelly") or "").strip()
            if shelly and not re.fullmatch(r"[A-Za-z0-9.\-]{3,64}(:\d{1,5})?", shelly):
                raise ValueError("Shelly-Adresse sieht falsch aus: " + shelly)
            ain = re.sub(r"\s+", "", str(g.get("fritz") or ""))
            if ain and not re.fullmatch(r"[0-9A-Fa-f:\-]{5,20}", ain):
                raise ValueError("FRITZ!-AIN sieht falsch aus (steht auf der Steckdose, z. B. 11630 0133385)")
            liste.append({"id": gid, "name": name, "ort": ort, "sensor": sensor, "z2m": z2m, "shelly": shelly, "fritz": ain,
                          "fuehler": bool(g.get("fuehler")), "gruppe": "drucker" if g.get("gruppe") == "drucker" else ""})
        # Dosen aus Zigbee2MQTT, die beim Speichern fehlen, wurden bewusst entfernt – nicht wieder automatisch aufnehmen
        drin = {str(g["z2m"] or g["name"]).lower() for g in liste}
        with SPERRE:
            gemeldet = list(MQTT["geraete"])
        fest = [f["name"] for f in STROM_FEST if not any((g.get("shelly") or g.get("fritz") or "").lower() == (f.get("shelly") or f.get("fritz")).lower() for g in liste)]
        weg = {str(n) for n in k.get("ausgeblendet", [])} | {n for n in gemeldet + fest if n.lower() not in drin}
        k["ausgeblendet"] = sorted(n for n in weg if n.lower() not in drin)
        k["geraete"] = liste
    os.makedirs(DATEN, exist_ok=True)
    with open(STROM_DATEI + ".tmp", "w") as f:
        json.dump(k, f, indent=1)
    os.replace(STROM_DATEI + ".tmp", STROM_DATEI)
    return k


# ---------- MQTT direkt (Zigbee2MQTT), ohne Home Assistant – kleines MQTT-3.1.1 nur mit der Standardbibliothek ----------
MQTT = {"verbunden": False, "fehler": "", "geraete": {}}   # geraete: Name → {"w": Watt (None = noch nichts gemeldet), "t": Zeit, "an": bool}


def _z2m_messdosen(liste):
    """Alle Geräte aus zigbee2mqtt/bridge/devices, die eine Leistung (power) melden können."""
    def hat_power(feat):
        for f in feat or []:
            if f.get("property") == "power" or hat_power(f.get("features")):
                return True
        return False
    namen = []
    for d in liste if isinstance(liste, list) else []:
        if d.get("type") == "Coordinator" or d.get("disabled"):
            continue
        if hat_power((d.get("definition") or {}).get("exposes")) and d.get("friendly_name"):
            namen.append(d["friendly_name"])
    return namen
MQTT_NEU = threading.Event()


def _mqtt_text(t):
    b = t.encode()
    return len(b).to_bytes(2, "big") + b


def _mqtt_paket(typ, inhalt):
    n, laenge = len(inhalt), b""
    while True:
        byte = n % 128
        n //= 128
        laenge += bytes([byte | (0x80 if n else 0)])
        if not n:
            return bytes([typ]) + laenge + inhalt


def _mqtt_lesen(sock):
    kopf = sock.recv(1)
    if not kopf:
        raise OSError("Broker hat die Verbindung beendet")
    n, faktor = 0, 1
    while True:
        b = sock.recv(1)
        if not b:
            raise OSError("Broker hat die Verbindung beendet")
        n += (b[0] & 0x7F) * faktor
        faktor *= 128
        if not b[0] & 0x80:
            break
    daten = b""
    while len(daten) < n:
        teil = sock.recv(n - len(daten))
        if not teil:
            raise OSError("Broker hat die Verbindung beendet")
        daten += teil
    return kopf[0], daten


def mqtt_schleife():
    import socket
    while True:
        k = strom_konfig()
        MQTT_NEU.clear()
        if not k.get("mqtt_host"):
            MQTT.update(verbunden=False, fehler="")
            MQTT_NEU.wait(30)
            continue
        basis = k.get("mqtt_basis") or "zigbee2mqtt"
        try:
            with socket.create_connection((k["mqtt_host"], int(k.get("mqtt_port") or 1883)), timeout=8) as s:
                flags, nutz = 0x02, _mqtt_text("pulswerk-" + str(os.getpid()))
                if k.get("mqtt_user"):
                    flags |= 0x80
                    nutz += _mqtt_text(k["mqtt_user"])
                    if k.get("mqtt_pass"):
                        flags |= 0x40
                        nutz += _mqtt_text(k["mqtt_pass"])
                s.sendall(_mqtt_paket(0x10, _mqtt_text("MQTT") + bytes([4, flags]) + (60).to_bytes(2, "big") + nutz))
                typ, d = _mqtt_lesen(s)
                if typ >> 4 != 2 or len(d) < 2 or d[1] != 0:
                    code = d[1] if len(d) > 1 else -1
                    raise OSError({4: "Benutzer oder Passwort falsch", 5: "Zugang verweigert – MQTT-Benutzer eintragen"}.get(code, f"Anmeldung abgelehnt ({code})"))
                s.sendall(_mqtt_paket(0x82, (1).to_bytes(2, "big") + _mqtt_text(basis + "/+") + b"\x00"
                                      + _mqtt_text(basis + "/bridge/devices") + b"\x00"
                                      + _mqtt_text("pulswerk/nas") + b"\x00"))
                # aktuelle Werte der eingetragenen Stecker gleich anfragen (sonst erst beim nächsten Bericht)
                for g in k.get("geraete", []):
                    name = g.get("z2m") or g.get("name")
                    if name and g.get("z2m"):
                        s.sendall(_mqtt_paket(0x30, _mqtt_text(f"{basis}/{name}/get") + b'{"power":""}'))
                MQTT.update(verbunden=True, fehler="")
                s.settimeout(5)
                letzter_ping = time.time()
                while not MQTT_NEU.is_set():
                    if time.time() - letzter_ping > 30:
                        s.sendall(b"\xc0\x00")
                        letzter_ping = time.time()
                    try:
                        typ, d = _mqtt_lesen(s)
                    except socket.timeout:
                        continue
                    if typ >> 4 != 3:
                        continue
                    tl = int.from_bytes(d[:2], "big")
                    thema = d[2:2 + tl].decode("utf-8", "replace")
                    rest = d[2 + tl + (2 if (typ >> 1) & 3 else 0):]
                    if thema == "pulswerk/nas":
                        try:
                            nas_eingang(rest)
                        except (ValueError, TypeError):
                            pass
                        continue
                    name = thema[len(basis) + 1:]
                    if name == "bridge/devices":
                        # alle Messsteckdosen kennen – auch die, die gerade nichts melden (aus, offline)
                        try:
                            dosen = _z2m_messdosen(json.loads(rest))
                        except ValueError:
                            continue
                        with SPERRE:
                            neu = [n for n in dosen if n not in MQTT["geraete"]]
                            for n in neu:
                                MQTT["geraete"][n] = {"w": None, "t": 0}
                        for n in neu:
                            s.sendall(_mqtt_paket(0x30, _mqtt_text(f"{basis}/{n}/get") + b'{"power":"","state":""}'))
                        continue
                    if not name or name.startswith("bridge"):
                        continue
                    try:
                        j = json.loads(rest)
                    except ValueError:
                        continue
                    if not isinstance(j, dict):
                        continue
                    with SPERRE:
                        alt = MQTT["geraete"].get(name)
                        if isinstance(j.get("power"), (int, float)):
                            MQTT["geraete"][name] = alt = {**(alt or {}), "w": round(float(j["power"]), 1), "t": time.time()}
                        if alt is not None and j.get("state") in ("ON", "OFF"):
                            alt["an"] = j["state"] == "ON"
        except Exception as e:
            MQTT.update(verbunden=False, fehler=str(e) or e.__class__.__name__)
        MQTT_NEU.wait(20)


def mqtt_watt(k):
    """Watt je Gerät aus Zigbee2MQTT. Ohne eingetragenen Namen wird der Gerätename versucht (H2C → H2C)."""
    with SPERRE:
        seen = dict(MQTT["geraete"])
    klein = {n.lower(): n for n in seen}
    erg = {}
    for g in k["geraete"]:
        name = g.get("z2m") or klein.get(g["name"].lower())
        v = seen.get(name) if name else None
        if v and v.get("w") is not None and (MQTT["verbunden"] or time.time() - v["t"] < 900):
            erg[g["id"]] = v["w"]
    return erg


def mqtt_schaltzustand(k):
    with SPERRE:
        seen = dict(MQTT["geraete"])
    klein = {n.lower(): n for n in seen}
    erg = {}
    for g in k["geraete"]:
        name = g.get("z2m") or klein.get(g["name"].lower())
        v = seen.get(name) if name else None
        if v and "an" in v:
            erg[g["id"]] = v["an"]
    return erg


# ---------- WLAN- und DECT-Steckdosen direkt: Shelly (Gen1 und Gen2+) und FRITZ!DECT über die FritzBox ----------
class DoseFehler(Exception):
    """Fehler mit Klartext für die Anzeige."""


SHELLY_GEN = {}   # Adresse → 1 oder 2
FB_URL = os.environ.get("FB_URL", "http://192.168.1.1").rstrip("/")
FB_SID = {"sid": "", "zeit": 0}


def _json_holen(url, timeout=4):
    with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "pulswerk"}), timeout=timeout) as r:
        return json.loads(r.read())


def shelly_lesen(adr):
    """→ (Watt, an). Probiert die alte Schnittstelle (/status) und die neue (/rpc)."""
    basis = "http://" + adr
    if SHELLY_GEN.get(adr) != 2:
        try:
            d = _json_holen(basis + "/status")
            if "meters" in d or "relays" in d:
                SHELLY_GEN[adr] = 1
                m, r = (d.get("meters") or [{}])[0], (d.get("relays") or [{}])[0]
                return (round(float(m["power"]), 1) if "power" in m else None), r.get("ison")
        except urllib.error.HTTPError:
            pass
    d = _json_holen(basis + "/rpc/Switch.GetStatus?id=0")
    SHELLY_GEN[adr] = 2
    return (round(float(d["apower"]), 1) if "apower" in d else None), d.get("output")


def _fb_anmelden():
    # nach einer abgelehnten Anmeldung 10 Minuten Ruhe – sonst sperrt die FritzBox die Anmeldung immer länger
    if time.time() < FB_SID.get("ruhe_bis", 0):
        raise DoseFehler(FB_SID.get("fehler") or "FritzBox-Anmeldung pausiert")
    try:
        return _fb_anmelden_jetzt()
    except Exception as e:
        FB_SID.update(ruhe_bis=time.time() + 600, fehler=str(e) if isinstance(e, DoseFehler) else "FritzBox nicht erreichbar")
        raise


def _fb_anmelden_jetzt():
    import hashlib
    import xml.etree.ElementTree as ET
    u, p = fb_zugang()
    if not u and not p:
        raise DoseFehler("FritzBox-Zugang fehlt (fritz.env)")
    x = ET.fromstring(urllib.request.urlopen(FB_URL + "/login_sid.lua?version=2", timeout=6).read())
    ch = x.findtext("Challenge") or ""
    if ch.startswith("2$"):
        _, i1, s1, i2, s2 = ch.split("$")
        h1 = hashlib.pbkdf2_hmac("sha256", p.encode(), bytes.fromhex(s1), int(i1))
        antwort = s2 + "$" + hashlib.pbkdf2_hmac("sha256", h1, bytes.fromhex(s2), int(i2)).hex()
    else:
        antwort = ch + "-" + hashlib.md5((ch + "-" + p).encode("utf-16-le")).hexdigest()
    body = urllib.parse.urlencode({"username": u, "response": antwort}).encode()
    x = ET.fromstring(urllib.request.urlopen(FB_URL + "/login_sid.lua?version=2", data=body, timeout=6).read())
    sid = x.findtext("SID") or ""
    if not sid.strip("0"):
        raise DoseFehler("FritzBox-Anmeldung abgelehnt (Benutzer/Passwort in fritz.env)")
    rechte = [n.text for n in x.iter("Name")]
    if "HomeAuto" not in rechte:
        raise DoseFehler(f"FritzBox-Benutzer „{u}“ braucht das Recht „Smart Home“")
    FB_SID.update(sid=sid, zeit=time.time())
    return sid


def _fb_befehl(ain, befehl):
    for versuch in (0, 1):
        sid = FB_SID["sid"] if FB_SID["sid"] and time.time() - FB_SID["zeit"] < 900 else _fb_anmelden()
        url = FB_URL + "/webservices/homeautoswitch.lua?" + urllib.parse.urlencode({"ain": ain, "switchcmd": befehl, "sid": sid})
        try:
            with urllib.request.urlopen(url, timeout=6) as r:
                FB_SID["zeit"] = time.time()
                return r.read().decode().strip()
        except urllib.error.HTTPError as e:
            FB_SID["sid"] = ""
            if e.code != 403 or versuch:
                raise


def fritz_dose_lesen(ain):
    """→ (Watt, an). None, wenn die Dose gerade nicht mit der FritzBox verbunden ist."""
    if _fb_befehl(ain, "getswitchpresent") != "1":
        return None, None
    mw, st = _fb_befehl(ain, "getswitchpower"), _fb_befehl(ain, "getswitchstate")
    return (round(int(mw) / 1000, 1) if mw.isdigit() else None), ({"1": True, "0": False}.get(st))


def direkt_watt(k):
    """Shelly- und FRITZ!-Dosen: Watt, Schaltzustand und Fehler je Gerät."""
    watt, an, fehler = {}, {}, {}
    for g in k["geraete"]:
        try:
            if g.get("shelly"):
                w, a = shelly_lesen(g["shelly"])
            elif g.get("fritz"):
                w, a = fritz_dose_lesen(g["fritz"])
                if w is None and a is None:
                    fehler[g["id"]] = "DECT getrennt"
                    continue
            else:
                continue
        except Exception as e:
            fehler[g["id"]] = str(e) if isinstance(e, DoseFehler) else "nicht erreichbar"
            continue
        if w is not None:
            watt[g["id"]] = w
        if a is not None:
            an[g["id"]] = bool(a)
    return watt, an, fehler


def ha_watt(k):
    """Holt die Leistung aller verknüpften Messsteckdosen aus Home Assistant (in Watt)."""
    sensoren = {g["sensor"] for g in k["geraete"] if g.get("sensor")}
    if not sensoren or not k.get("ha_token") or not k.get("ha_url"):
        return {}, None   # Ersatzweg nicht eingerichtet – kein Fehler, die Dose zeigt dann „keine Daten“
    req = urllib.request.Request(k["ha_url"] + "/api/states", headers={"Authorization": "Bearer " + k["ha_token"]})
    try:
        with urllib.request.urlopen(req, timeout=8) as r:
            zustaende = json.loads(r.read())
    except urllib.error.HTTPError as e:
        return {}, "Home Assistant lehnt ab (Token prüfen)" if e.code == 401 else f"Home Assistant: Fehler {e.code}"
    except Exception:
        return {}, "Home Assistant nicht erreichbar"
    erg = {}
    for z in zustaende:
        if z.get("entity_id") in sensoren:
            try:
                w = float(z.get("state"))
            except (TypeError, ValueError):
                continue
            einheit = (z.get("attributes") or {}).get("unit_of_measurement", "W")
            erg[z["entity_id"]] = round(w * 1000 if einheit == "kW" else w, 1)
    return erg, None


def strom_verlauf_laden():
    try:
        with open(STROM_VERLAUF_DATEI) as f:
            STROM_VERLAUF.extend(json.load(f)[-8640:])
    except (OSError, ValueError):
        pass


def strom_verlauf_sichern():
    try:
        with open(STROM_VERLAUF_DATEI + ".tmp", "w") as f:
            json.dump(STROM_VERLAUF, f, separators=(",", ":"))
        os.replace(STROM_VERLAUF_DATEI + ".tmp", STROM_VERLAUF_DATEI)
    except OSError:
        pass


def strom_schleife():
    gesichert = time.time()
    while True:
        k = strom_konfig()
        try:
            with urllib.request.urlopen(SENSOR_STROM, timeout=4) as r:
                waechter = json.loads(r.read())
        except Exception:
            waechter = None
        zinto = (waechter or {}).get("zinto")
        per_mqtt = mqtt_watt(k)
        per_direkt, schalter, direkt_fehler = direkt_watt(k)
        schalter = mqtt_schaltzustand(k) | schalter
        fehlen = dict(k, geraete=[g for g in k["geraete"] if g["id"] not in per_mqtt and g["id"] not in per_direkt])
        werte, fehler = ha_watt(fehlen)
        je = {g["id"]: werte[g["sensor"]] for g in fehlen["geraete"] if g.get("sensor") in werte}
        quelle = {gid: "mqtt" for gid in per_mqtt} | {gid: "ha" for gid in je} | {
            g["id"]: ("shelly" if g.get("shelly") else "fritz") for g in k["geraete"] if g["id"] in per_direkt}
        je.update(per_mqtt)
        je.update(per_direkt)
        jetzt = time.time()
        with SPERRE:
            STROM_LIVE.update(zeit=round(jetzt), zinto=zinto, waechter=waechter, watt=je, quelle=quelle, an=schalter,
                              fehler={"ha": fehler, "dosen": direkt_fehler},
                              mqtt={"verbunden": MQTT["verbunden"], "fehler": MQTT["fehler"],
                                    "namen": sorted(MQTT["geraete"])})
            STROM_EIMER.append((jetzt, zinto.get("watt") if zinto and zinto.get("ok") else None, je))
            if int(jetzt) // 300 != int(STROM_EIMER[0][0]) // 300:
                alt = STROM_EIMER[:-1]
                del STROM_EIMER[:-1]
                if alt:
                    zw = [x[1] for x in alt if x[1] is not None]
                    summe = {}
                    for _, _, d in alt:
                        for gid, w in d.items():
                            summe.setdefault(gid, []).append(w)
                    STROM_VERLAUF.append([int(alt[0][0]) // 300 * 300, round(sum(zw) / len(zw)) if zw else None,
                                          {gid: round(sum(v) / len(v), 1) for gid, v in summe.items()}])
                    del STROM_VERLAUF[:-8640]
        if jetzt - gesichert > 600:
            strom_verlauf_sichern()
            gesichert = jetzt
        time.sleep(15)


def strom_heute():
    """kWh seit Mitternacht (aus den 5-Minuten-Mitteln) – gesamt Zinto und je Gerät."""
    mitternacht = time.mktime(time.localtime()[:3] + (0, 0, 0, 0, 0, -1))
    zinto, je = 0.0, {}
    with SPERRE:
        for t, zw, d in STROM_VERLAUF:
            if t < mitternacht:
                continue
            if zw is not None:
                zinto += zw * 5 / 60 / 1000
            for gid, w in d.items():
                je[gid] = je.get(gid, 0.0) + w * 5 / 60 / 1000
    return round(zinto, 3), {g: round(v, 3) for g, v in je.items()}


def strom_daten():
    k = strom_konfig()
    with SPERRE:
        live = json.loads(json.dumps(STROM_LIVE))
    zinto_kwh, je_kwh = strom_heute()
    oeffentlich = {x: v for x, v in k.items() if x not in ("ha_token", "mqtt_pass")}
    oeffentlich["ha_token_da"] = bool(k.get("ha_token"))
    oeffentlich["mqtt_pass_da"] = bool(k.get("mqtt_pass"))
    return {"konfig": oeffentlich, "live": live, "heute": {"zinto_kwh": zinto_kwh, "je_kwh": je_kwh}}


def strom_verlauf(bereich):
    sek = {"24h": 86400, "7t": 7 * 86400, "30t": 30 * 86400}.get(bereich, 86400)
    grenze = time.time() - sek
    with SPERRE:
        daten = [x for x in STROM_VERLAUF if x[0] >= grenze]
    n = max(1, len(daten) // 300)
    erg = []
    for i in range(0, len(daten), n):
        stueck = daten[i:i + n]
        zw = [x[1] for x in stueck if x[1] is not None]
        summe = {}
        for _, _, d in stueck:
            for gid, w in d.items():
                summe.setdefault(gid, []).append(w)
        erg.append([stueck[0][0], round(sum(zw) / len(zw)) if zw else None,
                    {g: round(sum(v) / len(v), 1) for g, v in summe.items()}])
    return {"punkte": erg}


def waechter_weiter(pfad, daten):
    req = urllib.request.Request(SENSOR.rsplit("/", 1)[0] + pfad, data=daten, method="POST",
                                 headers={"Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=6) as r:
            return 200, r.read()
    except urllib.error.HTTPError as e:
        if e.code in (403, 404):
            return e.code, json.dumps({"ok": False, "text": "Messdienst auf dem Host ist zu alt – bitte aktualisieren"}).encode()
        return e.code, e.read()
    except Exception:
        return 502, json.dumps({"ok": False, "text": "Messdienst nicht erreichbar"}).encode()


class H(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def senden(self, code, body, typ):
        self.send_response(code)
        self.send_header("Content-Type", typ)
        self.send_header("Cache-Control", "no-store")
        if self.path.startswith("/api/pi/"):  # Knopf auf dem Repetier-Display (andere Adresse) darf lesen
            self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_POST(self):
        if self.path.startswith("/api/app/"):
            n = int(self.headers.get("Content-Length") or 0)
            try:
                d = json.loads(self.rfile.read(min(n, 20000)) or b"{}")
                if self.path.endswith("/neustart") and "application/json" not in (self.headers.get("Content-Type") or ""):
                    raise ValueError("Nur aus Pulswerk heraus")   # fremde Webseiten können so nichts neu starten
                erg = app_post(self.path.split("?")[0], d)
            except Exception as e:
                return self.senden(400, json.dumps({"ok": False, "fehler": str(e)}).encode(), "application/json")
            if erg is None:
                return self.senden(404, b'{"ok":false}', "application/json")
            return self.senden(200, json.dumps(erg).encode(), "application/json")
        if self.path.startswith("/api/pi/"):
            n = int(self.headers.get("Content-Length") or 0)
            return self.senden(*pi_weiter("POST", self.path, self.rfile.read(n) if n else b"{}"))
        if self.path.startswith("/api/netz/"):
            n = int(self.headers.get("Content-Length") or 0)
            return self.senden(*netz_weiter("POST", self.path, self.rfile.read(min(n, 10000))))
        pfad = self.path.split("?")[0]
        if pfad in ("/api/strom/einstellungen", "/api/strom/waechter", "/api/strom/probe"):
            n = int(self.headers.get("Content-Length") or 0)
            roh = self.rfile.read(min(n, 50000))
            if pfad == "/api/strom/waechter":
                return self.senden(*waechter_weiter("/strom", roh), "application/json")
            if pfad == "/api/strom/probe":
                return self.senden(*waechter_weiter("/strom/probe", roh), "application/json")
            try:
                strom_speichern(json.loads(roh or b"{}"))
                return self.senden(200, json.dumps({"ok": True, **strom_daten()}).encode(), "application/json")
            except (ValueError, TypeError, KeyError, OSError) as e:
                return self.senden(400, json.dumps({"ok": False, "text": str(e)}).encode(), "application/json")
        if pfad == "/api/stress":
            n = int(self.headers.get("Content-Length") or 0)
            return self.senden(*stress_weiter("POST", self.rfile.read(min(n, 1000))), "application/json")
        if self.path.split("?")[0] == "/api/turbo":
            n = int(self.headers.get("Content-Length") or 0)
            try:
                an = bool(json.loads(self.rfile.read(min(n, 100)) or b"{}").get("an"))
            except ValueError:
                return self.senden(400, b'{"ok":false}', "application/json")
            code, body = turbo(an)
            return self.senden(code, body, "application/json")
        self.senden(404, b"nicht gefunden", "text/plain")

    def do_DELETE(self):
        if self.path.startswith("/api/pi/"):
            return self.senden(*pi_weiter("DELETE", self.path))
        self.senden(404, b"nicht gefunden", "text/plain")

    def do_GET(self):
        pfad = self.path.split("?")[0]
        if pfad.startswith("/api/pi/terminal/") and "websocket" in (self.headers.get("Upgrade") or "").lower():
            return pi_terminal_tunnel(self, pfad[len("/api/pi/terminal/"):])
        if pfad.startswith("/api/app/"):
            import urllib.parse
            try:
                q = urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query)
                q["_ich"] = [self.client_address[0]]
                erg = app_get(pfad, q)
            except Exception as e:
                return self.senden(500, json.dumps({"ok": False, "fehler": str(e)}).encode(), "application/json")
            if erg is None:
                return self.senden(404, b'{"ok":false}', "application/json")
            return self.senden(200, json.dumps(erg).encode(), "application/json")
        if pfad.startswith("/api/netz/"):
            return self.senden(*netz_weiter("GET", self.path))
        if pfad.startswith("/api/pi/"):
            return self.senden(*pi_weiter("GET", self.path))
        if pfad == "/api/verlauf":
            b = (self.path.split("bereich=")[1].split("&")[0] if "bereich=" in self.path else "1h")
            self.senden(200, json.dumps(verlauf(b)).encode(), "application/json")
        elif pfad == "/api/strom":
            self.senden(200, json.dumps(strom_daten()).encode(), "application/json")
        elif pfad == "/api/strom/verlauf":
            b = (self.path.split("bereich=")[1].split("&")[0] if "bereich=" in self.path else "24h")
            self.senden(200, json.dumps(strom_verlauf(b)).encode(), "application/json")
        elif pfad == "/api/stress":
            self.senden(*stress_weiter("GET"), "application/json")
        elif pfad == "/api/plan":
            self.senden(200, json.dumps(plan()).encode(), "application/json")
        elif pfad == "/api/werte":
            self.senden(200, json.dumps(werte()).encode(), "application/json")
        elif pfad in ("/netzwerk", "/netzwerk/", "/netzwerk.html", "/apple-touch-icon.png") or pfad.lstrip("/") in NW_DATEIEN:
            name = "netzwerk.html" if pfad.startswith("/netzwerk") and not pfad.endswith(".png") else \
                "netzwerk-icon.png" if pfad.endswith(".png") else pfad.lstrip("/")
            inhalt = nw_datei(name)
            if inhalt is None:
                self.senden(503, "Netzwerk-App wird noch geladen – gleich nochmal versuchen.".encode(), "text/plain; charset=utf-8")
            else:
                self.senden(200, inhalt, NW_DATEIEN[name])  # Schriften ändern sich selten, Seite kurz gecacht
        elif pfad == "/netzwerk.webmanifest":
            self.senden(200, NW_MANIFEST, "application/manifest+json")
        elif pfad in ("/", "/index.html"):
            self.senden(200, lesen(HTML).encode(), "text/html; charset=utf-8")
        else:
            self.senden(404, b"nicht gefunden", "text/plain")


def turbo(an):
    req = urllib.request.Request(SENSOR.rsplit("/", 1)[0] + "/turbo", data=json.dumps({"an": an}).encode(),
                                 method="POST", headers={"Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=5) as r:
            return 200, r.read()
    except urllib.error.HTTPError as e:
        return e.code, json.dumps({"ok": False, "text": "Messdienst lehnt ab – bitte Messdienst aktualisieren"}).encode()
    except Exception as e:
        return 502, json.dumps({"ok": False, "text": "Messdienst nicht erreichbar"}).encode()


def stress_weiter(methode, daten=None):
    """Reicht den Stresstest an den Messdienst auf dem Proxmox-Host weiter."""
    req = urllib.request.Request(SENSOR.rsplit("/", 1)[0] + "/stress", data=daten if methode == "POST" else None,
                                 method=methode, headers={"Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=8) as r:
            return r.status, r.read()
    except urllib.error.HTTPError as e:
        if e.code == 404:
            return 200, json.dumps({"fehlt": True}).encode()
        return e.code, e.read() or json.dumps({"ok": False, "text": "Messdienst lehnt ab"}).encode()
    except Exception:
        return 502, json.dumps({"ok": False, "text": "Messdienst nicht erreichbar"}).encode()


def pi_weiter(methode, pfad, daten=None):
    """Reicht /api/pi/* an Piwerk (Raspberry Pis: Status, Updates) weiter."""
    req = urllib.request.Request(PIWERK + "/api/" + pfad[len("/api/pi/"):], data=daten, method=methode,
                                 headers={"Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=10) as r:
            return r.status, r.read(), "application/json"
    except urllib.error.HTTPError as e:
        return e.code, e.read() or b'{"fehler":"Piwerk lehnt ab"}', "application/json"
    except Exception:
        return 502, json.dumps({"fehler": "Piwerk ist gerade nicht erreichbar"}).encode(), "application/json"


def pi_terminal_tunnel(handler, pid):
    """Reicht das Browser-Terminal (WebSocket) roh an Piwerk durch: /api/pi/terminal/<id> → /api/terminal/<id>."""
    ziel = urllib.parse.urlparse(PIWERK)
    try:
        pi = socket.create_connection((ziel.hostname, ziel.port or 80), timeout=10)
    except OSError:
        return handler.senden(502, b'{"fehler":"Piwerk ist gerade nicht erreichbar"}', "application/json")
    pi.settimeout(None)
    kopf = f"GET /api/terminal/{urllib.parse.quote(pid, safe='')} HTTP/1.1\r\n"
    for k, v in handler.headers.items():
        if k.lower() != "host":
            kopf += f"{k}: {v}\r\n"
    kopf += f"Host: {ziel.hostname}:{ziel.port or 80}\r\n\r\n"
    pi.sendall(kopf.encode("latin-1"))
    handler.close_connection = True
    browser = handler.connection
    browser.settimeout(None)
    handler.wfile.flush()

    def pumpe(von, nach):
        try:
            while True:
                d = von.recv(65536)
                if not d:
                    break
                nach.sendall(d)
        except OSError:
            pass
        finally:
            for x in (von, nach):
                try:
                    x.shutdown(socket.SHUT_RDWR)
                except OSError:
                    pass

    t = threading.Thread(target=pumpe, args=(pi, browser), daemon=True)
    t.start()
    pumpe(browser, pi)
    t.join(5)
    pi.close()


def netz_weiter(methode, pfad, daten=None):
    """Reicht /api/netz/* an die Netzwerk-App (ntopng + AdGuard) weiter."""
    req = urllib.request.Request(NETZ + "/api/" + pfad[len("/api/netz/"):], data=daten, method=methode,
                                 headers={"Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=15) as r:
            return r.status, r.read(), r.headers.get("Content-Type") or "application/json"
    except urllib.error.HTTPError as e:
        return e.code, e.read(), "application/json"
    except Exception:
        return 502, b'{"ok":false,"fehler":"Netzwerk-App nicht erreichbar"}', "application/json"


# ---------- Netzwerk-App (iPhone): AdGuard, FritzBox-Leitung, Live-Protokoll, Speedtest ----------
AG = os.environ.get("AG_URL", "http://192.168.1.34").rstrip("/")
APP = {"wan": {"zeit": 0, "daten": None}, "stand": {"zeit": 0, "daten": None}}
SPEED = {"laeuft": False, "phase": "", "wert": 0.0, "fehler": "", "ergebnis": None}
SPEED_DATEI = os.path.join(DATEN, "speedtest.json")
CF = "https://speed.cloudflare.com"
UA = {"User-Agent": "Mozilla/5.0 (Pulswerk Netzwerk-App)", "Referer": "https://speed.cloudflare.com/"}


def cf(pfad, timeout=10):
    return urllib.request.urlopen(urllib.request.Request(CF + pfad, headers=UA), timeout=timeout)


def env_wert(name):
    if os.environ.get(name):
        return os.environ[name]
    for z in lesen(FB_ENV).splitlines():
        k, _, v = z.partition("=")
        if k.strip() == name:
            return v.strip()
    return ""


def ag(pfad, daten=None, timeout=8, methode=None):
    import base64
    u, p = env_wert("AG_USER"), env_wert("AG_PASS")
    req = urllib.request.Request(AG + pfad, data=None if daten is None else json.dumps(daten).encode(),
                                 method=methode or ("GET" if daten is None else "POST"))
    req.add_header("Content-Type", "application/json")
    if u:
        req.add_header("Authorization", "Basic " + base64.b64encode(f"{u}:{p}".encode()).decode())
    with urllib.request.urlopen(req, timeout=timeout) as r:
        roh = r.read()
    try:
        return json.loads(roh) if roh.strip() else {}
    except ValueError:
        return {}


def ag_uebersicht():
    try:
        st = ag("/control/status")
        stats = ag("/control/stats")
    except Exception as e:
        return {"ok": False, "fehler": "AdGuard: " + str(e)}
    anfragen = int(stats.get("num_dns_queries") or 0)
    blockiert = sum(int(stats.get(k) or 0) for k in ("num_blocked_filtering", "num_replaced_safebrowsing",
                                                      "num_replaced_parental", "num_replaced_safesearch"))
    paar = lambda liste: [{"name": k, "anzahl": v} for x in (liste or [])[:8] for k, v in x.items()]
    rest = st.get("protection_disabled_duration") or 0
    return {"ok": True, "schutz": bool(st.get("protection_enabled")), "pause_sek": int(rest / 1000) if rest else 0,
            "anfragen": anfragen, "blockiert": blockiert, "prozent": round(blockiert / anfragen * 100, 1) if anfragen else 0,
            "antwort_ms": round(float(stats.get("avg_processing_time") or 0) * 1000, 1),
            "top_blockiert": paar(stats.get("top_blocked_domains")), "top_domains": paar(stats.get("top_queried_domains")),
            "top_clients": paar(stats.get("top_clients")), "version": st.get("version", "")}


def feld(x, name):
    m = re.search(f"<New{name}>(.*?)</New{name}>", x, re.S)
    return m.group(1) if m else ""


def wan():
    if APP["wan"]["daten"] and time.time() - APP["wan"]["zeit"] < 4:
        return APP["wan"]["daten"]
    z = fb_zugang()
    d = {"ok": False}
    if not z[0]:
        d["fehler"] = "Keine FritzBox-Zugangsdaten"
        return d
    svc = "urn:dslforum-org:service:WANCommonInterfaceConfig:1"
    try:
        x = soap("/upnp/control/wancommonifconfig1", svc, "GetCommonLinkProperties", z)
        d.update(ok=True, art=feld(x, "WANAccessType"), leitung=feld(x, "PhysicalLinkStatus"),
                 max_down=int(feld(x, "Layer1DownstreamMaxBitRate") or 0), max_up=int(feld(x, "Layer1UpstreamMaxBitRate") or 0))
    except Exception as e:
        d["fehler"] = "FritzBox: " + str(e)
    try:
        body = ('<?xml version="1.0"?><s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/" '
                's:encodingStyle="http://schemas.xmlsoap.org/soap/encoding/"><s:Body>'
                '<u:GetAddonInfos xmlns:u="urn:schemas-upnp-org:service:WANCommonInterfaceConfig:1"/></s:Body></s:Envelope>')
        req = urllib.request.Request(FBT + "/igdupnp/control/WANCommonIFC1", data=body.encode(), headers={
            "Content-Type": 'text/xml; charset="utf-8"',
            "SOAPAction": "urn:schemas-upnp-org:service:WANCommonInterfaceConfig:1#GetAddonInfos"})
        x = urllib.request.urlopen(req, timeout=5).read().decode("utf-8", "replace")
        d.update(down=int(feld(x, "ByteReceiveRate") or 0) * 8, up=int(feld(x, "ByteSendRate") or 0) * 8)
    except Exception:
        pass
    for pfad, s in (("/upnp/control/wanipconnection1", "urn:dslforum-org:service:WANIPConnection:1"),
                    ("/upnp/control/wanpppconn1", "urn:dslforum-org:service:WANPPPConnection:1")):
        try:
            x = soap(pfad, s, "GetStatusInfo", z)
            d.update(verbunden=feld(x, "ConnectionStatus") == "Connected", online_sek=int(feld(x, "Uptime") or 0))
            d["ip"] = feld(soap(pfad, s, "GetExternalIPAddress", z), "ExternalIPAddress")
            if d.get("verbunden"):
                break
        except Exception:
            continue
    APP["wan"].update(zeit=time.time(), daten=d)
    return d


def netz_stand():
    if APP["stand"]["daten"] and time.time() - APP["stand"]["zeit"] < 5:
        return APP["stand"]["daten"]
    try:
        with urllib.request.urlopen(NETZ + "/api/stand", timeout=8) as r:
            d = json.loads(r.read())
    except Exception:
        d = {}
    APP["stand"].update(zeit=time.time(), daten=d)
    return d


# ----- Live-Verkehr pro Gerät: ntopng auf dem Netzweg zählt mit, hier wird aus zwei Zählerständen ein Tempo -----
NTOP = os.environ.get("NTOP_URL", "http://192.168.1.28:3000").rstrip("/")
VERKEHR = {"proben": [], "fehler": "", "sperre": threading.Lock()}
NETZWEG = ("192.168.1.28", "192.168.1.111")  # leitet nur weiter, sein eigener Zähler führt in die Irre


def verkehr_probe():
    with urllib.request.urlopen(NTOP + "/lua/rest/v2/get/host/active.lua?ifid=0&mode=local&perPage=1000&currentPage=1", timeout=6) as r:
        d = json.loads(r.read())
    return {x["ip"]: (int(x["bytes"]["recvd"]), int(x["bytes"]["sent"])) for x in (d.get("rsp") or {}).get("data") or []
            if str(x.get("ip", "")).startswith("192.168.1.") and x["ip"] not in NETZWEG}


def verkehr_tempo(proben):
    """Tempo über etwa vier Sekunden: ntopng schreibt seine Zähler ruckweise, kürzere Abstände springen."""
    if len(proben) < 2:
        return {}
    t1, neu = proben[-1]
    t0, alt = next((x for x in reversed(proben[:-1]) if t1 - x[0] >= 3.5), proben[0])
    if t1 - t0 < 1:
        return {}
    erg = {}
    for ip, (rx, tx) in neu.items():
        if ip in alt and rx >= alt[ip][0] and tx >= alt[ip][1]:
            ab, auf = (int((n - a) * 8 / (t1 - t0)) for n, a in ((rx, alt[ip][0]), (tx, alt[ip][1])))
            if ab or auf:
                erg[ip] = [ab, auf]
    return erg


def app_verkehr():
    v = VERKEHR
    with v["sperre"]:
        if not v["proben"] or time.time() - v["proben"][-1][0] > 1.5:
            try:
                neu = verkehr_probe()
                v["proben"] = [x for x in v["proben"] if time.time() - x[0] < 12] + [(time.time(), neu)]
                v["fehler"] = ""
            except Exception as e:
                v["proben"], v["fehler"] = [], "Zähler auf dem Netzweg antwortet nicht: " + str(e)
        geraete, fehler = verkehr_tempo(v["proben"]), v["fehler"]
    w = wan()
    return {"ok": not fehler, "fehler": fehler, "zeit": time.time(), "geraete": geraete,
            "wan": {"down": w.get("down") or 0, "up": w.get("up") or 0}}


def app_uebersicht():
    erg = {}
    faeden = [threading.Thread(target=lambda k=k, f=f: erg.__setitem__(k, f()))
              for k, f in (("adguard", ag_uebersicht), ("wan", wan), ("netz", netz_stand), ("plan", plan))]
    for t in faeden:
        t.start()
    for t in faeden:
        t.join(12)
    n, p = erg.get("netz") or {}, erg.get("plan") or {}
    fr = p.get("fritz") or {}
    geraete = [{"name": g["name"], "rolle": g.get("rolle", ""), "ip": g["ip"], "online": g.get("online"),
                "aus": bool(g.get("aus")), "art": g.get("art", "")} for g in p.get("geraete", [])]
    geraete += [{"name": x["name"], "rolle": x.get("rolle", ""), "ip": x.get("ip", ""), "online": True, "aus": False, "art": "lxc"}
                for x in p.get("gaeste", []) if x.get("ip")]
    return {"zeit": int(time.time()), "adguard": erg.get("adguard") or {"ok": False}, "wan": erg.get("wan") or {"ok": False},
            "netz": {"online": n.get("online", 0), "heute": n.get("heute", 0), "monat": n.get("monat_gesamt", 0),
                     "live": n.get("live", {}), "warnungen": (n.get("warnungen") or [])[:5]},
            "fritz": {"aktiv": sum(1 for g in fr.get("geraete", []) if g.get("aktiv")), "wlan": fr.get("wlan", [])},
            "dienste": geraete, "reihenfolge": reihenfolge(), "speedtest": speed_letzte()}


def app_geraete():
    try:
        namen_nachtragen()
    except Exception as e:
        print("Namen nachtragen:", e, flush=True)
    p = plan()
    fr = p.get("fritz") or {}
    n = netz_stand()
    heute = {r["ip"]: r["rx"] + r["tx"] for r in n.get("tag", [])}
    def name(g):
        n = g.get("name") or ""
        if (not n or n == g.get("ip") or re.fullmatch(r"[0-9a-f]{8}-[0-9a-f-]{27}", n)) and g.get("fritzname"):
            return g["fritzname"]
        return n or g.get("ip", "")
    dhcp = ag_dhcp()
    liste = [dict(g, name=name(g), heute=heute.get(g.get("ip"), 0), ip_art=ip_art(g.get("mac", "").upper(), g.get("aktiv"), dhcp))
             for g in fr.get("geraete", [])]
    liste.sort(key=lambda g: (not g.get("aktiv"), g.get("name", "").lower()))
    return {"ok": fr.get("ok", False), "fehler": fr.get("fehler", ""), "geraete": liste, "wlan": fr.get("wlan", [])}


def app_live(seit=""):
    try:
        d = ag("/control/querylog?limit=150")
        fehler = ""
    except Exception as e:
        d, fehler = {}, "AdGuard: " + str(e)
    namen = {g["ip"]: g["name"] for g in netz_stand().get("geraete", []) if g.get("name")}
    eintraege = []
    for e in d.get("data", []):
        ts = e.get("time", "")
        if seit and ts <= seit:
            break
        grund = e.get("reason", "")
        ip = e.get("client", "")
        info = e.get("client_info") or {}
        eintraege.append({"ts": ts, "domain": (e.get("question") or {}).get("name", ""), "typ": (e.get("question") or {}).get("type", ""),
                          "ip": ip, "geraet": namen.get(ip) or info.get("name") or ip,
                          "blockiert": grund.startswith("Filtered") and grund != "NotFilteredAllowList",
                          "grund": grund, "regel": ((e.get("rules") or [{}])[0] or {}).get("text", ""),
                          "ms": round(float(e.get("elapsedMs") or 0), 1), "cache": bool(e.get("cached"))})
    w = wan()
    live = {"down": w.get("down"), "up": w.get("up")} if w.get("ok") and w.get("down") is not None else netz_stand().get("live", {})
    return {"zeit": time.time(), "eintraege": eintraege, "live": live, "fehler": fehler}


def app_schutz(d):
    an = bool(d.get("an"))
    minuten = int(d.get("minuten") or 0)
    daten = {"enabled": an}
    if not an and minuten > 0:
        daten["duration"] = minuten * 60000
    ag("/control/protection", daten)
    return {"ok": True, **ag_uebersicht()}


REGEL_RE = re.compile(r"(@@)?\|\|([^\^$|/]+)\^(\$[a-z,]+)?")


def app_regel(d):
    domain = re.sub(r"[^a-z0-9.\-_]", "", str(d.get("domain", "")).lower()).strip(".")
    aktion = d.get("aktion")
    if not domain or aktion not in ("blockieren", "freigeben", "entfernen"):
        raise ValueError("Domain oder Aktion fehlt")
    regeln = []
    for r in ag("/control/filtering/status").get("user_rules") or []:
        m = REGEL_RE.fullmatch(r.strip())
        if m and m.group(2).lower() == domain:
            continue
        regeln.append(r)
    while regeln and regeln[-1] == "":
        regeln.pop()
    if aktion == "blockieren":
        regeln.append(f"||{domain}^$important")
    elif aktion == "freigeben":
        regeln.append(f"@@||{domain}^$important")
    ag("/control/filtering/set_rules", {"rules": regeln})
    return {"ok": True, "domain": domain, "aktion": aktion}


def app_regeln():
    liste = []
    for r in ag("/control/filtering/status").get("user_rules") or []:
        m = REGEL_RE.fullmatch(r.strip())
        if m:
            liste.append({"domain": m.group(2), "art": "frei" if m.group(1) else "block"})
    return {"ok": True, "regeln": liste}


# ----- Skripte: NoScript-Ersatz pro Gerät über AdGuard-Client-Regeln -----
# Regeln stehen in den eigenen AdGuard-Regeln und gelten nur für eine IP:
#   ||domain^$client=IP        gesperrt      @@||domain^$client=IP   freigegeben
#   /.*/$client=IP             strenger Modus (alles gesperrt außer Freigaben)
#   @@/.*/$client=IP,important Sperren ausgesetzt (Rückgängig-Knopf, läuft von selbst ab)
SK_DATEI = os.path.join(DATEN, "skripte.json")
SK_LOCK = threading.Lock()
SK_IP_RE = re.compile(r"192\.168\.\d{1,3}\.\d{1,3}|100\.\d{1,3}\.\d{1,3}\.\d{1,3}")
SK_REGEL_RE = re.compile(r"(@@)?\|\|([a-z0-9.\-_]+)\^\$client=([0-9.]+)")
SK_STRENG = "/.*/$client={ip}"
SK_PAUSE = "@@/.*/$client={ip},important"
# Damit das Gerät im strengen Modus weiter funktioniert (Apple-Dienste, Heimnetz, Tailscale)
SK_BASIS = ("apple.com", "icloud.com", "icloud-content.com", "mzstatic.com", "apple-dns.net", "aaplimg.com",
            "cdn-apple.com", "apple.news", "push.apple.com", "home", "arpa", "ts.net", "tailscale.com", "tailscale.io")


def sk_lesen():
    try:
        with open(SK_DATEI) as f:
            return json.load(f)
    except (OSError, ValueError):
        return {"pausen": {}}


def sk_schreiben(d):
    with open(SK_DATEI + ".tmp", "w") as f:
        json.dump(d, f)
    os.replace(SK_DATEI + ".tmp", SK_DATEI)


def sk_ip(x):
    x = str(x or "").strip()
    if not SK_IP_RE.fullmatch(x):
        raise ValueError("Ungültige Geräte-IP")
    return x


def sk_domain(x):
    d = re.sub(r"[^a-z0-9.\-_]", "", str(x or "").lower()).strip(".")
    if not d or "." not in d and d not in SK_BASIS:
        raise ValueError("Ungültige Domain")
    return d


def sk_regeln_aendern(fn):
    """Liest die eigenen AdGuard-Regeln, lässt fn die Liste ändern und speichert sie."""
    with SK_LOCK:
        regeln = list(ag("/control/filtering/status").get("user_rules") or [])
        while regeln and regeln[-1] == "":
            regeln.pop()
        neu = fn(regeln)
        if neu != regeln:
            ag("/control/filtering/set_rules", {"rules": neu})
        return neu


def sk_auswerten(regeln, ip):
    eigene, streng, pause = {}, False, False
    for r in regeln:
        r = r.strip()
        m = SK_REGEL_RE.fullmatch(r)
        if m and m.group(3) == ip:
            eigene[m.group(2)] = "frei" if m.group(1) else "block"
        elif r == SK_STRENG.format(ip=ip):
            streng = True
        elif r == SK_PAUSE.format(ip=ip):
            pause = True
    return eigene, streng, pause


def sk_status_fuer(domain, eigene):
    """Eigene Regel für domain oder eine übergeordnete Domain (||a.b^ gilt auch für x.a.b)."""
    teile = domain.split(".")
    for i in range(len(teile)):
        s = ".".join(teile[i:])
        if s in eigene:
            return eigene[s], s
    return None, ""


def sk_geraete():
    namen = {}
    try:
        for g in (plan().get("fritz") or {}).get("geraete", []):
            if g.get("ip"):
                namen[g["ip"]] = g.get("fritzname") or g.get("name") or g["ip"]
    except Exception:
        pass
    for g in netz_stand().get("geraete", []):
        if g.get("ip") and g.get("name") and g["ip"] not in namen:
            namen[g["ip"]] = g["name"]
    aktiv = []
    try:
        for x in ag("/control/stats").get("top_clients") or []:
            aktiv += list(x.keys())
    except Exception:
        pass
    ips = [i for i in dict.fromkeys(aktiv + list(namen)) if SK_IP_RE.fullmatch(i)]
    return [{"ip": i, "name": namen.get(i) or i} for i in ips][:80]


def app_skripte(query):
    ich = (query.get("_ich") or [""])[0]
    ip = (query.get("ip") or [""])[0] or (ich if SK_IP_RE.fullmatch(ich or "") else "")
    geraete = sk_geraete()
    if not ip:
        return {"ok": True, "ich": ich, "ip": "", "geraete": geraete, "domains": [], "regeln": []}
    ip = sk_ip(ip)
    regeln = ag("/control/filtering/status").get("user_rules") or []
    eigene, streng, pause = sk_auswerten(regeln, ip)
    try:
        log = ag("/control/querylog?limit=600&search=" + urllib.parse.quote(ip), timeout=10).get("data") or []
    except Exception as e:
        return {"ok": False, "fehler": "AdGuard: " + str(e)}
    domains = {}
    for e in log:
        if e.get("client") != ip:
            continue
        dom = ((e.get("question") or {}).get("name") or "").lower().rstrip(".")
        if not dom:
            continue
        grund = e.get("reason", "")
        d = domains.setdefault(dom, {"domain": dom, "anzahl": 0, "letzte": e.get("time", ""), "blockiert": 0, "regel": ""})
        d["anzahl"] += 1
        if grund.startswith("Filtered") and grund != "NotFilteredAllowList":
            d["blockiert"] += 1
            if not d["regel"]:
                d["regel"] = ((e.get("rules") or [{}])[0] or {}).get("text", "")
    liste = []
    gesperrt = 0
    for d in domains.values():
        art, ueber = sk_status_fuer(d["domain"], eigene)
        if pause:
            status = "pause"
        elif art == "frei":
            status = "frei"
        elif art == "block":
            status = "block"
        elif streng:
            status = "block"
        elif d["blockiert"]:
            status = "liste"
        else:
            status = "offen"
        if status in ("block", "liste"):
            gesperrt += d["anzahl"]
        liste.append({**d, "status": status, "ueber": ueber, "basis": ueber in SK_BASIS})
    liste.sort(key=lambda x: x["letzte"], reverse=True)
    p = sk_lesen().get("pausen", {}).get(ip)
    return {"ok": True, "ich": ich, "ip": ip, "geraete": geraete, "streng": streng, "pause": pause,
            "pause_bis": p if pause else 0, "gesperrt": gesperrt, "anfragen": sum(d["anzahl"] for d in liste),
            "domains": liste[:250],
            "regeln": sorted([{"domain": k, "art": v, "basis": k in SK_BASIS} for k, v in eigene.items()],
                             key=lambda x: (x["basis"], x["art"], x["domain"]))}


def app_skripte_aktion(d):
    ip = sk_ip(d.get("ip"))
    a = d.get("aktion")
    if a in ("sperren", "freigeben", "entfernen"):
        dom = sk_domain(d.get("domain"))

        def fn(regeln):
            neu = [r for r in regeln if not ((m := SK_REGEL_RE.fullmatch(r.strip())) and m.group(2) == dom and m.group(3) == ip)]
            if a == "sperren":
                neu.append(f"||{dom}^$client={ip}")
            elif a == "freigeben":
                neu.append(f"@@||{dom}^$client={ip}")
            return neu
        sk_regeln_aendern(fn)
    elif a == "streng":
        an = bool(d.get("an"))
        zeile = SK_STRENG.format(ip=ip)
        basis = {f"@@||{b}^$client={ip}" for b in SK_BASIS}

        def fn(regeln):
            neu = [r for r in regeln if r.strip() != zeile and (an or r.strip() not in basis)]
            if an:
                vorhanden = {r.strip() for r in neu}
                neu += [b for b in sorted(basis) if b not in vorhanden] + [zeile]
            return neu
        sk_regeln_aendern(fn)
    elif a in ("pause", "pause_ende"):
        minuten = max(1, min(120, int(d.get("minuten") or 10)))
        zeile = SK_PAUSE.format(ip=ip)
        sk_regeln_aendern(lambda r: [x for x in r if x.strip() != zeile] + ([zeile] if a == "pause" else []))
        with SK_LOCK:
            st = sk_lesen()
            st.setdefault("pausen", {})
            if a == "pause":
                st["pausen"][ip] = int(time.time() + minuten * 60)
            else:
                st["pausen"].pop(ip, None)
            sk_schreiben(st)
    else:
        raise ValueError("Unbekannte Aktion")
    return {"ok": True}


def sk_pausen_schleife():
    """Hebt abgelaufene „Sperren aussetzen“-Regeln wieder auf, auch nach einem Neustart."""
    while True:
        try:
            st = sk_lesen()
            alt = [ip for ip, bis in (st.get("pausen") or {}).items() if bis <= time.time()]
            if alt:
                weg = {SK_PAUSE.format(ip=ip) for ip in alt}
                sk_regeln_aendern(lambda r: [x for x in r if x.strip() not in weg])
                with SK_LOCK:
                    st = sk_lesen()
                    for ip in alt:
                        st.get("pausen", {}).pop(ip, None)
                    sk_schreiben(st)
        except Exception as e:
            print("Skripte: Pause aufheben fehlgeschlagen:", e, flush=True)
        time.sleep(30)


# ----- AdGuard-Einstellungen -----
AG_DIENSTE = {"zeit": 0, "liste": []}


def ag_dienste_alle():
    if AG_DIENSTE["liste"] and time.time() - AG_DIENSTE["zeit"] < 3600:
        return AG_DIENSTE["liste"]
    d = ag("/control/blocked_services/all", timeout=15)
    liste = [{"id": x["id"], "name": x.get("name", x["id"]), "gruppe": x.get("group_id", ""), "icon": x.get("icon_svg", "")}
             for x in d.get("blocked_services", [])]
    AG_DIENSTE.update(zeit=time.time(), liste=liste)
    return liste


def app_ag_einstellungen():
    f = ag("/control/filtering/status")
    dns = ag("/control/dns_info")
    try:
        gesperrt = ag("/control/blocked_services/get")
    except Exception:
        gesperrt = {"ids": []}
    try:
        dienste = ag_dienste_alle()
    except Exception:
        dienste = []
    st = ag("/control/status")
    return {
        "ok": True, "version": st.get("version", ""), "schutz": bool(st.get("protection_enabled")),
        "filterung": {"an": bool(f.get("enabled")), "intervall": f.get("interval", 24)},
        "filter": [{"id": x.get("id"), "name": x.get("name", ""), "url": x.get("url", ""), "an": bool(x.get("enabled")),
                    "regeln": x.get("rules_count", 0), "stand": x.get("last_updated", "")} for x in f.get("filters") or []],
        "sicher_surfen": bool(ag("/control/safebrowsing/status").get("enabled")),
        "jugendschutz": bool(ag("/control/parental/status").get("enabled")),
        "sichere_suche": ag("/control/safesearch/status"),
        "dienste": {"alle": dienste, "gesperrt": gesperrt.get("ids") or []},
        "umschreibungen": ag("/control/rewrite/list") or [],
        "dns": {k: dns.get(k) for k in ("upstream_dns", "bootstrap_dns", "fallback_dns", "upstream_mode", "dnssec_enabled",
                                         "cache_enabled", "cache_optimistic", "cache_size", "blocking_mode", "ratelimit")},
    }


def app_ag_aktion(d):
    a = d.get("aktion")
    if a == "filter_schalten":
        x = next((x for x in ag("/control/filtering/status").get("filters") or [] if x.get("url") == d.get("url")), None)
        if not x:
            raise ValueError("Filterliste nicht gefunden")
        ag("/control/filtering/set_url", {"url": x["url"], "whitelist": False,
                                          "data": {"name": x.get("name", ""), "url": x["url"], "enabled": bool(d.get("an"))}})
    elif a == "filter_neu":
        name, url = str(d.get("name", "")).strip(), str(d.get("url", "")).strip()
        if not url.startswith("http"):
            raise ValueError("Bitte eine Adresse mit https:// angeben")
        ag("/control/filtering/add_url", {"name": name or url.rsplit("/", 1)[-1], "url": url, "whitelist": False}, timeout=60)
    elif a == "filter_loeschen":
        ag("/control/filtering/remove_url", {"url": d.get("url"), "whitelist": False})
    elif a == "filter_aktualisieren":
        ag("/control/filtering/refresh", {"whitelist": False}, timeout=120)
    elif a == "filterung":
        f = ag("/control/filtering/status")
        ag("/control/filtering/config", {"enabled": bool(d.get("an")), "interval": int(d.get("intervall") or f.get("interval") or 24)})
    elif a in ("sicher_surfen", "jugendschutz"):
        art = "safebrowsing" if a == "sicher_surfen" else "parental"
        ag(f"/control/{art}/{'enable' if d.get('an') else 'disable'}", {})
    elif a == "sichere_suche":
        st = ag("/control/safesearch/status")
        st.update({k: bool(v) for k, v in (d.get("werte") or {}).items() if k in st})
        ag("/control/safesearch/settings", st, methode="PUT")
    elif a == "dienste":
        alt = ag("/control/blocked_services/get")
        ids = sorted({str(i) for i in d.get("ids") or []})
        ag("/control/blocked_services/update", {"ids": ids, "schedule": alt.get("schedule") or {"time_zone": "Local"}}, methode="PUT")
    elif a == "umschreibung_neu":
        dom, ziel = str(d.get("domain", "")).strip().lower(), str(d.get("ziel", "")).strip()
        if not dom or not ziel:
            raise ValueError("Name und Ziel angeben")
        ag("/control/rewrite/add", {"domain": dom, "answer": ziel, "enabled": True})
    elif a == "umschreibung_loeschen":
        ag("/control/rewrite/delete", {"domain": d.get("domain"), "answer": d.get("ziel")})
    elif a == "umschreibung_schalten":
        alt = {"domain": d.get("domain"), "answer": d.get("ziel"), "enabled": not d.get("an")}
        ag("/control/rewrite/update", {"target": alt, "update": dict(alt, enabled=bool(d.get("an")))}, methode="PUT")
    elif a == "upstream":
        liste = [z.strip() for z in d.get("liste") or [] if z.strip()]
        if not liste:
            raise ValueError("Mindestens einen Server angeben")
        info = ag("/control/dns_info")
        test = ag("/control/test_upstream_dns", {"upstream_dns": liste, "bootstrap_dns": info.get("bootstrap_dns") or [],
                                                 "fallback_dns": info.get("fallback_dns") or [], "private_upstream": []}, timeout=40)
        schlecht = {k: v for k, v in (test or {}).items() if v != "OK"}
        if schlecht:
            return {"ok": False, "fehler": "Server antworten nicht: " + ", ".join(schlecht), "test": test}
        ag("/control/dns_config", {"upstream_dns": liste})
    elif a == "dns_schalter":
        feld_name = d.get("feld")
        if feld_name not in ("dnssec_enabled", "cache_enabled", "cache_optimistic"):
            raise ValueError("Unbekannte Einstellung")
        ag("/control/dns_config", {feld_name: bool(d.get("an"))})
    elif a == "upstream_modus":
        if d.get("modus") not in ("load_balance", "parallel", "fastest_addr"):
            raise ValueError("Unbekannter Modus")
        ag("/control/dns_config", {"upstream_mode": d["modus"]})
    elif a == "cache_leeren":
        ag("/control/cache_clear", {})
    else:
        raise ValueError("Unbekannte Aktion")
    return app_ag_einstellungen()


# ----- Speedtest (vom NUC aus, misst die Leitung) -----
def speed_verlauf():
    try:
        with open(SPEED_DATEI) as f:
            return json.load(f)
    except (OSError, ValueError):
        return []


def speed_letzte():
    v = speed_verlauf()
    return v[-1] if v else None


def _cf_ping():
    import http.client
    import ssl
    c = http.client.HTTPSConnection("speed.cloudflare.com", timeout=5, context=ssl.create_default_context())
    werte = []
    letzter = ""
    for i in range(11):
        t = time.time()
        try:
            c.request("GET", "/__down?bytes=0", headers=UA)
            c.getresponse().read()
            if i:   # erste Anfrage enthält den Verbindungsaufbau
                werte.append((time.time() - t) * 1000)
        except Exception as e:
            letzter = str(e)
            c.close()
    c.close()
    if not werte:
        raise RuntimeError("speed.cloudflare.com nicht erreichbar: " + letzter)
    jitter = sum(abs(x - y) for x, y in zip(werte, werte[1:])) / max(1, len(werte) - 1)
    return sorted(werte)[len(werte) // 2], jitter


def _messen(art, dauer=10.0, faeden=8):
    import http.client
    import ssl
    zaehler = [0]
    sperre = threading.Lock()
    start = time.time()
    warm = start + 1.5
    ende = start + dauer

    def zaehlen(n):
        with sperre:
            if time.time() >= warm:
                zaehler[0] += n

    def runter():
        while time.time() < ende:
            try:
                with cf("/__down?bytes=25000000") as r:
                    while time.time() < ende:
                        b = r.read(1048576)
                        if not b:
                            break
                        zaehlen(len(b))
            except Exception:
                time.sleep(0.3)

    def hoch():
        stueck = os.urandom(65536)
        while time.time() < ende:
            try:
                c = http.client.HTTPSConnection("speed.cloudflare.com", timeout=10, context=ssl.create_default_context())
                c.putrequest("POST", "/__up")
                c.putheader("Content-Type", "application/octet-stream")
                c.putheader("User-Agent", UA["User-Agent"])
                c.putheader("Referer", UA["Referer"])
                c.putheader("Content-Length", str(50000000))
                c.endheaders()
                gesendet = 0
                while time.time() < ende and gesendet < 50000000:
                    c.send(stueck)
                    gesendet += len(stueck)
                    zaehlen(len(stueck))
                c.close()
            except Exception:
                time.sleep(0.3)

    ts = [threading.Thread(target=runter if art == "down" else hoch, daemon=True) for _ in range(faeden)]
    for t in ts:
        t.start()
    while time.time() < ende:
        time.sleep(0.5)
        jetzt = time.time()
        if jetzt > warm:
            SPEED["wert"] = zaehler[0] * 8 / (jetzt - warm)
    for t in ts:
        t.join(3)
    return zaehler[0] * 8 / max(0.1, time.time() - warm)


def speed_lauf():
    try:
        SPEED.update(phase="ping", wert=0.0, fehler="")
        ping, jitter = _cf_ping()
        SPEED.update(phase="down", wert=0.0)
        down = _messen("down")
        SPEED.update(phase="up", wert=0.0)
        up = _messen("up", dauer=8.0, faeden=4)
        erg = {"zeit": int(time.time()), "down": round(down), "up": round(up), "ping": round(ping, 1),
               "jitter": round(jitter, 1), "quelle": "Leitung"}
        v = speed_verlauf()[-99:] + [erg]
        with open(SPEED_DATEI + ".tmp", "w") as f:
            json.dump(v, f)
        os.replace(SPEED_DATEI + ".tmp", SPEED_DATEI)
        SPEED.update(ergebnis=erg, phase="fertig")
    except Exception as e:
        SPEED.update(fehler=str(e), phase="fehler")
    finally:
        SPEED["laeuft"] = False


def speed_starten():
    with SPERRE:
        if SPEED["laeuft"]:
            return False
        SPEED["laeuft"] = True
    threading.Thread(target=speed_lauf, daemon=True).start()
    return True


def speed_zustand():
    return {"laeuft": SPEED["laeuft"], "phase": SPEED["phase"], "wert": round(SPEED["wert"]), "fehler": SPEED["fehler"],
            "ergebnis": SPEED["ergebnis"], "verlauf": speed_verlauf()[-30:][::-1]}


def speed_iphone_speichern(d):
    erg = {"zeit": int(time.time()), "down": round(float(d.get("down") or 0)), "up": round(float(d.get("up") or 0)),
           "ping": round(float(d.get("ping") or 0), 1), "jitter": round(float(d.get("jitter") or 0), 1), "quelle": "iPhone"}
    v = speed_verlauf()[-99:] + [erg]
    with open(SPEED_DATEI + ".tmp", "w") as f:
        json.dump(v, f)
    os.replace(SPEED_DATEI + ".tmp", SPEED_DATEI)
    return {"ok": True}


# ----- Geräte bearbeiten: Name in der Netzwerk-Liste, feste IP in AdGuard (AdGuard verteilt die Adressen) -----
NAMEN_OFFEN = os.path.join(DATEN, "namen_offen.json")
AG_DHCP = {"zeit": 0, "daten": None}
MAC_MUSTER = r"(?:[0-9A-F]{2}:){5}[0-9A-F]{2}"


def ag_dhcp(neu=False):
    """Feste und vergebene Adressen aus AdGuard; None, wenn AdGuard nicht antwortet oder keine Adressen verteilt."""
    if neu or time.time() - AG_DHCP["zeit"] > 15:
        try:
            d = ag("/control/dhcp/status")
            daten = {"fest": d.get("static_leases") or [], "offen": d.get("leases") or []} if d.get("enabled") else None
        except Exception as e:
            print("AdGuard-Adressen:", e, flush=True)
            daten = None
        AG_DHCP.update(zeit=time.time(), daten=daten)
    return AG_DHCP["daten"]


def ip_art(mac, aktiv, dhcp):
    """fest = in AdGuard eingetragen, offen = wechselt, geraet = am Gerät selbst eingestellt, "" = unbekannt"""
    if dhcp is None or not mac:
        return ""
    if any(x["mac"].upper() == mac for x in dhcp["fest"]):
        return "fest"
    if any(x["mac"].upper() == mac for x in dhcp["offen"]):
        return "offen"
    return "geraet" if aktiv else "offen"


def netz_name(ip, name):
    urllib.request.urlopen(urllib.request.Request(NETZ + "/api/name", data=json.dumps({"ip": ip, "name": name}).encode(),
                                                  headers={"Content-Type": "application/json"}), timeout=8).read()
    APP["stand"]["zeit"] = 0


def namen_offen():
    try:
        return json.loads(lesen(NAMEN_OFFEN) or "{}")
    except ValueError:
        return {}


def namen_offen_schreiben(d):
    with open(NAMEN_OFFEN + ".tmp", "w") as f:
        json.dump(d, f)
    os.replace(NAMEN_OFFEN + ".tmp", NAMEN_OFFEN)


def namen_nachtragen():
    """Hat ein Gerät eine neue Adresse bekommen, zieht sein Name um, sobald es dort auftaucht."""
    offen = namen_offen()
    da = {g.get("ip") for g in netz_stand().get("geraete", [])} if offen else set()
    fertig = [ip for ip in offen if ip in da]
    for ip in fertig:
        netz_name(ip, offen.pop(ip))
    if fertig:
        namen_offen_schreiben(offen)


def geraet_lesen(mac):
    mac = str(mac).upper()
    if not re.fullmatch(MAC_MUSTER, mac):
        raise ValueError("Dieses Gerät hat keine bekannte MAC-Adresse")
    g = next((g for g in app_geraete()["geraete"] if g.get("mac", "").upper() == mac), None)
    if not g:
        raise ValueError("Gerät nicht gefunden")
    dhcp = ag_dhcp(neu=True)
    art = ip_art(mac, g.get("aktiv"), dhcp)
    eintrag = next((x for x in (dhcp or {}).get("fest", []) if x["mac"].upper() == mac), None)
    p = plan()
    fest_im_plan = {x.get("ip") for x in (p.get("geraete") or []) + (p.get("gaeste") or [])}
    return {"ok": True, "mac": mac, "name": g["name"], "ip": eintrag["ip"] if eintrag else g.get("ip", ""), "ip_jetzt": g.get("ip", ""),
            "ip_art": art, "fest": art in ("fest", "geraet"), "ip_aenderbar": art in ("fest", "offen"), "aktiv": bool(g.get("aktiv")),
            "art": g.get("art", ""), "port": g.get("port", ""), "tempo": g.get("tempo", 0),
            "wichtig": g.get("ip") in fest_im_plan}


def geraet_speichern(d):
    alt = geraet_lesen(d.get("mac", ""))
    mac, hinweis = alt["mac"], ""
    name = re.sub(r"[\x00-\x1f<>]", "", str(d.get("name", alt["name"]))).strip()[:40] or alt["name"]
    fest, ip = bool(d.get("fest", alt["fest"])), str(d.get("ip") or alt["ip"]).strip()
    if alt["ip_aenderbar"]:
        dhcp = ag_dhcp()
        eintrag = next((x for x in dhcp["fest"] if x["mac"].upper() == mac), None)
        if fest and not (eintrag and eintrag["ip"] == ip):
            if not re.fullmatch(r"192\.168\.1\.(\d{1,3})", ip) or not 2 <= int(ip.rsplit(".", 1)[1]) <= 254:
                raise ValueError("Die IP-Adresse muss zwischen 192.168.1.2 und 192.168.1.254 liegen")
            belegt = {x["ip"] for x in dhcp["fest"] + dhcp["offen"] if x["mac"].upper() != mac}
            belegt |= {g.get("ip") for g in (fritz().get("geraete") or []) if g.get("aktiv") and g.get("mac", "").upper() != mac}
            p = plan()
            belegt |= {x.get("ip") for x in (p.get("geraete") or []) + (p.get("gaeste") or []) if x.get("ip") != alt["ip_jetzt"]}
            belegt |= {"192.168.1.34", "192.168.1.111"}  # AdGuard und Netzweg: Zweitadressen, stehen in keiner Liste
            if ip in belegt:
                raise ValueError(f"{ip} ist schon an ein anderes Gerät vergeben")
            hn = re.sub(r"[^a-z0-9]+", "-", name.lower().translate(str.maketrans({"ä": "ae", "ö": "oe", "ü": "ue", "ß": "ss"}))).strip("-")[:50] or "geraet"
            if any(x.get("hostname") == hn and x["mac"].upper() != mac for x in dhcp["fest"] + dhcp["offen"]):
                hn += "-" + ip.rsplit(".", 1)[1]
            ag("/control/dhcp/" + ("update" if eintrag else "add") + "_static_lease", {"mac": mac.lower(), "ip": ip, "hostname": (eintrag or {}).get("hostname") or hn})
        elif not fest and eintrag:
            ag("/control/dhcp/remove_static_lease", eintrag)
        jetzt = next((x for x in (ag_dhcp(neu=True) or {}).get("fest", []) if x["mac"].upper() == mac), None)
        if bool(jetzt) != fest or (fest and jetzt["ip"] != ip):
            raise ValueError("AdGuard hat die Änderung nicht übernommen")
        if fest and ip != alt["ip_jetzt"]:
            hinweis = "Gespeichert. Die neue Adresse gilt, sobald sich das Gerät neu verbindet."
    if alt["ip_jetzt"] and name != alt["name"]:
        netz_name(alt["ip_jetzt"], name)
    if hinweis:
        namen_offen_schreiben({**namen_offen(), ip: name})
    FRITZ["zeit"] = 0
    return {"ok": True, "hinweis": hinweis or "Gespeichert"}


# ================= Wache: Ausfälle melden, NAS, Sicherungen, Neustart, Zeitreise, Stromkosten =================
WERKE_URL = os.environ.get("WERKE_URL", "http://192.168.1.43:8090").rstrip("/")
MELDEWERK = os.environ.get("MELDEWERK", "http://192.168.1.43:8077").rstrip("/")
WACHE_DATEI = os.path.join(DATEN, "wache.json")
WACHE = {"an": False, "nacht": True, "stumm": [], "ausfaelle": {}, "protokoll": [], "offen": [], "sicher_rot": [], "gelaufen": []}
WACHE_STAND = {"zeit": 0, "dienste": [], "fehlversuche": {}, "beginn": time.time()}
WACHE_SPERRE = threading.RLock()
WACHE_RUNDEN = 3          # so viele Prüfungen (je Minute eine) müssen fehlschlagen, bevor es als Ausfall gilt
NAS_ROH = {"zeit": 0, "daten": {}}
SICHER = {"zeit": 0, "daten": None}
PROJEKT_NAME = {}


def wache_laden():
    try:
        with open(WACHE_DATEI) as f:
            alt = json.load(f)
        WACHE.update({k: alt[k] for k in WACHE if k in alt})
    except (OSError, ValueError):
        pass


def wache_sichern():
    with WACHE_SPERRE:
        try:
            with open(WACHE_DATEI + ".tmp", "w") as f:
                json.dump(WACHE, f, ensure_ascii=False)
            os.replace(WACHE_DATEI + ".tmp", WACHE_DATEI)
        except OSError:
            pass


def http_lebt(url, timeout=6):
    """Antwortet dahinter wirklich etwas? 502/503/504 heißt: nur der Verteiler davor lebt noch."""
    ctx = ssl._create_unverified_context() if url.startswith("https") else None
    try:
        with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "Pulswerk-Wache"}), timeout=timeout, context=ctx) as r:
            r.read(1)
        return True, ""
    except urllib.error.HTTPError as e:
        return (False, f"Fehler {e.code}") if e.code in (500, 502, 503, 504) else (True, "")
    except http.client.HTTPException:
        return True, ""                  # antwortet, spricht nur kein HTTP
    except Exception as e:
        grund = getattr(e, "reason", e)
        if isinstance(grund, (TimeoutError, socket.timeout)):
            return False, "antwortet nicht"
        if isinstance(grund, ConnectionRefusedError):
            return False, "nicht erreichbar"
        return False, "keine Verbindung"


NEUSTART_REGEL = {}


def docker_api(methode, pfad, timeout=30):
    c = UnixVerbindung()
    c.timeout = timeout
    c.request(methode, pfad, headers={"Content-Length": "0"} if methode == "POST" else {})
    a = c.getresponse()
    return a.status, a.read()


def dauerlaeufer(name):
    """Nur Container, die immer laufen sollen – Hilfs-Container, die einmal arbeiten und enden, zählen nicht."""
    if name not in NEUSTART_REGEL:
        try:
            code, roh = docker_api("GET", f"/containers/{urllib.parse.quote(name)}/json", 6)
            regel = json.loads(roh)["HostConfig"]["RestartPolicy"]["Name"] if code == 200 else ""
        except Exception:
            return False
        NEUSTART_REGEL[name] = regel in ("always", "unless-stopped")
    return NEUSTART_REGEL[name]


def container_name(c):
    n = re.sub(r"-\d+$", "", c["name"])
    p = c.get("projekt") or ""
    if p and n.startswith(p + "-"):
        n = n[len(p) + 1:]
    if p == "weiterleitungen":
        n = {"modelbrowser": "ModelBrowser"}.get(n, n[:1].upper() + n[1:]) + " (Weiterleitung)"
    elif p == "werke":
        n = "Werke " + {"werke": "Startseite"}.get(n, n.capitalize())
    elif n in ("server", "redis", "lesen", "lauf", "sicherung") and p:
        n = p + (" " + n if n in ("server", "redis") else "")
    n = {"immich_server": "Immich", "immich_machine_learning": "Immich Bilderkennung", "immich_postgres": "Immich Datenbank",
         "immich_redis": "Immich Zwischenspeicher", "hauswerk redis": "Netzwerk Zwischenspeicher", "icloudpd": "iCloud-Abgleich",
         "gphotos": "Google-Fotos-Abgleich", "ds1819-sicherung": "DS1819-Sicherung", "duesenwerk": "Düsenwerk", "fraeswerk": "Fräswerk"}.get(n, n)
    return n if n[:1] == "i" and n[1:2].isupper() else n[:1].upper() + n[1:]


def dienste_pruefen():
    """Alle Geräte, Gäste und Werke einmal ansprechen. Liefert [{id,name,art,ok,grund,neu}]"""
    p = plan_laden()
    aufgaben = []
    for g in p.get("geraete", []):
        if g.get("ports") and not g.get("aus"):
            aufgaben.append(({"id": "g:" + g["id"], "name": g["name"].split(" · ")[0], "art": "geraet", "ip": g["ip"]},
                             lambda g=g: (lambda ok: (ok, "" if ok else "nicht erreichbar"))(erreichbar(g["ip"], g["ports"])[0])))
    try:
        with urllib.request.urlopen(SENSOR, timeout=3) as r:
            laufend = {str(x["id"]): x for x in json.loads(r.read()).get("gaeste") or []}
    except Exception:
        laufend = None                   # Messdienst weg: dann über die Gäste keine Aussage
    for vmid, g in (p.get("gaeste") or {}).items():
        if g.get("aus") or "gestoppt" in (g.get("rolle") or ""):
            continue
        d = {"id": "ct:" + vmid, "name": (g.get("rolle") or vmid).split(" · ")[0], "art": "gast", "vmid": int(vmid), "ip": g.get("ip")}
        if laufend is not None and vmid in laufend:
            d["name"] = "Werke (alles)" if g.get("werke") else laufend[vmid]["name"]
        ziel = g.get("url") or (f"http://{g['ip']}:{g['web']}" if g.get("ip") and g.get("web") else "")
        if ziel:
            aufgaben.append((d, lambda u=ziel: http_lebt(u)))
        elif laufend is not None:
            aufgaben.append((d, lambda v=vmid: (v in laufend, "" if v in laufend else "läuft nicht")))
    for c in docker_alle():
        if not dauerlaeufer(c["name"]):
            continue
        d = {"id": "c:" + c["name"], "name": container_name(c), "art": "werk", "container": c["name"], "port": (c["ports"] or [None])[0]}
        st = c.get("status") or ""
        if c["zustand"] == "running":
            if c["name"] not in WACHE["gelaufen"]:
                WACHE["gelaufen"].append(c["name"])
                WACHE_STAND["sichern"] = True
        elif c["name"] not in WACHE["gelaufen"]:
            continue                     # war schon vorher absichtlich aus
        if c["zustand"] != "running":
            aufgaben.append((d, lambda: (False, "gestoppt")))
        elif "unhealthy" in st:
            aufgaben.append((d, lambda: (False, "meldet sich krank")))
        elif c.get("offen"):
            aufgaben.append((d, lambda q=c["offen"][0]: http_lebt(f"http://127.0.0.1:{q}/")))
        else:
            aufgaben.append((d, lambda: (True, "")))
    aufgaben.append(({"id": "netz", "name": "Internet", "art": "netz"},
                     lambda: (lambda ok: (ok, "" if ok else "keine Verbindung"))(erreichbar("1.1.1.1", [443])[0] or erreichbar("9.9.9.9", [443])[0])))

    def lauf(a):
        try:
            a[0]["ok"], a[0]["grund"] = a[1]()
        except Exception as e:
            a[0]["ok"], a[0]["grund"] = False, str(e)[:80]
        return a[0]
    from concurrent.futures import ThreadPoolExecutor
    with ThreadPoolExecutor(12) as ex:
        return list(ex.map(lauf, aufgaben))


def dauer_text(sek):
    m = max(1, round(sek / 60))
    return f"{m} Min." if m < 120 else f"{m // 60} Std." if m < 2880 else f"{m // 1440} Tage"


def melden(text):
    """WhatsApp über das Meldewerk. Den Schlüssel gibt das Meldewerk im Heimnetz selbst heraus."""
    with urllib.request.urlopen(MELDEWERK + "/api/status", timeout=8) as r:
        schluessel = json.loads(r.read())["einstellungen"]["schluessel"]
    req = urllib.request.Request(MELDEWERK + "/api/senden", method="POST",
                                 data=json.dumps({"text": text, "titel": "Pulswerk", "quelle": "pulswerk"}).encode(),
                                 headers={"Content-Type": "application/json", "X-Schluessel": schluessel})
    with urllib.request.urlopen(req, timeout=30) as r:
        a = json.loads(r.read())
    if not a.get("ok"):
        raise OSError(a.get("fehler") or "Meldewerk hat nicht gesendet")


def wache_auswerten(dienste, jetzt=None):
    """Zählt Fehlversuche, erkennt neue Ausfälle und Erholungen. Liefert die Zeilen für eine Meldung."""
    jetzt = jetzt or time.time()
    zeilen, fv = [], WACHE_STAND["fehlversuche"]
    with WACHE_SPERRE:
        aus = WACHE["ausfaelle"]
        da = {d["id"] for d in dienste}
        for d in dienste:
            i = d["id"]
            if d["ok"]:
                fv.pop(i, None)
                if i in aus:
                    a = aus.pop(i)
                    WACHE["protokoll"].append({"name": a["name"], "grund": a["grund"], "von": a["seit"], "bis": round(jetzt)})
                    if a.get("gemeldet"):
                        zeilen.append(f"✅ {a['name']} läuft wieder (war {dauer_text(jetzt - a['seit'])} weg)")
                continue
            fv.setdefault(i, [0, round(jetzt)])[0] += 1
            if fv[i][0] >= WACHE_RUNDEN and i not in aus:
                stumm = i in WACHE["stumm"]
                aus[i] = {"name": d["name"], "grund": d["grund"], "seit": fv[i][1], "gemeldet": not stumm}
                if not stumm:
                    zeilen.append(f"🔴 {d['name']}: {d['grund']}")
        for i in [i for i in aus if i not in da]:      # Container wurde gelöscht oder umbenannt
            aus.pop(i)
        for i in [i for i in fv if i not in da]:
            fv.pop(i)
        WACHE["protokoll"] = WACHE["protokoll"][-60:]
    return zeilen


def nachtruhe(t=None):
    h = time.localtime(t).tm_hour
    return WACHE["nacht"] and (h >= 22 or h < 6)


def wache_schleife():
    wache_laden()
    time.sleep(20)
    while True:
        t0 = time.time()
        try:
            dienste = dienste_pruefen()
            zeilen = wache_auswerten(dienste)
            WACHE_STAND.update(zeit=round(time.time()), dienste=dienste)
            zeilen += sicherung_pruefen()
            with WACHE_SPERRE:
                if WACHE["an"]:
                    WACHE["offen"] += [{"t": round(time.time()), "text": z} for z in zeilen]
                else:
                    WACHE["offen"] = []
                offen = list(WACHE["offen"])
            if offen and not nachtruhe():
                kopf = "" if time.time() - offen[0]["t"] < 900 else "Seit der letzten Meldung passiert:\n"
                melden(kopf + "\n".join(o["text"] + (time.strftime(" · %H:%M Uhr", time.localtime(o["t"])) if kopf else "") for o in offen[-25:]))
                with WACHE_SPERRE:
                    WACHE["offen"] = WACHE["offen"][len(offen):]
            if zeilen or offen or WACHE_STAND.pop("sichern", False):
                wache_sichern()
        except Exception as e:           # z. B. Internet oder Meldewerk weg: Meldung bleibt liegen und geht später raus
            WACHE_STAND["fehler"] = str(e)[:160]
            wache_sichern()
        else:
            WACHE_STAND["fehler"] = ""
        time.sleep(max(5, 60 - (time.time() - t0)))


# ----- NAS-Gesundheit (kommt über Home Assistant per MQTT, Thema pulswerk/nas) -----
def nas_eingang(roh):
    d = json.loads(roh)
    if isinstance(d, dict):
        NAS_ROH.update(zeit=float(d.get("zeit") or time.time()), daten=d)


def _zahl(x):
    try:
        return float(x)
    except (TypeError, ValueError):
        return None


NAS_BAU = [("dscloud", "DsCLoud", 2, 5), ("synology", "DS1819+", 8, 0)]
NAS_WORT = {"normal": "gesund", "degrade": "läuft ohne Reserve", "crashed": "abgestürzt", "repairing": "wird repariert",
            "expanding": "wird erweitert", "unavailable": "fehlt", "unknown": "fehlt", "": "fehlt"}


def nas_daten():
    d, erg = NAS_ROH["daten"], []
    if not d:
        return {"zeit": 0, "nas": []}
    for vor, name, eigene, extra in NAS_BAU:
        schaechte = [(f"{vor}_drive_{i}", str(i)) for i in range(1, eigene + 1)] + \
                    [(f"{vor}_drive_{i}_dx517_1", f"E{i}") for i in range(1, extra + 1)]
        platten = []
        for k, nr in schaechte:
            st = str(d.get(k + "_status", "unavailable"))
            warn = [w for w in ("_max_fehlerhafte_sektoren_uberschritten", "_unterhalb_der_mindestrestlebensdauer") if d.get(k + w) == "on"]
            platten.append({"nr": nr, "status": NAS_WORT.get(st, st), "temp": _zahl(d.get(k + "_temperatur")),
                            "stufe": "rot" if st != "normal" else "gelb" if warn else "gut",
                            "warnung": "Platte bald tauschen" if warn else ""})
        speicher = []
        for i in (1, 2, 3):
            v = f"{vor}_volume_{i}"
            if v + "_status" not in d:
                continue
            proz = _zahl(d.get(v + "_verwendetes_volumen", d.get(v + "_volume_nutzung")))
            tb = _zahl(d.get(v + "_belegter_speicherplatz"))
            st = str(d[v + "_status"])
            speicher.append({"nr": i, "status": NAS_WORT.get(st, st), "prozent": proz, "belegt_tb": tb,
                             "gesamt_tb": round(tb / proz * 100, 1) if tb and proz else None,
                             "stufe": "gut" if st == "normal" and (proz or 0) < 85 else "gelb" if st in ("normal", "degrade", "repairing", "expanding") else "rot"})
        temp = _zahl(d.get(vor + "_temperatur"))
        erg.append({"id": vor, "name": name, "temp": temp, "temp_stufe": "gut" if (temp or 0) < 65 else "gelb" if temp < 72 else "rot",
                    "platten": platten, "speicher": speicher, "da": bool(speicher) and speicher[0]["status"] != "fehlt"})
    return {"zeit": round(NAS_ROH["zeit"]), "nas": erg, "alt": time.time() - NAS_ROH["zeit"] > 1800}


# ----- Sicherungen -----
def werke_api(methode, pfad, timeout=25):
    req = urllib.request.Request(WERKE_URL + pfad, method=methode, data=b"{}" if methode == "POST" else None,
                                 headers={"Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return json.loads(r.read())
    except urllib.error.HTTPError as e:
        try:
            text = json.loads(e.read()).get("fehler")
        except Exception:
            text = ""
        raise OSError(text or f"Werke antwortet {e.code}")


def iso_zeit(x):
    import datetime
    try:
        return round(datetime.datetime.fromisoformat(str(x)).timestamp())
    except ValueError:
        return None


SICHER_TAGE = 9          # gesichert wird wöchentlich, zwei Tage Luft


def sicherungen():
    if time.time() - SICHER["zeit"] > 300:
        SICHER["zeit"] = time.time()
        try:
            SICHER["daten"], SICHER["fehler"] = werke_api("GET", "/api/sicherungen"), ""
        except Exception as e:
            SICHER["fehler"] = str(e)[:160]
    d, jetzt, liste = SICHER["daten"], time.time(), []
    for g in (d or {}).get("gaeste", []):
        s, l = g.get("sicherung") or {}, g.get("lauf") or {}
        t = s.get("zeit")
        schief = bool(l) and l.get("status") not in ("OK", "läuft") and not str(l.get("status")).startswith("WARNINGS") and l.get("start", 0) > (t or 0)
        liste.append({"id": f"pve:{g['id']}", "name": g["name"], "zeit": t, "groesse": s.get("groesse"), "aus": g.get("zustand") != "running",
                      "stufe": "rot" if schief else "gelb" if not t or jetzt - t > SICHER_TAGE * 86400 else "gut",
                      "text": "letzter Lauf fehlgeschlagen" if schief else "noch nie gesichert" if not t else ""})
    n = NAS_ROH["daten"]
    if n.get("ha_backup"):
        t, v, mb = iso_zeit(n["ha_backup"]), iso_zeit(n.get("ha_versuch")), _zahl(n.get("ha_mb"))
        schief = bool(t and v and v > t + 3600)
        liste.append({"id": "ha", "name": "Home Assistant", "zeit": t, "groesse": round(mb * 1048576) if mb else None, "aus": False,
                      "stufe": "rot" if schief else "gelb" if not t or jetzt - t > SICHER_TAGE * 86400 else "gut",
                      "text": "letzter Lauf fehlgeschlagen" if schief else ""})
    return {"liste": liste, "plan": (d or {}).get("plan", []), "fehler": SICHER.get("fehler", ""), "hinweise": (d or {}).get("fehler", [])}


def sicherung_pruefen():
    """Fehlgeschlagene Sicherung einmal melden."""
    zeilen = []
    s = sicherungen()
    with WACHE_SPERRE:
        war = set(WACHE["sicher_rot"])
        rot = {x["id"]: x for x in s["liste"] if x["stufe"] == "rot"}
        if s["liste"]:
            zeilen = [f"💾 Sicherung von {x['name']} ist fehlgeschlagen" for i, x in rot.items() if i not in war]
            WACHE["sicher_rot"] = list(rot)
    return zeilen


# ----- Gesamtzustand (Wache-Seite, Wandanzeige, Pixoo) -----
def status(kurz=False):
    dienste, jetzt = WACHE_STAND["dienste"], time.time()
    with WACHE_SPERRE:
        aus = {i: dict(a) for i, a in WACHE["ausfaelle"].items()}
        stumm = list(WACHE["stumm"])
        einst = {"an": WACHE["an"], "nacht": WACHE["nacht"]}
        protokoll = WACHE["protokoll"][-12:][::-1]
        wartend = len(WACHE["offen"])
    nas, sich = nas_daten(), sicherungen()
    probleme = [{"id": i, "name": a["name"], "text": a["grund"], "seit": a["seit"], "stumm": i in stumm} for i, a in aus.items()]
    hinweise = []
    for n in nas["nas"]:
        for p in n["platten"]:
            if p["stufe"] != "gut":
                hinweise.append(f"{n['name']}: Platte {p['nr']} {p['warnung'] or p['status']}")
        for s in n["speicher"]:
            if s["stufe"] != "gut":
                hinweise.append(f"{n['name']}: Speicher {s['nr']} " + (s["status"] if s["status"] != "gesund" else f"zu {s['prozent']:.0f} % voll"))
        if n["temp_stufe"] != "gut":
            hinweise.append(f"{n['name']}: {n['temp']:.0f} °C warm")
    for s in sich["liste"]:
        if s["stufe"] != "gut" and not s["aus"]:
            hinweise.append(f"Sicherung {s['name']}: " + (s["text"] or f"{int((jetzt - s['zeit']) / 86400)} Tage alt"))
    laut = [p for p in probleme if not p["stumm"]]
    v = VERKEHR_JETZT()
    erg = {"ok": True, "zeit": WACHE_STAND["zeit"], "ampel": "grau" if not WACHE_STAND["zeit"] else "rot" if laut else "gelb" if hinweise else "gruen",
           "probleme": probleme, "hinweise": hinweise, "laufen": sum(1 for d in dienste if d["ok"]), "gesamt": len(dienste),
           "down": v[0], "up": v[1]}
    if kurz:
        return erg
    return {**erg, "dienste": dienste, "stumm": stumm, "einst": einst, "protokoll": protokoll, "wartend": wartend,
            "meldefehler": WACHE_STAND.get("fehler", ""), "nas": nas, "sicherungen": sich,
            "gaeste": [{"id": g["id"], "name": g["name"], "ram": g.get("ram")} for g in (SICHER["daten"] or {}).get("gaeste", []) if g.get("zustand") == "running"],
            "usv_watt": usv_watt(), "strom_euro": stromkosten()["summe"]}


def usv_watt():
    with SPERRE:
        zi = STROM_LIVE.get("zinto")
    return zi.get("watt") if zi and zi.get("ok") else None


def VERKEHR_JETZT():
    try:
        w = app_verkehr().get("wan") or {}
        return [w.get("down") or 0, w.get("up") or 0]
    except Exception:
        return [0, 0]


def wache_einstellen(d):
    with WACHE_SPERRE:
        for k in ("an", "nacht"):
            if k in d:
                WACHE[k] = bool(d[k])
        if d.get("stumm"):
            i = str(d["stumm"])[:80]
            WACHE["stumm"] = [x for x in WACHE["stumm"] if x != i] if i in WACHE["stumm"] else (WACHE["stumm"] + [i])[-60:]
    wache_sichern()
    if d.get("probe"):
        melden("👍 Probe: So meldet sich die Wache, wenn etwas ausfällt.")
    return status()


# ----- Reparieren: einen Dienst neu starten -----
def neustart(d):
    if not d.get("sicher"):
        raise ValueError("Bitte erst bestätigen")
    if d.get("vmid"):
        vmid = str(int(d["vmid"]))
        if vmid not in {str(x) for x in (plan_laden().get("gaeste") or {})}:
            raise ValueError("Unbekannt")
        a = werke_api("POST", f"/api/gast/{vmid}/neustart")
        return {"ok": True, "text": f"{a.get('name', vmid)} startet neu"}
    name = str(d.get("container") or "")
    if name not in {c["name"] for c in docker_alle()}:
        raise ValueError("Unbekannt")

    def los():
        try:
            docker_api("POST", f"/containers/{urllib.parse.quote(name)}/restart?t=10", 60)
        except Exception as e:
            print("Neustart", name, e, flush=True)
    if name == "pulswerk":
        threading.Timer(1, los).start()
    else:
        code, roh = docker_api("POST", f"/containers/{urllib.parse.quote(name)}/restart?t=10", 60)
        if code not in (200, 204):
            raise OSError(f"Docker antwortet {code}")
    PLAN_CACHE["zeit"] = 0
    return {"ok": True, "text": "Neu gestartet"}


# ----- Zeitreise: stündlicher Verkehr je Gerät aus der Netzwerk-Aufzeichnung -----
REISE = {"zeit": 0, "stunden": {}, "namen": {}}
REISE_SPERRE = threading.Lock()


def zeitreise(tage=14):
    with REISE_SPERRE:
        if time.time() - REISE["zeit"] > 300:
            with urllib.request.urlopen(NETZ + "/api/export.csv", timeout=20) as r:
                zeilen = r.read().decode("utf-8", "replace").splitlines()[1:]
            ab = time.strftime("%Y-%m-%d %H", time.localtime(time.time() - tage * 86400))
            std, namen = {}, {}
            for z in zeilen:
                if z[:13] < ab:
                    continue
                t = z.split(";")
                if len(t) < 5 or t[1] in NETZWEG:
                    continue
                std.setdefault(t[0], {})[t[1]] = [int(float(t[-2])), int(float(t[-1]))]
                namen[t[1]] = ";".join(t[2:-2])
            REISE.update(zeit=time.time(), stunden=std, namen=namen)
        return {"ok": True, "stunden": [[k, REISE["stunden"][k]] for k in sorted(REISE["stunden"])], "namen": REISE["namen"]}


# ----- Stromkosten: aus den Messungen der letzten 7 Tage auf einen Monat gerechnet -----
def stromkosten():
    k = strom_konfig()
    preis = float(k.get("preis_ct") or 30)
    grenze = time.time() - 7 * 86400
    with SPERRE:
        pkt = [x for x in STROM_VERLAUF if x[0] >= grenze]
    zw = [x[1] for x in pkt if x[1] is not None]
    euro = lambda w: round(w * 730.5 / 1000 * preis / 100, 2)
    erg = {"ok": True, "preis_ct": preis, "tage": round(len(pkt) / 288, 1), "posten": [], "usv": None}
    if zw:
        w = sum(zw) / len(zw)
        erg["usv"] = {"watt": round(w, 1), "euro": euro(w)}
    for g in k["geraete"]:
        ws = [x[2][g["id"]] for x in pkt if g["id"] in x[2]]
        if ws:
            w = sum(ws) / len(ws)
            erg["posten"].append({"id": g["id"], "name": g["name"], "ort": g.get("ort"), "watt": round(w, 1), "euro": euro(w)})
        else:
            erg["posten"].append({"id": g["id"], "name": g["name"], "ort": g.get("ort"), "watt": None, "euro": None})
    erg["posten"].sort(key=lambda x: -(x["euro"] or 0))
    erg["summe"] = round((erg["usv"] or {}).get("euro", 0) + sum(x["euro"] or 0 for x in erg["posten"] if x["ort"] == "wand"), 2)
    return erg


REIHENFOLGE = os.path.join(DATEN, "reihenfolge.json")


def reihenfolge():
    try:
        with open(REIHENFOLGE) as f:
            return json.load(f)
    except (OSError, ValueError):
        return []


def reihenfolge_speichern(d):
    liste = [str(x)[:120] for x in (d.get("liste") or [])][:300]
    with open(REIHENFOLGE + ".tmp", "w") as f:
        json.dump(liste, f)
    os.replace(REIHENFOLGE + ".tmp", REIHENFOLGE)
    return {"ok": True, "reihenfolge": liste}


def app_get(pfad, query):
    if pfad == "/api/app/uebersicht":
        return app_uebersicht()
    if pfad == "/api/app/live":
        return app_live(query.get("seit", [""])[0])
    if pfad == "/api/app/verkehr":
        return app_verkehr()
    if pfad == "/api/app/geraete":
        return app_geraete()
    if pfad == "/api/app/status":
        return status("kurz" in query)
    if pfad == "/api/app/zeitreise":
        return zeitreise()
    if pfad == "/api/app/stromkosten":
        return stromkosten()
    if pfad == "/api/app/speedtest":
        return speed_zustand()
    if pfad == "/api/app/regeln":
        return app_regeln()
    if pfad == "/api/app/skripte":
        return app_skripte(query)
    if pfad == "/api/app/geraet":
        return geraet_lesen(query.get("mac", [""])[0])
    if pfad == "/api/app/adguard":
        return app_ag_einstellungen()
    if pfad == "/api/app/verlauf":
        n = netz_stand()
        return {"verlauf": n.get("verlauf", []), "tag": n.get("tag", []), "monat": n.get("monat", [])[:15]}
    return None


def app_post(pfad, d):
    if pfad == "/api/app/wache":
        return wache_einstellen(d)
    if pfad == "/api/app/neustart":
        return neustart(d)
    if pfad == "/api/app/schutz":
        return app_schutz(d)
    if pfad == "/api/app/regel":
        return app_regel(d)
    if pfad == "/api/app/skripte":
        return app_skripte_aktion(d)
    if pfad == "/api/app/adguard":
        return app_ag_aktion(d)
    if pfad == "/api/app/speedtest":
        return {"ok": True, "gestartet": speed_starten(), **speed_zustand()}
    if pfad == "/api/app/speedtest/iphone":
        return speed_iphone_speichern(d)
    if pfad == "/api/app/reihenfolge":
        return reihenfolge_speichern(d)
    if pfad == "/api/app/geraet":
        return geraet_speichern(d)
    return None


# ----- Netzwerk als Web-App für den Home-Bildschirm (/netzwerk) -----
NW_DATEIEN = {"netzwerk.html": "text/html; charset=utf-8", "netzwerk-icon.png": "image/png",
              "nw-barlow-400.woff2": "font/woff2", "nw-barlow-500.woff2": "font/woff2",
              "nw-barlow-cond-600.woff2": "font/woff2", "nw-doto-800.woff2": "font/woff2", "nw-hanken.woff2": "font/woff2"}
NW_MANIFEST = json.dumps({"name": "Netzwerk", "short_name": "Netzwerk", "start_url": "/netzwerk", "display": "standalone",
                          "background_color": "#050706", "theme_color": "#050706",
                          "icons": [{"src": "/netzwerk-icon.png", "sizes": "512x512", "type": "image/png"}]}).encode()


def nw_laden():
    """Holt netzwerk.html und das Icon zum selben Commit wie server.py (start.py lädt nur server.py/index.html)."""
    ordner = os.path.dirname(HTML)
    sha = lesen(os.path.join(ordner, "STAND")).strip()
    if not re.fullmatch(r"[0-9a-f]{40}", sha):
        return
    for name in NW_DATEIEN:
        try:
            req = urllib.request.Request(f"https://cdn.jsdelivr.net/gh/MitKIprogrammieren/Werke@{sha}/pulswerk/{name}",
                                         headers={"User-Agent": "pulswerk-nuc"})
            with urllib.request.urlopen(req, timeout=30) as r:
                inhalt = r.read()
            with open(os.path.join(ordner, name + ".tmp"), "wb") as f:
                f.write(inhalt)
            os.replace(os.path.join(ordner, name + ".tmp"), os.path.join(ordner, name))
        except Exception as e:
            print(f"{name} nicht geladen:", e, flush=True)


def nw_datei(name):
    for pfad in (os.path.join(os.path.dirname(HTML), name), os.path.join(os.path.dirname(os.path.abspath(__file__)), name)):
        try:
            with open(pfad, "rb") as f:
                return f.read()
        except OSError:
            continue
    return None


class StillerServer(ThreadingHTTPServer):
    daemon_threads = True

    def handle_error(self, request, client_address):
        pass


if __name__ == "__main__":
    verlauf_laden()
    threading.Thread(target=nw_laden, daemon=True).start()
    threading.Thread(target=verlauf_schleife, daemon=True).start()
    strom_verlauf_laden()
    threading.Thread(target=mqtt_schleife, daemon=True).start()
    threading.Thread(target=strom_schleife, daemon=True).start()
    threading.Thread(target=sk_pausen_schleife, daemon=True).start()
    threading.Thread(target=wache_schleife, daemon=True).start()
    print(f"Pulswerk auf Port {PORT}, Messdienst {SENSOR}, Verlauf: {len(LANG)} Minuten", flush=True)
    StillerServer(("0.0.0.0", PORT), H).serve_forever()
