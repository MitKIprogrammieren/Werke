// Kistenwerk – Geometrie der Batteriekiste im Bierkasten-Look.
// Baut die Kiste aus Grundkörpern zusammen (Vereinigen, Abziehen) und liefert ein geschlossenes Dreiecksnetz.
// Maße und Aufbau folgen dem nachgezeichneten 3D-Modell: Wand, Rippen, vier Bänder mit 45°-Schrägen,
// Bogenfenster, Gitterboden, Trennwände, Stapelrand und Schrift.
(function (root) {
  'use strict';

  // Batterien: Durchmesser und Länge in mm. Fachweite = Durchmesser + 0,9 mm Spiel, wie beim Original.
  var BATTERIEN = {
    aaa: { name: 'AAA', d: 10.5, l: 44.5 },
    aa: { name: 'AA', d: 14.5, l: 50.5 },
    c: { name: 'C', d: 26.2, l: 50 },
    d: { name: 'D', d: 34.2, l: 61.5 },
    z18650: { name: '18650', d: 18.6, l: 65.2 },
    eigen: { name: 'Eigene', d: 0, l: 0 }
  };
  var SPIEL_FACH = 0.9;
  // Ecknasen: Stapelform des stapelbaren Thingiverse-Modells (thing:4921392), an der Datei des Nutzers ausgemessen.
  // Oben sitzt an jeder Ecke eine Nase auf dem Rand, unten eine passende Aussparung mit einem kurzen Band darüber.
  var NASE = { hoehe: 1.5, gerade: 0.5, breite: 2.03, luftEnde: 0.115, schraeg: 0.577,
               kerbeBreite: 2.043, kerbeGerade: 0.257, kerbeHoch: 2.0, bandBis: 2.87, sitz: 0.23 };

  var STANDARD = {
    batterie: 'aaa', nx: 5, ny: 4, fachX: 11.4, fachY: 11.4,
    hoehe: 52, unterteil: 28, trennhoehe: 26,
    stapel: true, nasen: false, stapelspiel: 0.3, randhoehe: 2,
    fensterX: 0, fensterY: 0,
    ecke: 8.2, wand: 1.6, rippe: 1.6, band: 1.12, rand: 7.12, pfosten: 8, bogen: 7.5,
    trennwand: 0.8, boden: 1.12, strebe: 1.6,
    textLang: 'BATTERIEN', textKurz: 'AAA', textHoehe: 5, textErhaben: 0.4
  };
  // Die beiden Vorlagen in den Maßen der Originaldateien (ohne Stapelrand, ohne Schrift)
  var ORIGINAL = {
    aaa: { batterie: 'eigen', nx: 5, ny: 4, fachX: 11.76, fachY: 11.4, hoehe: 52, unterteil: 28, trennhoehe: 26, stapel: false, textLang: '', textKurz: '' },
    aa: { batterie: 'eigen', nx: 4, ny: 3, fachX: 14.9, fachY: 15.47, hoehe: 52, unterteil: 28, trennhoehe: 26, stapel: false, textLang: '', textKurz: '' }
  };

  function fehler(text) { var e = new Error(text); e.kiste = true; return e; }

  // Rechteck mit runden Ecken, Mitte im Ursprung, gegen den Uhrzeigersinn
  function rundRechteck(b, h, r, n) {
    r = Math.max(0, Math.min(r, b / 2 - 0.01, h / 2 - 0.01));
    var p = [], ecken = [[b / 2 - r, h / 2 - r, 0], [-b / 2 + r, h / 2 - r, 90], [-b / 2 + r, -h / 2 + r, 180], [b / 2 - r, -h / 2 + r, 270]];
    for (var e = 0; e < 4; e++) for (var i = 0; i <= n; i++) {
      var w = (ecken[e][2] + 90 * i / n) * Math.PI / 180;
      p.push([ecken[e][0] + r * Math.cos(w), ecken[e][1] + r * Math.sin(w)]);
    }
    return p;
  }
  function rechteck(cx, cy, b, h, grad) {
    var c = Math.cos((grad || 0) * Math.PI / 180), s = Math.sin((grad || 0) * Math.PI / 180);
    return [[-b / 2, -h / 2], [b / 2, -h / 2], [b / 2, h / 2], [-b / 2, h / 2]].map(function (q) { return [cx + q[0] * c - q[1] * s, cy + q[0] * s + q[1] * c]; });
  }
  // Fenster: Rechteck, dessen obere Ecken mit dem Bogenradius gerundet sind (u quer, v hoch)
  function fenster(cu, breite, v0, v1, r, n) {
    var p = [[cu - breite / 2, v0], [cu + breite / 2, v0]], i, w;
    for (i = 0; i <= n; i++) { w = Math.PI / 2 * i / n; p.push([cu + breite / 2 - r + r * Math.cos(w), v1 - r + r * Math.sin(w)]); }
    for (i = 0; i <= n; i++) { w = Math.PI / 2 + Math.PI / 2 * i / n; p.push([cu - breite / 2 + r + r * Math.cos(w), v1 - r + r * Math.sin(w)]); }
    return p;
  }

  // Maße ausrechnen und prüfen. Wirft einen Fehler mit Klartext, wenn die Einstellung nicht baubar ist.
  function masse(z) {
    var m = {}, b = BATTERIEN[z.batterie] || BATTERIEN.eigen;
    m.batterie = b;
    m.nx = Math.max(1, Math.round(z.nx)); m.ny = Math.max(1, Math.round(z.ny));
    m.cx = b.d ? b.d + SPIEL_FACH : z.fachX; m.cy = b.d ? b.d + SPIEL_FACH : z.fachY;
    m.rib = z.rippe; m.wand = z.wand; m.wt = z.wand + z.rippe; m.divT = z.trennwand;
    m.px = m.cx + m.divT; m.py = m.cy + m.divT;
    m.gx = m.nx * m.px; m.gy = m.ny * m.py;
    m.len = m.gx + 2 * m.wt - m.divT; m.wid = m.gy + 2 * m.wt - m.divT;
    // Eckenradius so begrenzen, dass zwischen den Eckrippen noch ein Feld bleibt
    m.R = Math.max(m.wt + 0.5, Math.min(z.ecke, Math.min(m.len, m.wid) / 2 - m.rib - 4));
    m.rIn = Math.max(m.R - m.wt, 0.5);
    m.H = z.hoehe; m.band = z.band; m.randH = z.rand;
    m.nasen = !!z.nasen; m.stapel = !!z.stapel && !m.nasen; m.lipH = z.randhoehe; m.spiel = z.stapelspiel;
    m.fussH = m.stapel ? m.lipH + 0.4 : 0;
    m.z1 = m.stapel ? m.lipH + 0.4 + m.rib : 0;
    m.boxH = Math.max(m.z1 + m.band + m.rib + 3, Math.min(z.unterteil, m.H - m.randH - 4));
    m.z2 = m.boxH - m.band; m.z3 = m.H - m.randH; m.z4 = m.H - m.band;
    m.winH = m.z3 - m.boxH;
    if (m.H < m.z1 + 24) throw fehler('Die Kiste ist zu niedrig. Stell die Höhe auf mindestens ' + Math.ceil(m.z1 + 24) + ' mm.');
    if (m.winH < 3) throw fehler('Für die Fenster bleibt keine Höhe. Mach die Kiste höher oder das Unterteil niedriger.');
    m.lipT = m.rib - m.spiel; m.lead = m.stapel ? 0.6 : 1.16;
    m.spanX = m.len - 2 * (m.R + m.rib); m.spanY = m.wid - 2 * (m.R + m.rib);
    m.nwx = z.fensterX > 0 ? Math.round(z.fensterX) : Math.max(1, Math.round(m.spanX / 30));
    m.nwy = z.fensterY > 0 ? Math.round(z.fensterY) : Math.max(1, Math.round(m.spanY / 30));
    // Zu viele Fenster für die Feldbreite: so viele, wie mit Pfosten noch hineinpassen
    while (m.nwx > 1 && (m.spanX - (m.nwx - 1) * z.pfosten) / m.nwx < 6) m.nwx--;
    while (m.nwy > 1 && (m.spanY - (m.nwy - 1) * z.pfosten) / m.nwy < 6) m.nwy--;
    m.post = z.pfosten;
    m.wx = (m.spanX - (m.nwx - 1) * m.post) / m.nwx; m.wy = (m.spanY - (m.nwy - 1) * m.post) / m.nwy;
    m.arx = Math.max(0.3, Math.min(z.bogen, m.wx / 2 - 0.02, m.winH - 0.02));
    m.ary = Math.max(0.3, Math.min(z.bogen, m.wy / 2 - 0.02, m.winH - 0.02));
    m.divH = Math.min(z.trennhoehe, m.boxH);
    m.bodenT = z.boden; m.strebe = z.strebe;
    m.gesamtH = m.H + (m.stapel ? m.lipH : 0) + (m.nasen ? NASE.hoehe : 0);
    // Abstand von Kiste zu Kiste im Stapel
    m.stapelSchritt = m.nasen ? m.H + NASE.sitz : m.H;
    // Feld für die Schrift im Unterteil: zwischen Fußband und Schräge unter dem zweiten Band
    m.textLo = m.z1 + m.band; m.textHi = m.z2 - m.rib;
    return m;
  }

  // Schrift als Liste geschlossener Linienzüge in mm; Grundlinie bei v = 0, mittig um u = 0
  function textUmriss(schrift, text, hoehe) {
    var s = hoehe / schrift.cap, x = 0, polys = [], i, k, j, g;
    var zeichen = Array.from(text);
    for (i = 0; i < zeichen.length; i++) {
      g = schrift.glyphs[zeichen[i]] || schrift.glyphs['?'];
      if (!g) continue;
      for (k = 0; k < g.c.length; k++) {
        var c = g.c[k], p = [];
        for (j = 0; j < c.length; j += 2) p.push([(x + c[j]) * s, c[j + 1] * s]);
        polys.push(p);
      }
      x += g.a;
    }
    var breite = x * s;
    polys.forEach(function (p) { p.forEach(function (q) { q[0] -= breite / 2; }); });
    return { polys: polys, breite: breite };
  }

  // Baut die Kiste. M ist der geladene Geometriekern, schrift sind die Buchstabenumrisse.
  function erzeuge(M, z, schrift) {
    var m = masse(z), muell = [], N = 16, i, k;
    function h(o) { muell.push(o); return o; }               // merken, damit der Speicher am Ende frei wird
    function flaeche(p) { return h(new M.CrossSection(p)); }
    function flaechen(liste) { return liste.length === 1 ? flaeche(liste[0]) : h(M.CrossSection.union(liste.map(flaeche))); }
    function saeule(cs, z0, z1) { return h(h(cs.extrude(z1 - z0)).translate(0, 0, z0)); }
    function rr(inset, zus) { return rundRechteck(m.len - 2 * inset, m.wid - 2 * inset, m.R - inset + (zus || 0), N); }
    function schraege(pA, zA, pB, zB) {                       // gerade Übergangsfläche zwischen zwei Umrissen (beide gewölbt nach außen)
      var pts = [];
      pA.forEach(function (q) { pts.push([q[0], q[1], zA]); });
      pB.forEach(function (q) { pts.push([q[0], q[1], zB]); });
      return h(M.Manifold.hull(pts));
    }
    // Prisma quer durch die Kiste: Umriss in (u, v = Höhe), Tiefe d; achse 'y' = Längsseiten, 'x' = Stirnseiten
    function prisma(cs, tiefe, achse, versatz) {
      var k3 = h(cs.extrude(tiefe));
      if (achse === 'y') return h(h(k3.rotate([90, 0, 0])).translate(0, tiefe / 2 + (versatz || 0), 0));
      return h(h(k3.rotate([90, 0, 90])).translate(-tiefe / 2 + (versatz || 0), 0, 0));
    }

    try {
      var E0 = flaeche(rr(0)), E1 = flaeche(rr(m.rib)), E2 = flaeche(rundRechteck(m.len - 2 * m.wt, m.wid - 2 * m.wt, m.rIn, N));
      var plus = [], minus = [];

      // Grundkörper bis zur zurückgesetzten Wandfläche, zunächst massiv
      if (m.stapel) {
        // kleine Fase an der Aufstandskante, damit die erste Schicht den Fuß nicht breiter macht als den Stapelrand
        plus.push(schraege(rr(m.rib + 0.4), 0, rr(m.rib), 0.4));
        plus.push(saeule(E1, 0.4, m.H));
        // Schräge unter dem Fußband und Stapelrand oben
        plus.push(schraege(rr(m.rib), m.z1 - m.rib, rr(0), m.z1));
        var ring = h(E0.subtract(flaeche(rr(m.lipT))));
        plus.push(saeule(ring, m.H - 0.01, m.H + m.lipH));
      } else {
        plus.push(saeule(E1, 0, m.H));
      }

      // Senkrechte Rippen: je zwei an jeder Ecke und eine schräg über Eck
      var rip = [], sx, sy, dc = (m.R / 2 + 0.5) * Math.SQRT1_2;
      [-1, 1].forEach(function (s) {
        rip.push(rechteck(s * (m.spanX / 2 + m.rib / 2), 0, m.rib, m.wid + 2));
        rip.push(rechteck(0, s * (m.spanY / 2 + m.rib / 2), m.len + 2, m.rib));
      });
      for (sx = -1; sx <= 1; sx += 2) for (sy = -1; sy <= 1; sy += 2)
        rip.push(rechteck(sx * (m.len / 2 - m.R + dc), sy * (m.wid / 2 - m.R + dc), m.R + 2, m.rib, sx * sy * 45));
      plus.push(saeule(h(flaechen(rip).intersect(E0)), m.z1, m.H));

      // Umlaufende Bänder: Fuß, Abschluss des Unterteils, Fenstersturz, oberer Rand
      [m.z1, m.z2, m.z3, m.z4].forEach(function (zb) { plus.push(saeule(E0, zb, zb + m.band)); });
      // 45°-Schrägen unter den Bändern, damit sie ohne Stützen drucken
      [m.z2, m.z3, m.z4].forEach(function (zb) { plus.push(schraege(rr(m.rib), zb - m.rib, rr(0), zb)); });

      // Fenster und ihre Mitten
      var mitteX = [], mitteY = [];
      for (i = 0; i < m.nwx; i++) mitteX.push((i - (m.nwx - 1) / 2) * (m.wx + m.post));
      for (i = 0; i < m.nwy; i++) mitteY.push((i - (m.nwy - 1) / 2) * (m.wy + m.post));

      // Rippen an den Fensterkanten bilden im Oberteil die Pfosten
      var pf = [];
      mitteX.forEach(function (c) { [-1, 1].forEach(function (s) { pf.push(rechteck(c + s * (m.wx / 2 + m.rib / 2), 0, m.rib, m.wid + 2)); }); });
      mitteY.forEach(function (c) { [-1, 1].forEach(function (s) { pf.push(rechteck(0, c + s * (m.wy / 2 + m.rib / 2), m.len + 2, m.rib)); }); });
      plus.push(saeule(h(flaechen(pf).intersect(E0)), m.boxH, m.H));

      var fensterX = flaechen(mitteX.map(function (c) { return fenster(c, m.wx, m.boxH, m.z3, m.arx, 12); }));
      var fensterY = flaechen(mitteY.map(function (c) { return fenster(c, m.wy, m.boxH, m.z3, m.ary, 12); }));
      // Bogenrahmen um jedes Fenster, 1 mm breit, bündig mit den Rippen, je Seite so tief wie Wand und Rippe
      var rahmenX = h(fensterX.offset(1, 'Round', 2, 48)), rahmenY = h(fensterY.offset(1, 'Round', 2, 48));
      [-1, 1].forEach(function (s) {
        plus.push(prisma(rahmenX, m.wt, 'y', s * (m.wid / 2 - m.wt / 2)));
        plus.push(prisma(rahmenY, m.wt, 'x', s * (m.len / 2 - m.wt / 2)));
      });

      // Ecknasen: je Ecke gebaut für die Ecke rechts hinten (Mitte des Eckbogens im Ursprung), dann gedreht und versetzt
      function jeEcke(bauteil) {
        var teile = [];
        [[1, 1, 0], [-1, 1, 90], [-1, -1, 180], [1, -1, 270]].forEach(function (e) {
          teile.push(h(h(e[2] ? bauteil.rotate([0, 0, e[2]]) : bauteil).translate(e[0] * (m.len / 2 - m.R), e[1] * (m.wid / 2 - m.R), 0)));
        });
        return teile;
      }
      function keil(z0, z1, a0, a1) {   // Bereich x > a, y > a, wobei a von a0 (bei z0) auf a1 (bei z1) wandert
        var G = m.R + 3, pts = [];
        [[z0, a0], [z1, a1]].forEach(function (e) { [[e[1], e[1]], [G, e[1]], [G, G], [e[1], G]].forEach(function (q) { pts.push([q[0], q[1], e[0]]); }); });
        return h(M.Manifold.hull(pts));
      }
      var kerben = [];
      if (m.nasen) {
        // unten: Eckbereich bis zum kurzen Band auffüllen
        var eckFeld = [];
        for (sx = -1; sx <= 1; sx += 2) for (sy = -1; sy <= 1; sy += 2)
          eckFeld.push(rechteck(sx * (m.len / 2 - m.R + (m.R + 1) / 2), sy * (m.wid / 2 - m.R + (m.R + 1) / 2), m.R + 1, m.R + 1));
        plus.push(saeule(h(flaechen(eckFeld).intersect(E0)), 0, NASE.bandBis));
        // oben: Nase auf dem Rand, innen erst gerade, dann 45° schräg, an den Enden abgeschrägt
        var rN = m.R - NASE.breite, G = m.R + 2;
        var nasenProfil = flaeche([[rN, -0.2], [G, -0.2], [G, NASE.hoehe], [rN + NASE.hoehe - NASE.gerade, NASE.hoehe], [rN, NASE.gerade]]);
        var nase = h(h(h(nasenProfil.revolve(96)).intersect(keil(-0.2, NASE.hoehe + 0.1, NASE.luftEnde - 0.2 * NASE.schraeg, NASE.luftEnde + (NASE.hoehe + 0.1) * NASE.schraeg))).translate(0, 0, m.H));
        var aussen = saeule(E0, m.H - 1, m.H + NASE.hoehe + 1);
        jeEcke(nase).forEach(function (t) { plus.push(h(t.intersect(aussen))); });
        // unten: Aussparung, in die die Nase der unteren Kiste greift
        var rK = m.R - NASE.kerbeBreite;
        var kerbProfil = flaeche([[rK, -1], [G, -1], [G, NASE.kerbeHoch], [rK + NASE.kerbeHoch - NASE.kerbeGerade, NASE.kerbeHoch], [rK, NASE.kerbeGerade]]);
        var kerbe = h(h(kerbProfil.revolve(96)).intersect(keil(-1, NASE.kerbeHoch + 0.01, -NASE.schraeg, (NASE.kerbeHoch + 0.01) * NASE.schraeg)));
        kerben = jeEcke(kerbe);
      }

      var koerper = h(M.Manifold.union(plus));

      // Innenraum, Einführschräge am oberen Innenrand, Fenster durch beide gegenüberliegenden Wände
      minus.push(saeule(E2, -1, m.gesamtH + 1));
      var innen = rundRechteck(m.len - 2 * m.wt, m.wid - 2 * m.wt, m.rIn, N);
      var innenWeit = rundRechteck(m.len - 2 * m.wt + 2 * (m.lead + 0.02), m.wid - 2 * m.wt + 2 * (m.lead + 0.02), m.rIn + m.lead + 0.02, N);
      minus.push(schraege(innen, m.H - m.lead, innenWeit, m.H + 0.02));
      minus.push(prisma(fensterX, m.wid + 4, 'y', 0));
      minus.push(prisma(fensterY, m.len + 4, 'x', 0));
      kerben.forEach(function (t) { minus.push(t); });
      koerper = h(koerper.subtract(h(M.Manifold.union(minus))));

      // Gitterboden: Stege unter den Trennwänden und Kreuzstreben von Knoten zu Knoten
      var zu = [], clip = flaeche(rundRechteck(m.len - 2 * m.wt + 1, m.wid - 2 * m.wt + 1, m.rIn + 0.5, N));
      var stege = [], diagL = 2 * (m.len + m.wid), wGrad = Math.atan2(m.py, m.px) * 180 / Math.PI;
      for (i = 0; i < m.nx - 1; i++) stege.push(rechteck((i - (m.nx - 2) / 2) * m.px, 0, m.divT, m.wid));
      for (i = 0; i < m.ny - 1; i++) stege.push(rechteck(0, (i - (m.ny - 2) / 2) * m.py, m.len, m.divT));
      var streben = [];
      for (k = -(m.ny - 1); k <= m.nx - 1; k++) streben.push(rechteck(-m.gx / 2 + k * m.px, -m.gy / 2, diagL, m.strebe, wGrad));
      for (k = 1; k <= m.nx + m.ny - 1; k++) streben.push(rechteck(-m.gx / 2 + k * m.px, -m.gy / 2, diagL, m.strebe, -wGrad));
      zu.push(saeule(h(flaechen(stege.concat(streben)).intersect(clip)), 0, m.bodenT));
      // Trennwände der Fächer
      if (stege.length) zu.push(saeule(h(flaechen(stege).intersect(clip)), 0, m.divH));

      // Schrift: erhaben auf dem glatten Feld des Unterteils, von unten mit 45° angefast
      var hinweis = [];
      function schriftSeite(text, feldbreite, abstand, drehungen) {
        text = String(text || '').trim();
        if (!text || !schrift) return;
        var platzH = m.textHi - m.textLo - 1.6, hoehe = Math.min(z.textHoehe, platzH);
        if (hoehe < 2) { hinweis.push('Für die Schrift ist das Unterteil zu niedrig.'); return; }
        var u = textUmriss(schrift, text, hoehe), platzB = feldbreite - 3;
        if (u.breite > platzB) { hoehe *= platzB / u.breite; u = textUmriss(schrift, text, hoehe); }
        if (hoehe < z.textHoehe - 0.05) hinweis.push('„' + text + '“ ist auf ' + hoehe.toFixed(1).replace('.', ',') + ' mm verkleinert, damit es aufs Feld passt.');
        if (hoehe < 2) return;
        var grund = (m.textLo + m.textHi) / 2 - hoehe / 2;
        var S = h(h(M.CrossSection.nonZero(u.polys)).translate(0, grund));
        // Schichten von der Wand nach außen; jede Schicht ist unten um ihre Tiefe gekürzt, das ergibt die 45°-Fase von unten
        var stufen = Math.max(2, Math.round(z.textErhaben / 0.1)), teile = [], t0, t1, form;
        for (var s = 0; s < stufen; s++) {
          t0 = s === 0 ? -0.3 : z.textErhaben * s / stufen; t1 = z.textErhaben * (s + 1) / stufen;
          form = s === 0 ? S : h(S.intersect(h(S.translate(0, (Math.max(t0, 0) + t1) / 2))));
          if (form.isEmpty()) break;
          teile.push(h(h(form.extrude(t1 - t0)).translate(0, 0, t0)));
        }
        if (!teile.length) return;
        // vorn aufstellen: Buchstaben stehen aufrecht und ragen nach −y
        var vorn = h(h(h(M.Manifold.union(teile)).rotate([90, 0, 0])).translate(0, -abstand, 0));
        drehungen.forEach(function (g) { zu.push(g ? h(vorn.rotate([0, 0, g])) : vorn); });
      }
      schriftSeite(z.textLang, m.spanX, m.wid / 2 - m.rib, [0, 180]);
      schriftSeite(z.textKurz, m.spanY, m.len / 2 - m.rib, [90, -90]);

      var fertig = h(M.Manifold.union([koerper].concat(zu)));
      var netz = fertig.getMesh();
      var np = netz.numProp, vp = netz.vertProperties, nv = vp.length / np, pos = new Float32Array(nv * 3);
      for (i = 0; i < nv; i++) { pos[i * 3] = vp[i * np]; pos[i * 3 + 1] = vp[i * np + 1]; pos[i * 3 + 2] = vp[i * np + 2]; }
      return {
        pos: pos, idx: new Uint32Array(netz.triVerts), dreiecke: netz.triVerts.length / 3,
        volumen: fertig.volume(),
        groesse: [m.len, m.wid, m.gesamtH], masse: m, hinweis: hinweis
      };
    } finally {
      for (i = 0; i < muell.length; i++) { try { muell[i].delete(); } catch (e) { /* schon frei */ } }
    }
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
      for (k = 0; k < 3; k++) { dv.setFloat32(o, P[e[k]], true); dv.setFloat32(o + 4, P[e[k] + 1], true); dv.setFloat32(o + 8, P[e[k] + 2], true); o += 12; }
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
  function utf8(s) { return typeof TextEncoder !== 'undefined' ? new TextEncoder().encode(s) : new Uint8Array(Buffer.from(s, 'utf8')); }
  // ZIP ohne Kompression
  function zip(dateien) {
    var teile = [], zentral = [], off = 0, i;
    for (i = 0; i < dateien.length; i++) {
      var name = utf8(dateien[i].name), d = dateien[i].daten, c = crc32(d);
      var kopf = new DataView(new ArrayBuffer(30));
      kopf.setUint32(0, 0x04034b50, true); kopf.setUint16(4, 20, true); kopf.setUint16(8, 0, true);
      kopf.setUint32(14, c, true); kopf.setUint32(18, d.length, true); kopf.setUint32(22, d.length, true); kopf.setUint16(26, name.length, true);
      teile.push(new Uint8Array(kopf.buffer), name, d);
      var zk = new DataView(new ArrayBuffer(46));
      zk.setUint32(0, 0x02014b50, true); zk.setUint16(4, 20, true); zk.setUint16(6, 20, true);
      zk.setUint32(16, c, true); zk.setUint32(20, d.length, true); zk.setUint32(24, d.length, true);
      zk.setUint16(28, name.length, true); zk.setUint32(42, off, true);
      zentral.push(new Uint8Array(zk.buffer), name);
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
  function xml(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function dreiMF(n, titel) {
    var v = [], t = [], P = n.pos, I = n.idx, i;
    for (i = 0; i < P.length; i += 3) v.push('<vertex x="' + P[i].toFixed(4) + '" y="' + P[i + 1].toFixed(4) + '" z="' + P[i + 2].toFixed(4) + '"/>');
    for (i = 0; i < I.length; i += 3) t.push('<triangle v1="' + I[i] + '" v2="' + I[i + 1] + '" v3="' + I[i + 2] + '"/>');
    var model = '<?xml version="1.0" encoding="UTF-8"?>\n' +
      '<model unit="millimeter" xml:lang="de-DE" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">\n' +
      '<metadata name="Title">' + xml(titel) + '</metadata>\n<metadata name="Application">Kistenwerk</metadata>\n' +
      '<resources>\n<object id="1" type="model" name="' + xml(titel) + '">\n<mesh>\n<vertices>\n' + v.join('\n') +
      '\n</vertices>\n<triangles>\n' + t.join('\n') + '\n</triangles>\n</mesh>\n</object>\n</resources>\n<build>\n<item objectid="1"/>\n</build>\n</model>\n';
    var typen = '<?xml version="1.0" encoding="UTF-8"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>';
    var rels = '<?xml version="1.0" encoding="UTF-8"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>';
    return zip([{ name: '[Content_Types].xml', daten: utf8(typen) }, { name: '_rels/.rels', daten: utf8(rels) }, { name: '3D/3dmodel.model', daten: utf8(model) }]);
  }

  var api = { STANDARD: STANDARD, ORIGINAL: ORIGINAL, BATTERIEN: BATTERIEN, SPIEL_FACH: SPIEL_FACH, NASE: NASE, masse: masse, erzeuge: erzeuge, stl: stl, dreiMF: dreiMF };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Kiste = api;
})(typeof window !== 'undefined' ? window : this);
