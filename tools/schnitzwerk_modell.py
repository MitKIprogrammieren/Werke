#!/usr/bin/env python3
"""Macht aus einem fertigen 3D-Modell ein Modell für das Schnitzwerk (schnitzwerk/modelle/<id>.json.gz + Druckdateien + modelle.json).

Aufruf:  python3 tools/schnitzwerk_modell.py angaben.json
angaben.json: {"id","name","kurz","text","reihe","stand","gramm","masse":"291 × 242 × 385 mm",
  "gebaut": Export der Teile (Netze, Orte, Farben), "projekt": Ordner mit *.part.txt und build_it.tab.txt (optional),
  "druck": [[Pfad zur 3MF, Beschriftung], ...], "druckhinweis": [...], "warnung": "...", "werte": {"halter.kerze_d":"15 mm"},
  "gekauft": [Teile-Kennungen], "klar": [durchsichtige Teile], "fassungen": {"sommer": {"name":..., "teile":[...]}}, "schritte"/"kauf": fertige Listen statt build_it}
"""
import base64, gzip, hashlib, json, os, re, shutil, sys
import numpy as np

HIER = os.path.dirname(os.path.abspath(__file__))
ZIEL = os.path.join(os.path.dirname(HIER), "schnitzwerk", "modelle")
RICHTUNG = {"+x": [1, 0, 0], "-x": [-1, 0, 0], "+y": [0, 1, 0], "-y": [0, -1, 0], "+z": [0, 0, 1], "-z": [0, 0, -1]}


def netz(form):
    """Doppelte Punkte zusammenlegen und auf 16 Bit runden (bei 300 mm rund 0,005 mm)."""
    p = np.frombuffer(base64.b64decode(form["positions"]), "<f4").reshape(-1, 3).astype(float)
    i = np.frombuffer(base64.b64decode(form["indices"]), "<u4").reshape(-1, 3)
    lo, gr = p.min(0), np.maximum(p.max(0) - p.min(0), 1e-6)
    q = np.round((p - lo) / gr * 65535).astype("<u2")
    q, neu = np.unique(q, axis=0, return_inverse=True)
    i = neu.reshape(-1)[i]
    i = i[(i[:, 0] != i[:, 1]) & (i[:, 1] != i[:, 2]) & (i[:, 0] != i[:, 2])]
    breit = len(q) > 65535
    b = lambda a: base64.b64encode(a.tobytes()).decode()
    return {"lo": [round(float(x), 4) for x in lo], "gr": [round(float(x), 4) for x in gr], "p": b(q), "i": b(i.astype("<u4" if breit else "<u2")), "b": int(breit)}


def einsetzen(t, werte, zahl):
    def f(m):
        k = m.group(1).strip()
        if k == "material":
            return "PLA"
        if k in werte:
            return werte[k]
        if k.split(" as ")[0] in werte:
            return werte[k.split(" as ")[0]]
        a = re.fullmatch(r"(\w+)\.count", k)
        if a and a.group(1) in zahl:
            return str(zahl[a.group(1)])
        raise SystemExit(f"Wert fehlt: {{{k}}}")
    return re.sub(r"\{([^}]*)\}", f, t)


def main(angaben):
    a = json.load(open(angaben, encoding="utf-8"))
    d = json.load(open(a["gebaut"]))
    projekt = a.get("projekt")
    formen, teile, platz = {}, {}, {}
    for b in d["bodies"]:
        ident = b["id"].split("#", 1)[-1]
        basis = ident.split("[")[0]
        if basis in a.get("ohne", []):
            continue
        formen.setdefault(b["shape"], None)
        name = a.get("namen", {}).get(basis, b["path"][-1])
        gekauft = basis in a.get("gekauft", [])
        if projekt and not gekauft:
            q = os.path.join(projekt, b["file"] + ".txt")
            gekauft = os.path.exists(q) and bool(re.search(r"^\s*bought\b", open(q, encoding="utf-8").read(), re.M))
        k = (b["shape"], b["color"], name)
        t = teile.setdefault(k, {"n": name, "f": b["color"], "s": b["shape"], "k": int(gekauft), "o": []})
        if basis in a.get("klar", []) or len(b["color"]) == 9:
            t["d"], t["f"] = 1, b["color"][:7]
        platz[ident] = (k, len(t["o"]))
        m = [round(float(x), 5) for x in b["matrix"]]
        t["o"].append(m)
    nr = {s: i for i, s in enumerate(formen)}
    liste = list(teile.values())
    ort = {ident: [list(teile).index(k), i] for ident, (k, i) in platz.items()}
    netze = [netz(d["shapes"][s]) for s in formen]
    for t in liste:
        t["s"] = nr[t["s"]]
    zahl = {}
    for ident in platz:
        zahl[ident.split("[")[0]] = zahl.get(ident.split("[")[0], 0) + 1
    schritte, kauf, werkzeug = a.get("schritte", []), a.get("kauf", []), a.get("werkzeug", [])
    bau = os.path.join(projekt, "build_it.tab.txt") if projekt else ""
    if bau and os.path.exists(bau) and not schritte:
        j = json.load(open(bau, encoding="utf-8"))
        werte = a.get("werte", {})
        werkzeug = j.get("tools", [])
        for w in j["buy"]:
            n = einsetzen(re.sub(r"\{parts\.mass as mass\}", "§", w.get("note") or ""), werte, zahl)
            if "§" in n:
                n = re.sub(r"Etwa §,? ?(dazu )?(etwas Reserve[^.]*)?\.? ?", "", n).strip()
            m = w.get("count")
            kauf.append([einsetzen(w["name"], werte, zahl), n, str(m) + " ×" if isinstance(m, int) and m > 1 else ""])
        for s in j.get("before", []) + j["steps"]:
            neu, basis = [], []
            for m in s.get("moves") or []:
                if "add" in m and m["add"] in ort:
                    v = m.get("from", "+z")
                    neu.append(ort[m["add"]] + [RICHTUNG.get(v, v) if isinstance(v, str) else v])
                if m.get("on") in ort:
                    basis.append(ort[m["on"]])
            schritte.append({"t": einsetzen(s["title"], werte, zahl), "x": [z for z in einsetzen(s.get("note", ""), werte, zahl).split("\n") if z.strip()], "neu": neu, "auf": basis})
    fassungen = []
    for kenn, f in a.get("fassungen", {}).items():
        fassungen.append({"id": kenn, "n": f["name"], "t": [ort[i] for i in ort if i.split("[")[0] in f["teile"]]})
    os.makedirs(ZIEL, exist_ok=True)
    druck = []
    nr = 0
    for quelle, text, *zusatz in a.get("druck", []):  # optional ein eigener Namenszusatz statt der Plattennummer
        nr += not zusatz
        datei = f"{a['id']}-{zusatz[0] if zusatz else nr}.3mf"
        shutil.copy(quelle, os.path.join(ZIEL, datei))
        druck.append({"d": datei, "n": text})
    modell = {"id": a["id"], "netze": netze, "teile": liste, "schritte": schritte, "kauf": kauf, "werkzeug": werkzeug, "fassungen": fassungen}
    ziel = os.path.join(ZIEL, a["id"] + ".json.gz")
    with open(ziel, "wb") as f, gzip.GzipFile(filename="", mode="wb", fileobj=f, mtime=0, compresslevel=9) as g:
        g.write(json.dumps(modell, ensure_ascii=False, separators=(",", ":")).encode())
    pruef = lambda n: hashlib.sha256(open(os.path.join(ZIEL, n), "rb").read()).hexdigest()[:16]
    buch = os.path.join(ZIEL, "modelle.json")
    alle = json.load(open(buch, encoding="utf-8")) if os.path.exists(buch) else []
    eintrag = {k: a[k] for k in ("id", "name", "kurz", "text", "reihe", "masse", "gramm", "druckhinweis", "warnung") if k in a}
    eintrag["h"] = pruef(a["id"] + ".json.gz")
    eintrag["druck"] = [dict(x, h=pruef(x["d"]), b=os.path.getsize(os.path.join(ZIEL, x["d"]))) for x in druck]
    alt = next((x for x in alle if x["id"] == a["id"]), {})
    if alt.get("bild"):
        eintrag["bild"] = alt["bild"]
    alle = sorted([x for x in alle if x["id"] != a["id"]] + [eintrag], key=lambda x: x["reihe"])
    json.dump(alle, open(buch, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print(a["id"], len(liste), "Teilearten,", sum(len(t["o"]) for t in liste), "Teile,", len(schritte), "Schritte,", os.path.getsize(ziel) // 1024, "kB")


if __name__ == "__main__":
    main(sys.argv[1])
