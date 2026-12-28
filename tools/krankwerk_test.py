"""Prüft das Krankheitstagebuch: Anmeldung, Schutz von außen, Auswertung, Kalender, PDF."""
import http.client, json, os, subprocess, sys, tempfile, time
from datetime import date, timedelta
REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
P = 18146
AUS = {"X-Oeffentlich": "1"}


def ruf(m, p, d=None, keks=None, kopf=None):
    c = http.client.HTTPConnection("127.0.0.1", P, timeout=10)
    h = dict(kopf or {})
    if m == "POST":
        h.setdefault("X-Krank", "1")
    if keks:
        h["Cookie"] = keks
    c.request(m, p, json.dumps(d) if d is not None else None, h)
    r = c.getresponse()
    b = r.read()
    return r.status, b, r.headers


def test():
    pw = "nur-fuer-den-test"
    assert ruf("POST", "/api/einrichten", {"passwort": pw, "name": "A"}, kopf=AUS)[0] == 403
    assert ruf("POST", "/api/einrichten", {"passwort": "kurz", "name": "A"})[0] == 400
    assert ruf("POST", "/api/einrichten", {"passwort": pw, "name": "A"}, kopf={"X-Krank": "0"})[0] == 403
    s, _, h = ruf("POST", "/api/einrichten", {"passwort": pw, "name": "Testkind"})
    assert s == 200 and "HttpOnly" in h["Set-Cookie"] and "SameSite=Strict" in h["Set-Cookie"]
    k = h["Set-Cookie"].split(";")[0]
    assert ruf("POST", "/api/einrichten", {"passwort": pw, "name": "B"})[0] == 400
    for p in ("/api/daten", "/api/bericht.pdf?kind=1"):
        assert ruf("GET", p)[0] == 401
    for p in ("episode", "mass", "kind", "loeschen", "kalender_neu", "abmelden"):
        assert ruf("POST", "/api/" + p, {})[0] == 401
    assert ruf("GET", "/../krank.db")[0] == 404
    h0 = date.today()
    t = lambda n: (h0 - timedelta(days=n)).isoformat()
    ep = lambda **d: ruf("POST", "/api/episode", {"kind": 1, **d}, k)
    for a, l, g in ((200, 3, 1), (150, 4, 0), (120, 3, 0), (91, 3, 0), (60, 1, 0), (30, 4, 0)):
        s, b, _ = ep(von=t(a), bis=t(a - l + 1), geschaetzt=g, temp="38,5", symptome=["Fieber"], notiz="Süß (Klammer) \\ <b>")
        assert s == 200, b
    assert ep(von=t(31), bis=t(29))[0] == 400            # überschneidet sich
    assert ep(von=t(10), bis=t(12))[0] == 400            # Ende vor Beginn
    assert ep(von=(h0 + timedelta(days=1)).isoformat())[0] == 400
    assert ep(von=t(5), bis=t(5), temp="99")[0] == 400
    kd = json.loads(ruf("GET", "/api/daten", keks=k)[1])["kinder"][0]
    assert kd["genau"]["abstaende"] == [30, 29, 31, 30] and kd["genau"]["abstand"] == 30 and kd["genau"]["dauer"] == 3.0
    assert kd["alle"]["abstaende"][0] == 50
    s, b, _ = ep(von=t(1), bis=None)
    e = json.loads(b)["kinder"][0]["episoden"][-1]
    assert e["laeuft"] and e["tage"] == 2
    assert ruf("POST", "/api/mass", {"kind": 1, "datum": t(0), "groesse": "112,5"}, k)[0] == 200
    s, b, _ = ruf("GET", f"/kalender/{kd['kalender']}.ics", kopf=AUS)
    assert s == 200 and b.count(b"BEGIN:VEVENT") == 20 and b"Fieber" not in b and b"Testkind" not in b
    assert ruf("GET", "/kalender/" + "a" * 43 + ".ics")[0] == 404
    assert ruf("POST", "/api/kalender_neu", {"kind": 1}, k)[0] == 200 and ruf("GET", f"/kalender/{kd['kalender']}.ics")[0] == 404
    s, b, _ = ruf("GET", "/api/bericht.pdf?kind=1", keks=k)
    assert s == 200 and b.startswith(b"%PDF")
    if len(sys.argv) > 1:
        open(sys.argv[1], "wb").write(b)
    s, _, h = ruf("POST", "/api/anmelden", {"passwort": pw}, kopf=AUS)
    assert s == 200 and "Secure" in h["Set-Cookie"]
    for _ in range(10):
        assert ruf("POST", "/api/anmelden", {"passwort": "falsch"}, kopf=AUS)[0] == 401
    assert ruf("POST", "/api/anmelden", {"passwort": pw}, kopf=AUS)[0] == 429
    assert ruf("POST", "/api/anmelden", {"passwort": pw})[0] == 200
    assert ruf("POST", "/api/abmelden", {}, k)[0] == 200 and ruf("GET", "/api/daten", keks=k)[0] == 401


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as tmp:
        p = subprocess.Popen([sys.executable, "-B", os.path.join(REPO, "krankwerk", "server.py")], env=dict(os.environ, DATEN=tmp, PORT=str(P)), stdout=subprocess.DEVNULL)
        try:
            for _ in range(50):
                try:
                    ruf("GET", "/gesund")
                    break
                except OSError:
                    time.sleep(.1)
            test()
            print("KRANKWERK OK")
        finally:
            p.terminate()
            p.wait()
