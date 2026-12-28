"""Krankheitstagebuch (Krankwerk) – Krankheitstage, Abstände und Wachstum eines Kindes festhalten.

Nur Standardbibliothek. Daten liegen in DATEN/krank.db (SQLite), nie im Repo.
Von außen kommt man über den Werke-nginx (/krank/), der den Kopf X-Oeffentlich setzt:
Das Passwort lässt sich nur ohne diesen Kopf festlegen, also aus dem Heimnetz oder per VPN.
Passwort vergessen: in krank.db die Zeile konto.passwort löschen, dann im Heimnetz neu festlegen.
"""
import hashlib, hmac, json, os, re, secrets, sqlite3, statistics, threading, time
from datetime import date, datetime, timedelta, timezone
from http.cookies import SimpleCookie
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

HIER = os.path.dirname(os.path.abspath(__file__))
DATEN = os.environ.get("DATEN", "/daten")
PORT = int(os.environ.get("PORT", "8146"))
SITZUNG_TAGE = 90
VERSUCHE, FENSTER = 10, 900
sperre = threading.RLock()
FEHLVERSUCHE = {True: [], False: []}   # getrennt nach außen/Heimnetz, damit Fremde ihn daheim nicht aussperren


class Falsch(Exception):
    pass


def db():
    c = sqlite3.connect(os.path.join(DATEN, "krank.db"), timeout=10)
    c.row_factory = sqlite3.Row
    c.execute("PRAGMA foreign_keys=ON")
    return c


class Verbindung:
    def __enter__(self):
        sperre.acquire()
        try:
            self.c = db()
        except BaseException:
            sperre.release()
            raise
        return self.c

    def __exit__(self, art, *_):
        try:
            self.c.rollback() if art else self.c.commit()
            self.c.close()
        finally:
            sperre.release()


def anlegen():
    os.makedirs(DATEN, exist_ok=True)
    with Verbindung() as c:
        c.executescript("""
        CREATE TABLE IF NOT EXISTS konto(schluessel TEXT PRIMARY KEY, wert TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS sitzung(hash TEXT PRIMARY KEY, bis REAL NOT NULL);
        CREATE TABLE IF NOT EXISTS kind(id INTEGER PRIMARY KEY, name TEXT NOT NULL, kalender TEXT NOT NULL UNIQUE);
        CREATE TABLE IF NOT EXISTS episode(id INTEGER PRIMARY KEY, kind INTEGER NOT NULL REFERENCES kind(id) ON DELETE CASCADE,
          von TEXT NOT NULL, bis TEXT, geschaetzt INTEGER NOT NULL DEFAULT 0, temp REAL, symptome TEXT NOT NULL DEFAULT '[]',
          medikamente TEXT NOT NULL DEFAULT '', notiz TEXT NOT NULL DEFAULT '');
        CREATE TABLE IF NOT EXISTS mass(id INTEGER PRIMARY KEY, kind INTEGER NOT NULL REFERENCES kind(id) ON DELETE CASCADE,
          datum TEXT NOT NULL, groesse REAL, gewicht REAL);
        """)
    os.chmod(os.path.join(DATEN, "krank.db"), 0o600)


# ---------- Anmeldung ----------
def verschluesseln(pw, salz):
    return hashlib.scrypt(pw.encode(), salt=bytes.fromhex(salz), n=2**14, r=8, p=1).hex()


def konto():
    with Verbindung() as c:
        z = c.execute("SELECT wert FROM konto WHERE schluessel='passwort'").fetchone()
    return z["wert"] if z else None


def neue_sitzung():
    t = secrets.token_urlsafe(32)
    with Verbindung() as c:
        c.execute("DELETE FROM sitzung WHERE bis<?", (time.time(),))
        c.execute("INSERT INTO sitzung VALUES(?,?)", (hashlib.sha256(t.encode()).hexdigest(), time.time() + SITZUNG_TAGE * 86400))
    return t


# ---------- Eingaben prüfen ----------
def tag(w, pflicht=True):
    if not w and not pflicht:
        return None
    try:
        d = date.fromisoformat(str(w))
    except ValueError:
        raise Falsch("Bitte ein gültiges Datum eintragen.")
    if not date(2000, 1, 1) <= d <= heute():
        raise Falsch("Das Datum darf nicht in der Zukunft liegen.")
    return d.isoformat()


def zahl(w, von, bis, name):
    if w in (None, ""):
        return None
    try:
        z = float(str(w).replace(",", "."))
    except ValueError:
        raise Falsch(f"{name}: bitte eine Zahl eintragen.")
    if not von <= z <= bis:
        raise Falsch(f"{name}: der Wert muss zwischen {von} und {bis} liegen.")
    return round(z, 1)


def heute():
    return datetime.now().date()


def text(w, laenge):
    return re.sub(r"[\x00-\x08\x0b-\x1f\x7f]", "", str(w or "")).strip()[:laenge]


def kind_pruefen(c, k):
    try:
        z = c.execute("SELECT * FROM kind WHERE id=?", (int(k),)).fetchone()
    except (TypeError, ValueError):
        z = None
    if not z:
        raise Falsch("Kind nicht gefunden.")
    return z


# ---------- Daten ----------
def episoden(c, k):
    aus = []
    for z in c.execute("SELECT * FROM episode WHERE kind=? ORDER BY von, id", (k,)):
        e = dict(z)
        e["symptome"] = json.loads(e["symptome"])
        e["geschaetzt"] = bool(e["geschaetzt"])
        e["laeuft"] = e["bis"] is None
        ende = date.fromisoformat(e["bis"]) if e["bis"] else heute()
        e["tage"] = (ende - date.fromisoformat(e["von"])).days + 1
        aus.append(e)
    return aus


def auswerten(eps, alle=False):
    """Abstände von Beginn zu Beginn. Ohne „alle“ zählen nur Paare, bei denen beide Einträge genau sind."""
    gut = [e for e in eps if (alle or not e["geschaetzt"])]
    dauer = [e["tage"] for e in gut if not e["laeuft"]]
    abst = [(date.fromisoformat(b["von"]) - date.fromisoformat(a["von"])).days for a, b in zip(eps, eps[1:])
            if alle or not (a["geschaetzt"] or b["geschaetzt"])]
    zaehler = {}
    for e in eps:
        for s in e["symptome"]:
            zaehler[s] = zaehler.get(s, 0) + 1
    return {"anzahl": len(eps), "gezaehlt": len(gut),
            "dauer": round(statistics.mean(dauer), 1) if dauer else None,
            "abstaende": abst, "abstand": round(statistics.median(abst)) if abst else None,
            "abstand_von": min(abst) if abst else None, "abstand_bis": max(abst) if abst else None,
            "symptome": sorted(zaehler.items(), key=lambda x: (-x[1], x[0]))}


def alles():
    with Verbindung() as c:
        kinder = []
        for k in c.execute("SELECT * FROM kind ORDER BY id").fetchall():
            eps = episoden(c, k["id"])
            kinder.append({"id": k["id"], "name": k["name"], "kalender": k["kalender"], "episoden": eps,
                           "genau": auswerten(eps), "alle": auswerten(eps, True),
                           "masse": [dict(m) for m in c.execute("SELECT id,datum,groesse,gewicht FROM mass WHERE kind=? ORDER BY datum,id", (k["id"],))]})
    return {"kinder": kinder, "heute": heute().isoformat()}


def kind_anlegen(d):
    name = text(d.get("name"), 40)
    if not name:
        raise Falsch("Bitte einen Namen eintragen.")
    with Verbindung() as c:
        c.execute("INSERT INTO kind(name,kalender) VALUES(?,?)", (name, secrets.token_urlsafe(32)))


def episode_speichern(d):
    von, bis = tag(d.get("von")), tag(d.get("bis"), False)
    if bis and bis < von:
        raise Falsch("Der letzte Tag liegt vor dem ersten.")
    if bis and (date.fromisoformat(bis) - date.fromisoformat(von)).days > 120:
        raise Falsch("Der Zeitraum ist länger als 120 Tage. Bitte die Daten prüfen.")
    sy = d.get("symptome") if isinstance(d.get("symptome"), list) else []
    sy = list(dict.fromkeys(s for s in (text(x, 40) for x in sy[:30]) if s))
    werte = (von, bis, int(bool(d.get("geschaetzt"))), zahl(d.get("temp"), 34, 43, "Temperatur"),
             json.dumps(sy, ensure_ascii=False), text(d.get("medikamente"), 500), text(d.get("notiz"), 2000))
    with Verbindung() as c:
        k = kind_pruefen(c, d.get("kind"))["id"]
        eid = int(d.get("id") or 0)
        for e in episoden(c, k):
            if e["id"] != eid and e["von"] <= (bis or heute().isoformat()) and (e["bis"] or heute().isoformat()) >= von:
                raise Falsch("Für diese Tage gibt es schon einen Eintrag.")
        if eid:
            if not c.execute("UPDATE episode SET von=?,bis=?,geschaetzt=?,temp=?,symptome=?,medikamente=?,notiz=? WHERE id=? AND kind=?",
                             werte + (eid, k)).rowcount:
                raise Falsch("Eintrag nicht gefunden.")
        else:
            c.execute("INSERT INTO episode(von,bis,geschaetzt,temp,symptome,medikamente,notiz,kind) VALUES(?,?,?,?,?,?,?,?)", werte + (k,))


def mass_speichern(d):
    g, w = zahl(d.get("groesse"), 30, 220, "Größe"), zahl(d.get("gewicht"), 1, 200, "Gewicht")
    if g is None and w is None:
        raise Falsch("Bitte Größe oder Gewicht eintragen.")
    t = tag(d.get("datum"))
    with Verbindung() as c:
        c.execute("INSERT INTO mass(kind,datum,groesse,gewicht) VALUES(?,?,?,?)", (kind_pruefen(c, d.get("kind"))["id"], t, g, w))


def loeschen(d):
    if d.get("art") not in ("episode", "mass"):
        raise Falsch("Unbekannte Art.")
    with Verbindung() as c:
        c.execute(f"DELETE FROM {d['art']} WHERE id=?", (int(d.get("id") or 0),))


def kalender_neu(d):
    with Verbindung() as c:
        c.execute("UPDATE kind SET kalender=? WHERE id=?", (secrets.token_urlsafe(32), kind_pruefen(c, d.get("kind"))["id"]))


# ---------- Kalender-Abo: nur „krank, Tag n“, keine Symptome ----------
def ics(schluessel):
    with Verbindung() as c:
        k = c.execute("SELECT * FROM kind WHERE kalender=?", (schluessel,)).fetchone()
        if not k:
            return None
        eps = episoden(c, k["id"])
    z = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Krankwerk//DE", "CALSCALE:GREGORIAN", "X-WR-CALNAME:Krankheitstage",
         "REFRESH-INTERVAL;VALUE=DURATION:PT1H", "X-PUBLISHED-TTL:PT1H"]
    jetzt = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    for e in eps:
        for i in range(e["tage"]):
            t = date.fromisoformat(e["von"]) + timedelta(days=i)
            z += ["BEGIN:VEVENT", f"UID:krank-{k['id']}-{e['id']}-{i + 1}@krankwerk", f"DTSTAMP:{jetzt}", f"DTSTART;VALUE=DATE:{t:%Y%m%d}",
                  f"DTEND;VALUE=DATE:{t + timedelta(days=1):%Y%m%d}", f"SUMMARY:krank\\, Tag {i + 1}", "TRANSP:TRANSPARENT", "END:VEVENT"]
    return ("\r\n".join(z + ["END:VCALENDAR"]) + "\r\n").encode()


# ---------- Arztbericht als PDF ----------
def de(t):
    return date.fromisoformat(t).strftime("%d.%m.%Y")


def komma(z):
    return str(z).replace(".", ",")


def umbrechen(t, n):
    zeilen, z = [], ""
    for w in t.split():
        while len(w) > n:
            if z:
                zeilen.append(z)
                z = ""
            zeilen.append(w[:n])
            w = w[n:]
        if z and len(z) + 1 + len(w) > n:
            zeilen.append(z)
            z = w
        else:
            z = (z + " " + w).strip()
    return zeilen + ([z] if z else [])


def pdf(k):
    seiten, y = [[]], 0

    def neu():
        nonlocal y
        if y:
            seiten.append([])
        y = 790

    def zeile(t, gr=10, fett=False, x=50, ab=None):
        nonlocal y
        if y < 60:
            neu()
        s = t.encode("cp1252", "replace").replace(b"\\", b"\\\\").replace(b"(", b"\\(").replace(b")", b"\\)")
        seiten[-1].append(b"BT /F%d %d Tf %d %d Td (%s) Tj ET" % (2 if fett else 1, gr, x, y, s))
        y -= ab if ab is not None else gr + 5

    neu()
    a, eps = k["genau"], k["episoden"]
    zeile("Krankheitsübersicht: " + k["name"], 17, True, ab=22)
    zeile(f"Stand {heute():%d.%m.%Y}. Von den Eltern geführt, keine Diagnose.", 9, ab=24)
    zeile("Zusammenfassung", 12, True)
    zeile(f"Einträge: {len(eps)}, davon geschätzt: {sum(e['geschaetzt'] for e in eps)}")
    if a["dauer"] is not None:
        zeile(f"Dauer im Schnitt: {komma(a['dauer'])} Tage (nur genaue, abgeschlossene Einträge)")
    if a["abstaende"]:
        zeile(f"Abstand von Beginn zu Beginn: mittlerer Wert {a['abstand']} Tage, kürzester {a['abstand_von']}, längster {a['abstand_bis']}")
        for t in umbrechen("Einzelne Abstände in Tagen: " + ", ".join(map(str, a["abstaende"])), 95):
            zeile(t)
    if a["symptome"]:
        for t in umbrechen("Beschwerden: " + ", ".join(f"{s} ({n}x)" for s, n in a["symptome"]), 95):
            zeile(t)
    y -= 10
    zeile("Kalender der letzten 12 Monate", 12, True, ab=16)
    krank = {date.fromisoformat(e["von"]) + timedelta(days=i) for e in eps for i in range(e["tage"])}
    h = heute()
    for i in range(11, -1, -1):
        m0 = h.year * 12 + h.month - 1 - i
        j, m = divmod(m0, 12)
        zeile(f"{m + 1:02d}/{j}", 8, ab=0)
        for t in range(1, 32):
            try:
                d = date(j, m + 1, t)
            except ValueError:
                break
            seiten[-1].append(b"%s rg %d %d 11 8 re f 0 g" % (b"0.76 0.25 0.12" if d in krank else b"0.90 0.90 0.92", 88 + t * 13, y - 1))
        y -= 11
    y -= 14
    zeile("Einträge (neueste zuerst)", 12, True)
    for e in reversed(eps):
        if y < 100:
            neu()
        kopf = f"{de(e['von'])} bis {de(e['bis']) if e['bis'] else 'dauert an'}, {e['tage']} {'Tag' if e['tage'] == 1 else 'Tage'}"
        if e["temp"]:
            kopf += f", höchste Temperatur {komma(e['temp'])} °C"
        zeile(kopf + (" (geschätzt)" if e["geschaetzt"] else ""), 10, True, ab=13)
        for name, t in (("Beschwerden", ", ".join(e["symptome"])), ("Medikamente", e["medikamente"]), ("Notiz", e["notiz"])):
            if t:
                for u in umbrechen(f"{name}: {t}", 100):
                    zeile(u, 9, x=60, ab=12)
        y -= 5
    if k["masse"]:
        y -= 8
        zeile("Größe und Gewicht", 12, True)
        for m in reversed(k["masse"]):
            zeile(", ".join([de(m["datum"])] + ([f"{komma(m['groesse'])} cm"] if m["groesse"] else []) + ([f"{komma(m['gewicht'])} kg"] if m["gewicht"] else [])), 9, ab=13)
    n = len(seiten)
    obj = [b"<</Type/Catalog/Pages 2 0 R>>", b"<</Type/Pages/Count %d/Kids[%s]>>" % (n, b" ".join(b"%d 0 R" % (5 + 2 * i) for i in range(n))),
           b"<</Type/Font/Subtype/Type1/BaseFont/Helvetica/Encoding/WinAnsiEncoding>>",
           b"<</Type/Font/Subtype/Type1/BaseFont/Helvetica-Bold/Encoding/WinAnsiEncoding>>"]
    for i, s in enumerate(seiten):
        inhalt = b"\n".join(s + [b"BT /F1 8 Tf 500 30 Td (Seite %d von %d) Tj ET" % (i + 1, n)])
        obj.append(b"<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Resources<</Font<</F1 3 0 R/F2 4 0 R>>>>/Contents %d 0 R>>" % (6 + 2 * i))
        obj.append(b"<</Length %d>>stream\n%s\nendstream" % (len(inhalt), inhalt))
    aus, stellen = b"%PDF-1.4\n", []
    for i, o in enumerate(obj, 1):
        stellen.append(len(aus))
        aus += b"%d 0 obj%s endobj\n" % (i, o)
    x = len(aus)
    aus += b"xref\n0 %d\n0000000000 65535 f \n" % (len(obj) + 1) + b"".join(b"%010d 00000 n \n" % s for s in stellen)
    return aus + b"trailer<</Size %d/Root 1 0 R>>\nstartxref\n%d\n%%%%EOF\n" % (len(obj) + 1, x)


SCHREIBEN = {"kind": kind_anlegen, "episode": episode_speichern, "mass": mass_speichern, "loeschen": loeschen, "kalender_neu": kalender_neu}


class Handler(BaseHTTPRequestHandler):
    timeout = 20
    server_version = "Krankwerk"
    sys_version = ""

    def log_message(self, *a):   # keine Adressen mitschreiben, der Kalender-Schlüssel steht darin
        pass

    @property
    def aussen(self):
        return bool(self.headers.get("X-Oeffentlich"))

    def senden(self, code, daten, art="application/json; charset=utf-8", **kopf):
        b = daten if isinstance(daten, bytes) else json.dumps(daten, ensure_ascii=False).encode()
        self.send_response(code)
        for n, w in {"Content-Type": art, "Content-Length": str(len(b)), "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff",
                     "Referrer-Policy": "no-referrer", "X-Frame-Options": "DENY", "X-Robots-Tag": "noindex, nofollow",
                     "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
                     **{k.replace("_", "-"): v for k, v in kopf.items()}}.items():
            self.send_header(n, w)
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(b)

    def keks(self):
        try:
            m = SimpleCookie(self.headers.get("Cookie", "")).get("krank")
        except Exception:  # noqa: BLE001
            m = None
        return hashlib.sha256(m.value.encode()).hexdigest() if m else None

    def angemeldet(self):
        h = self.keks()
        if not h:
            return False
        with Verbindung() as c:
            return bool(c.execute("SELECT 1 FROM sitzung WHERE hash=? AND bis>?", (h, time.time())).fetchone())

    def keks_kopf(self, t, dauer=SITZUNG_TAGE * 86400):
        return f"krank={t}; Path=/; Max-Age={dauer}; HttpOnly; SameSite=Strict" + ("; Secure" if self.aussen else "")

    def do_GET(self):
        u = urlparse(self.path)
        p = u.path
        try:
            if p == "/gesund":
                return self.senden(200, {"ok": True})
            if p == "/":
                return self.senden(200, open(os.path.join(HIER, "index.html"), "rb").read(), "text/html; charset=utf-8")
            if p == "/icon.png":
                return self.senden(200, open(os.path.join(HIER, "icon.png"), "rb").read(), "image/png")
            m = re.fullmatch(r"/kalender/([\w-]{43})\.ics", p)
            if m:
                k = ics(m[1])
                return self.senden(200, k, "text/calendar; charset=utf-8") if k else self.senden(404, {"fehler": "Nicht gefunden"})
            if p == "/api/stand":
                da = konto() is not None
                return self.senden(200, {"eingerichtet": da, "angemeldet": da and self.angemeldet(), "darf_einrichten": not da and not self.aussen})
            if p.startswith("/api/") and not self.angemeldet():
                return self.senden(401, {"fehler": "Bitte anmelden."})
            if p == "/api/daten":
                return self.senden(200, alles())
            if p == "/api/bericht.pdf":
                nr = parse_qs(u.query).get("kind", [""])[0]
                k = next((k for k in alles()["kinder"] if str(k["id"]) == nr), None)
                if k:
                    return self.senden(200, pdf(k), "application/pdf", Content_Disposition='inline; filename="Arztbericht.pdf"')
            self.senden(404, {"fehler": "Nicht gefunden"})
        except (BrokenPipeError, ConnectionError):
            pass

    do_HEAD = do_GET

    def do_POST(self):
        try:
            n = int(self.headers.get("Content-Length") or 0)
            if n > 65536 or n < 0:
                self.close_connection = True
                return self.senden(413, {"fehler": "Zu groß"})
            roh = self.rfile.read(n)
            # Eigener Kopf: Fremde Seiten können ihn nicht ohne Erlaubnis mitschicken
            if self.headers.get("X-Krank") != "1":
                return self.senden(403, {"fehler": "Nicht erlaubt"})
            d = json.loads(roh or b"{}")
            if not isinstance(d, dict):
                raise ValueError
            p = urlparse(self.path).path
            if p == "/api/einrichten":
                return self.einrichten(d)
            if p == "/api/anmelden":
                return self.anmelden(d)
            if not self.angemeldet():
                return self.senden(401, {"fehler": "Bitte anmelden."})
            if p == "/api/abmelden":
                with Verbindung() as c:
                    c.execute("DELETE FROM sitzung" + ("" if d.get("alle") else " WHERE hash=?"), () if d.get("alle") else (self.keks(),))
                return self.senden(200, {"ok": True}, Set_Cookie=self.keks_kopf("", 0))
            f = SCHREIBEN.get(p.removeprefix("/api/"))
            if not f:
                return self.senden(404, {"fehler": "Nicht gefunden"})
            f(d)
            self.senden(200, alles())
        except Falsch as e:
            self.senden(400, {"fehler": str(e)})
        except (ValueError, TypeError, OverflowError):
            self.senden(400, {"fehler": "Die Eingabe war unvollständig."})
        except (BrokenPipeError, ConnectionError):
            pass

    def einrichten(self, d):
        if self.aussen:
            return self.senden(403, {"fehler": "Das Passwort lässt sich nur im Heimnetz festlegen."})
        pw = str(d.get("passwort") or "")
        if not 10 <= len(pw) <= 200:
            raise Falsch("Das Passwort braucht mindestens 10 Zeichen.")
        name = text(d.get("name"), 40)
        if not name:
            raise Falsch("Bitte einen Namen eintragen.")
        salz = secrets.token_hex(16)
        wert = salz + ":" + verschluesseln(pw, salz)
        with sperre:
            if konto():
                raise Falsch("Es gibt schon ein Passwort. Bitte anmelden.")
            with Verbindung() as c:
                c.execute("INSERT INTO konto VALUES('passwort',?)", (wert,))
                c.execute("DELETE FROM sitzung")
                leer = not c.execute("SELECT 1 FROM kind").fetchone()
            if leer:
                kind_anlegen({"name": name})
        self.senden(200, {"ok": True}, Set_Cookie=self.keks_kopf(neue_sitzung()))

    def anmelden(self, d):
        wert, jetzt = konto(), time.time()
        if not wert:
            raise Falsch("Es ist noch kein Passwort festgelegt.")
        with sperre:
            liste = FEHLVERSUCHE[self.aussen]
            liste[:] = [t for t in liste if t > jetzt - FENSTER]
            if len(liste) >= VERSUCHE:
                return self.senden(429, {"fehler": "Zu viele Versuche. Bitte 15 Minuten warten."})
            liste.append(jetzt)
        salz, soll = wert.split(":")
        if not hmac.compare_digest(verschluesseln(str(d.get("passwort") or "")[:200], salz), soll):
            return self.senden(401, {"fehler": "Das Passwort stimmt nicht."})
        with sperre:
            FEHLVERSUCHE[self.aussen].clear()
        self.senden(200, {"ok": True}, Set_Cookie=self.keks_kopf(neue_sitzung()))


if __name__ == "__main__":
    anlegen()
    print(f"Krankheitstagebuch läuft auf Port {PORT}", flush=True)
    s = ThreadingHTTPServer(("0.0.0.0", PORT), Handler)
    s.daemon_threads = True
    s.serve_forever()
