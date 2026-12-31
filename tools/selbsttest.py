#!/usr/bin/env python3
"""Selbsttest für die Werke – vor jedem Hochladen laufen lassen:  python3 tools/selbsttest.py"""
import json
import os
import shutil
import struct
import socket
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
HIER = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HIER)
FEHLER = []


def frei():
    s = socket.socket()
    s.bind(("127.0.0.1", 0))
    p = s.getsockname()[1]
    s.close()
    return p


def anfrage(basis, methode, pfad, rumpf=None):
    daten = None if rumpf is None else json.dumps(rumpf).encode()
    r = urllib.request.Request(basis + pfad, data=daten, method=methode, headers={"Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(r, timeout=20) as a:
            roh = a.read()
            return a.status, (json.loads(roh) if roh[:1] in (b"{", b"[") else roh)
    except urllib.error.HTTPError as e:
        return e.code, e.read()[:300]


def pruefe(name, bedingung, info=""):
    print(("  ok    " if bedingung else "  FEHLER ") + name + ("" if bedingung else f"  → {info}"))
    if not bedingung:
        FEHLER.append(name)


def kraftwerk_pruefen():
    """Kraftwerk: Rechenkern liefert die Lehrbuchwerte (Träger je Lagerung, Streckenlast, Schrauben)."""
    print("Kraftwerk")
    code = r"""
const fs = require("fs");
const h = fs.readFileSync(process.argv[1], "utf8");
const k = h.split("// RECHNUNG-START")[1].split("// RECHNUNG-ENDE")[0];
const T = new Function(k + ";return {querschnitt, traeger, schraube};")();
const q = T.querschnitt({art:"vkr", a:50, t:3}), EI = 210000*q.I, F = 1962, L = 2500;
const nah = (a, b) => Math.abs(a-b) <= Math.abs(b)*0.005;
const ss = T.traeger({L, EI, lager:"ss", lasten:[{x:L/2, F}]});
const ka = T.traeger({L, EI, lager:"ka", lasten:[{x:L, F}]});
const ee = T.traeger({L, EI, lager:"ee", lasten:[{x:L/2, F}]});
const eg = T.traeger({L, EI, lager:"eg", lasten:[{x:L/2, F}]});
const st = T.traeger({L, EI, lager:"ss", q:1});
const s = T.schraube({m:"M10", klasse:"8.8", n:1, fugen:1, gewinde:true, Fz:0, Fv:1000, t:0});
const ok = nah(q.I, 208492) && nah(ss.wmax, F*L**3/(48*EI)) && nah(ss.Mmax, F*L/4) && nah(ss.RA, F/2)
  && nah(ka.wmax, F*L**3/(3*EI)) && nah(ka.MA, F*L) && nah(ee.Mmax, F*L/8) && nah(eg.RA, 11*F/16)
  && nah(st.wmax, 5*L**4/(384*EI)) && nah(st.Mmax, L*L/8) && nah(s.FtRk, 0.9*800*58) && nah(s.FvRk, 0.6*800*58)
  && s.MA > 40 && s.MA < 55;
console.log(ok);
"""
    r = subprocess.run(["node", "-e", code, os.path.join(REPO, "kraftwerk", "index.html")], capture_output=True, text=True)
    pruefe("Kraftwerk rechnet Träger und Schrauben richtig", r.stdout.strip().endswith("true"), r.stdout[-600:] + r.stderr[-800:])


def lichtwerk_pruefen():
    """Lichtwerk: index.html passt zu src/, Lampen werden gebaut, Lichtstrahlen gehen frei durch die Projektionsschrift."""
    print("Lichtwerk")
    ordner = os.path.join(REPO, "lichtwerk")
    vorher = open(os.path.join(ordner, "index.html"), encoding="utf-8").read()
    subprocess.run([sys.executable, os.path.join(ordner, "build.py")], capture_output=True)
    nachher = open(os.path.join(ordner, "index.html"), encoding="utf-8").read()
    pruefe("Lichtwerk: index.html ist aus src/ gebaut", vorher == nachher, "python3 lichtwerk/build.py ausführen und index.html mitcommitten")
    schrift = None
    for wurzel in (os.path.join(REPO, "tools", "node_modules"), os.environ.get("NODE_PATH", "")):
        k = os.path.join(wurzel, "@fontsource", "nunito", "files", "nunito-latin-800-normal.woff") if wurzel else ""
        if k and os.path.exists(k) and os.path.exists(os.path.join(wurzel, "manifold-3d")):
            schrift, nm = k, wurzel
            break
    if not schrift:
        print("  (Geometrie-Test übersprungen – für ihn: cd tools && npm i manifold-3d@3.5.5 opentype.js@1.3.4 @fontsource/nunito@5.3.0)")
        return
    r = subprocess.run(["node", os.path.join(REPO, "tools", "lichtwerk_test.mjs"), os.path.join(ordner, "src", "lampe.js"), schrift, nm],
                       capture_output=True, text=True, cwd=os.path.join(REPO, "tools"))
    pruefe("Lichtwerk baut Lampen mit freien Lichtwegen", r.stdout.strip().endswith("true"), r.stdout[-600:] + r.stderr[-1200:])


def backwerk_pruefen():
    """Backwerk: index.html passt zu src/, Lebkuchen werden in vielen Varianten sauber gebaut."""
    print("Backwerk")
    ordner = os.path.join(REPO, "backwerk")
    vorher = open(os.path.join(ordner, "index.html"), encoding="utf-8").read()
    subprocess.run([sys.executable, os.path.join(ordner, "build.py")], capture_output=True)
    nachher = open(os.path.join(ordner, "index.html"), encoding="utf-8").read()
    pruefe("Backwerk: index.html ist aus src/ gebaut", vorher == nachher, "python3 backwerk/build.py ausführen und index.html mitcommitten")
    import re as _re
    skript = _re.findall(r'<script type="module">(.*?)</script>', nachher, _re.S)
    tmp = os.path.join(tempfile.gettempdir(), "backwerk_check.mjs")
    open(tmp, "w", encoding="utf-8").write(skript[0] if skript else "")
    r = subprocess.run(["node", "--check", tmp], capture_output=True, text=True)
    pruefe("Backwerk: Seite ist gültiges JavaScript", bool(skript) and r.returncode == 0, r.stderr[-600:])
    schrift = None
    for wurzel in (os.path.join(REPO, "tools", "node_modules"), os.environ.get("NODE_PATH", "")):
        k = os.path.join(wurzel, "@fontsource", "nunito", "files", "nunito-latin-900-normal.woff") if wurzel else ""
        if k and os.path.exists(k) and os.path.exists(os.path.join(wurzel, "manifold-3d")):
            schrift, nm = k, wurzel
            break
    if not schrift:
        print("  (Geometrie-Test übersprungen – für ihn: cd tools && npm i manifold-3d@3.5.5 opentype.js@1.3.4 @fontsource/nunito@5.3.0 fflate@0.8.3)")
        return
    r = subprocess.run(["node", os.path.join(REPO, "tools", "backwerk_test.mjs"), os.path.join(ordner, "src", "keks.js"), schrift, nm],
                       capture_output=True, text=True, cwd=os.path.join(REPO, "tools"))
    pruefe("Backwerk baut Lebkuchen ohne Fehler, Vorlage tauscht Name und Jahr", r.stdout.strip().endswith("true"), r.stdout[-600:] + r.stderr[-1200:])


def kistenwerk_pruefen():
    """Kistenwerk: index.html passt zu src/, die Seite ist gültiges JavaScript, der Stack liefert server.py aus, Kisten werden sauber gebaut."""
    print("Kistenwerk")
    ordner = os.path.join(REPO, "kistenwerk")
    vorher = open(os.path.join(ordner, "index.html"), encoding="utf-8").read()
    subprocess.run([sys.executable, os.path.join(ordner, "build.py")], capture_output=True)
    nachher = open(os.path.join(ordner, "index.html"), encoding="utf-8").read()
    pruefe("Kistenwerk: index.html ist aus src/ gebaut", vorher == nachher, "python3 kistenwerk/build.py ausführen und index.html mitcommitten")
    import re as _re
    skript = _re.findall(r'<script type="module">(.*?)</script>', nachher, _re.S)
    tmp = os.path.join(tempfile.gettempdir(), "kistenwerk_check.mjs")
    open(tmp, "w", encoding="utf-8").write(skript[0] if skript else "")
    r = subprocess.run(["node", "--check", tmp], capture_output=True, text=True)
    pruefe("Kistenwerk: Seite ist gültiges JavaScript", bool(skript) and r.returncode == 0, r.stderr[-600:])
    quelle = open(os.path.join(ordner, "server.py"), encoding="utf-8").read()
    stack = open(os.path.join(REPO, "nuc", "stacks", "generatorwerk", "compose.yaml"), encoding="utf-8").read()
    eingerueckt = "".join(("      " + z if z.strip() else "") + "\n" for z in quelle.rstrip("\n").split("\n"))
    pruefe("Kistenwerk: Stack generatorwerk enthält server.py und Port 8143", eingerueckt in stack and '"8143:8143"' in stack,
           "server.py in nuc/stacks/generatorwerk/compose.yaml unter kistenwerk_server nachziehen")
    nm = None
    for wurzel in (os.path.join(REPO, "tools", "node_modules"), os.environ.get("NODE_PATH", "")):
        k = os.path.join(wurzel, "manifold-3d", "package.json") if wurzel else ""
        if k and os.path.exists(k) and json.load(open(k)).get("version", "").startswith("4."):
            nm = wurzel
            break
    if not nm:
        print("  (Geometrie-Test übersprungen – er braucht manifold-3d 4.x: NODE_PATH auf einen Ordner mit  npm i manifold-3d@4.0.0  setzen)")
        return
    r = subprocess.run(["node", os.path.join(REPO, "tools", "kistenwerk_test.mjs"), ordner, nm], capture_output=True, text=True, cwd=os.path.join(REPO, "tools"))
    pruefe("Kistenwerk baut Kisten in allen Fußformen als geschlossenes Netz", r.stdout.strip().endswith("true"), r.stdout[-600:] + r.stderr[-1200:])


def sternwerk_pruefen():
    """Sternwerk: index.html passt zu src/, die Seite ist gültiges JavaScript, der Stack liefert server.py aus, Sterne werden sauber gebaut."""
    print("Sternwerk")
    ordner = os.path.join(REPO, "sternwerk")
    vorher = open(os.path.join(ordner, "index.html"), encoding="utf-8").read()
    subprocess.run([sys.executable, os.path.join(ordner, "build.py")], capture_output=True)
    nachher = open(os.path.join(ordner, "index.html"), encoding="utf-8").read()
    pruefe("Sternwerk: index.html ist aus src/ gebaut", vorher == nachher, "python3 sternwerk/build.py ausführen und index.html mitcommitten")
    import re as _re
    skript = _re.findall(r'<script type="module">(.*?)</script>', nachher, _re.S)
    tmp = os.path.join(tempfile.gettempdir(), "sternwerk_check.mjs")
    open(tmp, "w", encoding="utf-8").write(skript[0] if skript else "")
    r = subprocess.run(["node", "--check", tmp], capture_output=True, text=True)
    pruefe("Sternwerk: Seite ist gültiges JavaScript", bool(skript) and r.returncode == 0, r.stderr[-600:])
    r = subprocess.run([sys.executable, "-m", "py_compile", os.path.join(ordner, "server.py")], capture_output=True, text=True)
    stack = open(os.path.join(REPO, "nuc", "stacks", "sternwerk", "compose.yaml"), encoding="utf-8").read()
    pruefe("Sternwerk: Stack lädt server.py, Port 8144", r.returncode == 0 and '"8144:8144"' in stack and "sternwerk/server.py" in stack, r.stderr[-400:])
    nm = None
    for wurzel in (os.path.join(REPO, "tools", "node_modules"), os.environ.get("NODE_PATH", "")):
        k = os.path.join(wurzel, "manifold-3d", "package.json") if wurzel else ""
        if k and os.path.exists(k) and json.load(open(k)).get("version", "").startswith("4."):
            nm = wurzel
            break
    if not nm:
        print("  (Geometrie-Test übersprungen – er braucht manifold-3d 4.x: NODE_PATH auf einen Ordner mit  npm i manifold-3d@4.0.0  setzen)")
        return
    r = subprocess.run(["node", os.path.join(REPO, "tools", "sternwerk_test.mjs"), ordner, nm], capture_output=True, text=True, cwd=os.path.join(REPO, "tools"))
    pruefe("Sternwerk baut alle Sterne in vielen Größen passend und geschlossen", r.stdout.strip().endswith("true"), r.stdout[-600:] + r.stderr[-1200:])


def messwerk_pruefen():
    """Messwerk: index.html passt zu src/, der Kern misst einen gezeichneten Ring auf schräg gesehenem Raster richtig, der Stack liefert aus."""
    print("Messwerk")
    ordner = os.path.join(REPO, "messwerk")
    vorher = open(os.path.join(ordner, "index.html"), encoding="utf-8").read()
    subprocess.run([sys.executable, os.path.join(ordner, "build.py")], capture_output=True)
    pruefe("Messwerk: index.html ist aus src/ gebaut", vorher == open(os.path.join(ordner, "index.html"), encoding="utf-8").read(), "python3 messwerk/build.py ausführen und index.html mitcommitten")
    r = subprocess.run([sys.executable, "-m", "py_compile", os.path.join(ordner, "server.py")], capture_output=True, text=True)
    stack = open(os.path.join(REPO, "nuc", "stacks", "messwerk", "compose.yaml"), encoding="utf-8").read()
    pruefe("Messwerk: Stack lädt server.py, Port 8148", r.returncode == 0 and '"8148:8148"' in stack and "messwerk/server.py" in stack, r.stderr[-400:])
    r = subprocess.run(["node", os.path.join(REPO, "tools", "messwerk_test.js"), ordner], capture_output=True, text=True)
    pruefe("Messwerk misst Ring auf schrägem Raster auf 0,3 mm", r.stdout.strip().endswith("true"), r.stdout[-400:] + r.stderr[-800:])


def stapelwerk_pruefen():
    """Stapelwerk: index.html passt zu src/, die Seite ist gültiges JavaScript, der Stack liefert server.py aus, Boxen werden sauber gebaut und passen ineinander."""
    print("Stapelwerk")
    ordner = os.path.join(REPO, "stapelwerk")
    vorher = open(os.path.join(ordner, "index.html"), encoding="utf-8").read()
    subprocess.run([sys.executable, os.path.join(ordner, "build.py")], capture_output=True)
    nachher = open(os.path.join(ordner, "index.html"), encoding="utf-8").read()
    pruefe("Stapelwerk: index.html ist aus src/ gebaut", vorher == nachher, "python3 stapelwerk/build.py ausführen und index.html mitcommitten")
    import re as _re
    skript = _re.findall(r'<script type="module">(.*?)</script>', nachher, _re.S)
    tmp = os.path.join(tempfile.gettempdir(), "stapelwerk_check.mjs")
    open(tmp, "w", encoding="utf-8").write(skript[0] if skript else "")
    r = subprocess.run(["node", "--check", tmp], capture_output=True, text=True)
    pruefe("Stapelwerk: Seite ist gültiges JavaScript", bool(skript) and r.returncode == 0, r.stderr[-600:])
    r = subprocess.run([sys.executable, "-m", "py_compile", os.path.join(ordner, "server.py")], capture_output=True, text=True)
    stack = open(os.path.join(REPO, "nuc", "stacks", "stapelwerk", "compose.yaml"), encoding="utf-8").read()
    pruefe("Stapelwerk: Stack lädt server.py, Port 8147", r.returncode == 0 and '"8147:8147"' in stack and "stapelwerk/server.py" in stack, r.stderr[-400:])
    nm = None
    for wurzel in (os.path.join(REPO, "tools", "node_modules"), os.environ.get("NODE_PATH", "")):
        k = os.path.join(wurzel, "manifold-3d", "package.json") if wurzel else ""
        if k and os.path.exists(k) and json.load(open(k)).get("version", "").startswith("4."):
            nm = wurzel
            break
    if not nm:
        print("  (Geometrie-Test übersprungen – er braucht manifold-3d 4.x: NODE_PATH auf einen Ordner mit  npm i manifold-3d@4.0.0  setzen)")
        return
    r = subprocess.run(["node", os.path.join(REPO, "tools", "stapelwerk_test.mjs"), ordner, nm], capture_output=True, text=True, cwd=os.path.join(REPO, "tools"))
    pruefe("Stapelwerk baut Boxen in allen Größen geschlossen, stapelbar und ohne Stützen", r.stdout.strip().endswith("true"), r.stdout[-600:] + r.stderr[-1200:])


def schnitzwerk_pruefen():
    """Schnitzwerk: index.html passt zu src/, Seite ist gültig, jede Datei aus modelle.json ist da und unverändert, Modelle sind in sich stimmig."""
    print("Schnitzwerk")
    import base64, gzip, hashlib, re as _re
    ordner = os.path.join(REPO, "schnitzwerk")
    vorher = open(os.path.join(ordner, "index.html"), encoding="utf-8").read()
    subprocess.run([sys.executable, os.path.join(ordner, "build.py")], capture_output=True)
    nachher = open(os.path.join(ordner, "index.html"), encoding="utf-8").read()
    pruefe("Schnitzwerk: index.html ist aus src/ gebaut", vorher == nachher, "python3 schnitzwerk/build.py ausführen und index.html mitcommitten")
    skript = _re.findall(r'<script type="module">(.*?)</script>', nachher, _re.S)
    tmp = os.path.join(tempfile.gettempdir(), "schnitzwerk_check.mjs")
    open(tmp, "w", encoding="utf-8").write(skript[0] if skript else "")
    r = subprocess.run(["node", "--check", tmp], capture_output=True, text=True)
    pruefe("Schnitzwerk: Seite ist gültiges JavaScript", bool(skript) and r.returncode == 0, r.stderr[-600:])
    r = subprocess.run([sys.executable, "-c", "import sys;compile(open(sys.argv[1],encoding='utf-8').read(),'server.py','exec')", os.path.join(ordner, "server.py")], capture_output=True, text=True)
    stack = open(os.path.join(REPO, "nuc", "stacks", "schnitzwerk", "compose.yaml"), encoding="utf-8").read()
    pruefe("Schnitzwerk: Stack lädt server.py, Port 8145", r.returncode == 0 and '"8145:8145"' in stack and "schnitzwerk/server.py" in stack, r.stderr[-400:])
    modelle = os.path.join(ordner, "modelle")
    buch = json.load(open(os.path.join(modelle, "modelle.json"), encoding="utf-8"))
    falsch, da = [], {"modelle.json"}
    for m in buch:
        for name, h in [(m["id"] + ".json.gz", m["h"])] + [(d["d"], d["h"]) for d in m["druck"]]:
            da.add(name)
            p = os.path.join(modelle, name)
            if not os.path.exists(p) or hashlib.sha256(open(p, "rb").read()).hexdigest()[:16] != h:
                falsch.append(name)
    pruefe("Schnitzwerk: alle Modelldateien da, Prüfsummen passen, keine übrig", bool(buch) and not falsch and set(os.listdir(modelle)) == da, str(falsch) + str(set(os.listdir(modelle)) ^ da))
    fehler = []
    for m in buch if not falsch else []:
        d = json.loads(gzip.open(os.path.join(modelle, m["id"] + ".json.gz")).read())
        orte = {(i, j) for i, t in enumerate(d["teile"]) for j in range(len(t["o"]))}
        for n in d["netze"]:
            punkte = len(base64.b64decode(n["p"])) // 6
            idx = base64.b64decode(n["i"])
            if not punkte or len(idx) % ((4 if n["b"] else 2) * 3):
                fehler.append(m["id"] + ": Netz")
        for s in d["schritte"]:
            if "{" in s["t"] + " ".join(s["x"]) or any((x[0], x[1]) not in orte for x in s["neu"] + s["auf"]) or len(s["auf"]) < len(s["neu"]):
                fehler.append(m["id"] + ": " + s["t"])
        if not m.get("bild"):
            fehler.append(m["id"] + ": Vorschaubild fehlt")
    pruefe("Schnitzwerk: Netze, Bauschritte und Vorschaubilder stimmen", not fehler, str(fehler[:6]))


def piwerk_befehle_pruefen():
    """Piwerk: System-Befehle stehen oben, Repetier-Befehle nur bei erkanntem Repetier, Skripte sind gültiges bash."""
    print("Piwerk Befehle")
    src = open(os.path.join(REPO, "werke", "piwerk.py"), encoding="utf-8").read().split("\ndef lade_konfig")[0]
    g = {}
    exec(compile(src, "piwerk.py", "exec"), g)
    B = g["BEFEHLE"]
    pruefe("Piwerk hat Update, Suchen, Neustart und Repetier-Update",
           all(k in B for k in ("sys-update", "sys-pruefen", "sys-neustart", "rep-update")))
    pruefe("Repetier-Befehle hängen an der erkannten App „repetier“",
           all(B[k][3] == "repetier" for k in B if k.startswith("rep-")) and "repetier," in g["STATUS_SKRIPT"])
    fehler = [k for k, v in B.items() if subprocess.run(["bash", "-n"], input=v[2], text=True, capture_output=True).returncode]
    pruefe("Alle Piwerk-Befehle sind gültiges bash", not fehler, ", ".join(fehler))
    html = open(os.path.join(REPO, "pulswerk", "index.html"), encoding="utf-8").read()
    pruefe("Pulswerk: Backup-Knopf und Pi-System im Befehle-Fenster", 'id="b_sich"' in html and "Pi-System" in html)
    pruefe("Repetier Touch installieren und GUI neu starten aus Piwerk", "repetier-touch/install.sh" in B["rep-touch"][2] and "rep-gui" in B)


def pulswerk_strom_pruefen():
    """Strom-Wächter (Messdienst): Ausfall nur bei Zinto auf Batterie oder Fühler weg + Router da, Herunterfahren
    nur scharf; Pulswerk-Server: Steckdosen-Belegung wird geprüft, Token nie ausgeliefert."""
    print("Pulswerk Strom")
    code = r"""
import sys, os, threading, time, importlib.util, json
tmp = sys.argv[1]
os.environ.update(STROM_DATEI=os.path.join(tmp, "strom.json"), STROM_INTERVALL="1", DATEN=tmp)
def laden(n):
    spec = importlib.util.spec_from_file_location(n, os.path.join(%r, n + ".py"))
    m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m); return m
s = laden("sensor")
aus = []
s.subprocess.Popen = lambda a: aus.append(a)
lage = {"nut": "OL", "fu": True, "ro": True}
s.nut_lesen = lambda h, p, u: ("zinto", {"ups.status": lage["nut"], "ups.load": "17"})
s.ping = lambda ip: ((lage["fu"] if ip == "fu" else lage["ro"]), 1.0)
s.strom_konfig_setzen({"fuehler_ip": "fu", "router_ip": "ro", "wartezeit_min": 1, "snmp_host": "", "nut_host": "nut"})
def tick():
    s.STROM_WECKER.set(); time.sleep(0.4)
threading.Thread(target=s.waechter_schleife, daemon=True).start(); time.sleep(0.4)
erg = []
erg.append(s.STROM["zustand"] == "ok")
lage.update(fu=False); tick(); erg.append(s.STROM["zustand"] == "ok")            # Zinto am Netz zählt mehr als der Fühler
lage.update(nut="OB"); tick(); erg.append(s.STROM["zustand"] == "ausfall")
lage.update(nut="OB LB"); tick(); erg.append(s.STROM["zustand"] == "nicht_scharf" and not aus)
lage.update(nut="OL", fu=True); tick(); erg.append(s.STROM["zaehler"] == 0)
s.nut_lesen = lambda h, p, u: (_ for _ in ()).throw(OSError("weg"))
lage.update(fu=False, ro=False); tick(); erg.append(s.STROM["zustand"] == "unklar")
try:
    s.strom_konfig_setzen({"fuehler_ip": "1;rm -rf /"}); erg.append(False)
except ValueError:
    erg.append(True)
p = laden("server")
k = p.strom_speichern({"ha_token": "geheim", "geraete": [{"name": "NUC", "ort": "es400:1"}, {"name": "H2C", "sensor": "sensor.h2c_power", "gruppe": "drucker"}]})
erg.append(k["geraete"][0]["ort"] == "es400:1" and k["geraete"][1]["ort"] == "wand")
erg.append("geheim" not in json.dumps(p.strom_daten()))
try:
    p.strom_speichern({"geraete": [{"name": "A", "ort": "zinto:2"}, {"name": "B", "ort": "zinto:2"}]}); erg.append(False)
except ValueError:
    erg.append(True)
# SNMP: OID hin und zurück, USV-Werte aus der UPS-MIB
erg.append(s._oid_text(s._ber_oid("1.3.6.1.2.1.33.1.4.4.1.5.1")[2:]) == "1.3.6.1.2.1.33.1.4.4.1.5.1")
s.snmp_get = lambda h, c, o: {o[i]: v for i, v in enumerate(["ZINTO", 2, 0, 42, 100, 229, 5, 230, 0, 17, 900])}
u = s.snmp_usv("x", "public")
erg.append(u["batterie"] and u["watt"] == 153 and u["laufzeit_s"] == 2520 and u["akku"] == 100)
# MQTT: Paketlänge und Zuordnung der Stecker (eingetragener Name oder gleicher Gerätename)
erg.append(p._mqtt_paket(0x30, b"x" * 200)[:3] == bytes([0x30, 0xC8, 0x01]))
p.MQTT.update(verbunden=True, geraete={"H2C": {"w": 31.0, "t": time.time()}, "Drucker-A1": {"w": 4.5, "t": time.time()}})
w = p.mqtt_watt({"geraete": [{"id": "a", "name": "h2c"}, {"id": "b", "name": "A1 mini", "z2m": "Drucker-A1"}, {"id": "c", "name": "NUC"}]})
erg.append(w == {"a": 31.0, "b": 4.5})
p.strom_speichern({"mqtt_pass": "pw123"})
erg.append("pw123" not in json.dumps(p.strom_daten()))
print(erg, all(erg))
""" % os.path.join(REPO, "pulswerk")
    tmp = tempfile.mkdtemp()
    r = subprocess.run([sys.executable, "-c", code, tmp], capture_output=True, text=True, timeout=60)
    shutil.rmtree(tmp, ignore_errors=True)
    pruefe("Strom-Wächter entscheidet richtig und fährt nur scharf herunter", r.stdout.strip().endswith("True"),
           r.stdout[-600:] + r.stderr[-800:])


def pulswerk_wache_pruefen():
    """Wache: Ausfall erst nach drei Fehlversuchen, genau eine Meldung, Erholung, stumme Dienste; NAS, Sicherungen, Neustart."""
    print("Pulswerk Wache")
    code = r"""
import sys, os, json, time, importlib.util
os.environ["DATEN"] = sys.argv[1]
spec = importlib.util.spec_from_file_location("server", os.path.join(%r, "server.py"))
p = importlib.util.module_from_spec(spec); spec.loader.exec_module(p)
erg = []
def d(ok, i="c:plex"): return [{"id": i, "name": "Plex", "ok": ok, "grund": "" if ok else "Fehler 502"}, {"id": "x", "name": "X", "ok": True, "grund": ""}]
z = [p.wache_auswerten(d(False), 1000 + 60 * i) for i in range(5)]
erg.append(z[0] == z[1] == [] and len(z[2]) == 1 and "Plex" in z[2][0] and z[3] == z[4] == [])
erg.append("läuft wieder" in p.wache_auswerten(d(True), 1600)[0] and p.WACHE["ausfaelle"] == {} and p.WACHE["protokoll"][-1]["name"] == "Plex")
p.wache_auswerten(d(False)); p.wache_auswerten(d(True)); erg.append(p.WACHE["ausfaelle"] == {})          # kurzer Aussetzer zählt nicht
p.WACHE["stumm"] = ["c:plex"]
erg.append([p.wache_auswerten(d(False)) for _ in range(4)] == [[]] * 4 and "c:plex" in p.WACHE["ausfaelle"])
erg.append(p.wache_auswerten([d(True)[1]]) == [] and p.WACHE["ausfaelle"] == {})                         # gelöschter Container
p.WACHE["nacht"] = True
erg.append(p.nachtruhe(time.mktime((2026, 1, 1, 23, 0, 0, 0, 0, -1))) and not p.nachtruhe(time.mktime((2026, 1, 1, 12, 0, 0, 0, 0, -1))))
p.nas_eingang(json.dumps({"zeit": time.time(), "synology_volume_1_status": "degrade", "synology_volume_1_volume_nutzung": "63.0", "synology_volume_1_belegter_speicherplatz": "42.3", "synology_temperatur": "58",
  **{f"synology_drive_{i}_status": "normal" for i in (1, 2, 4, 5, 6, 7, 8)}, "synology_drive_3_status": "unavailable", "ha_backup": "2020-01-01T04:00:00+00:00", "ha_versuch": "2020-02-01T04:00:00+00:00"}).encode())
n = p.nas_daten()["nas"][1]
erg.append([x["nr"] for x in n["platten"] if x["stufe"] != "gut"] == ["3"] and n["speicher"][0]["gesamt_tb"] == 67.1)
jetzt = time.time()
p.werke_api = lambda *a, **k: {"gaeste": [{"id": 103, "name": "plex", "zustand": "running", "sicherung": {"zeit": jetzt - 86400, "groesse": 5}, "lauf": {"start": jetzt - 86400, "status": "OK"}}, {"id": 104, "name": "sl", "zustand": "running", "sicherung": {"zeit": jetzt - 9e5}, "lauf": {"start": jetzt - 100, "status": "job errors"}}]}
s = {x["name"]: x["stufe"] for x in p.sicherungen()["liste"]}
erg.append(s == {"plex": "gut", "sl": "rot", "Home Assistant": "rot"})
erg.append(len(p.sicherung_pruefen()) == 2 and p.sicherung_pruefen() == [])
p.docker_alle = lambda: [{"name": "a", "ports": []}]
for b in ({"container": "a"}, {"container": "../x", "sicher": True}, {"vmid": 999, "sicher": True}):
    try: p.neustart(b); erg.append(False)
    except ValueError: erg.append(True)
p.strom_speichern({"preis_ct": 30, "geraete": [{"name": "Server", "ort": "wand"}]}); gid = p.strom_konfig()["geraete"][0]["id"]
p.STROM_VERLAUF.append([jetzt - 600, 100, {gid: 20}])
k = p.stromkosten(); erg.append(k["usv"]["euro"] == 21.91 and k["posten"][0]["euro"] == 4.38 and k["summe"] == 26.29)
print("ERGEBNIS", json.dumps(erg))
os._exit(0)
""" % os.path.join(REPO, "pulswerk")
    tmp = tempfile.mkdtemp()
    try:
        r = subprocess.run([sys.executable, "-c", code, tmp], capture_output=True, text=True, timeout=60)
        z = [x for x in r.stdout.splitlines() if x.startswith("ERGEBNIS")]
        erg = json.loads(z[0][9:]) if z else []
        pruefe("Wache, NAS, Sicherungen, Neustart, Stromkosten", len(erg) == 13 and all(erg), str(erg) + r.stderr[-600:])
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


def werke_fern_pruefen():
    """Werke-Erweiterung „Fern-LXCs“: lädt, meldet ihre Werkzeuge an und steht in dateien.txt."""
    print("Werke Fern-LXCs")
    code = r"""
import importlib.util, sys, types
sp = importlib.util.spec_from_file_location("fern", sys.argv[1]); m = importlib.util.module_from_spec(sp); sp.loader.exec_module(m)
sw = types.SimpleNamespace(WERKZEUGE=[], W_NACH_NAME={"lxc_anlegen": ("lxc_anlegen", "", {}, [], False, lambda a: {})})
n = m.erweitern(sw)
namen = [w[0] for w in sw.WERKZEUGE]
gut = n == len(namen) and {"fern_lxc_anlegen", "fern_stack_speichern", "fern_kopieren", "fern_liste"} <= set(namen)
gut = gut and all(len(w) == 6 and callable(w[5]) for w in sw.WERKZEUGE)
try: m._sauber("Böse Name"); gut = False
except RuntimeError: pass
print(gut)
"""
    pfad = os.path.join(REPO, "werke", "server", "erweiterungen", "fern.py")
    r = subprocess.run([sys.executable, "-c", code, pfad], capture_output=True, text=True)
    liste = open(os.path.join(REPO, "werke", "server", "dateien.txt")).read().split()
    pruefe("Fern-LXCs: Erweiterung lädt und meldet ihre Werkzeuge an", r.stdout.strip().endswith("True"), r.stdout[-600:] + r.stderr[-800:])
    pruefe("Fern-LXCs: in dateien.txt eingetragen", "erweiterungen/fern.py" in liste, liste)


def mcpserver_pruefen():
    """mcpserver: startet, schützt /mcp mit dem Schlüssel und meldet seine Proxmox-Werkzeuge an."""
    print("mcpserver")
    port = frei()
    env = dict(os.environ, PORT=str(port), MCP_SCHLUESSEL="testschluessel", PVE_TOKEN="", SELBST_VMID="108")
    proc = subprocess.Popen([sys.executable, os.path.join(REPO, "mcpserver", "server.py")], env=env,
                            stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
    try:
        basis = "http://127.0.0.1:%d" % port
        for _ in range(50):
            try:
                urllib.request.urlopen(basis + "/gesund", timeout=1).read()
                break
            except Exception:
                time.sleep(0.1)
        def post(pfad, rumpf):
            req = urllib.request.Request(basis + pfad, data=json.dumps(rumpf).encode(), method="POST",
                                         headers={"Content-Type": "application/json"})
            try:
                with urllib.request.urlopen(req, timeout=5) as r:
                    return r.status, json.loads(r.read() or b"null")
            except urllib.error.HTTPError as e:
                return e.code, None
        code, _ = post("/mcp/falsch", {"jsonrpc": "2.0", "id": 1, "method": "tools/list"})
        pruefe("mcpserver: falscher Schlüssel wird abgewiesen", code == 404, code)
        code, d = post("/mcp/testschluessel", {"jsonrpc": "2.0", "id": 1, "method": "tools/list"})
        namen = {t["name"] for t in (d or {}).get("result", {}).get("tools", [])}
        pruefe("mcpserver: Werkzeuge angemeldet", {"gaeste_liste", "gast_aktion", "werke_neustart", "host_status"} <= namen, namen)
        code, d = post("/mcp/testschluessel", {"jsonrpc": "2.0", "id": 2, "method": "tools/call",
                                               "params": {"name": "gast_aktion", "arguments": {"vmid": 108, "aktion": "stop"}}})
        erg = (d or {}).get("result", {})
        pruefe("mcpserver: ohne Token sauberer Fehler statt Absturz", erg.get("isError") is True, erg)
    finally:
        proc.terminate()
        proc.wait(5)


def duesenwerk_pruefen():
    """Düsenwerk: Python übersetzbar, Oberfläche ohne Syntaxfehler, Profile mit Vererbung und Vorlagen auflösbar."""
    print("Düsenwerk")
    ordner = os.path.join(REPO, "duesenwerk")
    for n in ("server.py", "slicer.py", "drucker.py", "profile.py"):
        r = subprocess.run([sys.executable, "-m", "py_compile", os.path.join(ordner, n)], capture_output=True, text=True)
        pruefe(f"Düsenwerk: {n} übersetzbar", r.returncode == 0, r.stderr[-600:])
    html = open(os.path.join(ordner, "static", "index.html"), encoding="utf-8").read()
    js = html.split("<script>")[1].split("</script>")[0]
    tmp = tempfile.mkdtemp(prefix="dw-")
    with open(os.path.join(tmp, "a.js"), "w", encoding="utf-8") as f:
        f.write(js)
    r = subprocess.run(["node", "--check", os.path.join(tmp, "a.js")], capture_output=True, text=True)
    pruefe("Düsenwerk: Oberfläche ohne Syntaxfehler", r.returncode == 0, r.stderr[-600:])
    # Mini-Profilbaum: Kind erbt vom Eltern und holt eine Vorlage per include
    for t in ("machine", "process", "filament"):
        os.makedirs(os.path.join(tmp, "BBL", t))
    def schreib(t, name, d):
        with open(os.path.join(tmp, "BBL", t, name + ".json"), "w", encoding="utf-8") as f:
            json.dump({"name": name, **d}, f)
    schreib("machine", "basis", {"instantiation": "false", "nozzle_diameter": ["0.4"], "machine_start_gcode": "alt"})
    schreib("machine", "Bambu Lab H2S vorlage", {"instantiation": "false", "machine_start_gcode": "START"})
    schreib("machine", "Bambu Lab H2S 0.4 nozzle", {"inherits": "basis", "include": ["Bambu Lab H2S vorlage"], "printer_model": "Bambu Lab H2S"})
    schreib("process", "0.20mm Standard @BBL H2S", {"compatible_printers": ["Bambu Lab H2S 0.4 nozzle"], "layer_height": "0.2"})
    code = ("import sys;sys.path.insert(0,sys.argv[1]);from profile import Bibliothek;b=Bibliothek(sys.argv[2]);"
            "m=b.fuer_cli('Bambu Lab H2S 0.4 nozzle');"
            "print(m['machine_start_gcode']=='START' and m['nozzle_diameter']==['0.4'] and m['from']=='system' and 'inherits' not in m"
            " and b.maschinen('H2S')==['Bambu Lab H2S 0.4 nozzle'] and b.passend('process','Bambu Lab H2S 0.4 nozzle')==['0.20mm Standard @BBL H2S'])")
    r = subprocess.run([sys.executable, "-c", code, ordner, os.path.join(tmp, "BBL")], capture_output=True, text=True)
    pruefe("Düsenwerk: Profile mit Vererbung und Vorlagen aufgelöst", r.stdout.strip().endswith("True"), r.stdout[-400:] + r.stderr[-800:])
    farbwerk_pruefen(ordner, tmp)
    shutil.rmtree(tmp, ignore_errors=True)


def werkstatt_pruefen():
    """Werkstatt: Server und Teilwerk-Kern übersetzbar, Oberfläche ohne Syntaxfehler, Bambu-Bemalung richtig gelesen."""
    print("Werkstatt")
    ordner = os.path.join(REPO, "werkstatt")
    for n in ("server.py", os.path.join("teilwerk", "__init__.py"), os.path.join("teilwerk", "kurven.py")):
        r = subprocess.run([sys.executable, "-m", "py_compile", os.path.join(ordner, n)], capture_output=True, text=True)
        pruefe(f"Werkstatt: {n} übersetzbar", r.returncode == 0, r.stderr[-600:])
    tmp = tempfile.mkdtemp(prefix="ws-")
    ziel = os.path.join(tmp, "app.mjs")
    shutil.copy(os.path.join(ordner, "static", "app.js"), ziel)
    r = subprocess.run(["node", "--check", ziel], capture_output=True, text=True)
    pruefe("Werkstatt: Oberfläche ohne Syntaxfehler", r.returncode == 0, r.stderr[-600:])
    html = open(os.path.join(ordner, "static", "index.html"), encoding="utf-8").read()
    pruefe("Werkstatt: Seite bindet app.js und three.js ein", "./app.js" in html and "three.module.min.js" in html)
    # Bemalung: Bambu-Codes -> Filamentnummer (gleiche Regel wie Teilwerk-Export, nur rückwärts)
    import ast as _ast
    quelle = open(os.path.join(ordner, "server.py"), encoding="utf-8").read()
    pruefe("Werkstatt: 3MF-Bemalung wird gelesen", "paint_color" in quelle and "def code_zu_fil" in quelle)
    shutil.rmtree(tmp, ignore_errors=True)


def fundwerk_pruefen():
    """Fundwerk: Server übersetzbar, Stack lädt ihn aus dem Repo, Oberfläche ohne Syntaxfehler, Einträge aus Beispiel-JSON."""
    print("Fundwerk")
    ordner = os.path.join(REPO, "fundwerk")
    r = subprocess.run([sys.executable, "-m", "py_compile", os.path.join(ordner, "server.py")], capture_output=True, text=True)
    pruefe("Fundwerk: server.py übersetzbar", r.returncode == 0, r.stderr[-600:])
    quelle = open(os.path.join(ordner, "server.py"), encoding="utf-8").read()
    stack = open(os.path.join(REPO, "nuc", "stacks", "fundwerk", "compose.yaml"), encoding="utf-8").read()
    pruefe("Fundwerk: Stack holt server.py aus dem Repo", "fundwerk/server.py" in stack and "8107:8107" in stack)
    html = open(os.path.join(ordner, "index.html"), encoding="utf-8").read()
    tmp = tempfile.mkdtemp(prefix="fw-")
    with open(os.path.join(tmp, "fw.js"), "w", encoding="utf-8") as f:
        f.write(html.split("<script>")[1].split("</script>")[0])
    r = subprocess.run(["node", "--check", os.path.join(tmp, "fw.js")], capture_output=True, text=True)
    pruefe("Fundwerk: Oberfläche ohne Syntaxfehler", r.returncode == 0, r.stderr[-600:])
    pruefe("Fundwerk: Seite trägt den Namen (Server prüft das beim Laden)", "Fundwerk" in html)
    os.environ.setdefault("DATEN", tmp)
    sys.path.insert(0, ordner)
    try:
        import importlib
        fw = importlib.import_module("server")
        pr = {"data": {"morePrints": {"items": [{"id": 5, "name": "Clip", "slug": "clip", "likesCount": 9, "image": {"filePath": "m/a.jpg"},
                                                  "user": {"publicUsername": "T"}}]}}}
        e = fw.eintraege("printables", pr, fw.pr_url, fw.PR_MEDIEN)
        pruefe("Fundwerk: Printables-Eintrag gelesen", e and e[0]["url"] == "https://www.printables.com/model/5-clip"
               and e[0]["bild"] == "https://media.printables.com/m/a.jpg" and e[0]["likes"] == 9, str(e))
        mw = {"hits": [{"id": 7, "title": "Snowman", "cover": "https://x/c.jpg", "likeCount": 3, "designCreator": {"name": "c"}}]}
        e = fw.eintraege("makerworld", mw, fw.mw_url)
        pruefe("Fundwerk: MakerWorld-Eintrag gelesen", e and e[0]["url"].endswith("/models/7") and e[0]["autor"] == "c", str(e))
        pruefe("Fundwerk: keine Bilder aus dem Heimnetz durchreichen", not fw.adresse_erlaubt("http://192.168.1.1/x.png"))
        pruefe("Fundwerk: Anmeldung per Kurzbefehl für alle Plattformen", set(q for _, q in fw.HOST_QUELLE) == set(fw.PLATTFORMEN)
               and "api/sitzung_empfangen" in html, "HOST_QUELLE und Kurzbefehl-Anleitung prüfen")
        pruefe("Fundwerk: ohne Anmeldung keine Sitzung", fw.sitzung_info("makerworld") == {"angemeldet": False})
    finally:
        sys.path.remove(ordner)
        sys.modules.pop("server", None)
    shutil.rmtree(tmp, ignore_errors=True)


def farbwerk_pruefen(ordner, tmp):
    """Farbwerk (im Düsenwerk): Oberfläche ohne Syntaxfehler, Bambu-Bemalung richtig kodiert, 3MF lesbar, Farben gefunden."""
    html = open(os.path.join(ordner, "static", "farbwerk.html"), encoding="utf-8").read()
    with open(os.path.join(tmp, "fw.mjs"), "w", encoding="utf-8") as f:
        f.write(html.split('<script type="module">')[1].split("</script>")[0])
    r = subprocess.run(["node", "--check", os.path.join(tmp, "fw.mjs")], capture_output=True, text=True)
    pruefe("Farbwerk: Oberfläche ohne Syntaxfehler", r.returncode == 0, r.stderr[-600:])
    kern = os.path.join(ordner, "static", "farbwerk-kern.js").replace("\\", "/")
    test = os.path.join(tmp, "fwtest.mjs")
    with open(test, "w", encoding="utf-8") as f:
        f.write(f"""import * as K from {json.dumps("file://" + kern)};
import {{ writeFileSync }} from "fs";
const b = [0, [1, 2, 3, [4, 5, 6, 7]], 2, 1];
const codes = [0, 1, 2, 7].map(K.bambuCode).join(",");
const rund = JSON.stringify(K.bambuLesen(K.bambuCode(b))) === JSON.stringify(b);
const z = K.kMeans(new Float32Array([0.3,0,0, 0.31,0,0, 0.9,0.1,0, 0.91,0.1,0]), new Float32Array([1,1,1,1]), 2).map(x => Math.round(x[0] * 10)).sort().join(",");
const pos = new Float32Array([0,0,0, 10,0,0, 0,10,0, 0,0,10]), idx = new Uint32Array([0,2,1, 0,1,3, 1,2,3, 0,3,2]);
writeFileSync({json.dumps(os.path.join(tmp, "fw.3mf"))}, K.modell3mf({{ pos, idx, baeume: [0, 1, [0, 1, 2, 1], 2], filamente: [{{ hex: "#FF0000" }}] }}));
console.log(JSON.stringify([codes, rund, z, K.oklabZuHex(K.hexZuOklab("#C0392B"))]));
""")
    r = subprocess.run(["node", test], capture_output=True, text=True)
    erwartet = '["4,8,0C,5C",true,"3,9","#C0392B"]'
    pruefe("Farbwerk: Bemalung kodiert wie Bambu Studio, Farben gefunden", r.stdout.strip() == erwartet, r.stdout[-300:] + r.stderr[-600:])
    try:
        import zipfile
        with zipfile.ZipFile(os.path.join(tmp, "fw.3mf")) as z3:
            m = z3.read("3D/3dmodel.model").decode()
            ok = z3.testzip() is None and m.count('paint_color="') == 4 and 'paint_color="480C83"' in m and "[Content_Types].xml" in z3.namelist()
    except Exception as e:  # noqa: BLE001
        ok, m = False, str(e)
    pruefe("Farbwerk: 3MF lesbar und bemalt", ok, m[-400:])


def modelbrowser_nas_suche_pruefen():
    """ModelBrowser: „Auf NAS suchen“ findet Dateien, überspringt Doppelte und kopiert nur Dateien aus dem Verzeichnis."""
    tmp = tempfile.mkdtemp()
    try:
        for rel in ("suche/DS1819-Cloud/Tauschen/Flexi Factory Mini Skeleton.zip", "suche/DS1819-Cloud/#recycle/Flexi Factory Mini Skeleton.zip",
                    "suche/DS1819-Cloud/Huhn.stl", "daten/Flexi Factory/Skeleton/info.json"):
            os.makedirs(os.path.dirname(os.path.join(tmp, rel)), exist_ok=True)
            with open(os.path.join(tmp, rel), "w") as f:
                f.write("{}")
        code = ("import json, server as s; s.such_index_bauen(); t = s.nas_suche('Skeleton', 'Flexi Factory')['treffer']; "
                "s.AUFTRAEGE['x'] = {}; s.nas_uebernehmen('x', 'Flexi Factory', 'Skeleton', [t[0]['pfad']]); "
                "assert s.netz_datei({'n': '/etc/passwd'}) is None and s.netz_datei({'n': 'DS1819-Cloud/Huhn.stl'}).endswith('Huhn.stl'); "
                "s.konten_lesen = lambda: {'dropbox': {'links': [{'name': 'A', 'url': 'https://www.dropbox.com/sh/x'}]}}; "
                "assert s.dbx_teile('dbx:A:/b/c.stl') == ('https://www.dropbox.com/sh/x', '/b/c.stl') and not s.dbx_teile('dbx:B:/c.stl') and not s.dbx_teile('dbx:A:/x.exe'); "
                "w = s.such_datei_ok and s.auf_nas('flexi factory mini skeleton.ZIP', 2); assert len(w) == 2 and '#recycle' in w[1]; "
                "assert s.nas_gleich('Huhn.stl', 2, s.dbx_pruefsumme(w[0])) and not s.nas_gleich('Huhn.stl', 2, 'x'); "
                "s.meldungen_setzen({'telegram': False}); m = s.meldungen_lesen(); assert m['version'] and not m['telegram']; import time as t2; um = lambda h: t2.mktime((2026, 12, 8, h, 0, 0, 0, 0, -1)); "
                "assert s.meld_ruhe(m, um(23)) and s.meld_ruhe(m, um(5)) and not s.meld_ruhe(m, um(12)); m['wann'] = 'tag'; x = {'zeit': um(12)}; "
                "assert not s.meld_faellig(x, m, um(17)) and s.meld_faellig(x, m, um(19)) and not s.meld_faellig({'zeit': um(19)}, m, um(20)); "
                "import os; k = os.path.join(s.DATEN, 'Koza Design', 'Iguana'); os.makedirs(k); s.info_setzen(k, titel='Iguana'); "
                "assert s.designer_patreon() == 1 and s.designer_patreon() == 0 and 'patreon.com/KozaDesign' in s.info_lesen(k)['beschreibung']; os.makedirs(os.path.join(s.DATEN, 'PA1 Maker', 'a')); os.makedirs(os.path.join(s.DATEN, 'PA1 Maker', 'b')); r = [x[0] for x in s.designer_reihenfolge()]; assert r.index('Koza Design') < r.index('PA1 Maker'); "
                "print(json.dumps([[x['ort'] for x in t], s.AUFTRAEGE['x'].get('status'), s.nas_ordner('DS1819-Cloud')['ordner'], "
                "s.such_datei_ok('/etc/passwd.stl'), s.such_datei_ok('../daten/Flexi Factory/Skeleton/Daten/Flexi Factory Mini Skeleton.zip')]))")
        e = subprocess.run([sys.executable, "-B", "-c", code], cwd=os.path.join(REPO, "modelbrowser"), capture_output=True, text=True, timeout=60,
                           env=dict(os.environ, DATEN=os.path.join(tmp, "daten"), SUCHE_LOKAL=os.path.join(tmp, "suche")))
        letzte = (e.stdout.strip().splitlines() or [""])[-1]
        da = os.path.isfile(os.path.join(tmp, "daten/Flexi Factory/Skeleton/Daten/Flexi Factory Mini Skeleton.zip"))
        pruefe("ModelBrowser: NAS durchsuchen und blättern", letzte == '[["DS1819 \\u00b7 Tauschen"], "fertig", ["Tauschen", "#recycle"], false, false]' and da, letzte + e.stderr[-500:])
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


GDRIVE_TEST = r"""
import io, json, os, urllib.request, server as s
ORDNER = {
 'WURZEL00001': ('Bonus Files', [('folders', 'UNTER0000001', 'MMM_Bonus_Files')]),
 'UNTER0000001': ('MMM_Bonus_Files', [('folders', 'KEYS00000001', 'Keychains'), ('file', 'DATEI0000001', 'MMMini_Jackalopes.zip'), ('file', 'DATEI0000002', 'Lies mich.txt')]),
 'KEYS00000001': ('Keychains', [('file', 'DATEI0000003', 'Kuh &amp; Co.stl')]),
}
def seite(fid):
    t, e = ORDNER[fid]
    z = ''.join('<div class="flip-entry" id="entry-%s" tabindex="0"><a href="https://drive.google.com/%s" target="_blank"><div class="flip-entry-info"><div class="flip-entry-title">%s</div></div></a><div class="flip-entry-last-modified"><div>Jul 13</div></div></div>'
                % (i, ('drive/folders/' + i) if a == 'folders' else ('file/d/%s/view?usp=drive_web' % i), n) for a, i, n in e)
    return '<html><head><title>%s</title></head><body>%s</body></html>' % (t, z)
class Antwort(io.BytesIO):
    def __init__(self, daten, art, url): super().__init__(daten); self.headers = {'Content-Type': art, 'Content-Length': str(len(daten))}; self.url = url
    def geturl(self): return self.url
    def __enter__(self): return self
    def __exit__(self, *a): self.close()
ABRUFE = []
def oeffnen(req, timeout=0):
    u = req.full_url; ABRUFE.append(u)
    if 'embeddedfolderview' in u:
        return Antwort(seite(u.split('id=')[1]).encode(), 'text/html', u)
    if 'uuid=abc' in u:
        return Antwort(b'ZIPINHALT', 'application/octet-stream', u)
    if 'DATEI0000001' in u:
        return Antwort(b'<html><form id="download-form" action="https://drive.usercontent.google.com/download" method="get"><input type="hidden" name="id" value="DATEI0000001"><input type="hidden" name="confirm" value="t"><input type="hidden" name="uuid" value="abc"></form></html>', 'text/html; charset=utf-8', u)
    return Antwort(b'STL', 'application/octet-stream', u)
urllib.request.urlopen = oeffnen
K = {}
s.konten_lesen = lambda: json.loads(json.dumps(K)); s.konten_schreiben = lambda k: (K.clear(), K.update(k))
try:
    s.gdr_aktion({'aktion': 'link', 'url': 'https://example.com/drive/folders/WURZEL00001'}); raise SystemExit('fremder Link angenommen')
except ValueError:
    pass
st = s.gdr_aktion({'aktion': 'link', 'url': 'https://drive.google.com/drive/folders/WURZEL00001?usp=sharing'})
assert st['gdrive']['links'] == ['Bonus Files'], st
assert s.gdr_liste('')['ordner'] == [{'t': 'Bonus Files', 'rel': 'gdr/Bonus Files'}]
l = s.gdr_liste('Bonus Files/MMM_Bonus_Files')            # kalter Zwischenspeicher: von oben her gesucht
assert [o['t'] for o in l['ordner']] == ['Keychains'] and [f['name'] for f in l['dateien']] == ['MMMini_Jackalopes.zip'], l
pf = l['dateien'][0]['pfad']; assert s.gdr_teile(pf) == ('DATEI0000001', 'MMMini_Jackalopes.zip')
assert not s.gdr_teile('gdr:Fremd:DATEI0000001:a.zip') and not s.gdr_teile('gdr:Bonus Files:DATEI0000001:a.exe') and not s.gdr_teile('gdr:Bonus Files:../x:a.zip')
alle = s.ordner_dateien('gdr/Bonus Files/MMM_Bonus_Files')
assert sorted(x[1] for x in alle) == ['Kuh & Co.stl', 'MMMini_Jackalopes.zip'], alle
z = os.path.join(s.DATEN, 'ziel'); a = {}
assert s.datei_holen(pf, 'MMMini_Jackalopes.zip', 0, z, a) and not s.datei_holen(pf, 'MMMini_Jackalopes.zip', 0, z, a)
assert open(os.path.join(z, 'MMMini_Jackalopes.zip'), 'rb').read() == b'ZIPINHALT' and os.listdir(z) == ['MMMini_Jackalopes.zip']
j = os.path.join(s.DATEN, 'Matmire Makes', 'Jackalopes'); os.makedirs(j); s.info_setzen(j, titel='Mini Jackalopes')
s.ordner_starten('Matmire Makes', ['gdr/Bonus Files/MMM_Bonus_Files', 'gdr/Fremd/x'])
import time
for _ in range(100):
    if not s.ORDNER_LAUF['laeuft']: break
    time.sleep(0.1)
d = os.path.join(s.DATEN, 'Matmire Makes', 'MMM_Bonus_Files')
assert os.listdir(os.path.join(d, 'Daten')) == ['Kuh & Co.stl'] and s.info_lesen(d)['quelle'] == 'Google Drive', s.ORDNER_LAUF
assert os.listdir(os.path.join(j, 'Daten')) == ['MMMini_Jackalopes.zip'], 'Archiv nicht dem vorhandenen Modell zugeordnet'
st = s.gdr_aktion({'aktion': 'weg', 'name': 'Bonus Files'}); assert st['gdrive']['links'] == [] and not s.gdr_teile(pf)
print('GDRIVE OK')
"""


def modelbrowser_gdrive_pruefen():
    """ModelBrowser: geteilte Google-Drive-Ordner einbinden, durchblättern und Dateien (auch große) laden."""
    tmp = tempfile.mkdtemp()
    try:
        e = subprocess.run([sys.executable, "-B", "-c", GDRIVE_TEST], cwd=os.path.join(REPO, "modelbrowser"), capture_output=True, text=True, timeout=60,
                           env=dict(os.environ, DATEN=os.path.join(tmp, "daten"), SUCHE_LOKAL=os.path.join(tmp, "suche")))
        pruefe("ModelBrowser: Google-Drive-Ordner einbinden und laden", e.stdout.strip().endswith("GDRIVE OK"), e.stdout[-300:] + e.stderr[-800:])
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


ENTPACK_TEST = r"""
import io, json, os, shutil, subprocess, zipfile, server as s
D = s.DATEN
def modell(p, m, titel=None):
    o = os.path.join(D, p, m); os.makedirs(os.path.join(o, 'Daten'), exist_ok=True); s.info_setzen(o, titel=titel or m); return o
stl = b'solid x\n' + b'facet normal 0 0 0\n' * 2000
bild = b'\x89PNG' + b'0' * 20000
innen = io.BytesIO()
with zipfile.ZipFile(innen, 'w') as z:
    z.writestr('Innen.stl', stl + b'innen')
o = modell('Matmire Makes', 'Capybara')
with zipfile.ZipFile(os.path.join(o, 'Daten', 'MMM_Capybara.zip'), 'w') as z:
    z.writestr('Capybara/Body.stl', stl); z.writestr('Teile/Body.stl', stl + b'anders'); z.writestr('__MACOSX/._Body.stl', b'x')
    z.writestr('Bilder/foto.png', bild); z.writestr('liesmich.txt', 'Danke fuers Drucken!'); z.writestr('../../boese.stl', stl)
    z.writestr('Mehr.zip', innen.getvalue()); z.writestr('virus.exe', b'MZ')
p3 = modell('3D Sets', 'Land Cruiser')
with zipfile.ZipFile(os.path.join(p3, 'Daten', 'LC.zip'), 'w') as z:
    z.writestr('LC.stl', stl)
o7 = modell('Matmire Makes', 'Gecko')
if s.entpacker_programm():
    os.makedirs('/tmp/7zquelle', exist_ok=True); open('/tmp/7zquelle/Gecko.3mf', 'wb').write(b'PK3mf' * 100)
    subprocess.run([s.entpacker_programm(), 'a', '-bd', os.path.join(o7, 'Daten', 'Gecko.7z'), '/tmp/7zquelle/Gecko.3mf'], capture_output=True, check=True)
s.entpacken_runde()
d = sorted(os.listdir(os.path.join(o, 'Daten')))
assert d == ['Body.stl', 'Innen.stl', 'MMM_Capybara.zip', 'Mehr.zip', 'Teile - Body.stl', 'boese.stl'], d
assert not os.path.exists(os.path.join(D, 'boese.stl')) and not os.path.exists(os.path.join(D, 'Matmire Makes', 'boese.stl'))
assert os.listdir(os.path.join(o, 'Bilder')) == ['bild_MMM_Capybara_01.png'] and 'Danke' in s.info_lesen(o)['beschreibung']
assert len(s.info_lesen(o)['entpackt']) == 2 and not [x for x in os.listdir(o) if x.startswith('.')]
assert os.listdir(os.path.join(p3, 'Daten')) == ['LC.zip'], '3D Sets darf nicht ausgepackt werden'
if s.entpacker_programm():
    assert sorted(os.listdir(os.path.join(o7, 'Daten'))) == ['Gecko.3mf', 'Gecko.7z'], os.listdir(os.path.join(o7, 'Daten'))
vorher = os.path.getmtime(os.path.join(o, 'Daten', 'Body.stl')); s.entpacken_runde()
assert sorted(os.listdir(os.path.join(o, 'Daten'))) == d  # zweiter Lauf ändert nichts
m = s.sammlung_modelle('Matmire Makes')
assert s.passendes_modell('MMM_Capybara_Magnet.zip', m) == 'Capybara' and s.passendes_modell('MMM_Capybara_Magnet.zip', m, 'Capybara') is None
assert s.passendes_modell('MMM_Axolotl_BigSmile_magnet.zip', m) is None and s.passendes_modell('Capybara.stl', m) is None
g = modell('Matmire Makes', 'Frosch'); gd = os.path.join(g, 'Daten')
open(os.path.join(gd, 'Frosch.stl'), 'wb').write(stl); open(os.path.join(gd, 'Bein.stl'), 'wb').write(stl + b'b'); open(os.path.join(gd, 'Anleitung.pdf'), 'wb').write(b'%PDF')
t = s.modell_einpacken(g, {}); arch = s.info_lesen(g)['gepackt']
assert sorted(os.listdir(gd)) == sorted(['Anleitung.pdf', arch]) and 'eingepackt' in t, os.listdir(gd)
s.entpacken_runde(); assert sorted(os.listdir(gd)) == sorted(['Anleitung.pdf', arch]), 'selbst gepacktes Archiv darf der Hintergrund nicht auspacken'
s.AUFTRAEGE['p'] = {}; s.pack_auftrag('p', 'Matmire Makes', 'Frosch', 'aus'); assert s.AUFTRAEGE['p']['status'] == 'fertig', s.AUFTRAEGE['p']
assert sorted(os.listdir(gd)) == ['Anleitung.pdf', 'Bein.stl', 'Frosch.stl'] and open(os.path.join(gd, 'Bein.stl'), 'rb').read() == stl + b'b' and not s.info_lesen(g).get('gepackt')
s.AUFTRAEGE['q'] = {}; s.pack_auftrag('q', '3D Sets', 'Land Cruiser', 'aus'); assert 'LC.stl' in os.listdir(os.path.join(p3, 'Daten')), 'Knopf packt auch 3D Sets aus'
import time
r = modell('ZOU3D', 'Hase'); rd = os.path.join(r, 'Daten'); open(os.path.join(rd, 'Eigen.stl'), 'wb').write(stl); s.info_setzen(r, beschreibung='<p>Ein Hase aus dem Wald</p>')
with zipfile.ZipFile(os.path.join(rd, 'Hase.zip'), 'w') as z:
    z.writestr('a/Ohr.stl', stl); z.writestr('b/Ohr.stl', stl + b'x'); z.writestr('Eigen.stl', stl + b'neu'); z.writestr('Mehr.zip', innen.getvalue()); z.writestr('bild.png', bild); z.writestr('info.txt', 'Viel Spass')
s.RUECK_AB = time.time() + 0.5; time.sleep(1.2)
s.entpacken_modell('ZOU3D', r)
assert len(os.listdir(rd)) == 7 and os.listdir(os.path.join(r, 'Bilder')), os.listdir(rd)
assert s.auspacken_rueckgaengig_modell(r) == 6
assert sorted(os.listdir(rd)) == ['Eigen.stl', 'Hase.zip'] and os.listdir(os.path.join(r, 'Bilder')) == [], os.listdir(rd)
i = s.info_lesen(r); assert 'entpackt' not in i and i['beschreibung'] == '<p>Ein Hase aus dem Wald</p>', i
mm = os.path.join(D, 'Matmire Makes'); s.DESIGNER_CULTS['Matmire Makes'] = 'MatMire_Makes'
ax = modell('Matmire Makes', 'Axolotl Magnet', 'Axolotl Magnet'); s.info_setzen(ax, url='https://cults3d.com/ax', platzhalter=True)
ja = modell('Matmire Makes', 'Jackalopes', 'Mini Jackalopes'); ax2 = modell('Matmire Makes', 'Axolotl', 'Axolotl')
s.cults_designer_liste = lambda nick: [{'name': 'Axolotl Big Smile Magnet', 'url': 'https://cults3d.com/ax'}, {'name': 'Axolotl articulated', 'url': 'https://cults3d.com/ax0'}]
bu = modell('MatMire Makes', 'MMM_Bonus_Files'); bd = os.path.join(bu, 'Daten')
for n in ('MMM_Axolotl_BigSmile_magnet.zip', 'MMMini_Jackalopes.zip', 'MMM_HighlandCow_p.zip'):
    with zipfile.ZipFile(os.path.join(bd, n), 'w') as z:
        z.writestr('teil.stl', stl + n.encode()); z.writestr('foto.png', bild)
assert s.sammlung_echt('MatMire Makes') == 'Matmire Makes' and s.sammlung_echt('Neu Hier') == 'Neu Hier'
t, g = s.archive_zuordnen('MatMire Makes', 'MMM_Bonus_Files', {})
assert g == 'Matmire Makes' and t.startswith('3 Archive zugeordnet, davon 1'), t
assert os.listdir(os.path.join(ax, 'Daten')) == ['MMM_Axolotl_BigSmile_magnet.zip'] and not s.info_lesen(ax).get('platzhalter')
assert os.listdir(os.path.join(ja, 'Daten')) == ['MMMini_Jackalopes.zip'] and os.listdir(os.path.join(ax2, 'Daten')) == []
hc = os.path.join(mm, 'Highland Cow'); assert os.listdir(os.path.join(hc, 'Daten')) == ['MMM_HighlandCow_p.zip'] and os.listdir(os.path.join(hc, 'Bilder')), 'neues Modell mit Bild'
assert not os.path.exists(os.path.join(D, 'MatMire Makes')), 'leeres Sammel-Modell und falsche Sammlung weg'
modell('Matmire Neu', 'Jackalopes'); modell('Matmire Neu', 'Hai')
assert s.sammlung_umbenennen('Matmire Neu', 'matmire makes') == 'Matmire Makes' and not os.path.exists(os.path.join(D, 'Matmire Neu'))
assert os.path.isdir(os.path.join(mm, 'Hai')) and os.path.isdir(os.path.join(mm, 'Jackalopes (2)'))
modell('Alt', 'X'); assert s.sammlung_umbenennen('Alt', 'Ganz Neu') == 'Ganz Neu' and os.path.isdir(os.path.join(D, 'Ganz Neu', 'X'))
try:
    s.sammlung_umbenennen('Matmire Makes', 'Irgendwas'); raise SystemExit('feste Sammlung umbenannt')
except ValueError:
    pass
bt = [{'titel': t, 'url': 'https://www.patreon.com/posts/' + str(k), 'id': str(k)} for k, t in enumerate(['Bonus: Raccoon Fridge Magnet!', 'Bonus: Triceratops & Platypus Fridge Magnets!', 'Bonus Model: Leopard Gecko Fridge Magnets!', 'Raccoon - Articulated Figure', 'Bonus: Tiger Magnets & Tail Keychain!!'])]
tr = lambda t: (s.patreon_treffer(t, bt) or {}).get('titel')
assert tr('Raccoon Magnet') == 'Bonus: Raccoon Fridge Magnet!' and tr('Playtpus Magnets') == 'Bonus: Triceratops & Platypus Fridge Magnets!'
assert tr('Leo Gecko magnet 10x2') == 'Bonus Model: Leopard Gecko Fridge Magnets!' and tr('Tiger Magnets Keychain') == 'Bonus: Tiger Magnets & Tail Keychain!!'
assert tr('Raccoon Keychain') is None and tr('Capybara Magnet') is None
bt.append({'titel': 'Bonus Model: Zombeardie Fridge Magnet!', 'url': 'z', 'id': '99'}); assert tr('Beardie magnet 10x2') is None and tr('BonusFiles') is None
assert s.anzeige_titel('MMM Sloth R (1)') == 'Sloth' and s.anzeige_titel('MMMini Jackalopes v01 @Print3DWorld') == 'Mini Jackalopes' and s.anzeige_titel('SeaTurtle p') == 'Sea Turtle'
bt += [{'titel': 'Raccoon - Early Release!', 'url': 'r', 'id': '98'}]; assert tr('Raccoon') == 'Raccoon - Early Release!' and tr('MMM Raccoon R') == 'Raccoon - Early Release!'
sp1 = modell('Matmire Makes', 'MMMini Spider'); sp2 = modell('Matmire Makes', 'MMMini Spider (1)')
open(os.path.join(sp1, 'Daten', 'Spider.stl'), 'wb').write(stl); open(os.path.join(sp2, 'Daten', 'Spider.stl'), 'wb').write(stl)
open(os.path.join(sp2, 'Daten', 'Spider_v2.stl'), 'wb').write(stl + b'2'); os.makedirs(os.path.join(sp2, 'Bilder')); open(os.path.join(sp2, 'Bilder', '0web_01.jpg'), 'wb').write(bild)
s.info_setzen(sp1, status='gedruckt')
assert s.doppelte_zusammenfuehren('Matmire Makes') >= 1
assert not os.path.exists(sp1) and sorted(os.listdir(os.path.join(sp2, 'Daten'))) == ['Spider.stl', 'Spider_v2.stl'], 'mit Fotos bleibt, Dateien nicht doppelt'
sn1 = modell('Matmire Makes', 'Snail & Slug with Holiday Extras'); s.info_setzen(sn1, url='https://cults3d.com/snail')
sn2 = modell('Matmire Makes', 'MMM Snail Slug v01m'); open(os.path.join(sn2, 'Daten', 'MMM_SnailSlug_v01m.zip'), 'wb').write(b'PKsn')
s.doppelte_zusammenfuehren('Matmire Makes')
assert not os.path.exists(sn2) and os.listdir(os.path.join(sn1, 'Daten')) == ['MMM_SnailSlug_v01m.zip'], 'Cults-Name mit „&“ und „with …“'
assert s.info_lesen(sp2)['status'] == 'gedruckt' and any('doppelt' in x for x in os.listdir(os.path.join(D, '.papierkorb')))
assert s.anzeige_titel('MatMire Maker - Bunny Rabbit', 'Matmire Makes') == 'Bunny Rabbit' and s.anzeige_titel('MMM - Thirst Jun24') == 'Thirst Jun24'
assert s.anzeige_titel('Rex - der Hund', 'Matmire Makes') == 'Rex - der Hund'
assert s.anzeige_titel('MMM_Hippo_4Color_v01_BambuEtc') == 'Hippo' and s.anzeige_titel('MMM Snail NoAMS') == 'Snail'
assert s.anzeige_titel('MMM Fox v01m') == 'Fox' and s.anzeige_titel('MMM Gargoyle v01c') == 'Gargoyle' and s.anzeige_titel('MMM SeaTurtle v03m') == 'Sea Turtle'
br = modell('Matmire Makes', 'Bunny Rabbit'); os.makedirs(os.path.join(br, 'Bilder')); open(os.path.join(br, 'Bilder', '0web_01.jpg'), 'wb').write(bild); s.info_setzen(br, url='https://cults3d.com/bunny', platzhalter=True)
bk = modell('Matmire Makes', 'MatMire Maker - Bunny Rabbit'); open(os.path.join(bk, 'Daten', 'Bunny.stl'), 'wb').write(stl)
s.doppelte_zusammenfuehren('Matmire Makes')
assert not os.path.exists(bk) and os.listdir(os.path.join(br, 'Daten')) == ['Bunny.stl'] and not s.info_lesen(br).get('platzhalter')
import json as _j
hp = modell('Matmire Makes', 'Hippo'); hf = os.path.join(hp, 'Daten', 'Hippo.3mf')
with zipfile.ZipFile(hf, 'w') as z:
    z.writestr('Metadata/project_settings.config', _j.dumps({'filament_colour': ['#AAAAAA', '#FFFFFF'], 'filament_type': ['PLA', 'PLA']}))
wuerfel = ''.join(f'<vertex x="{x}" y="{y}" z="{z}"/>' for x in (0, 20) for y in (0, 20) for z in (0, 20))
seiten = [(0,1,3),(0,3,2),(4,6,7),(4,7,5),(0,4,5),(0,5,1),(2,3,7),(2,7,6),(0,2,6),(0,6,4),(1,5,7),(1,7,3)]
with zipfile.ZipFile(hf, 'w') as z:
    z.writestr('Metadata/project_settings.config', _j.dumps({'filament_colour': ['#AAAAAA', '#FFFFFF'], 'filament_type': ['PLA', 'PLA'], 'sparse_infill_density': '100%'}))
    z.writestr('3D/3dmodel.model', '<model><resources><object id="1" type="model"><mesh><vertices>' + wuerfel + '</vertices><triangles>' + ''.join(f'<triangle v1="{a}" v2="{b}" v3="{c}"/>' for a, b, c in seiten) + '</triangles></mesh></object></resources><build><item objectid="1"/></build></model>')
fil = s.filamente_aus_3mf(hf); f1, x1 = s.slice_ergaenzen(hp, hf, fil); assert x1 == {'slicen': True}
for _ in range(50):
    if (hp, hf) not in s.SLICE_LAUF: break
    time.sleep(0.1)
f2, x2 = s.slice_ergaenzen(hp, hf, fil)
assert x2['gramm_gesamt'] == 10 and x2['geschaetzt'] and x2['sekunden'] > 0, x2  # 8 cm³ voll × 1,24 g
f2 = [dict(x, gramm=40) for x in f2]
ab = s.lager_abgleich(f2, [{'name': 'Grau', 'material': 'PLA', 'hex': '#aaaaaa', 'id': '', 'bestand': 900, 'preis_kg': 20.0}])
assert ab[0]['lager']['preis_kg'] == 20.0
bv = modell('Matmire Makes', 'Beaver'); s.info_setzen(bv, url='https://cults3d.com/beaver', platzhalter=True)
dl = os.path.join(os.environ['SUCHE_LOKAL'], 'DsCLoud-Downloads', 'jd'); os.makedirs(dl, exist_ok=True)
open(os.path.join(dl, 'MMM_Beaver_v01.zip'), 'wb').write(b'PKzip'); open(os.path.join(dl, 'Beaver.zip'), 'wb').write(b'x')
s.such_index_bauen(); time.sleep(0.5); s.downloads_zuordnen()
assert os.listdir(os.path.join(bv, 'Daten')) == ['MMM_Beaver_v01.zip'] and os.path.exists(os.path.join(dl, 'MMM_Beaver_v01.zip'))
rd = modell('Matmire Makes', 'Reindeer'); s.info_setzen(rd, url='https://cults3d.com/reindeer', platzhalter=True)
ord_ = os.path.join(os.environ['SUCHE_LOKAL'], 'DsCLoud-Downloads', 'JDownloader', 'MMM_Reindeer_p', 'STL'); os.makedirs(ord_, exist_ok=True)
open(os.path.join(ord_, 'Body.stl'), 'wb').write(b'solid'); open(os.path.join(ord_, 'Antler.stl'), 'wb').write(b'solid a')
os.makedirs(os.path.join(os.environ['SUCHE_LOKAL'], 'DsCLoud-Downloads', 'Filme', 'Reindeer'), exist_ok=True)
open(os.path.join(os.environ['SUCHE_LOKAL'], 'DsCLoud-Downloads', 'Filme', 'Reindeer', 'Head.stl'), 'wb').write(b'x')
s.such_index_bauen(); time.sleep(0.5); s.downloads_zuordnen()
assert sorted(os.listdir(os.path.join(rd, 'Daten'))) == ['Antler.stl', 'Body.stl'], os.listdir(os.path.join(rd, 'Daten'))  # ausgepackter Ordner MMM_…_p
s.designer_patreon_fotos = lambda g=None: None
jd = os.path.join(os.environ['SUCHE_LOKAL'], 'DsCLoud-JDownloader'); os.makedirs(jd, exist_ok=True)
open(os.path.join(jd, 'MMM_Sloth_R.zip'), 'wb').write(b'PKs'); open(os.path.join(jd, 'MMM_Beaver_v02.zip'), 'wb').write(b'PKb2')
open(os.path.join(dl, 'MMM_Koala.zip'), 'wb').write(b'PKk')
s.such_index_bauen(); time.sleep(0.5); s.downloads_zuordnen()
sl = os.path.join(s.DATEN, 'Matmire Makes', 'Sloth')
assert os.listdir(os.path.join(sl, 'Daten')) == ['MMM_Sloth_R.zip'] and s.info_lesen(sl)['titel'] == 'Sloth'  # neu angelegt
assert not os.path.exists(os.path.join(s.DATEN, 'Matmire Makes', 'Koala'))  # nur aus dem JDownloader-Ordner
assert os.listdir(os.path.join(bv, 'Daten')) == ['MMM_Beaver_v01.zip']  # vorhandenes Modell bleibt wie es ist
fx = os.path.join(jd, 'MMMini_Fox_p'); os.makedirs(fx, exist_ok=True)
open(os.path.join(fx, 'MMMini_Fox_v01.stl'), 'wb').write(b'f1'); open(os.path.join(fx, 'MMMini_Fox_keychain_v01.stl'), 'wb').write(b'f2')
s.such_index_bauen(); time.sleep(0.5); s.downloads_zuordnen()
assert sorted(os.listdir(os.path.join(s.DATEN, 'Matmire Makes', 'Mini Fox', 'Daten'))) == ['MMMini_Fox_keychain_v01.stl', 'MMMini_Fox_v01.stl']
assert not os.path.exists(os.path.join(s.DATEN, 'Matmire Makes', 'Mini Fox keychain'))  # der Ordner ist das Modell
os.remove(os.path.join(s.DATEN, 'Matmire Makes', '.jd-aufgeteilt-1'))
bb = modell('Matmire Makes', 'Beaver Body'); s.info_setzen(bb, titel='Beaver Body', quelle='JDownloader')
open(os.path.join(bb, 'Daten', 'MMM_Beaver_Body_v01.stl'), 'wb').write(b'bb')
s.jd_aufgeteilt_zusammenlegen()
assert not os.path.exists(bb) and 'MMM_Beaver_Body_v01.stl' in os.listdir(os.path.join(bv, 'Daten'))
print('ENTPACK OK', bool(s.entpacker_programm()))
"""


def modelbrowser_entpacken_pruefen():
    """ModelBrowser: Archive (ZIP, 7z) in Modellen auspacken, 3D Sets auslassen, lose Archive dem passenden Modell zuordnen."""
    tmp = tempfile.mkdtemp()
    try:
        e = subprocess.run([sys.executable, "-B", "-c", ENTPACK_TEST], cwd=os.path.join(REPO, "modelbrowser"), capture_output=True, text=True, timeout=120,
                           env=dict(os.environ, DATEN=os.path.join(tmp, "daten"), SUCHE_LOKAL=os.path.join(tmp, "suche")))
        pruefe("ModelBrowser: Archive auspacken und zuordnen", "ENTPACK OK" in e.stdout, e.stdout[-300:] + e.stderr[-800:])
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


CLAUDE_TEST = r"""
import json, os, threading, time, urllib.request, urllib.error
import server as s
os.makedirs(os.path.join(s.DATEN, "Matmire Makes", "Beaver", "Daten"), exist_ok=True)
s.info_setzen(os.path.join(s.DATEN, "Matmire Makes", "Beaver"), platzhalter=True, titel="Beaver")
os.makedirs(os.path.join(s.SUCHE_LOKAL, "DsCLoud-Downloads", "jd"), exist_ok=True)
open(os.path.join(s.SUCHE_LOKAL, "DsCLoud-Downloads", "jd", "Beaver_files.zip"), "wb").write(b"PK" + b"x" * 50)
s.such_index_bauen()
srv = s.StillerServer(("127.0.0.1", 0), s.H)
threading.Thread(target=srv.serve_forever, daemon=True).start()
def mb(**a):
    r = urllib.request.Request(f"http://127.0.0.1:{srv.server_port}/api/claude", data=json.dumps(a).encode(), method="POST")
    return json.loads(urllib.request.urlopen(r, timeout=10).read())
assert mb(w="uebersicht")["plattformen"][0]["plattform"] == "Matmire Makes"
assert mb(w="modelle", text="beaver")["modelle"][0]["platzhalter"] is True
t = mb(w="nas_suchen", text="beaver")["treffer"]
assert t and t[0]["name"] == "Beaver_files.zip", t
assert [e["name"] for e in mb(w="nas_ordner", pfad="DsCLoud-Downloads/jd")["eintraege"]] == ["Beaver_files.zip"]
q = os.path.relpath(t[0]["pfad"], s.SUCHE_LOKAL)
assert mb(w="nas_kopieren", quelle=q, plattform="Matmire Makes", modell="Beaver")["ok"]
m = mb(w="modell", plattform="Matmire Makes", modell="Beaver")
assert [d["name"] for d in m["dateien"]] == ["Beaver_files.zip"] and not m["info"].get("platzhalter"), m
assert any("Beaver_files.zip" in z for z in mb(w="protokoll", suche="beaver")["zeilen"])
try:
    mb(w="nas_ordner", pfad="../..")
    raise SystemExit("Pfad außerhalb nicht abgelehnt")
except urllib.error.HTTPError as e:
    assert e.code == 400
assert s.claude_ip_ok("172.18.0.1") and not s.claude_ip_ok("192.168.1.99")
s.CLAUDE_IPS.clear(); s.CLAUDE_IPS.add("10.0.0.1")
try:
    mb(w="uebersicht")
    raise SystemExit("fremde Adresse nicht abgelehnt")
except urllib.error.HTTPError as e:
    assert e.code == 403
html_ = ('<h2>Bilder</h2><ul><li><img alt="MMM_Fox-2-copy.jpg"> MMM_Fox-2-copy.jpg Fox</li></ul><dl><dt>3D design format</dt><dd><ul>'
         '<li>MMM_GuineaPig_v01c.zip<ul><li>Multicolor_Files/MMM_GuineaPig_6Color_v01_prusa.3mf</li>'
         '<li>MMM_GuineaPig_Body_v01.stl</li><li>_MMM_License_.pdf</li></ul></li></ul></dd></dl>')
li = s.cults_dateiliste_lesen(html_)
assert li == [{"name": "MMM_GuineaPig_v01c.zip", "inhalt": ["MMM_GuineaPig_6Color_v01_prusa.3mf", "MMM_GuineaPig_Body_v01.stl", "_MMM_License_.pdf"]}], li
gp = os.path.join(s.DATEN, "Matmire Makes", "Guinea Pig"); os.makedirs(os.path.join(gp, "Daten"))
assert s.cults_vergleich(gp, li)["status"] == "leer"
import zipfile as zf
with zf.ZipFile(os.path.join(gp, "Daten", "MMM_GuineaPig_v00b.zip"), "w") as z:
    z.writestr("MMM_GuineaPig_Body_v00.stl", "x")
v = s.cults_vergleich(gp, li)
assert v["status"] == "andere Dateien" and v["anders"] == ["MMM_GuineaPig_Body_v01.stl"] and v["fehlt"] == ["MMM_GuineaPig_6Color_v01_prusa.3mf"], v
os.makedirs(os.path.join(s.SUCHE_LOKAL, "DsCLoud-Downloads", "gp"), exist_ok=True)
open(os.path.join(s.SUCHE_LOKAL, "DsCLoud-Downloads", "gp", "MMM_GuineaPig_v01c.zip"), "wb").write(b"PKneu")
s.such_index_bauen(); time.sleep(0.3)
assert s.cults_nas_holen(gp, li, v) == 1 and s.cults_vergleich(gp, li)["status"] == "vollständig"
with zf.ZipFile(os.path.join(gp, "Daten", "MMM_GuineaPig_v00b.zip"), "a") as z:
    z.writestr("MMM_GuineaPig_6Color_v01_prusa.3mf", "y")
s.cults_abfrage = lambda q, z=None: {"creation": {"blueprints": [{"fileName": "MMM_X_v02.zip", "position": 2}, {"fileName": "MMM_X_v01.zip", "position": 1}]}} if 'slug:"x-flexi"' in q else {}
s.time.sleep = lambda t: None
assert [x["name"] for x in s.cults_dateien_api("https://cults3d.com/de/modell-3d/spiel/x-flexi")] == ["MMM_X_v01.zip", "MMM_X_v02.zip"]
kuh = os.path.join(s.DATEN, "Matmire Makes", "Dairy Cow"); os.makedirs(os.path.join(kuh, "Daten"))
with zf.ZipFile(os.path.join(kuh, "Daten", "MMM_DairyCow_p.zip"), "w") as z:
    z.writestr("_Multicolor3MF_Prusa/MMM_DairyCow_Multicolor_v02_prusa.3mf", "x"); z.writestr("MMM_DairyCow_Body_v02.stl", "x")
assert s.cults_vergleich(kuh, [{"name": "MMM_DairyCow_v02c.zip", "inhalt": []}])["status"] == "vollständig"
assert s.cults_vergleich(kuh, [{"name": "MMM_DairyCow_v03c.zip", "inhalt": []}])["status"] == "andere Version"
pgm = os.path.join(s.DATEN, "Matmire Makes")
ta = os.path.join(pgm, "Tarantula"); os.makedirs(os.path.join(ta, "Bilder")); os.makedirs(os.path.join(ta, "Daten"))
s.info_setzen(ta, titel="Tarantula", url="https://www.myminifactory.com/object/tarantula")
open(os.path.join(ta, "Bilder", "0web_01.jpg"), "wb").write(b"alt")
tm = os.path.join(pgm, "Tarantula Magnet"); os.makedirs(tm); s.info_setzen(tm, titel="Tarantula Magnet", url="https://patreon.com/x")
def _anr(o, c):
    open(os.path.join(o, "Bilder", "0web_01.jpg"), "wb").write(b"cults"); s.info_setzen(o, url=c["url"], titel="Tarantula", beschreibung="<p>Text</p>"); return 1
s.cults_anreichern = _anr
c_ = [{"nameEn": "Tarantula, articulated figure, snap fit", "name": "Vogelspinne", "url": "https://cults3d.com/de/modell-3d/kunst/tarantula"}]
assert s.cults_verknuepfen("Matmire Makes", pgm, c_) == 1
i_ = s.info_lesen(ta)
assert i_["url"].startswith("https://cults3d") and i_["url_vorher"].endswith("tarantula") and i_["beschreibung"]
assert open(os.path.join(ta, "Bilder", "0web_01.jpg"), "rb").read() == b"cults" and not os.path.exists(os.path.join(ta, "Bilder", ".vor_cults"))
assert "cults_url" not in s.info_lesen(tm)  # Magnet bleibt
assert s.cults_verknuepfen("Matmire Makes", pgm, c_) == 0  # nur einmal
v_ = s.cults_vergleich(kuh, [{"name": "MMM_DairyCow_v02c.zip", "inhalt": ["MMM_DairyCow_Body_v02.stl", "MMM_DairyCow_Tail_v02.stl", "Guide.pdf"]}])
assert v_["fehlt"] == ["MMM_DairyCow_Tail_v02.stl"], v_
assert s.allgemeine_datei("MMM__Tool_ConnectorHelper_v01.stl") and s.allgemeine_datei("_MMM_License_.pdf") and not s.allgemeine_datei("MMM_Deer_Body_v01.stl")
de = os.path.join(pgm, "Deer"); os.makedirs(os.path.join(de, "Daten")); open(os.path.join(de, "Daten", "MMM__Tool_ConnectorHelper_v01.stl"), "wb").write(b"x")
s.hilfsdatei_aufraeumen()
assert not os.listdir(os.path.join(de, "Daten")) and s.info_lesen(de)["platzhalter"]
eb = os.path.join(pgm, "PolarBear"); os.makedirs(os.path.join(eb, "Daten"))
nz = os.path.join(s.SAMMLUNG_LOKAL, "Matmire Makes"); os.makedirs(nz, exist_ok=True)
with zf.ZipFile(os.path.join(nz, "MMM_PolarBear_v02.zip"), "w") as z:
    z.writestr("MMM_PolarBear_Body_v02.stl", "x")
s.info_setzen(eb, nas=[{"name": "MMM_PolarBear_v02.zip", "pfad": "/3DModelle/Matmire Makes/MMM_PolarBear_v02.zip"}])
assert s.cults_vergleich(eb, [{"name": "MMM_PolarBear_v02c.zip", "inhalt": ["MMM_PolarBear_Body_v02.stl"]}])["status"] == "vollständig"
pv = s.cults_vergleich(eb, [{"name": "MMM_PolarBear_v03c.zip", "inhalt": ["MMM_PolarBear_Body_v03.stl", "MMM_PolarBear_Multi_v03_prusa.3mf"]}])
assert pv["anzeige"] == "alt" and pv["ist_je"] == {"MMM_PolarBear_Body_v03.stl": "v02"} and pv["soll"] == "v03" and pv["ist"] == "v02", pv
assert s.cults_vergleich(kuh, [{"name": "MMM_DairyCow_v02c.zip", "inhalt": []}])["anzeige"] == "ok"
assert s.titel_kern("MMMini Sloth + Santa Hat (v02)", "Matmire Makes") == s.titel_kern("MMMini Sloth mini sloth santa", "Matmire Makes") == frozenset({"mini", "sloth"})
assert s.titel_kern("Mini Sloth Magnet", "Matmire Makes") != s.titel_kern("MMMini Sloth (v02)", "Matmire Makes")
ms = os.path.join(pgm, "MMMini Sloth mini sloth santa"); os.makedirs(ms); s.info_setzen(ms, titel="MMMini Sloth mini sloth santa", url="https://www.patreon.com/x")
s.PATREON_KAMPAGNE["Matmire Makes"] = "1"
s.patreon_beitraege = lambda k: [{"text": '<p>-<a href="https://cults3d.com/en/3d-model/art/mmmini-sloth?ref=x" rel="nofollow">MMMini Sloth + Santa Hat (v02)</a> (w/3mf)</p>'}]
assert s.patreon_cults_verknuepfen() == 1 and s.info_lesen(ms)["cults_url"] == "https://cults3d.com/en/3d-model/art/mmmini-sloth"
for n_, z_ in (("Axolotl magnet 75 10x2", "alt.stl"), ("BonusFiles", "MMM_Bonus.zip")):
    os.makedirs(os.path.join(pgm, n_, "Daten"), exist_ok=True); open(os.path.join(pgm, n_, "Daten", z_), "wb").write(b"x")
os.makedirs(os.path.join(pgm, "Axolotl magnet 10x2 b", "Daten")); open(os.path.join(pgm, "Axolotl magnet 10x2 b", "Daten", "b.stl"), "wb").write(b"y")
s.bonus_liste_laden = lambda: [{"name": "Axolotl Magnet", "version": "v05", "id": "ID1", "alt": ["Axolotl magnet 75 10x2", "Axolotl magnet 10x2 b"]},
                               {"name": "MMMini Jackalopes", "version": "v01", "id": "ID2", "alt": []}]
def _gdr(fid, ordner):
    n = {"ID1": "MMM_Axolotl_Magnet_v05.zip", "ID2": "MMMini_Jackalopes_v01.zip"}[fid]; open(os.path.join(ordner, n), "wb").write(b"z"); return n
s.gdr_datei_laden = _gdr
s.designer_patreon_fotos = lambda g=None: None
open(os.path.join(nz, "MMM_BonusFiles Magnets Part 1.rar"), "wb").write(b"r")
s.bonus_aufbauen()
zu_ = s.json_lesen(os.path.join(s.DATEN, ".zuordnung.json")) or {}
assert zu_.get("/3DModelle/Matmire Makes/MMM_BonusFiles Magnets Part 1.rar") == s.NAS_WEG, zu_
assert s.bonus_sammel_ausblenden("Matmire Makes") == 0  # schon eingetragen: nichts doppelt
am = os.path.join(pgm, "Axolotl Magnet")
assert sorted(os.listdir(os.path.join(am, "Daten"))) == ["MMM_Axolotl_Magnet_v05.zip", "alt.stl", "b.stl"], os.listdir(os.path.join(am, "Daten"))
assert not os.path.exists(os.path.join(pgm, "Axolotl magnet 75 10x2")) and not os.path.exists(os.path.join(pgm, "BonusFiles"))
ia = s.info_lesen(am); assert ia["titel"] == "Axolotl Magnet" and ia["bonus"]["datei"] == "MMM_Axolotl_Magnet_v05.zip" and ia["cults_abgleich"]["anzeige"] == "ok"
assert os.listdir(os.path.join(pgm, "MMMini Jackalopes", "Daten")) == ["MMMini_Jackalopes_v01.zip"]
s.gdr_datei_laden = lambda fid, o: (_ for _ in ()).throw(SystemExit("nicht nochmal laden"))
s.bonus_aufbauen()
def _drive(url, m):
    s.claude_api("drive_datei", {"url": url, "plattform": "Matmire Makes", "modell": m})
    [t.join(10) for t in s.threading.enumerate() if t.name == "claude-drive"]
def _gdr2(fid, ordner):
    if fid == "KAPUTT00001": raise ValueError("gesperrt")
    n = {"DATEI000001": "MMM_Otter_v01.zip", "DATEI000002": "boese.exe"}[fid]; open(os.path.join(ordner, n), "wb").write(b"z"); return n
s.gdr_datei_laden = _gdr2
_pb, _pa = s.patreon_beitraege, s.patreon_anreichern
s.patreon_beitraege = lambda k: [{"titel": "Early Release: Otter!!", "url": "https://www.patreon.com/o"}]
s.patreon_anreichern = lambda o, b: s.info_setzen(o, url=b["url"]) or 1
_drive("https://drive.google.com/uc?export=download&id=DATEI000001", "Otter")
ot = os.path.join(pgm, "Otter")
assert os.listdir(os.path.join(ot, "Daten")) == ["MMM_Otter_v01.zip"] and s.info_lesen(ot)["url"] == "https://www.patreon.com/o"
_drive("https://drive.google.com/file/d/DATEI000002/view", "Boese"); _drive("https://drive.google.com/uc?id=KAPUTT00001", "Kaputt")
assert not os.path.exists(os.path.join(pgm, "Boese")) and not os.path.exists(os.path.join(pgm, "Kaputt"))
try: _drive("https://example.com/uc?id=DATEI000001", "Fremd"); raise SystemExit("fremder Link angenommen")
except ValueError: pass
def _imp(url):
    s.AUFTRAEGE["dr"] = {"id": "dr", "status": "läuft"}; s.importieren("dr", url); return s.AUFTRAEGE.pop("dr")
def _gdr3(fid, ordner):
    n = {"DATEI000001": "MMM_Otter_v01.zip", "DATEI000003": "MMM_Seal_p.zip", "DATEI000004": "Halter_Lampe.stl", "DATEI000005": "boese.exe"}[fid]
    open(os.path.join(ordner, n), "wb").write(b"z"); return n
s.gdr_datei_laden = _gdr3
e_ = _imp("https://drive.google.com/uc?export=download&id=DATEI000003")
assert (e_["status"], e_["plattform"], e_["modell"]) == ("fertig", "Matmire Makes", "Seal"), e_
e_ = _imp("https://drive.google.com/uc?export=download&id=DATEI000001")
assert e_["modell"] == "Otter" and "schon da" in e_["schritt"] and len(os.listdir(os.path.join(ot, "Daten"))) == 1, e_
e_ = _imp("https://drive.google.com/file/d/DATEI000004/view?usp=sharing")
assert e_["plattform"] == "Google Drive" and os.path.exists(os.path.join(s.pfad("Google Drive", e_["modell"]), "Daten", "Halter_Lampe.stl")), e_
assert _imp("https://drive.google.com/uc?id=DATEI000005")["status"] == "fehler"
assert not s.GDR_DATEI_LINK.match("https://drive.google.com/drive/folders/WURZEL00001")
s.patreon_beitraege, s.patreon_anreichern = _pb, _pa
s.AUFTRAEGE["kb1"] = {"id": "kb1", "status": "läuft"}
s.seite_import_auftrag("kb1", ('<html><head><title>Christmas Star | Printables.com</title><meta property="og:title" content="Christmas Star">'
    '<link rel="canonical" href="https://www.printables.com/model/334569-christmas-star"></head><body>' + "x" * 600 + '</body></html>').encode())
assert s.AUFTRAEGE["kb1"]["status"] == "fertig" and s.AUFTRAEGE["kb1"]["plattform"] == "Printables", s.AUFTRAEGE["kb1"]
assert ("POST", "/api/import_seite") in s.OFFEN and ("PUT", "/api/import_seite") in s.OFFEN
assert ("PUT", "/api/import_datei") in s.OFFEN
za = s.pfad("3D Sets", "Lambo Off Road"); zb = s.pfad("Cults 3D", "RC Car Lambo")
for o_, d_ in ((za, "Daten"), (za, "Bilder"), (zb, "Bilder")):
    os.makedirs(os.path.join(o_, d_), exist_ok=True)
open(os.path.join(za, "Daten", "guide.pdf"), "wb").write(b"%PDF")
open(os.path.join(za, "Bilder", "nas_01.jpg"), "wb").write(b"j")
open(os.path.join(zb, "Bilder", "0web_01.jpg"), "wb").write(b"w")
open(os.path.join(zb, "seite.html"), "w").write("<html/>")
s.info_setzen(za, titel="Lambo", nas=[{"pfad": "/RC-Modelle/3DSets/lambo.zip", "name": "lambo.zip"}])
s.info_setzen(zb, titel="RC Car Lambo", url="https://cults3d.com/de/modell-3d/lambo", platzhalter=True)
zr = s.claude_api("zusammenlegen", {"von_plattform": "3D Sets", "von_modell": "Lambo Off Road", "ziel_plattform": "Cults 3D",
                                    "ziel_modell": "RC Car Lambo", "neu_plattform": "MRPAULM"})
zo = s.pfad("MRPAULM", "RC Car Lambo"); zi_ = s.info_lesen(zo)
assert zr["plattform"] == "MRPAULM" and not os.path.exists(za) and not os.path.exists(zb), zr
assert os.path.exists(os.path.join(zo, "Daten", "guide.pdf")) and os.path.exists(os.path.join(zo, "seite.html"))
assert not os.path.exists(os.path.join(zo, "Bilder", "nas_01.jpg")) and zi_["url"].startswith("https://cults3d") and not zi_.get("platzhalter")
assert s.json_lesen(os.path.join(s.DATEN, ".zuordnung.json"))["/RC-Modelle/3DSets/lambo.zip"] == ["MRPAULM", "RC Car Lambo"]
with zf.ZipFile(os.path.join(zo, "Daten", "lambo tg.zip"), "w") as z:
    z.writestr("Chassis/Box.stl", "solid b")
zi2 = s.claude_api("zip_inhalt", {"plattform": "MRPAULM", "modell": "RC Car Lambo", "datei": "lambo tg.zip"})
assert zi2["anzahl"] == 1 and zi2["inhalt"][0]["name"] == "Box.stl", zi2
assert s.claude_api("datei_weg", {"plattform": "MRPAULM", "modell": "RC Car Lambo", "datei": "lambo tg.zip"})["ok"]
assert not os.path.exists(os.path.join(zo, "Daten", "lambo tg.zip"))
os.makedirs(os.path.join(s.DATEN, ".tmp"), exist_ok=True)
tz = os.path.join(s.DATEN, ".tmp", "kb-zip")
with zf.ZipFile(tz, "w") as z:
    z.writestr("Star Ray.stl", "solid x")
p_, m_, n_ = s.datei_import(tz)
assert (p_, n_) == ("Printables", "Christmas Star.zip") and os.path.exists(os.path.join(s.pfad(p_, m_), "Daten", n_)), (p_, m_, n_)
t3 = os.path.join(s.DATEN, ".tmp", "kb-3mf")
with zf.ZipFile(t3, "w") as z:
    z.writestr("3D/3dmodel.model", "<model/>")
assert s.datei_import(t3, "Frame.3mf")[2] == "Frame.3mf"
s.json_schreiben(s.LETZTER_IMPORT, {"p": "Printables", "m": m_, "zeit": 1})
open(tz, "wb").write(b"solid y")
try: s.datei_import(tz); assert False, "abgelaufenes Ziel angenommen"
except ValueError: pass
assert 0 < s.speicher_mb() < s.SPEICHER_GRENZE_MB and not s.speicher_zu_voll()
s.SPEICHER_GRENZE_MB = 1
assert s.speicher_zu_voll()
s.cults_dateien_abgleich = lambda: (_ for _ in ()).throw(SystemExit("Abgleich trotz vollem Speicher"))
s.time.sleep = lambda t: (_ for _ in ()).throw(KeyboardInterrupt()) if t == 86400 else None
s.bonus_aufbauen = s.patreon_cults_verknuepfen = lambda: None
try: s.cults_abgleich_schleife()
except KeyboardInterrupt: pass
print("CLAUDE OK")
"""


PRINTABLES_TEST = r"""
import json, os
import server as s
def m(nr, name, kat="RC & Robotics", preis=None):
    return {"id": nr, "name": name, "slug": s.printables_kern(name)[:50], "price": preis, "user": {"publicUsername": "Jan Kolář"},
            "category": {"path": [{"nameEn": "Hobby & Makers"}, {"nameEn": kat}]}, "image": {"filePath": "media/prints/x/a.png"}}
liste = [m("11", "Bus Upgrade for 3D SETS Model 7 (Buggy) - v1"), m("12", "Lampenschirm", "Home"), m("13", "Teurer Anhänger", preis="5.00"),
         m("14", "Max Team Grill"), m("15", "3D Sets Kalender", "Other Ideas"), m("16", "Sehr langer Name fuer ein Teil mit mehr als fuenfzig Zeichen im Link")]
kopf = '<html><head><title>Jan Kolář | Printables.com</title><link rel="canonical" href="https://www.printables.com/@jan_1/models"/></head><body>'
seite = kopf + '<script type="application/json" data-sveltekit-fetched>' + json.dumps({"status": 200, "body": json.dumps({"data": {"userModels": {"items": liste}, "x": None}})}) + "</script></body></html>"
n, l = s.printables_designer_lesen(seite)
assert n == "Jan Kolář" and [x["id"] for x in l if x["rc"]] == ["11", "13", "14", "15", "16"], (n, l)
karten = kopf + '<article class="card"><a href="/model/21-rad"><img src="https://media.printables.com/media/prints/r.webp"></a><h3><a href="/model/21-rad">Rad 3D Sets</a></h3></article></body></html>'
n2, l2 = s.printables_designer_lesen(karten)
assert n2 == "Jan Kolář" and l2 == [{"id": "21", "slug": "rad", "name": "Rad 3D Sets", "preis": None, "bild": "https://media.printables.com/media/prints/r.webp", "rc": True}], l2
assert all(s.PR_RC_RE.search(x) for x in ("Two-Part Rim for Casadio's Delta", "Rancher light reflector lens", "Mogster 4x4 Overland Bed")) and not s.PR_RC_RE.search("Lampenschirm")
modellseite = '<html><head><title>Bus | Printables.com</title><meta property="og:title" content="Bus Upgrade for 3D SETS Model 7 (Buggy) - v1"><link rel="canonical" href="https://www.printables.com/model/11-bus"></head><body>' + "x" * 600 + "</body></html>"
assert s.printables_designer_lesen(modellseite) is None
alt = s.pfad("Printables", "Mein Grill"); os.makedirs(alt); s.info_setzen(alt, titel="Mein Grill", url="https://www.printables.com/model/14-grill")
geladen = []
s.bilder_laden = lambda urls, ziel: geladen.extend(urls) or len(urls)
s.AUFTRAEGE["d"] = {"id": "d", "status": "läuft"}
s.seite_import_auftrag("d", seite.encode())
a = s.AUFTRAEGE["d"]
assert a["status"] == "fertig" and a["plattform"] == "Jan Kolář" and "3 Modelle angelegt, 1 schon da" in a["schritt"], a
g = s.pfad("Jan Kolář")
assert len(os.listdir(g)) == 3 and len(geladen) == 3 and not os.path.exists(s.LETZTER_IMPORT), os.listdir(g)
assert all(s.info_lesen(os.path.join(g, x))["platzhalter"] for x in os.listdir(g))
s.seite_import_auftrag("d", seite.encode())
assert "0 Modelle angelegt, 4 schon da" in s.AUFTRAEGE["d"]["schritt"], s.AUFTRAEGE["d"]  # nichts doppelt
s.seite_import_auftrag("d", modellseite.encode())
assert s.AUFTRAEGE["d"]["plattform"] == "Jan Kolář" and len(os.listdir(g)) == 3, s.AUFTRAEGE["d"]  # füllt den Eintrag, kein zweites Modell
q = os.path.join(os.environ["SUCHE_LOKAL"], "Downloads"); os.makedirs(q)
namen = ["bus-upgrade-for-3d-sets-model-7-buggy-v1-model_files.zip", s.printables_kern(liste[5]["name"]) + "-model_files (1).zip", "fremd-model_files.zip", "papierkorb-bus-model_files.zip"]
for x in namen:
    open(os.path.join(q, x), "wb").write(b"PK")
s.SUCH_INDEX["liste"] = [(os.path.join(q, x), x, 2, x.startswith("papierkorb")) for x in namen]
assert s.printables_dateien_zuordnen() == 2
da = {x: os.listdir(os.path.join(g, x, "Daten")) for x in os.listdir(g)}
assert sorted(len(v) for v in da.values()) == [0, 1, 1], da
assert s.printables_dateien_zuordnen() == 0
for n_, w_ in (("Alt", {"version_schluessel": "x", "version": "v1.0.3", "eigene_version": "v1.0.0", "eigene_veraltet": True, "nas": [{"name": "a.zip"}]}),
               ("Neu", {"version_schluessel": "x", "version": "v1.0.3", "eigene_version": "v1.0.3", "nas": [{"name": "b.zip"}]}),
               ("Ohne", {"version_schluessel": "x", "version": "v1.0.3", "nas": [{"name": "c.zip"}]}),
               ("Leer", {"version_schluessel": "x", "version": "v1.0.3", "update": True})):
    o_ = s.pfad("3D Sets", n_); os.makedirs(o_); s.info_setzen(o_, titel=n_, **w_)
u_ = s.claude_api("updates", {})
assert [x["modell"] for x in u_["neuer"]] == ["Alt"] and [x["modell"] for x in u_["eigene_version_unbekannt"]] == ["Ohne"], u_
assert u_["plattformen"]["3D Sets"] == {"modelle": 4, "geprueft": 4, "neuer": 1}, u_["plattformen"]
print("PRINTABLES OK")
"""


def modelbrowser_printables_pruefen():
    """ModelBrowser: Designer-Seite von Printables → Sammlung mit fehlenden Modellen, Dateien von der NAS dazu."""
    tmp = tempfile.mkdtemp()
    try:
        e = subprocess.run([sys.executable, "-B", "-c", PRINTABLES_TEST], cwd=os.path.join(REPO, "modelbrowser"), capture_output=True, text=True, timeout=120,
                           env=dict(os.environ, DATEN=os.path.join(tmp, "daten"), SUCHE_LOKAL=os.path.join(tmp, "suche"), SAMMLUNG_LOKAL=os.path.join(tmp, "samml")))
        pruefe("ModelBrowser: Printables-Designer einlesen", "PRINTABLES OK" in e.stdout, e.stdout[-300:] + e.stderr[-800:])
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


UPDATES_TEST = r"""
import os
import server as s
def seite(*e, adresse="doppler"):
    return ('<html><head><link rel="canonical" href="https://3dsets.com/product/%s/" /></head><body><div class="product-changelog text">' % adresse +
            "".join('<h3>%s <small>%s</small></h3>\n<ul>\n<li>Teil &amp; Platte</li>\n</ul>' % x for x in e) + '</div></div><h3>Reviews</h3></body></html>')
alt = '<div class="product-changelog"><div class="changelog-item"><h6>22. 10. 2026</h6><p>Model 23: Doppler v1.0.0</p><ul><li>release</li></ul></div></div>'
assert s.changelog_3dsets(alt) == [{"datum": "22.10.2026", "name": "Model 23: Doppler v1.0.0", "version": "v1.0.0", "notizen": ["release"]}], s.changelog_3dsets(alt)
neu = seite(("1.0.0", "22. 10. 2026"), ("1.0.1", "11. 11. 2026"))
c = s.changelog_3dsets(neu)
assert [(x["name"], x["version"], x["datum"], x["notizen"]) for x in c] == [("1.0.1", "v1.0.1", "11.11.2026", ["Teil & Platte"]), ("1.0.0", "v1.0.0", "22.10.2026", ["Teil & Platte"])], c
assert s.version_3dsets_neuer("Model 23: Doppler v1.0.0|22.10.2026", c) and not s.version_3dsets_neuer("Model 23: Doppler v1.0.1|11.11.2026", c)
# derselbe Stand unter neuer Nummer oder mit neuem Datum ist kein Update, ein zweiter Eintrag vom selben Tag schon
w1, w2 = s.changelog_3dsets(seite(("1.1.0", "7. 4. 2022"))), s.changelog_3dsets(seite(("1.1.0", "7. 4. 2022"), ("1.0.0", "7. 4. 2022")))
assert not s.version_3dsets_neuer("Wagon Upgrade for the Model 1 & 2 - v 1.0.0|07.04.2022", w1) and s.version_3dsets_neuer("Wagon v 1.0.0|07.04.2022", w2)
assert not s.version_3dsets_neuer("Model 23: Doppler v1.0.1|10.11.2026", c) and not s.version_3dsets_neuer("Model 23: Doppler v1.0.2|01.12.2026", c)
paket = s.changelog_3dsets(seite(("Torq 1.0.1", "30. 4. 2025"), ("Early Access Tech 1.0.1", "7. 2. 2025"), ("1.0.0", "31. 1. 2025")))
assert s.version_fuer(paket, ["Model_19_Hustle_Pack__19_v1.0.zip"]) == (1, 0, 0) and s.version_fuer(paket, ["Model_19_Torq_v1.0.0.zip"]) == (1, 0, 1)
assert s.version_anderswo("Doppler Eliminator", ["Model_23_Doppler_Eliminator_v1.0.2.zip", "Model_7_Buggy_v1.1.0.zip"]) == (1, 0, 2)
def modell(name, slug, version, eigene=None, datei=None, **w):
    o = s.pfad("3D Sets", name); os.makedirs(os.path.join(o, "Daten"))
    s.info_setzen(o, titel=name.replace("Model 23 ", "Model 23: "), url="https://3dsets.com/product/%s/" % slug, version_schluessel=version, eigene_version=eigene,
                  nas=[{"name": datei, "zeit": 1}] if datei else None, **w)
    return o
a = modell("Model 23 Doppler", "model-23-doppler", "Model 23: Doppler v1.0.0|22.10.2026", "v1.0.2", "Model_23_Doppler_Eliminator_v1.0.2.zip", update=True)
b = modell("Doppler Eliminator", "model-23-doppler-eliminator", "Model 23: Doppler Eliminator v1.0.1|05.11.2026")
d = modell("Model 22 Mogster", "model-22", "Model 22: Mogster v1.0.2|30.12.2025", "v1.0.0", "Model_22_Mogster_v1.0.0.zip")
f = modell("Wagon Upgrade", "wagon", "Wagon Upgrade - v 1.0.0|07.04.2022", update=True, neue_version={"version": "v1.1.0"})
e = modell("Model 7 Buggy", "model-7", "Model 7: Buggy v1.1.0|08.03.2021", "v1.1.0", "Model_7_Buggy_v1.1.0.zip")
seiten = {"model-23-doppler": neu, "model-23-doppler-eliminator": seite(("1.0.2", "11. 11. 2026"), adresse="doppler-eliminator"),
          "model-22": seite(("1.0.3", "1. 6. 2026"), adresse="mogster"), "model-7": seite(("1.1.0", "8. 3. 2021"), adresse="buggy"), "wagon": seite(("1.1.0", "7. 4. 2022"), adresse="wagon")}
s.text_holen = lambda u, timeout=40: seiten[u.rstrip("/").rsplit("/", 1)[-1]]
s.time.sleep = lambda t: None
gemeldet = []
s.melden = lambda *x: gemeldet.append(x)
assert s.updates_pruefen() == ["Model 22 Mogster (3D Sets, v1.0.3)"] and len(gemeldet) == 1 and "Mogster" in gemeldet[0][1] and "Doppler" not in gemeldet[0][1], gemeldet
assert not s.info_lesen(a).get("update") and s.info_lesen(a)["version"] == "v1.0.1" and s.info_lesen(a)["url"].endswith("/product/doppler/"), s.info_lesen(a)
assert not s.info_lesen(f).get("update") and not s.info_lesen(f).get("neue_version") and s.info_lesen(f)["version"] == "v1.1.0", s.info_lesen(f)
assert not s.info_lesen(b).get("update") and s.info_lesen(d)["update"] and s.info_lesen(d)["neue_version"]["version"] == "v1.0.3", s.info_lesen(d)
assert not s.info_lesen(e).get("update") and s.info_lesen(e)["version_schluessel"] == "1.1.0|08.03.2021"
seiten.update({"doppler": neu, "doppler-eliminator": seiten["model-23-doppler-eliminator"], "mogster": seiten["model-22"], "buggy": seiten["model-7"]})
assert s.updates_pruefen() == [] and len(gemeldet) == 1  # keine zweite Meldung
s.info_setzen(d, update=None)
assert len(s.updates_pruefen(leise=True)) == 1 and len(gemeldet) == 1  # Lauf von Hand über Claude: keine Handy-Meldung
s.json_holen = lambda u, timeout=40: [{"name": "Doppler", "description": "<p>Neu</p>"}] if u.endswith("slug=doppler") else []
s.bilder_ziehen = lambda *x: 0
p_, m_, _ = s.seite_ablegen(neu.encode(), "3D Sets", "Model 23 Doppler", url="https://3dsets.com/product/model-23-doppler/")
assert m_ == "Model 23 Doppler" and s.info_lesen(a)["titel"] == "Model 23: Doppler" and "Neu" in s.info_lesen(a)["beschreibung"], (m_, s.info_lesen(a))
k = s.pfad("Cults 3D", "Kipper"); os.makedirs(k); s.info_setzen(k, titel="Kipper", url="https://cults3d.com/de/modell-3d/spiel/kipper", nas=[{"name": "kipper_v01.zip", "zeit": 1700000000}])
def eigen(p, m, slug, *namen, **w):
    o = s.pfad(p, m); os.makedirs(os.path.join(o, "Daten"))
    s.info_setzen(o, titel=m, url="https://cults3d.com/de/modell-3d/kunst/" + slug, **w)
    for n in namen: open(os.path.join(o, "Daten", n), "wb").write(b"x")
    return o
kiste, alt_, ordner = eigen("Koza Design", "Kiste", "kiste", "KISTE.rar"), eigen("Matmire Makes", "Rochen", "rochen", "Rochen Body V1.stl"), \
    eigen("Flexi Factory", "Anubis", "anubis", nas=[{"name": "Anubis", "pfad": "/3DModelle/Anubis", "ordner": True, "zeit": 1, "inhalt": [{"name": "Anubis_XL.zip", "pfad": "/3DModelle/Anubis/Anubis_XL.zip"}]}])
eigen("Matmire Makes", "Weg", "gibt-es-nicht", "weg.stl")
cults = {"kipper": ["kipper_v02.zip"], "kiste": ["KISTE.zip"], "rochen": ["MMM_Rochen_v06c.zip"], "anubis": ["Anubis_XL.zip"]}
gefragt = []
def _cults(q, z=None):
    gefragt.append(q)
    slugs = s.re.findall(r'(m\d+):creation\(slug:"([^"]+)"', q)
    if any(x not in cults for _, x in slugs) and len(slugs) > 1: raise RuntimeError("Cults: Creation not found")
    return {a: {"updatedAt": "2026-05-01T10:00:00Z", "publishedAt": "2024-01-01T10:00:00Z", "blueprints": [{"fileName": n, "position": 1} for n in cults[x]]} if x in cults else None for a, x in slugs}
s.cults_abfrage = _cults
s.CULTS_INHALT.update({"rochen": ["Rochen_Body_v05.stl"]})
x = s.cults_pruefen()
assert x["geprueft"] == 5 and len(gefragt) == 6, (x["geprueft"], len(gefragt))  # erst alle zusammen, dann einzeln
bremse = ["Cults: Query rate limit exceeded", "Cults-Fehler 429"]
def _gebremst(q, z=None):
    if bremse: raise RuntimeError(bremse.pop())
    return _cults(q)
s.cults_abfrage = _gebremst
assert s.cults_stand(["kiste"])["kiste"]["dateien"] == ["KISTE.zip"] and not bremse  # Cults bremst: warten statt aufgeben
s.cults_abfrage = _cults
y = {a["modell"]: a for a in x["auffaellig"]}
assert y["Kipper"]["status"] == "andere Version" and y["Kipper"]["cults_geaendert"] == "2026-05-01" and y["Kipper"]["eigene_vom"].startswith("2023-11-1"), y
assert y["Weg"]["status"] == "nicht mehr auf Cults" and "Kiste" not in y, y  # RAR statt ZIP ist dieselbe Datei
assert y["Rochen"]["anzeige"] == "alt" and (y["Rochen"]["ist"], y["Rochen"]["soll"]) == ("v1", "v06"), y["Rochen"]
assert y["Anubis"]["status"] == "vollständig" and s.info_lesen(ordner)["cults_abgleich"]["anzeige"] == "ok", y["Anubis"]  # Datei im NAS-Ordner zählt
assert s.cults_liste_mit_inhalt([{"name": "MMM_Rochen_v05c.zip", "inhalt": []}], "rochen")[0]["inhalt"] == ["Rochen_Body_v05.stl"]
g_ = s.cults_vergleich(kiste, [{"name": "KISTE.3mf", "inhalt": []}, {"name": "DECKEL.stl", "inhalt": []}])
assert g_["gleich"] == ["KISTE.3mf"] and g_["fehlt"] == ["DECKEL.stl"] and g_["anzeige"] == "teil", g_
g_ = s.cults_vergleich(alt_, [{"name": "Rochen Body V1.3mf", "inhalt": []}])
assert g_["fehlt"] == ["Rochen Body V1.3mf"], g_  # STL ersetzt keine 3MF
for n, g in (("448 Skull", 10), ("449 Box", 20), ("450 Pilz", 30)):
    o = os.path.join(s.pfad("Uhrwerk", n), "Daten"); os.makedirs(o); open(os.path.join(o, n + ".stl"), "wb").write(b"x" * g)
import zipfile as zf_
z_ = os.path.join(kiste, "Daten", "Lampe.zip")
with zf_.ZipFile(z_, "w") as z: z.writestr("Hu##lse.stl", "x"); z.writestr("Fu##.stl", "x")
roh = open(z_, "rb").read().replace(b"Hu##lse.stl", b"Hu\xcc\x88lse.stl").replace(b"Fu##.stl", "Fuß.stl".encode()); open(z_, "wb").write(roh)
g_ = s.cults_vergleich(kiste, [{"name": "Hülse.stl", "inhalt": []}, {"name": "Fuß.stl", "inhalt": []}, {"name": "KISTE.zip.zip", "inhalt": []}])
assert g_["status"] == "vollständig", g_  # Umlaute aus Mac-Archiven, doppelte Endung
s.dbx_links = lambda: [{"name": "Freigabe", "url": "u"}]
baum = {"Freigabe": ["Modelle"], "Freigabe/Modelle": ["448 Skull", "449 Box", "450 Pilz", "451 Neu"]}
s.dbx_liste = lambda rel, endungen=(): {"ordner": [{"t": t, "rel": "dbx/" + rel + "/" + t} for t in baum.get(rel, [])], "dateien": []}
s.ordner_dateien = lambda rel: {"448 Skull": [("q", "448 Skull.stl", 10, "")], "449 Box": [("q", "449 Box.stl", 21, ""), ("q", "bild.jpg", 5, "")],
                                "450 Pilz": [("q", "umbenannt.stl", 30, "")], "451 Neu": [("q", "451 Neu.stl", 40, "")]}[rel.rsplit("/", 1)[-1]]
z = s.dropbox_pruefen()[0]
assert (z["sammlung"], z["ordner"], z["gleich"]) == ("Uhrwerk", 4, 2) and z["anders"] == [{"modell": "449 Box", "dateien": ["449 Box.stl"]}] and [n["modell"] for n in z["neu"]] == ["451 Neu"], z
s.alles_pruefen()
u, q_ = s.claude_api("updates", {}), s.claude_api("pruefung", {})
assert q_["laeuft"] is False and q_["cults"]["geprueft"] == 5 and q_["fehler"] == [] and len(q_["dropbox"]) == 1, q_
s.dbx_links = lambda: []
s.alles_pruefen("cults")
assert len(s.claude_api("pruefung", {})["dropbox"]) == 1  # nur Cults neu, der Rest bleibt stehen
assert [(y["modell"], y["aktuell"]) for y in u["neuer"]] == [("Model 22 Mogster", "v1.0.3"), ("Rochen", "v06")], u["neuer"]
print("UPDATES OK")
"""


def modelbrowser_updates_pruefen():
    """ModelBrowser: Update-Prüfung mit neuer 3D-Sets-Webseite, Cults-Einzelmodellen und Dropbox."""
    tmp = tempfile.mkdtemp()
    try:
        e = subprocess.run([sys.executable, "-B", "-c", UPDATES_TEST], cwd=os.path.join(REPO, "modelbrowser"), capture_output=True, text=True, timeout=120,
                           env=dict(os.environ, DATEN=os.path.join(tmp, "daten"), SUCHE_LOKAL=os.path.join(tmp, "suche"), SAMMLUNG_LOKAL=os.path.join(tmp, "samml")))
        pruefe("ModelBrowser: Updates prüfen", "UPDATES OK" in e.stdout, e.stdout[-300:] + e.stderr[-900:])
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


def modelbrowser_claude_pruefen():
    """ModelBrowser: Schnittstelle für Claude (Modelle, NAS-Suche, Kopieren, Protokoll, nur freigegebene Adressen)."""
    tmp = tempfile.mkdtemp()
    try:
        e = subprocess.run([sys.executable, "-B", "-c", CLAUDE_TEST], cwd=os.path.join(REPO, "modelbrowser"), capture_output=True, text=True, timeout=120,
                           env=dict(os.environ, DATEN=os.path.join(tmp, "daten"), SUCHE_LOKAL=os.path.join(tmp, "suche"), SAMMLUNG_LOKAL=os.path.join(tmp, "samml")))
        pruefe("ModelBrowser: Schnittstelle für Claude", "CLAUDE OK" in e.stdout, e.stdout[-300:] + e.stderr[-800:])
        code = ("import importlib.util,sys;sp=importlib.util.spec_from_file_location('m',%r);m=importlib.util.module_from_spec(sp);sp.loader.exec_module(m)\n"
                "class S: WERKZEUGE=[]; W_NACH_NAME={}\n"
                "print(m.erweitern(S), sorted(S.W_NACH_NAME))" % os.path.join(REPO, "werke", "server", "erweiterungen", "modelbrowser.py"))
        r = subprocess.run([sys.executable, "-c", code], capture_output=True, text=True)
        pruefe("Werke: ModelBrowser-Werkzeuge", r.stdout.startswith("11 ") and "mb_befehl" in r.stdout, r.stdout + r.stderr[-500:])
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


def krankwerk_pruefen():
    """Krankheitstagebuch: Anmeldung, Schutz von außen, Auswertung, Kalender, PDF."""
    r = subprocess.run([sys.executable, "-B", os.path.join(REPO, "tools", "krankwerk_test.py")], capture_output=True, text=True, timeout=120)
    pruefe("Krankheitstagebuch: Anmeldung, Auswertung, Kalender, Bericht", "KRANKWERK OK" in r.stdout, r.stdout[-300:] + r.stderr[-800:])


def main():
    krankwerk_pruefen()
    kraftwerk_pruefen()
    lichtwerk_pruefen()
    backwerk_pruefen()
    kistenwerk_pruefen()
    stapelwerk_pruefen()
    sternwerk_pruefen()
    messwerk_pruefen()
    schnitzwerk_pruefen()
    piwerk_befehle_pruefen()
    pulswerk_strom_pruefen()
    pulswerk_wache_pruefen()
    werke_fern_pruefen()
    mcpserver_pruefen()
    duesenwerk_pruefen()
    werkstatt_pruefen()
    fundwerk_pruefen()
    modelbrowser_nas_suche_pruefen()
    modelbrowser_gdrive_pruefen()
    modelbrowser_entpacken_pruefen()
    modelbrowser_claude_pruefen()
    modelbrowser_printables_pruefen()
    modelbrowser_updates_pruefen()
    print()
    if FEHLER:
        print(f"{len(FEHLER)} Prüfung(en) fehlgeschlagen: " + ", ".join(FEHLER))
        sys.exit(1)
    print("Alles in Ordnung.")


if __name__ == "__main__":
    main()
