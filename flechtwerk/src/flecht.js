// Flechtwerk – erzeugt einen geflochtenen Korb als Dreiecksnetz (mm, Z nach oben).
// Läuft im Browser (window.Flecht) und in Node (module.exports).
(function (root) {
  'use strict';

  var STANDARD = {
    form: 'rund',      // rund | oval | viereck | herz | frei
    laenge: 87,        // Durchmesser bzw. Länge der Wand am Rand
    breite: 70,        // Breite am Rand (oval, viereck)
    ecke: 14,          // Eckenradius (viereck)
    hoehe: 79,
    fuss: 64,          // Fuß in Prozent des Randes
    paare: 7,          // Stakenpaare, Stakenzahl = 2 x paare
    reihen: 18,
    bandbreite: 4,
    banddicke: 2,
    stake: 5.1,
    seil: 8.2,
    wand: 2,
    boden: 6,
    ablauf: 5,
    spirale: false,    // true: ein durchgehendes Band läuft als Spirale nach oben (ungerade Stakenzahl)
    punkte: [[-60, -40], [60, -40], [60, 40], [-60, 40]],   // eigene Form: Ecken der Wand am Rand, von oben gesehen, in mm
    henkel: 'aus',     // aus | quer | laengs
    henkelhoehe: 60,   // Höhe des Henkels in Prozent seiner Spannweite (50 = Halbkreis)
    untersetzer: false,
    spiel: 2           // Luft zwischen Fuß des Korbs und Innenwand des Untersetzers
  };

  var ABSTAND = 1.45;   // Abstand der Stakenmitte von der Wandaußenseite, wie beim vermessenen Original

  function fehler(text) { var e = new Error(text); e.flecht = true; return e; }

  // ---------- Eigene Form: Ecken mit geraden Linien, Ecken werden gerundet ----------
  // Gibt n Punkte der Wandaußenseite am Rand zurück, gegen den Uhrzeigersinn, Mitte im Nullpunkt
  function freiPunkte(p, n) {
    var P = [], i, j, src = p.punkte || [];
    for (i = 0; i < src.length; i++) {
      var a = [Number(src[i][0]), Number(src[i][1])];
      if (!isFinite(a[0]) || !isFinite(a[1])) continue;
      if (!P.length || Math.hypot(a[0] - P[P.length - 1][0], a[1] - P[P.length - 1][1]) > 0.5) P.push(a);
    }
    if (P.length > 1 && Math.hypot(P[0][0] - P[P.length - 1][0], P[0][1] - P[P.length - 1][1]) <= 0.5) P.pop();
    if (P.length < 3) throw fehler('Die eigene Form braucht mindestens drei Ecken.');
    var m = P.length, fl = 0;
    for (i = 0; i < m; i++) { j = (i + 1) % m; fl += P[i][0] * P[j][1] - P[j][0] * P[i][1]; }
    if (Math.abs(fl) < 1600) throw fehler('Die eigene Form ist zu klein. Zieh die Ecken weiter auseinander.');
    if (fl < 0) P.reverse();
    function seite(a, b, c) { return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]); }
    for (i = 0; i < m; i++) for (j = i + 2; j < m; j++) {
      if (i === 0 && j === m - 1) continue;
      var a1 = P[i], a2 = P[(i + 1) % m], b1 = P[j], b2 = P[(j + 1) % m];
      if (seite(a1, a2, b1) * seite(a1, a2, b2) < 0 && seite(b1, b2, a1) * seite(b1, b2, a2) < 0) throw fehler('Die Linien der eigenen Form kreuzen sich. Zieh die Ecken so, dass sich keine Seiten schneiden.');
    }
    // Mitte: eine Stelle, von der aus man den ganzen Rand sieht (von dort laufen Boden und Verjüngung)
    var kern = [[-1e4, -1e4], [1e4, -1e4], [1e4, 1e4], [-1e4, 1e4]];
    for (i = 0; i < m && kern.length; i++) {
      var A = P[i], B = P[(i + 1) % m], neu = [];
      for (j = 0; j < kern.length; j++) {
        var C = kern[j], D = kern[(j + 1) % kern.length], sc = seite(A, B, C), sd = seite(A, B, D);
        if (sc >= 0) neu.push(C);
        if ((sc > 0 && sd < 0) || (sc < 0 && sd > 0)) { var t = sc / (sc - sd); neu.push([C[0] + (D[0] - C[0]) * t, C[1] + (D[1] - C[1]) * t]); }
      }
      kern = neu;
    }
    var kf = 0, kx = 0, ky = 0;
    for (i = 0; i < kern.length; i++) { j = (i + 1) % kern.length; var kr = kern[i][0] * kern[j][1] - kern[j][0] * kern[i][1]; kf += kr; kx += (kern[i][0] + kern[j][0]) * kr; ky += (kern[i][1] + kern[j][1]) * kr; }
    var nichtBaubar = 'Diese Form lässt sich so nicht flechten: Es muss innen eine Stelle geben, von der aus man den ganzen Rand sieht. Bei tiefen Buchten oder einer U-Form geht das nicht.';
    if (kern.length < 3 || kf < 20) throw fehler(nichtBaubar);
    var mitte = [kx / (3 * kf), ky / (3 * kf)];
    // Ecken runden: nach außen zeigende Ecken mindestens so weit, dass die Innenwand Platz hat,
    // Buchten mindestens so weit, dass Staken, Bänder und Seil außen herum passen
    var f = p.fuss / 100, rKonvex = Math.max(p.ecke, (p.wand + 1.2) / f), rKonkav = Math.max(p.ecke, (p.seil / 2 + 3.5) / f), ecken = [];
    for (i = 0; i < m; i++) {
      var V = P[i], Av = P[(i - 1 + m) % m], Bv = P[(i + 1) % m];
      var l1 = Math.hypot(V[0] - Av[0], V[1] - Av[1]), l2 = Math.hypot(Bv[0] - V[0], Bv[1] - V[1]);
      var u1 = [(V[0] - Av[0]) / l1, (V[1] - Av[1]) / l1], u2 = [(Bv[0] - V[0]) / l2, (Bv[1] - V[1]) / l2];
      var kz = u1[0] * u2[1] - u1[1] * u2[0], tau = Math.atan2(Math.abs(kz), u1[0] * u2[0] + u1[1] * u2[1]);
      if (tau < 0.02) { ecken.push({ S: V, E: V, r: 0, u1: u1 }); continue; }
      var tg = Math.tan(tau / 2), r = Math.min(kz > 0 ? rKonvex : rKonkav, 0.48 * Math.min(l1, l2) / tg), tn = r * tg, vz = kz > 0 ? 1 : -1;
      if (r < (kz > 0 ? (p.wand + 0.5) / f : (p.seil / 2 + 2) / f)) throw fehler('Eine Seite ist zu kurz für die Rundung an ihren Ecken. Mach die kurze Seite länger oder nimm eine Ecke weg.');
      var S = [V[0] - u1[0] * tn, V[1] - u1[1] * tn];
      ecken.push({ S: S, E: [V[0] + u2[0] * tn, V[1] + u2[1] * tn], C: [S[0] - u1[1] * r * vz, S[1] + u1[0] * r * vz], r: r, tau: tau, vz: vz, u1: u1 });
    }
    var dicht = [], eckIdx = [];
    for (i = 0; i < m; i++) {
      var e0 = ecken[(i - 1 + m) % m], e1 = ecken[i];
      var gl = Math.hypot(e1.S[0] - e0.E[0], e1.S[1] - e0.E[1]), gs = Math.max(1, Math.ceil(gl / 0.25));
      for (j = 0; j < gs; j++) dicht.push({ x: e0.E[0] + (e1.S[0] - e0.E[0]) * j / gs, y: e0.E[1] + (e1.S[1] - e0.E[1]) * j / gs, nx: e1.u1[1], ny: -e1.u1[0] });
      if (e1.r > 0) {
        var w0 = Math.atan2(e1.S[1] - e1.C[1], e1.S[0] - e1.C[0]), bs = Math.max(2, Math.ceil(e1.r * e1.tau / 0.25));
        eckIdx.push(dicht.length + Math.floor(bs / 2));
        for (j = 0; j < bs; j++) {
          var w = w0 + e1.vz * e1.tau * j / bs, cx = Math.cos(w), cy = Math.sin(w);
          dicht.push({ x: e1.C[0] + e1.r * cx, y: e1.C[1] + e1.r * cy, nx: cx * e1.vz, ny: cy * e1.vz });
        }
      }
    }
    // gleichmäßig nach Bogenlänge verteilen, Mitte in den Nullpunkt legen
    var Dn = dicht.length, kl = [0];
    for (i = 0; i < Dn; i++) { var q2 = dicht[(i + 1) % Dn]; kl.push(kl[i] + Math.hypot(q2.x - dicht[i].x, q2.y - dicht[i].y)); }
    var roh = [], zi = 0;
    for (i = 0; i < n; i++) {
      var zl = kl[Dn] * i / n;
      while (zi < Dn - 1 && kl[zi + 1] < zl) zi++;
      var fr = (zl - kl[zi]) / Math.max(1e-9, kl[zi + 1] - kl[zi]), d0 = dicht[zi], d1 = dicht[(zi + 1) % Dn];
      var nx = d0.nx + (d1.nx - d0.nx) * fr, ny = d0.ny + (d1.ny - d0.ny) * fr, nl = Math.hypot(nx, ny) || 1;
      roh.push({ x: d0.x + (d1.x - d0.x) * fr - mitte[0], y: d0.y + (d1.y - d0.y) * fr - mitte[1], nx: nx / nl, ny: ny / nl });
    }
    // Von der Mitte aus muss der Rand in einer Richtung umlaufen, auch für Innenwand und Grundplatte am Fuß
    function umlaufend(sk, off) {
      var sum = 0, vor = null, a, q, wi, d;
      for (a = 0; a <= n; a++) {
        q = roh[a % n]; wi = Math.atan2(sk * q.y + off * q.ny, sk * q.x + off * q.nx);
        if (vor !== null) { d = wi - vor; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; if (d < -1e-4) return false; sum += d; }
        vor = wi;
      }
      return Math.abs(sum - 2 * Math.PI) < 0.01;
    }
    if (!umlaufend(1, 0) || !umlaufend(f, -p.wand) || !umlaufend(f, 4)) throw fehler(nichtBaubar);
    // Start unten in der Mitte wie bei den anderen Formen
    var si = 0, sb = -2;
    for (i = 0; i < n; i++) { var ll = Math.hypot(roh[i].x, roh[i].y) || 1, cu = -roh[i].y / ll; if (cu > sb) { sb = cu; si = i; } }
    var fertig = roh.slice(si).concat(roh.slice(0, si));
    // Lage der Ecken entlang des Umrisses (0..1): dort kommt je eine Stake hin, wie bei einem echten eckigen Korb
    fertig.ecken = eckIdx.map(function (e) { return ((kl[e] / kl[Dn] - si / n) % 1 + 1) % 1; }).sort(function (a, b) { return a - b; });
    return fertig;
  }

  // ---------- Umriss der Wandaußenseite am Rand ----------
  function umriss(p) {
    var roh = [], i, n = 1440, t, x, y, nx, ny, l;
    if (p.form === 'viereck') {
      var a = p.laenge / 2, b = p.breite / 2;
      var r = Math.max(p.wand + 3, Math.min(p.ecke, Math.min(a, b) - 0.5));
      var gerade = [2 * (a - r), 2 * (b - r)], bogen = Math.PI * r / 2;
      var gesamt = 2 * gerade[0] + 2 * gerade[1] + 4 * bogen;
      // Start in der Mitte der unteren Seite, gegen den Uhrzeigersinn
      var st = [
        { typ: 'g', len: gerade[0] / 2, x0: 0, y0: -b, dx: 1, dy: 0 },
        { typ: 'b', len: bogen, cx: a - r, cy: -b + r, w0: -Math.PI / 2 },
        { typ: 'g', len: gerade[1], x0: a, y0: -b + r, dx: 0, dy: 1 },
        { typ: 'b', len: bogen, cx: a - r, cy: b - r, w0: 0 },
        { typ: 'g', len: gerade[0], x0: a - r, y0: b, dx: -1, dy: 0 },
        { typ: 'b', len: bogen, cx: -a + r, cy: b - r, w0: Math.PI / 2 },
        { typ: 'g', len: gerade[1], x0: -a, y0: b - r, dx: 0, dy: -1 },
        { typ: 'b', len: bogen, cx: -a + r, cy: -b + r, w0: Math.PI },
        { typ: 'g', len: gerade[0] / 2, x0: -a + r, y0: -b, dx: 1, dy: 0 }
      ];
      for (i = 0; i < n; i++) {
        var s = gesamt * i / n, k = 0;
        while (k < st.length - 1 && s > st[k].len) { s -= st[k].len; k++; }
        var e = st[k];
        if (e.typ === 'g') {
          roh.push({ x: e.x0 + e.dx * s, y: e.y0 + e.dy * s, nx: e.dy, ny: -e.dx });
        } else {
          var w = e.w0 + s / r;
          roh.push({ x: e.cx + r * Math.cos(w), y: e.cy + r * Math.sin(w), nx: Math.cos(w), ny: Math.sin(w) });
        }
      }
    } else if (p.form === 'frei') {
      roh = freiPunkte(p, n);
    } else if (p.form === 'herz') {
      // Herzkurve, auf Breite x Höhe gebracht, dann geglättet: Spitze und Kerbe bekommen Radien,
      // damit Wand, Bänder und Seil sich dort nicht selbst durchdringen
      var hz = [], m = 4000, x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
      for (i = 0; i < m; i++) {
        t = 2 * Math.PI * i / m;
        x = -16 * Math.pow(Math.sin(t), 3);
        y = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
        hz.push([x, y]); x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      }
      for (i = 0; i < m; i++) { hz[i][0] = (hz[i][0] - (x0 + x1) / 2) * p.laenge / (x1 - x0); hz[i][1] = (hz[i][1] - (y0 + y1) / 2) * p.breite / (y1 - y0); }
      // gleichmäßig nach Bogenlänge verteilen
      var kl = [0];
      for (i = 0; i < m; i++) { var hq = hz[(i + 1) % m]; kl.push(kl[i] + Math.hypot(hq[0] - hz[i][0], hq[1] - hz[i][1])); }
      var gl = [], zi = 0;
      for (i = 0; i < n; i++) {
        var zl = kl[m] * i / n;
        while (kl[zi + 1] < zl) zi++;
        var fr = (zl - kl[zi]) / Math.max(1e-9, kl[zi + 1] - kl[zi]), ha = hz[zi], hb = hz[(zi + 1) % m];
        gl.push([ha[0] + (hb[0] - ha[0]) * fr, ha[1] + (hb[1] - ha[1]) * fr]);
      }
      // glätten (rundum laufendes Mittel, mehrfach)
      var breiteFenster = Math.max(8, Math.round(n * 11 / kl[m])), lauf;
      for (lauf = 0; lauf < 4; lauf++) {
        var neu = [];
        for (i = 0; i < n; i++) {
          var sx = 0, sy = 0;
          for (var d = -breiteFenster; d <= breiteFenster; d++) { var g = gl[(i + d + n) % n]; sx += g[0]; sy += g[1]; }
          neu.push([sx / (2 * breiteFenster + 1), sy / (2 * breiteFenster + 1)]);
        }
        gl = neu;
      }
      // Das Glätten macht das Herz etwas kleiner: wieder genau auf die eingestellte Breite und Höhe bringen
      var gx0 = 1e9, gx1 = -1e9, gy0 = 1e9, gy1 = -1e9;
      for (i = 0; i < n; i++) { gx0 = Math.min(gx0, gl[i][0]); gx1 = Math.max(gx1, gl[i][0]); gy0 = Math.min(gy0, gl[i][1]); gy1 = Math.max(gy1, gl[i][1]); }
      for (i = 0; i < n; i++) { gl[i][0] = (gl[i][0] - (gx0 + gx1) / 2) * p.laenge / (gx1 - gx0); gl[i][1] = (gl[i][1] - (gy0 + gy1) / 2) * p.breite / (gy1 - gy0); }
      // Mittelpunkt etwas unter die Kerbe legen, Normalen aus der Richtung der Kurve
      var my = 0; for (i = 0; i < n; i++) my += gl[i][1]; my = my / n;
      for (i = 0; i < n; i++) {
        var vor = gl[(i + 1) % n], nach = gl[(i - 1 + n) % n], tx = vor[0] - nach[0], ty = vor[1] - nach[1];
        l = Math.hypot(tx, ty);
        roh.push({ x: gl[i][0], y: gl[i][1] - my, nx: ty / l, ny: -tx / l });
      }
    } else {
      var ra = p.laenge / 2, rb = (p.form === 'oval' ? p.breite : p.laenge) / 2;
      for (i = 0; i < n; i++) {
        t = 2 * Math.PI * i / n - Math.PI / 2;
        x = ra * Math.cos(t); y = rb * Math.sin(t);
        nx = x / (ra * ra); ny = y / (rb * rb); l = Math.hypot(nx, ny);
        roh.push({ x: x, y: y, nx: nx / l, ny: ny / l });
      }
    }
    return ausPunkten(roh);
  }

  // Macht aus einer geschlossenen Punktfolge einen Umriss, der sich nach Bogenlänge abfragen lässt
  function ausPunkten(roh) {
    var n = roh.length, i;
    var kum = [0];
    for (i = 0; i < n; i++) {
      var q = roh[(i + 1) % n];
      kum.push(kum[i] + Math.hypot(q.x - roh[i].x, q.y - roh[i].y));
    }
    var lang = kum[n];
    function bei(u) {
      u = u - Math.floor(u);
      var ziel = u * lang, lo = 0, hi = n;
      while (hi - lo > 1) { var m = (lo + hi) >> 1; if (kum[m] <= ziel) lo = m; else hi = m; }
      var f = (ziel - kum[lo]) / Math.max(1e-9, kum[lo + 1] - kum[lo]);
      var A = roh[lo], B = roh[(lo + 1) % n];
      var ax = A.nx + (B.nx - A.nx) * f, ay = A.ny + (B.ny - A.ny) * f, al = Math.hypot(ax, ay);
      return { x: A.x + (B.x - A.x) * f, y: A.y + (B.y - A.y) * f, nx: ax / al, ny: ay / al };
    }
    return { bei: bei, laenge: lang, roh: roh, ecken: roh.ecken || null };
  }

  // ---------- Netz-Sammler ----------
  function Netz() { this.pos = []; this.idx = []; }
  // Ein geschlossenes Teil: Punkte verschweißen, entartete Dreiecke weglassen, Außenseite prüfen
  Netz.prototype.teil = function (dreiecke) {
    var karte = {}, lokal = [], tri = [], i, j;
    function index(pt) {
      var key = Math.round(pt[0] * 1e4) + ',' + Math.round(pt[1] * 1e4) + ',' + Math.round(pt[2] * 1e4);
      var v = karte[key];
      if (v === undefined) { v = lokal.length / 3; karte[key] = v; lokal.push(pt[0], pt[1], pt[2]); }
      return v;
    }
    for (i = 0; i < dreiecke.length; i++) {
      var a = index(dreiecke[i][0]), b = index(dreiecke[i][1]), c = index(dreiecke[i][2]);
      if (a !== b && b !== c && a !== c) tri.push(a, b, c);
    }
    var vol = 0;
    for (i = 0; i < tri.length; i += 3) {
      var A = tri[i] * 3, B = tri[i + 1] * 3, C = tri[i + 2] * 3;
      vol += lokal[A] * (lokal[B + 1] * lokal[C + 2] - lokal[B + 2] * lokal[C + 1])
           - lokal[A + 1] * (lokal[B] * lokal[C + 2] - lokal[B + 2] * lokal[C])
           + lokal[A + 2] * (lokal[B] * lokal[C + 1] - lokal[B + 1] * lokal[C]);
    }
    var basis = this.pos.length / 3;
    for (j = 0; j < lokal.length; j++) this.pos.push(lokal[j]);
    for (i = 0; i < tri.length; i += 3) {
      if (vol >= 0) this.idx.push(basis + tri[i], basis + tri[i + 1], basis + tri[i + 2]);
      else this.idx.push(basis + tri[i], basis + tri[i + 2], basis + tri[i + 1]);
    }
    return Math.abs(vol) / 6;
  };
  // Gitter aus Ringen: ringe[i][k], in Pfadrichtung geschlossen, Querschnitt wahlweise geschlossen
  function gitter(ringe, querZu) {
    var out = [], m = ringe.length, k = ringe[0].length, i, j;
    for (i = 0; i < m; i++) {
      var R0 = ringe[i], R1 = ringe[(i + 1) % m];
      var ende = querZu ? k : k - 1;
      for (j = 0; j < ende; j++) {
        var j1 = (j + 1) % k;
        out.push([R0[j], R1[j], R1[j1]]);
        out.push([R0[j], R1[j1], R0[j1]]);
      }
    }
    return out;
  }
  // Gitter aus Ringen, in Pfadrichtung offen (Anfang und Ende werden nicht verbunden)
  function gitterOffen(ringe) {
    var out = [], m = ringe.length, k = ringe[0].length, i, j;
    for (i = 0; i < m - 1; i++) for (j = 0; j < k; j++) {
      var j1 = (j + 1) % k;
      out.push([ringe[i][j], ringe[i + 1][j], ringe[i + 1][j1]], [ringe[i][j], ringe[i + 1][j1], ringe[i][j1]]);
    }
    return out;
  }

  // ---------- Ein geflochtenes Gefäß bauen (Korb oder Untersetzer) ----------
  // U: Umriss der Wandaußenseite, c: Höhe, Maßstab über die Höhe, Boden, Staken, Reihen, Seile, Henkel
  function bauen(p, U, c) {
    var H = c.H, N = c.N, mass = c.mass, nRoh = U.roh.length;
    var R = p.seil / 2 * (c.seilMass || 1), sd = p.stake, bt = p.banddicke;
    function punkt(u, versatz, z) {
      var q = U.bei(u), s = mass(z);
      return [s * q.x + versatz * q.nx, s * q.y + versatz * q.ny, z];
    }
    // Abstand eines Punktes von der Wandaußenseite (plus = außen) samt Richtung nach außen
    function wandAbstand(pt, z) {
      var s = mass(z), best = 1e18, bi = 0, a, b, d, q, e;
      for (a = 0; a < nRoh; a += 8) { q = U.roh[a]; d = (pt[0] - s * q.x) * (pt[0] - s * q.x) + (pt[1] - s * q.y) * (pt[1] - s * q.y); if (d < best) { best = d; bi = a; } }
      e = bi;
      for (b = bi - 8; b <= bi + 8; b++) { a = (b + nRoh) % nRoh; q = U.roh[a]; d = (pt[0] - s * q.x) * (pt[0] - s * q.x) + (pt[1] - s * q.y) * (pt[1] - s * q.y); if (d < best) { best = d; e = a; } }
      q = U.roh[e];
      return { off: (pt[0] - s * q.x) * q.nx + (pt[1] - s * q.y) * q.ny, nx: q.nx, ny: q.ny };
    }
    // Hält einen Punkt eines Bandes im erlaubten Bereich: nicht tiefer als "grenze" in der Wand
    // (sonst schneidet ein gerades Band an engen Ecken in den Topf) und nicht weiter außen als "hoechst"
    // (sonst hängt es an Buchten frei in der Luft, statt der Wand zu folgen)
    function ausWand(pt, z, grenze, hoechst) {
      var w = wandAbstand(pt, z), d = 0;
      if (w.off < grenze) d = grenze - w.off; else if (hoechst !== undefined && w.off > hoechst) d = hoechst - w.off;
      if (d) { pt[0] += d * w.nx; pt[1] += d * w.ny; pt.bewegt = true; }
      return pt;
    }
    var netz = new Netz(), teile = 0, i, j, k;
    // Staken verteilen: gleichmäßig rundum; bei eigenen Formen sitzt in jeder Ecke eine Stake und der Rest
    // verteilt sich gleichmäßig auf die Seiten (sonst schneiden die Bänder die Ecken ab)
    var su = [];
    if (U.ecken && U.ecken.length >= 3 && !c.nurRing) {
      var me = U.ecken.length, gerade = N % 2 === 0;
      if (N < me) N = me;
      if ((N % 2 === 0) !== gerade) N += 1;
      var rest = N - me, lae = [], anz = [], vergeben = 0;
      for (i = 0; i < me; i++) lae.push(((U.ecken[(i + 1) % me] - U.ecken[i]) % 1 + 1) % 1);
      for (i = 0; i < me; i++) { anz.push(Math.floor(rest * lae[i])); vergeben += anz[i]; }
      while (vergeben < rest) {   // übrige Staken an die Seiten mit dem größten Abstand
        var gi = 0, gw = -1;
        for (i = 0; i < me; i++) if (lae[i] / (anz[i] + 1) > gw) { gw = lae[i] / (anz[i] + 1); gi = i; }
        anz[gi]++; vergeben++;
      }
      for (i = 0; i < me; i++) for (j = 0; j <= anz[i]; j++) su.push((U.ecken[i] + lae[i] * j / (anz[i] + 1)) % 1);
      su.sort(function (a, b) { return a - b; });
    } else for (i = 0; i < N; i++) su.push(i / N);
    var uS = function (a) { return su[((a % N) + N) % N]; };

    // Maße wie beim vermessenen Original: Staken sitzen halb in der Wand und sind mit ihr verschmolzen
    // (dicke Staken rücken so weit hinaus, dass sie nicht durch die Innenwand stoßen)
    var abstand = Math.max(ABSTAND, sd / 2 - p.wand + 0.3), K = 20, platte = c.platte;
    // Bänder: 4 mm hoch, 2 mm dick, oben und unten flach mit 45-Grad-Fasen (außen 0,7, innen 0,5 mm bei 2 mm Dicke)
    var zUnten = Math.min(platte, H * 0.2), zOben = H + 0.5;
    var reihen = Math.max(1, Math.round(c.reihen));
    var teilung = (zOben - zUnten) / reihen;
    var bw = Math.min(p.bandbreite, teilung * 0.99);
    var hw = bw / 2, hb = Math.min(bt / 2, hw - 0.2);
    var fo = Math.min(0.7 * hb, hw - 0.15), fi = Math.min(0.5 * hb, hw - 0.15);
    var profil = [[-hb + fi, -hw], [hb - fo, -hw], [hb, -hw + fo], [hb, hw - fo], [hb - fo, hw], [-hb + fi, hw], [-hb, hw - fi], [-hb, -hw + fi]], NP = profil.length;
    // Das Band läuft im gleichen Abstand um die Stakenmitte, abwechselnd außen und innen (innen liegt es in der Wand)
    var rc = Math.max(1, sd / 2 + hb - 1.3);
    var grenze = hb - p.wand + 0.2, innenOff = Math.max(abstand - rc, grenze);
    // Grundplatte: beim Korb bis unter die Staken, beim Untersetzer bis unter das Geflecht
    var kante = c.kante === 'band' ? abstand + rc + hb + 0.3 : abstand + sd / 2 - 0.4;

    if (c.nurRing) {
      // Untersetzer: eine Platte, die bis knapp über die Mitte des Seilrings hinaus reicht
      var MP = Math.max(240, Math.min(720, Math.round(U.laenge))), rp = [];
      for (i = 0; i < MP; i++) rp.push([[0, 0, 0], punkt(i / MP, R * 0.35, 0), punkt(i / MP, R * 0.35, c.boden), [0, 0, c.boden]]);
      netz.teil(gitter(rp, false)); teile++;
    }
    if (!c.nurRing) {
    // Wand, Boden und Grundplatte als ein Körper
    var M = Math.max(240, Math.min(720, Math.round(U.laenge))), ringe = [];
    for (i = 0; i < M; i++) {
      var u = i / M, q = U.bei(u), w = Math.atan2(q.y, q.x), hr = c.ablauf / 2;
      var loch0 = c.ablauf > 0.2 ? [hr * Math.cos(w), hr * Math.sin(w), 0] : [0, 0, 0];
      var loch1 = c.ablauf > 0.2 ? [hr * Math.cos(w), hr * Math.sin(w), c.boden] : [0, 0, c.boden];
      ringe.push([loch0, punkt(u, kante, 0), punkt(u, kante, platte), punkt(u, 0, platte), punkt(u, 0, H), punkt(u, -p.wand, H), punkt(u, -p.wand, c.boden), loch1]);
    }
    netz.teil(gitter(ringe, c.ablauf > 0.2)); teile++;

    // Staken
    for (i = 0; i < N; i++) {
      var us = uS(i), qs = U.bei(us), unten = [], oben = [], tri = [];
      var zs0 = platte * 0.5, zs1 = H;
      var c0 = punkt(us, abstand, zs0), c1 = punkt(us, abstand, zs1);
      for (k = 0; k < K; k++) {
        var wk = 2 * Math.PI * k / K, cx = Math.cos(wk) * sd / 2, cy = Math.sin(wk) * sd / 2;
        var ox = cx * qs.nx - cy * qs.ny, oy = cx * qs.ny + cy * qs.nx;
        unten.push([c0[0] + ox, c0[1] + oy, zs0]); oben.push([c1[0] + ox, c1[1] + oy, zs1]);
      }
      for (k = 0; k < K; k++) {
        var k1 = (k + 1) % K;
        tri.push([unten[k], unten[k1], oben[k1]], [unten[k], oben[k1], oben[k]]);
        tri.push([c0, unten[k1], unten[k]], [c1, oben[k], oben[k1]]);
      }
      netz.teil(tri); teile++;
    }

    // Rundung des Bandes außen um eine Stake: von der Geraden aus B0 bis zur Geraden nach B1
    function bogen(C, qn, B0, B1) {
      var e = [];
      [B0, B1].forEach(function (B) {
        var dx = B[0] - C[0], dy = B[1] - C[1], dd = Math.hypot(dx, dy), rr = Math.min(rc, dd * 0.9);
        var phi = Math.atan2(dy, dx), al = Math.acos(rr / dd), a1 = phi + al, a2 = phi - al;
        var s1 = Math.cos(a1) * qn.nx + Math.sin(a1) * qn.ny, s2 = Math.cos(a2) * qn.nx + Math.sin(a2) * qn.ny;
        e.push({ w: s1 > s2 ? a1 : a2, r: rr });
      });
      var wa = e[0].w, wd = e[1].w - wa, wn = Math.atan2(qn.ny, qn.nx);
      while (wd > Math.PI) wd -= 2 * Math.PI; while (wd < -Math.PI) wd += 2 * Math.PI;
      var mw = wa + wd / 2 - wn; while (mw > Math.PI) mw -= 2 * Math.PI; while (mw < -Math.PI) mw += 2 * Math.PI;
      if (Math.abs(mw) > Math.PI / 2) wd += wd > 0 ? -2 * Math.PI : 2 * Math.PI;
      return { wa: wa, wd: wd, r0: e[0].r, r1: e[1].r };
    }
    // Gerade Stücke fein unterteilen; jeder Punkt bleibt aus der Wand heraus und folgt an Buchten der Wand
    function verfeinern(pfad, zVon, geschlossen) {
      var fein = [], n = pfad.length, ende = geschlossen ? n : n - 1, a, b, t;
      for (a = 0; a < ende; a++) {
        var pa = pfad[a], pb = pfad[(a + 1) % n], za = zVon(pa), zb = zVon(pb);
        if (!pa.gerade) { t = ausWand([pa[0], pa[1]], za, grenze); fein.push([t[0], t[1], za]); continue; }
        var oa = wandAbstand(pa, za).off, ob = wandAbstand(pb, zb).off, lang = Math.hypot(pb[0] - pa[0], pb[1] - pa[1]), lauf, stueck, bewegt;
        // erst grob; musste ein Punkt verschoben werden (enge Ecke, Bucht), dasselbe Stück noch einmal fein,
        // damit das Band der Rundung der Wand genau folgt
        for (lauf = 0; lauf < 2; lauf++) {
          var st = Math.max(1, Math.ceil(lang / (lauf ? 0.8 : 2.5)));
          stueck = []; bewegt = false;
          for (b = 0; b < st; b++) {
            var zz = za + (zb - za) * b / st;
            t = ausWand([pa[0] + (pb[0] - pa[0]) * b / st, pa[1] + (pb[1] - pa[1]) * b / st], zz, grenze,
              b ? Math.max(grenze, oa + (ob - oa) * b / st) + 0.02 : undefined);
            if (t.bewegt) bewegt = true;
            stueck.push([t[0], t[1], zz]);
          }
          if (!bewegt) break;
        }
        for (b = 0; b < stueck.length; b++) fein.push(stueck[b]);
      }
      if (!geschlossen) { var le = pfad[n - 1], zl = zVon(le); t = ausWand([le[0], le[1]], zl, grenze); fein.push([t[0], t[1], zl]); }
      return fein;
    }
    function markiert(x, y, gerade, z) { var a = [x, y, z]; a.gerade = gerade; return a; }
    // Querschnitt des Bandes an einem Pfadpunkt; die Neigung der Wand wird über die Höhe mitgenommen
    function bandRing(P0, ax, ay) {
      var ring = [], sk = mass(P0[2]), b;
      for (b = 0; b < NP; b++) {
        var f6 = mass(P0[2] + profil[b][1]) / sk;
        ring.push([(P0[0] + ax * profil[b][0]) * f6, (P0[1] + ay * profil[b][0]) * f6, P0[2] + profil[b][1]]);
      }
      return ring;
    }

    // Einzelne Reihen: jedes Band ist ein geschlossener Ring, der abwechselnd vor und hinter den Staken läuft
    for (j = 0; j < (c.spirale ? 0 : reihen); j++) {
      var zk = zUnten + teilung * (j + 0.5), pfad = [];
      for (i = j % 2; i < N; i += 2) {
        var qm = U.bei(uS(i)), C = punkt(uS(i), abstand, zk);
        var B0 = punkt(uS(i - 1), innenOff, zk), B1 = punkt(uS(i + 1), innenOff, zk), bg = bogen(C, qm, B0, B1);
        pfad.push(markiert(B0[0], B0[1], true, zk));
        for (k = 0; k <= 10; k++) {
          var wk2 = bg.wa + bg.wd * k / 10, rk = bg.r0 + (bg.r1 - bg.r0) * k / 10;
          pfad.push(markiert(C[0] + rk * Math.cos(wk2), C[1] + rk * Math.sin(wk2), k === 10, zk));
        }
      }
      pfad = verfeinern(pfad, function (pt) { return pt[2]; }, true);
      var br = [], np = pfad.length;
      for (i = 0; i < np; i++) {
        var pv = pfad[(i + 1) % np], pn = pfad[(i - 1 + np) % np], tx = pv[0] - pn[0], ty = pv[1] - pn[1], tl = Math.hypot(tx, ty) || 1;
        br.push(bandRing(pfad[i], ty / tl, -tx / tl));
      }
      netz.teil(gitter(br, true)); teile++;
    }

    // Spirale: wie beim echten Korbflechten läuft ein einziges Band fortlaufend um eine ungerade Zahl von Staken nach oben
    if (c.spirale) {
      var KK = N * (reihen - 1); if (KK % 2) KK += 1;
      var zVon = function (kk) { return zUnten + teilung * (0.5 + kk / N); };
      var hinten = function (kk) { var z = zVon(kk), q = punkt(uS(kk), innenOff, z); return markiert(q[0], q[1], true, z); };
      var sp = [hinten(0)];
      for (var kk = 1; kk < KK; kk += 2) {
        var zS = zVon(kk), uK = uS(kk), qS = U.bei(uK), CS = punkt(uK, abstand, zS), bS = bogen(CS, qS, hinten(kk - 1), hinten(kk + 1));
        for (k = 0; k <= 10; k++) {
          var wS = bS.wa + bS.wd * k / 10, rS2 = bS.r0 + (bS.r1 - bS.r0) * k / 10;
          sp.push(markiert(CS[0] + rS2 * Math.cos(wS), CS[1] + rS2 * Math.sin(wS), k === 10, zVon(kk - 0.35 + 0.7 * k / 10)));
        }
        sp.push(hinten(kk + 1));
      }
      sp = verfeinern(sp, function (pt) { return pt[2]; }, false);
      var rs = [], tri3 = [];
      for (i = 0; i < sp.length; i++) {
        var vS = sp[Math.min(sp.length - 1, i + 1)], nS = sp[Math.max(0, i - 1)], tX = vS[0] - nS[0], tY = vS[1] - nS[1], tL = Math.hypot(tX, tY) || 1;
        rs.push(bandRing(sp[i], tY / tL, -tX / tL));
      }
      tri3 = gitterOffen(rs);
      for (k = 0; k < NP; k++) {
        // Deckel an Anfang und Ende, im selben Umlaufsinn wie die Seitenflächen
        tri3.push([sp[0], rs[0][k], rs[0][(k + 1) % NP]], [sp[sp.length - 1], rs[rs.length - 1][(k + 1) % NP], rs[rs.length - 1][k]]);
      }
      netz.teil(tri3); teile++;
    }

    }

    // Seil aus fünf runden Strängen um einen Kern (Maße wie beim Original: Stränge 3 mm dick bei 8,2 mm Seil).
    // Die Punkte des Querschnitts drehen sich mit den Strängen mit, so bleiben Rillen und Kuppen scharf.
    var straenge = 5, dStr = R * 0.634, rStr = R * 0.366, kern = R * 0.456, KS = 50, teilw = 2 * Math.PI / straenge, phase = 0.3 * Math.PI;
    function huelle(d) {
      d = d - teilw * Math.round(d / teilw);
      var s = dStr * Math.sin(d);
      return Math.max(kern, dStr * Math.cos(d) + Math.sqrt(Math.max(0, rStr * rStr - s * s)));
    }
    function seil(zMitte, versatz, faktor) {
      var umfang = U.laenge * mass(zMitte) + 2 * Math.PI * versatz;
      var schlaege = Math.max(8, Math.round(umfang / (2 * R * faktor)));
      var MS = Math.min(1400, schlaege * 8), sr = [], a, b, schub = schlaege * KS / straenge;
      for (a = 0; a < MS; a++) {
        var ua = a / MS, ring = [], dreh = 2 * Math.PI * schlaege * ua / straenge;
        for (b = 0; b < KS; b++) {
          var loc = 2 * Math.PI * b / KS, th = loc - dreh + phase, r = huelle(loc), z = zMitte + r * Math.sin(th);
          ring.push(punkt(ua, versatz + r * Math.cos(th), z < 0 ? 0 : z));
        }
        sr.push(ring);
      }
      // Schluss: der letzte Ring ist der erste, nur um ganze Stränge weitergedreht
      var schluss = [];
      for (b = 0; b < KS; b++) schluss.push(sr[0][(((b - schub) % KS) + KS) % KS]);
      sr.push(schluss);
      netz.teil(gitterOffen(sr)); teile++;
    }
    // Fußseil: rund, liegt auf dem Druckbett auf; bei dünnem Boden rückt es so weit hinaus, dass es nicht in den Topf ragt
    var zFrei = c.boden + 0.3, wMax = zFrei <= R ? R : Math.sqrt(Math.max(0, R * R - (zFrei - R) * (zFrei - R)));
    var vFuss = Math.max(abstand + 0.05, wMax - p.wand + 0.05);
    if (c.nurRing) seil(R, 0, 0.92);
    else if (c.fussSeil) seil(R, vFuss, 0.92);
    // Randseil: sitzt mittig über Wand und Staken; bei dickem Seil rückt es hinaus, damit es innen nicht zu flach überhängt
    var zRand = H + R * 0.05, vRand = Math.max(abstand - 0.45, 0.707 * R - p.wand);
    if (!c.nurRing) seil(zRand, vRand, 0.76);

    // Klappbarer Henkel: runder Bogen aus gedrehtem Seil als eigenes Teil. Er wird flach liegend gedruckt (ohne Stützen).
    // Seine zwei Zapfen rasten von außen in die Ösen, die oben auf dem Rand stehen; so lässt er sich umklappen und abnehmen.
    var henkelInfo = null, henkelTeil = null;
    if (!c.nurRing && (c.henkel === 'quer' || c.henkel === 'laengs')) {
      var dR = c.henkel === 'laengs' ? [1, 0] : [0, 1], fp = [], fq = [], sR = mass(zRand);
      [-1, 1].forEach(function (vz) {
        var bestI = 0, bestC = -2, a, q, l, cc;
        for (a = 0; a < nRoh; a++) { q = U.roh[a]; l = Math.hypot(q.x, q.y) || 1; cc = (q.x * dR[0] + q.y * dR[1]) * vz / l; if (cc > bestC) { bestC = cc; bestI = a; } }
        q = U.roh[bestI];
        fp.push([sR * q.x + vRand * q.nx, sR * q.y + vRand * q.ny]); fq.push(q);
      });
      var span = Math.hypot(fp[1][0] - fp[0][0], fp[1][1] - fp[0][1]);
      var hdx = (fp[1][0] - fp[0][0]) / span, hdy = (fp[1][1] - fp[0][1]) / span, hmx = (fp[0][0] + fp[1][0]) / 2, hmy = (fp[0][1] + fp[1][1]) / 2;
      var e2x = hdy, e2y = -hdx;
      // Zapfen und Öse: 0,3 mm Luft rundum; die Drehachse liegt knapp über dem Randseil
      var rp = Math.max(1.8, Math.min(2.5, 0.62 * R)), rb = rp + 0.3, zPiv = zRand + R + 0.4 + rb;
      // Ösen: kleine Schlaufen aus dünnem gedrehtem Seil, die auf dem Rand stehen (ein umgedrehtes U quer zur Drehachse).
      // Der Henkel sitzt innen neben den Ösen, seine Zapfen greifen von innen nach außen hinein.
      var Re = Math.max(1.6, 0.5 * R), rcE = rb + Re, sH = -2 * R - 0.4, sOese = -R + 0.2 + Re, KE = 30, lobeE = 2 * Re * 0.76;
      // Jede Öse ist EIN durchgehendes Seilstück: Es kommt außen an der Wand hoch, legt sich außen um das Randseil,
      // bildet oben die Schlaufe für den Zapfen und läuft auf der anderen Seite genauso wieder hinunter.
      [0, 1].forEach(function (fi) {
        var q = fq[fi], vz = fi ? 1 : -1, nx = hdx * vz, ny = hdy * vz, qn = Math.max(1, q.x * nx + q.y * ny);
        var wandBei = function (z) { return -vRand + (mass(z) - sR) * qn; };   // Wandaußenseite, gemessen von der Mitte des Randseils
        var offE = Math.max(0.2, Re - p.wand + 0.3), Rw = R + 0.45 * Re, zT1 = zRand - R - 9, zT0 = zT1 - 4.5;
        var th1 = Math.acos(Math.max(-1, Math.min(1, sOese / Rw))), th0 = -55 * Math.PI / 180, halb = [], a;
        halb.push([wandBei(zT0) + offE + 0.8, zT0]);
        halb.push([wandBei(zT1) + offE + 3, zT1]);
        halb.push([wandBei(zRand - R - 1.5) + offE + 3, zRand - R - 1.5]);
        for (a = 0; a <= 14; a++) { var th = th0 + (th1 - th0) * a / 14; halb.push([Rw * Math.cos(th), zRand + Rw * Math.sin(th)]); }
        halb.push([sOese, zPiv]);
        var roh3 = [];
        for (a = 0; a < halb.length; a++) roh3.push([-rcE, halb[a][0], halb[a][1]]);
        for (a = 1; a < 12; a++) { var wb = Math.PI - Math.PI * a / 12; roh3.push([rcE * Math.cos(wb), sOese, zPiv + rcE * Math.sin(wb)]); }
        for (a = halb.length - 1; a >= 0; a--) roh3.push([rcE, halb[a][0], halb[a][1]]);
        // Ecken ausrunden, dann in gleichen Schritten ablaufen
        var lauf, glatt;
        for (lauf = 0; lauf < 3; lauf++) {
          glatt = [roh3[0]];
          for (a = 0; a < roh3.length - 1; a++) {
            var A = roh3[a], B = roh3[a + 1];
            glatt.push([A[0] * 0.75 + B[0] * 0.25, A[1] * 0.75 + B[1] * 0.25, A[2] * 0.75 + B[2] * 0.25], [A[0] * 0.25 + B[0] * 0.75, A[1] * 0.25 + B[1] * 0.75, A[2] * 0.25 + B[2] * 0.75]);
          }
          glatt.push(roh3[roh3.length - 1]); roh3 = glatt;
        }
        var kl3 = [0];
        for (a = 1; a < roh3.length; a++) kl3.push(kl3[a - 1] + Math.hypot(roh3[a][0] - roh3[a - 1][0], roh3[a][1] - roh3[a - 1][1], roh3[a][2] - roh3[a - 1][2]));
        var L3 = kl3[kl3.length - 1], n3 = Math.ceil(L3 / 0.8), pf = [], zi3 = 0;
        for (a = 0; a <= n3; a++) {
          var sl = L3 * a / n3;
          while (zi3 < roh3.length - 2 && kl3[zi3 + 1] < sl) zi3++;
          var f3 = (sl - kl3[zi3]) / Math.max(1e-9, kl3[zi3 + 1] - kl3[zi3]), A3 = roh3[zi3], B3 = roh3[zi3 + 1];
          pf.push([A3[0] + (B3[0] - A3[0]) * f3, A3[1] + (B3[1] - A3[1]) * f3, A3[2] + (B3[2] - A3[2]) * f3]);
        }
        // Querschnitte entlang des Pfads, die Bezugsrichtung wird ohne Verdrehen mitgeführt
        var ref = [0, 1, 0], er = [], em = [], b3;
        for (a = 0; a <= n3; a++) {
          var Pv = pf[Math.min(n3, a + 1)], Pn = pf[Math.max(0, a - 1)], tx = Pv[0] - Pn[0], ty = Pv[1] - Pn[1], tz = Pv[2] - Pn[2], tl = Math.hypot(tx, ty, tz) || 1;
          tx /= tl; ty /= tl; tz /= tl;
          var dt = ref[0] * tx + ref[1] * ty + ref[2] * tz, ux = ref[0] - dt * tx, uy = ref[1] - dt * ty, uz = ref[2] - dt * tz, ul = Math.hypot(ux, uy, uz) || 1;
          ux /= ul; uy /= ul; uz /= ul; ref = [ux, uy, uz];
          var wx = ty * uz - tz * uy, wy = tz * ux - tx * uz, wz = tx * uy - ty * ux;
          var dq = 2 * Math.PI * (L3 * a / n3 / lobeE) / straenge, ring = [], P0 = pf[a];
          var welt = function (v) { return [fp[fi][0] + e2x * v[0] + nx * v[1], fp[fi][1] + e2y * v[0] + ny * v[1], v[2]]; };
          for (b3 = 0; b3 < KE; b3++) {
            var lq = 2 * Math.PI * b3 / KE, wq = lq - dq, rq = huelle(lq) * Re / R, ca = rq * Math.cos(wq), sa = rq * Math.sin(wq);
            ring.push(welt([P0[0] + ux * ca + wx * sa, P0[1] + uy * ca + wy * sa, P0[2] + uz * ca + wz * sa]));
          }
          er.push(ring); em.push(welt(P0));
        }
        var triE = gitterOffen(er);
        for (b3 = 0; b3 < KE; b3++) triE.push([em[0], er[0][b3], er[0][(b3 + 1) % KE]], [em[n3], er[n3][(b3 + 1) % KE], er[n3][b3]]);
        netz.teil(triE); teile++;
      });
      // Der Henkel in Drucklage: der Bogen liegt in der Ebene des Druckbetts (x entlang der Drehachse, y nach oben am Korb),
      // die Unterseite ist abgeflacht, damit er gut haftet
      // Die Enden laufen erst ein Stück gerade nach oben (bis y0), darüber beginnt der Bogen
      var ha = span / 2 + sH, y0 = rb + 1, hh = Math.max(y0 + 0.15 * ha, Math.max(0.3, Math.min(4, 2 * c.henkelhoehe / 100)) * ha);
      var zc = 0.7 * R, zp = rp - 0.2, lgE = rp + 2.5, lobe = 2 * R * 0.76, eingriff = Math.min(3.2, 2 * Re - 0.6);
      var fe = [], nE = 1200, lE = [0];
      for (i = 0; i <= nE; i++) { var tE = Math.PI - Math.PI * i / nE; fe.push([ha * Math.cos(tE), y0 + (hh - y0) * Math.sin(tE)]); if (i) lE.push(lE[i - 1] + Math.hypot(fe[i][0] - fe[i - 1][0], fe[i][1] - fe[i - 1][1])); }
      var gerade = lgE + y0, Lh = lE[nE] + 2 * gerade, nRu = 2 * Math.ceil(Lh / 1.6), ze = 0, weg = [];
      for (i = 0; i <= nRu; i++) {
        var sE = Lh * i / nRu - gerade;
        if (sE <= 0) { weg.push({ x: -ha, y: y0 + sE, beta: Math.PI / 2 }); continue; }
        if (sE >= lE[nE]) { weg.push({ x: ha, y: y0 + lE[nE] - sE, beta: -Math.PI / 2 }); continue; }
        while (ze < nE - 1 && lE[ze + 1] < sE) ze++;
        var fE = (sE - lE[ze]) / Math.max(1e-9, lE[ze + 1] - lE[ze]);
        weg.push({ x: fe[ze][0] + (fe[ze + 1][0] - fe[ze][0]) * fE, y: fe[ze][1] + (fe[ze + 1][1] - fe[ze][1]) * fE, beta: Math.atan2(fe[ze + 1][1] - fe[ze][1], fe[ze + 1][0] - fe[ze][0]) });
      }
      var hn = new Netz(), hrg = [], mitten = [], nR = weg.length - 1, rundung = Math.min(3, lgE * 0.6);
      for (i = 0; i <= nR; i++) {
        var wp = weg[i], sg = Lh * i / nR, dEnde = Math.min(sg, Lh - sg);
        var sk = dEnde >= rundung ? 1 : Math.max(0.2, Math.sqrt(1 - (1 - dEnde / rundung) * (1 - dEnde / rundung)));   // Enden abgerundet
        var mxl = Math.sin(wp.beta), myl = -Math.cos(wp.beta), drehH = 2 * Math.PI * (sg / lobe) / straenge, hring = [];
        for (k = 0; k < KS; k++) {
          var locH = 2 * Math.PI * k / KS, tw = locH - drehH, rH = huelle(locH) * sk;
          hring.push([wp.x + mxl * rH * Math.cos(tw), wp.y + myl * rH * Math.cos(tw), Math.max(0, zc + rH * Math.sin(tw))]);
        }
        hrg.push(hring); mitten.push([wp.x, wp.y, zc]);
      }
      var triH = gitterOffen(hrg);
      for (k = 0; k < KS; k++) triH.push([mitten[0], hrg[0][k], hrg[0][(k + 1) % KS]], [mitten[nR], hrg[nR][(k + 1) % KS], hrg[nR][k]]);
      hn.teil(triH);
      // Zapfen: zeigen nach außen in die Ösen, liegen beim Druck mit einer kleinen Fläche auf dem Bett, vorn angefast zum Einrasten
      [-1, 1].forEach(function (vz) {
        var spitze = span / 2 + sOese - Re + eingriff, xs = [ha, spitze - 1, spitze], rs = [rp, rp, rp - 0.9], zr = [], KZ = 24, a, b2;
        for (a = 0; a < 3; a++) {
          var ring = [];
          for (b2 = 0; b2 < KZ; b2++) { var pz = 2 * Math.PI * b2 / KZ; ring.push([vz * xs[a], rs[a] * Math.cos(pz), Math.max(0, zp + rs[a] * Math.sin(pz))]); }
          zr.push(ring);
        }
        var triZ = gitterOffen(zr), m0 = [vz * xs[0], 0, zp], m2 = [vz * xs[2], 0, zp];
        for (b2 = 0; b2 < KZ; b2++) triZ.push([m0, zr[0][b2], zr[0][(b2 + 1) % KZ]], [m2, zr[2][(b2 + 1) % KZ], zr[2][b2]]);
        hn.teil(triZ);
      });
      // Dasselbe Teil eingehängt am Korb (für die Vorschau): Zapfenachse auf die Drehachse gelegt
      var hp = new Float32Array(hn.pos), mont = new Float32Array(hp.length), hmn = [1e9, 1e9, 1e9], hmxx = [-1e9, -1e9, -1e9];
      for (i = 0; i < hp.length; i += 3) {
        mont[i] = hmx + hdx * hp[i] + e2x * (hp[i + 2] - zp);
        mont[i + 1] = hmy + hdy * hp[i] + e2y * (hp[i + 2] - zp);
        mont[i + 2] = zPiv + hp[i + 1];
        for (k = 0; k < 3; k++) { if (hp[i + k] < hmn[k]) hmn[k] = hp[i + k]; if (hp[i + k] > hmxx[k]) hmxx[k] = hp[i + k]; }
      }
      henkelTeil = { pos: hp, idx: new Uint32Array(hn.idx), montiert: mont, min: hmn, max: hmxx, dreiecke: hn.idx.length / 3,
        groesse: [hmxx[0] - hmn[0], hmxx[1] - hmn[1], hmxx[2] - hmn[2]], oben: zPiv + hh + R,
        achse: { x: hmx, y: hmy, z: zPiv, dx: hdx, dy: hdy } };
      henkelInfo = { hoehe: hh, ueberRand: zPiv + hh - zRand, spannweite: 2 * ha, zapfen: 2 * rp, oese: 2 * rb, eingriff: eingriff };
    }

    // Maße
    var mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
    for (i = 0; i < netz.pos.length; i += 3) for (k = 0; k < 3; k++) {
      if (netz.pos[i + k] < mn[k]) mn[k] = netz.pos[i + k];
      if (netz.pos[i + k] > mx[k]) mx[k] = netz.pos[i + k];
    }
    return {
      pos: new Float32Array(netz.pos), idx: new Uint32Array(netz.idx),
      staken: N, reihen: reihen, teilung: teilung, bandbreite: bw, teile: teile, min: mn, max: mx,
      groesse: [mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]], dreiecke: netz.idx.length / 3,
      henkel: henkelInfo, henkelTeil: henkelTeil, fussAussen: vFuss + R, wandhoehe: H, seilUnterkante: zRand - R
    };
  }

  // Umriss für den Untersetzer: der Fuß des Korbs, rundum um "off" nach außen gesetzt. Buchten (Herz, eigene Formen)
  // werden dabei mit dem Radius "rund" ausgerundet, damit Wand, Geflecht und Seil dort Platz haben.
  function versetzt(U, skala, off, rund) {
    var n = U.roh.length, M = 1440, P = [], Q = [], rad = [], i, k, ex, ey, w, c, d, best, R1 = off + rund;
    for (i = 0; i < n; i++) P.push([U.roh[i].x * skala, U.roh[i].y * skala]);
    for (k = 0; k < M; k++) {
      w = -Math.PI / 2 + 2 * Math.PI * k / M; ex = Math.cos(w); ey = Math.sin(w); best = 0;
      for (i = 0; i < n; i++) {
        c = P[i][0] * ey - P[i][1] * ex;
        if (c > -R1 && c < R1) { d = P[i][0] * ex + P[i][1] * ey + Math.sqrt(R1 * R1 - c * c); if (d > best) best = d; }
      }
      Q.push([best * ex, best * ey]);
    }
    for (k = 0; k < M; k++) {
      w = -Math.PI / 2 + 2 * Math.PI * k / M; ex = Math.cos(w); ey = Math.sin(w); best = 1e18;
      for (i = 0; i < M; i++) {
        c = Q[i][0] * ey - Q[i][1] * ex;
        if (c > -rund && c < rund) { d = Q[i][0] * ex + Q[i][1] * ey; if (d > 0) { d -= Math.sqrt(rund * rund - c * c); if (d < best) best = d; } }
      }
      rad.push([best * ex, best * ey]);
    }
    var roh = [];
    for (k = 0; k < M; k++) {
      var v = rad[(k + 1) % M], z = rad[(k - 1 + M) % M], tx = v[0] - z[0], ty = v[1] - z[1], tl = Math.hypot(tx, ty) || 1;
      roh.push({ x: rad[k][0], y: rad[k][1], nx: ty / tl, ny: -tx / tl });
    }
    return ausPunkten(roh);
  }

  // ---------- Korb erzeugen, auf Wunsch mit Henkel und passendem Untersetzer ----------
  function erzeuge(eingabe) {
    var p = {}, key;
    for (key in STANDARD) p[key] = (eingabe && eingabe[key] !== undefined) ? eingabe[key] : STANDARD[key];
    var U = umriss(p), H = p.hoehe, f = p.fuss / 100;
    var N = 2 * Math.max(3, Math.round(p.paare)) + (p.spirale ? 1 : 0);
    // Grundplatte unter dem Topfboden (zweilagiger Boden wie beim Original)
    var platte = Math.max(1, Math.min(p.boden - 1, p.boden - p.wand));
    var korb = bauen(p, U, {
      H: H, mass: function (z) { var zz = Math.max(0, Math.min(H, z)); return f + (1 - f) * zz / H; },
      boden: p.boden, ablauf: p.ablauf, platte: platte, kante: 'stake', N: N, spirale: !!p.spirale, reihen: p.reihen,
      fussSeil: true, henkel: p.henkel, henkelhoehe: p.henkelhoehe
    });
    if (p.untersetzer) {
      // Der Untersetzer ist eine Platte mit dem gleichen Seilring wie am Fuß des Korbs.
      // Der Ring liegt rundum mit "spiel" Luft um das Fußseil (gemessen in der Höhe, in der das Fußseil am dicksten ist).
      var RU = p.seil / 2, bodenU = Math.max(1.6, Math.min(3, RU * 0.75));
      var U2 = versetzt(U, f + (1 - f) * Math.min(RU, H) / H, korb.fussAussen + p.spiel + RU, Math.max(8, RU + 4));
      korb.untersetzer = bauen(p, U2, {
        H: bodenU, mass: function () { return 1; }, boden: bodenU, ablauf: 0, platte: 1, kante: 'band', N: 6, spirale: false, reihen: 1,
        fussSeil: true, nurRing: true, henkel: 'aus', henkelhoehe: 100
      });
      korb.untersetzer.boden = bodenU; korb.untersetzer.rand = 2 * RU - bodenU;
    }
    return korb;
  }

  // Teile für Vorschau oder Datei: 'korb', 'henkel', 'untersetzer', 'alles' (alle Teile liegend auf dem Druckbett)
  // oder 'vorschau' (Henkel eingehängt, Korb steht im Untersetzer)
  function teileFuer(n, art) {
    var u = n.untersetzer, h = n.henkelTeil, dz = u ? u.boden : 0;
    function schieben(pos, dx, dy, dz2) {
      var q = new Float32Array(pos.length), i;
      for (i = 0; i < q.length; i += 3) { q[i] = pos[i] + dx; q[i + 1] = pos[i + 1] + dy; q[i + 2] = pos[i + 2] + dz2; }
      return q;
    }
    var korb = { name: 'Korb', pos: n.pos, idx: n.idx };
    if (art === 'vorschau') {
      var v = [{ name: 'Korb', pos: dz ? schieben(n.pos, 0, 0, dz) : n.pos, idx: n.idx }];
      if (h) v.push({ name: 'Henkel', pos: dz ? schieben(h.montiert, 0, 0, dz) : h.montiert, idx: h.idx });
      if (u) v.push({ name: 'Untersetzer', pos: u.pos, idx: u.idx });
      return v;
    }
    var henkelFlach = h ? { name: 'Henkel', pos: schieben(h.pos, -(h.min[0] + h.max[0]) / 2, -(h.min[1] + h.max[1]) / 2, 0), idx: h.idx } : null;
    if (art === 'henkel' && h) return [henkelFlach];
    if (art === 'untersetzer' && u) return [{ name: 'Untersetzer', pos: u.pos, idx: u.idx }];
    if (art !== 'alles' || (!u && !h)) return [korb];
    // alles: Korb und Untersetzer nebeneinander, der Henkel liegt davor
    var luecke = 8, bk = n.max[0] - n.min[0], bu = u ? u.max[0] - u.min[0] : 0, breite = bk + (u ? luecke + bu : 0), x0 = -breite / 2;
    var liste = [{ name: 'Korb', pos: schieben(n.pos, x0 - n.min[0], 0, 0), idx: n.idx }];
    if (u) liste.push({ name: 'Untersetzer', pos: schieben(u.pos, x0 + bk + luecke - u.min[0], 0, 0), idx: u.idx });
    if (h) {
      var vorn = Math.min(n.min[1], u ? u.min[1] : 1e9);
      liste.push({ name: 'Henkel', pos: schieben(h.pos, -(h.min[0] + h.max[0]) / 2, vorn - luecke - h.max[1], 0), idx: h.idx });
    }
    return liste;
  }
  function verbinden(teile) {
    var np = 0, ni = 0, i, k;
    for (i = 0; i < teile.length; i++) { np += teile[i].pos.length; ni += teile[i].idx.length; }
    var pos = new Float32Array(np), idx = new Uint32Array(ni), op = 0, oi = 0;
    for (i = 0; i < teile.length; i++) {
      pos.set(teile[i].pos, op);
      for (k = 0; k < teile[i].idx.length; k++) idx[oi + k] = teile[i].idx[k] + op / 3;
      op += teile[i].pos.length; oi += teile[i].idx.length;
    }
    return { pos: pos, idx: idx };
  }

  // ---------- Ausgabe ----------
  function stl(n) {
    var t = n.idx.length / 3, buf = new ArrayBuffer(84 + 50 * t), dv = new DataView(buf), o = 84, i, k;
    dv.setUint32(80, t, true);
    for (i = 0; i < t; i++) {
      var a = n.idx[i * 3] * 3, b = n.idx[i * 3 + 1] * 3, c = n.idx[i * 3 + 2] * 3, P = n.pos;
      var ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2];
      var vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
      var nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.hypot(nx, ny, nz) || 1;
      dv.setFloat32(o, nx / l, true); dv.setFloat32(o + 4, ny / l, true); dv.setFloat32(o + 8, nz / l, true); o += 12;
      var e = [a, b, c];
      for (k = 0; k < 3; k++) {
        dv.setFloat32(o, P[e[k]], true); dv.setFloat32(o + 4, P[e[k] + 1], true); dv.setFloat32(o + 8, P[e[k] + 2], true); o += 12;
      }
      o += 2;
    }
    return new Uint8Array(buf);
  }

  var crcTab = null;
  function crc32(d) {
    var i, j, c;
    if (!crcTab) { crcTab = []; for (i = 0; i < 256; i++) { c = i; for (j = 0; j < 8; j++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1); crcTab[i] = c >>> 0; } }
    c = 0xFFFFFFFF;
    for (i = 0; i < d.length; i++) c = crcTab[(c ^ d[i]) & 255] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
  }
  function utf8(s) {
    if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(s);
    return new Uint8Array(Buffer.from(s, 'utf8'));
  }
  // ZIP ohne Kompression
  function zip(dateien) {
    var teile = [], zentral = [], off = 0, i;
    for (i = 0; i < dateien.length; i++) {
      var name = utf8(dateien[i].name), d = dateien[i].daten, c = crc32(d);
      var h = new DataView(new ArrayBuffer(30));
      h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(8, 0, true);
      h.setUint32(14, c, true); h.setUint32(18, d.length, true); h.setUint32(22, d.length, true); h.setUint16(26, name.length, true);
      teile.push(new Uint8Array(h.buffer), name, d);
      var z = new DataView(new ArrayBuffer(46));
      z.setUint32(0, 0x02014b50, true); z.setUint16(4, 20, true); z.setUint16(6, 20, true);
      z.setUint32(16, c, true); z.setUint32(20, d.length, true); z.setUint32(24, d.length, true);
      z.setUint16(28, name.length, true); z.setUint32(42, off, true);
      zentral.push(new Uint8Array(z.buffer), name);
      off += 30 + name.length + d.length;
    }
    var zl = 0; for (i = 0; i < zentral.length; i++) zl += zentral[i].length;
    var e = new DataView(new ArrayBuffer(22));
    e.setUint32(0, 0x06054b50, true); e.setUint16(8, dateien.length, true); e.setUint16(10, dateien.length, true);
    e.setUint32(12, zl, true); e.setUint32(16, off, true);
    var alle = teile.concat(zentral, [new Uint8Array(e.buffer)]), gesamt = 0;
    for (i = 0; i < alle.length; i++) gesamt += alle[i].length;
    var out = new Uint8Array(gesamt), pos = 0;
    for (i = 0; i < alle.length; i++) { out.set(alle[i], pos); pos += alle[i].length; }
    return out;
  }
  // 3MF mit einem oder mehreren Objekten; "was" ist ein Netz {pos, idx} oder eine Liste von Teilen {name, pos, idx}
  function dreiMF(was, titel) {
    var liste = Array.isArray(was) ? was : [{ name: titel, pos: was.pos, idx: was.idx }], objekte = [], bau = [], o, i;
    for (o = 0; o < liste.length; o++) {
      var v = [], t = [], P = liste[o].pos, I = liste[o].idx;
      for (i = 0; i < P.length; i += 3) v.push('<vertex x="' + P[i].toFixed(4) + '" y="' + P[i + 1].toFixed(4) + '" z="' + P[i + 2].toFixed(4) + '"/>');
      for (i = 0; i < I.length; i += 3) t.push('<triangle v1="' + I[i] + '" v2="' + I[i + 1] + '" v3="' + I[i + 2] + '"/>');
      objekte.push('<object id="' + (o + 1) + '" type="model" name="' + (liste[o].name || titel) + '">\n<mesh>\n<vertices>\n' + v.join('\n') +
        '\n</vertices>\n<triangles>\n' + t.join('\n') + '\n</triangles>\n</mesh>\n</object>');
      bau.push('<item objectid="' + (o + 1) + '"/>');
    }
    var model = '<?xml version="1.0" encoding="UTF-8"?>\n' +
      '<model unit="millimeter" xml:lang="de-DE" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">\n' +
      '<metadata name="Title">' + titel + '</metadata>\n<metadata name="Application">Flechtwerk</metadata>\n' +
      '<resources>\n' + objekte.join('\n') + '\n</resources>\n<build>\n' + bau.join('\n') + '\n</build>\n</model>\n';
    var typen = '<?xml version="1.0" encoding="UTF-8"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>';
    var rels = '<?xml version="1.0" encoding="UTF-8"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>';
    return zip([
      { name: '[Content_Types].xml', daten: utf8(typen) },
      { name: '_rels/.rels', daten: utf8(rels) },
      { name: '3D/3dmodel.model', daten: utf8(model) }
    ]);
  }

  var api = { STANDARD: STANDARD, erzeuge: erzeuge, teileFuer: teileFuer, verbinden: verbinden, stl: stl, dreiMF: dreiMF };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Flecht = api;
})(typeof window !== 'undefined' ? window : this);
