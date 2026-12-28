// Stapelwerk – erzeugt stapelbare Flechtboxen mit Deckel als Dreiecksnetz (mm, Z nach oben).
// Eigene Konstruktion: Das Geflecht ist ein Höhenprofil auf einer geschlossenen Wand, alle Unterseiten haben höchstens 45°.
// Läuft im Browser (window.Stapel) und in Node (module.exports), braucht den Geometriekern manifold-3d 4.0.0.
(function (root) {
  'use strict';

  var STANDARD = {
    laenge: 200, breite: 100, hoehe: 100,   // Außenmaß
    ecke: 14,           // Eckenradius außen
    muster: 'korb',     // korb (eins über, eins unter) | koeper (zwei über, zwei unter, läuft schräg)
    bandbreite: 9,      // Höhe einer Flechtreihe
    stakenabstand: 13,
    relief: 2.2,        // wie weit das Geflecht vorsteht
    wand: 1.6,          // geschlossene Innenwand hinter dem Geflecht
    boden: 2.4,
    griff: true, griffbreite: 60,
    deckel: true,
    spiel: 0.3,         // Luft je Seite zwischen Fuß und Rand
    zweifarbig: true    // Rahmen und Geflecht als getrennte Teile ausgeben
  };
  var GROESSEN = [[100, 100, 100], [100, 100, 190], [200, 100, 100], [200, 100, 190], [200, 200, 100], [200, 200, 190]];
  // Stapelform: Der Fuß (3,2 mm hoch, zurückgesetzt) steht in einer 3 mm tiefen Stufe im Rand der unteren Box.
  var LIPPE = 1.8, STUFE = 3, FUSS = 3.2, ZURUECK = 0.8, SOCKEL = 3, RAND = 5;

  function fehler(text) { var e = new Error(text); e.stapel = true; return e; }

  // Außenumriss (Rechteck mit runden Ecken) nach Bogenlänge, Start vorn in der Mitte, gegen den Uhrzeigersinn
  function umriss(L, B, r) {
    var a = L / 2, b = B / 2, q = Math.PI * r / 2, H = Math.PI / 2;
    var st = [
      [a - r, 0, -b, 1, 0], [q, a - r, -b + r, -H], [B - 2 * r, a, -b + r, 0, 1], [q, a - r, b - r, 0], [L - 2 * r, a - r, b, -1, 0],
      [q, -a + r, b - r, H], [B - 2 * r, -a, b - r, 0, -1], [q, -a + r, -b + r, Math.PI], [a - r, -a + r, -b, 1, 0]
    ], lang = st.reduce(function (s, e) { return s + e[0]; }, 0);
    return { lang: lang, bei: function (s) {
      s = ((s % lang) + lang) % lang;
      var k = 0; while (k < st.length - 1 && s > st[k][0]) { s -= st[k][0]; k++; }
      var e = st[k];
      if (e.length === 5) return { x: e[1] + e[3] * s, y: e[2] + e[4] * s, nx: e[4], ny: -e[3] };
      var w = e[3] + s / r, c = Math.cos(w), d = Math.sin(w);
      return { x: e[1] + r * c, y: e[2] + r * d, nx: c, ny: d };
    } };
  }

  function weich(f) { f = Math.max(0, Math.min(1, (f - 0.5) * 1.6 + 0.5)); return 0.5 - 0.5 * Math.cos(Math.PI * f); }

  function masse(p) {
    var m = {}, k;
    for (k in STANDARD) m[k] = p && p[k] !== undefined ? p[k] : STANDARD[k];
    m.relief = Math.min(m.relief, 0.4 * m.bandbreite);
    m.grund = -ZURUECK - m.relief;                    // Wandaußenseite hinter dem Geflecht, gemessen vom Außenmaß
    m.innen = m.grund - m.wand;                       // Innenwand
    m.r = Math.max(m.ecke, -m.innen + 1);
    if (Math.min(m.laenge, m.breite) < 2 * m.r + 12) throw fehler('Die Ecken sind für diese Größe zu rund. Nimm einen kleineren Eckenradius oder eine größere Box.');
    m.fussOff = -LIPPE - m.spiel;
    m.zSockel = FUSS - m.fussOff;                     // hier ist der Sockel auf vollem Außenmaß
    m.z0 = m.zSockel + SOCKEL;                        // Geflecht von z0 ...
    m.z1 = m.hoehe - RAND + m.grund;                  // ... bis z1, darüber die 45°-Schräge des Rands
    m.reihen = Math.round((m.z1 - m.z0) / m.bandbreite);
    if (m.reihen < 2) throw fehler('Die Box ist zu niedrig für mindestens zwei Flechtreihen. Mach sie höher oder die Flechtreihen schmaler.');
    m.reihe = (m.z1 - m.z0) / m.reihen;
    m.stapelSchritt = m.hoehe - STUFE;
    m.innenmass = [m.laenge + 2 * m.innen, m.breite + 2 * m.innen, m.hoehe - m.boden - STUFE];
    // Griffloch mit Rahmen in den beiden Schmalseiten (quer zur Länge)
    m.hinweis = [];
    m.griffAn = false;
    if (m.griff) {
      var gb = Math.min(m.griffbreite, m.breite - 2 * m.r - 14), flach = Math.min(22, gb * 0.5), oben = m.z1 - 6.2;
      var hoch = 12 + (gb - flach) / 2;
      if (gb < 40) m.hinweis.push('Für einen Griff ist die Schmalseite zu kurz. Die Box wird ohne Griff gebaut.');
      else if (oben - hoch < m.z0 + 12) m.hinweis.push('Für einen Griff ist die Box zu niedrig. Sie wird ohne Griff gebaut.');
      else { m.griffAn = true; m.loch = { b: gb, flach: flach, unten: oben - hoch, knick: oben - (gb - flach) / 2, oben: oben }; }
    }
    m.deckelHoehe = m.zSockel + 0.5 + STUFE;
    return m;
  }

  function erzeuge(M, eingabe) {
    var p = masse(eingabe), muell = [], U = umriss(p.laenge, p.breite, p.r);
    function h(o) { muell.push(o); return o; }
    try {
      var N = Math.max(8, 4 * Math.round(U.lang / p.stakenabstand / 4)), sp = U.lang / N, i, j, k;
      var ueber = p.muster === 'koeper' ? function (a, b) { return (((a - b) % 4) + 4) % 4 < 2; } : function (a, b) { return (((a + b) % 2) + 2) % 2 === 0; };
      // Spalten rund um die Box: je Stake dieselben Stützstellen, an den Stakenkanten doppelt (scharfe Kante)
      var F = [-0.5, -0.4, -0.3, -0.215, -0.205, -0.1, 0, 0.1, 0.205, 0.215, 0.3, 0.4], spalten = [];
      for (i = 0; i < N; i++) for (k = 0; k < F.length; k++) {
        var q = U.bei((i + F[k]) * sp); q.i = i; q.f = F[k]; spalten.push(q);
      }
      var tief = p.relief, hStake = 0.55 * tief, hUnten = 0.22 * tief;
      function hoeheBei(c, reihe, ab) {   // ab: Abstand zur nächsten Reihengrenze
        var n = c.f < 0 ? c.i - 1 : c.i + 1, a = ueber(c.i, reihe) ? tief : hUnten, b = ueber((n + N) % N, reihe) ? tief : hUnten;
        var band = Math.min(a + (b - a) * weich(Math.abs(c.f)), ab), x = Math.abs(c.f);
        return Math.max(band, x < 0.21 ? hStake * (1 - 0.25 * (x / 0.21) * (x / 0.21)) : 0);
      }
      // Geschlossener Körper aus Ebenen {off, z}: entweder rundum geschlossen (Ring) oder mit Boden und Deckfläche
      function koerper(ebenen, ring) {
        var C = spalten.length, K = ebenen.length, pos = new Float32Array(3 * (C * K + (ring ? 0 : 2))), t = [], c, l, o = 0;
        for (l = 0; l < K; l++) for (c = 0; c < C; c++) {
          var s = spalten[c], e = ebenen[l], off = typeof e.off === 'number' ? e.off : p.grund + hoeheBei(s, e.off.reihe, e.off.ab);
          pos[o++] = s.x + off * s.nx; pos[o++] = s.y + off * s.ny; pos[o++] = e.z;
        }
        for (l = 0; l < (ring ? K : K - 1); l++) for (c = 0; c < C; c++) {
          var c1 = (c + 1) % C, l1 = (l + 1) % K, A = l * C + c, B = l * C + c1, D = l1 * C + c1, E = l1 * C + c;
          if ((c + l) & 1) t.push(A, B, D, A, D, E); else t.push(A, B, E, B, D, E);
        }
        if (!ring) {
          var u = C * K; pos[3 * u + 2] = ebenen[0].z; pos[3 * u + 5] = ebenen[K - 1].z;
          for (c = 0; c < C; c++) { var d = (c + 1) % C; t.push(u, d, c, u + 1, (K - 1) * C + c, (K - 1) * C + d); }
        }
        return h(new M.Manifold(new M.Mesh({ numProp: 3, vertProperties: pos, triVerts: new Uint32Array(t) })));
      }
      var H = p.hoehe, fase = 0.4;
      var fuss = [{ off: p.fussOff - fase, z: 0 }, { off: p.fussOff, z: fase }, { off: p.fussOff, z: FUSS }, { off: 0, z: p.zSockel }, { off: 0, z: p.z0 }];
      var geflecht = [], T = [0.25, 0.55, 1];
      for (j = 0; j < p.reihen; j++) {
        var zr = p.z0 + j * p.reihe;
        geflecht.push({ off: { reihe: j, ab: 0 }, z: zr });
        T.forEach(function (x) { geflecht.push({ off: { reihe: j, ab: x * tief }, z: zr + x * tief }); });
        T.slice().reverse().forEach(function (x) { geflecht.push({ off: { reihe: j, ab: x * tief }, z: zr + p.reihe - x * tief }); });
      }
      geflecht.push({ off: p.grund, z: p.z1 });
      var rand = [{ off: 0, z: H - RAND }, { off: 0, z: H - 0.5 }, { off: -0.5, z: H }, { off: -LIPPE, z: H }, { off: -LIPPE, z: H - STUFE }, { off: p.innen, z: H - STUFE }];

      // Griffloch: Rahmen mit 45° ringsum angeschrägt, die Öffnung läuft oben mit 45° zu und hat dort nur eine kurze Brücke
      function mitGriff(m3) {
        if (!p.griffAn) return m3;
        var g = p.loch, b = g.b / 2, f = g.flach / 2;
        var P = [[-b + 4, g.unten], [b - 4, g.unten], [b, g.unten + 4], [b, g.knick], [f, g.oben], [-f, g.oben], [-b, g.knick], [-b, g.unten + 4]];
        var cs = h(new M.CrossSection([P])), tiefe = -p.grund;
        function punkte(d, x) { return h(cs.offset(d, 'Miter')).toPolygons()[0].map(function (v) { return [x, v[0], v[1]]; }); }
        var X = p.laenge / 2, gross = 3 + tiefe, liste = [];
        gross = Math.min(gross, 6);
        var rahmen = h(M.Manifold.hull([].concat(punkte(gross, X + p.innen), punkte(gross, X + p.grund), punkte(gross - tiefe, X))));
        var loch = h(M.Manifold.hull([].concat(punkte(0, X + p.innen - 2), punkte(0, X + 2))));
        [0, 180].forEach(function (w) { liste.push([h(rahmen.rotate([0, 0, w])), h(loch.rotate([0, 0, w]))]); });
        var plus = h(M.Manifold.union([m3, liste[0][0], liste[1][0]]));
        return h(plus.subtract(h(liste[0][1].add(liste[1][1]))));
      }

      var teile = [];
      function dazu(gruppe, name, art, m3) {
        if (m3.status && m3.status() !== 'NoError') throw new Error('Netz: ' + m3.status());
        var g = m3.getMesh(), n = g.numProp, v = g.vertProperties, z = v.length / n, pos = new Float32Array(z * 3), a;
        for (a = 0; a < z; a++) { pos[3 * a] = v[n * a]; pos[3 * a + 1] = v[n * a + 1]; pos[3 * a + 2] = v[n * a + 2]; }
        teile.push({ gruppe: gruppe, name: name, art: art, pos: pos, idx: new Uint32Array(g.triVerts), volumen: m3.volume() });
      }
      var iU = { off: p.innen, z: p.z0 }, iO = { off: p.innen, z: p.z1 }, gO = { off: p.grund, z: p.z1 }, iB = { off: p.innen, z: p.boden };
      if (p.zweifarbig) {
        dazu('Box', 'Fuß', 'rahmen', koerper(fuss.concat([iU, iB]), false));
        dazu('Box', 'Geflecht', 'geflecht', mitGriff(koerper(geflecht.concat([iO, iU]), true)));
        dazu('Box', 'Rand', 'rahmen', koerper([gO].concat(rand, [iO]), true));
      } else dazu('Box', 'Box', 'geflecht', mitGriff(koerper(fuss.concat(geflecht, rand, [iB]), false)));

      if (p.deckel) {
        // Deckel: gleicher Fuß wie die Box, oben die gleiche Stufe; in der Mitte liegt ein flaches Geflecht
        var Z = p.deckelHoehe, zB = 2.4;
        var schale = koerper([{ off: p.fussOff - fase, z: 0 }, { off: p.fussOff, z: fase }, { off: p.fussOff, z: FUSS }, { off: 0, z: p.zSockel }, { off: 0, z: Z - 0.5 }, { off: -0.5, z: Z },
          { off: -LIPPE, z: Z }, { off: -LIPPE, z: Z - STUFE }, { off: p.innen, z: Z - STUFE }, { off: p.innen, z: zB }], false);
        var matte = deckelMatte(zB);
        if (p.zweifarbig) { dazu('Deckel', 'Rahmen', 'rahmen', schale); dazu('Deckel', 'Geflecht', 'geflecht', matte); }
        else dazu('Deckel', 'Deckel', 'geflecht', h(schale.add(matte)));
      }
      function deckelMatte(zB) {
        var Lx = p.laenge + 2 * p.innen, Ly = p.breite + 2 * p.innen, hoch = Math.min(2.2, p.relief), grund = 0.4;
        var nx = Math.max(3, Math.round(Lx / p.stakenabstand)), ny = Math.max(3, Math.round(Ly / p.stakenabstand)), G = [-0.5, -0.46, -0.37, -0.18, 0, 0.18, 0.37, 0.46];
        function achse(n, lang) {
          var a = [], s = lang / n, x, y;
          for (x = 0; x < n; x++) for (y = 0; y < G.length; y++) a.push({ w: -lang / 2 + (x + 0.5 + G[y]) * s, i: x, f: G[y] });
          a[0].w -= 1; a.push({ w: lang / 2 + 1, i: n - 1, f: 0.5 });
          return a;
        }
        function quer(f) { f = Math.abs(f); return f <= 0.37 ? 1 - 0.12 * (f / 0.37) * (f / 0.37) : f >= 0.46 ? 0 : 0.88 * (0.46 - f) / 0.09; }
        function laengs(an, f, i, j2, dreh) {
          var n = f < 0 ? -1 : 1, o = function (a, b) { return dreh ? !ueber(b, a) : ueber(a, b); };
          var a = o(i, j2) ? 1 : 0.4, b = o(i + n, j2) ? 1 : 0.4;
          return a + (b - a) * weich(Math.abs(f));
        }
        var ax = achse(nx, Lx), ay = achse(ny, Ly), a = ax.length, b = ay.length, pos = new Float32Array(6 * a * b), t = [], x, y, o = a * b;
        for (y = 0; y < b; y++) for (x = 0; x < a; x++) {
          var X = ax[x], Y = ay[y], n = y * a + x;
          var z = Math.max(quer(Y.f) * laengs(1, X.f, X.i, Y.i, false), quer(X.f) * laengs(1, Y.f, Y.i, X.i, true));
          pos.set([X.w, Y.w, zB + grund + hoch * z], 3 * n); pos.set([X.w, Y.w, zB], 3 * (o + n));
        }
        for (y = 0; y < b - 1; y++) for (x = 0; x < a - 1; x++) {
          var A = y * a + x, B = A + 1, D = A + a, E = D + 1;
          t.push(A, B, E, A, E, D, o + A, o + E, o + B, o + A, o + D, o + E);
        }
        function wand(A, B) { t.push(o + A, o + B, B, o + A, B, A); }
        for (x = 0; x < a - 1; x++) { wand(x, x + 1); wand((b - 1) * a + x + 1, (b - 1) * a + x); }
        for (y = 0; y < b - 1; y++) { wand(y * a + a - 1, (y + 1) * a + a - 1); wand((y + 1) * a, y * a); }
        var block = h(new M.Manifold(new M.Mesh({ numProp: 3, vertProperties: pos, triVerts: new Uint32Array(t) })));
        var form = koerper([{ off: p.innen, z: zB - 1 }, { off: p.innen, z: zB + 10 }], false);
        return h(block.intersect(form));
      }
      var vol = {}; teile.forEach(function (x) { vol[x.gruppe] = (vol[x.gruppe] || 0) + x.volumen; });
      return { teile: teile, masse: p, staken: N, volumen: vol, dreiecke: teile.reduce(function (s, x) { return s + x.idx.length / 3; }, 0) };
    } finally { muell.forEach(function (o) { if (o && o.delete) o.delete(); }); }
  }

  // Auswahl für die Datei: 'box', 'deckel' oder 'alles' (nebeneinander auf dem Druckbett)
  function auswahl(n, was) {
    var m = n.masse, schub = was === 'alles' && m.deckel ? (m.breite + 8) / 2 : 0;
    return n.teile.filter(function (t) { return was === 'alles' || t.gruppe === (was === 'deckel' ? 'Deckel' : 'Box'); }).map(function (t) {
      if (!schub) return t;
      var pos = t.pos.slice(), i, d = t.gruppe === 'Deckel' ? -schub : schub;
      for (i = 1; i < pos.length; i += 3) pos[i] += d;
      return { gruppe: t.gruppe, name: t.name, art: t.art, pos: pos, idx: t.idx };
    });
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
  // 3MF: je Gruppe (Box, Deckel) ein Objekt, darin die Teile, damit der Slicer jedem Teil ein Filament geben kann
  function dreiMF(teile, titel) {
    var res = [], bau = [], gruppen = {}, id = 0;
    teile.forEach(function (t) {
      var v = [], d = [], P = t.pos, I = t.idx, i;
      for (i = 0; i < P.length; i += 3) v.push('<vertex x="' + P[i].toFixed(4) + '" y="' + P[i + 1].toFixed(4) + '" z="' + P[i + 2].toFixed(4) + '"/>');
      for (i = 0; i < I.length; i += 3) d.push('<triangle v1="' + I[i] + '" v2="' + I[i + 1] + '" v3="' + I[i + 2] + '"/>');
      id++;
      res.push('<object id="' + id + '" type="model" name="' + t.name + '">\n<mesh>\n<vertices>\n' + v.join('\n') + '\n</vertices>\n<triangles>\n' + d.join('\n') + '\n</triangles>\n</mesh>\n</object>');
      (gruppen[t.gruppe] = gruppen[t.gruppe] || []).push(id);
    });
    Object.keys(gruppen).forEach(function (g) {
      var ids = gruppen[g], ziel = ids[0];
      if (ids.length > 1) {
        ziel = ++id;
        res.push('<object id="' + id + '" type="model" name="' + g + '">\n<components>\n' + ids.map(function (x) { return '<component objectid="' + x + '"/>'; }).join('\n') + '\n</components>\n</object>');
      }
      bau.push('<item objectid="' + ziel + '"/>');
    });
    var model = '<?xml version="1.0" encoding="UTF-8"?>\n<model unit="millimeter" xml:lang="de-DE" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">\n' +
      '<metadata name="Title">' + titel + '</metadata>\n<metadata name="Application">Stapelwerk</metadata>\n<resources>\n' + res.join('\n') + '\n</resources>\n<build>\n' + bau.join('\n') + '\n</build>\n</model>\n';
    var typen = '<?xml version="1.0" encoding="UTF-8"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>';
    var rels = '<?xml version="1.0" encoding="UTF-8"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>';
    return zip([{ name: '[Content_Types].xml', daten: utf8(typen) }, { name: '_rels/.rels', daten: utf8(rels) }, { name: '3D/3dmodel.model', daten: utf8(model) }]);
  }

  var api = { STANDARD: STANDARD, GROESSEN: GROESSEN, masse: masse, erzeuge: erzeuge, auswahl: auswahl, verbinden: verbinden, stl: stl, dreiMF: dreiMF };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Stapel = api;
})(typeof window !== 'undefined' ? window : this);
