// Sternwerk – Geometrie der drei Leuchtsterne.
// Folgt den 3D-Modellen „Leuchtstern mit 12 Zacken“, „Leuchtstern“ (20 Zacken) und „Roter Zackenstern“ (25 Zacken).
// Einstellbar ist die Größe: Kern und Zacken wachsen mit. Gleich bleiben alle Maße, an denen gekaufte Teile oder
// der Drucker hängen: Magnete, LED-Löcher, Schrauben, Buchse, Stecker, Kabel, Wandstärken, Spiel und Rastnasen.
(function (root) {
  'use strict';
  var W2 = Math.SQRT2, W3 = Math.sqrt(3), W5 = Math.sqrt(5), GRAD = Math.PI / 180;

  // min/max: Durchmesser in mm, geprüft in tools/sternwerk_test.mjs
  var STERNE = {
    zwoelf: { name: '12 Zacken', titel: 'Stern mit 12 Zacken', normal: 249.07, min: 210, max: 400, kante: 36.4, kanteMin: 36.4, farbe: '#f3ecd9', pixel: 12 },
    zwanzig: { name: '20 Zacken', titel: 'Stern mit 20 Zacken', normal: 250.69, min: 220, max: 400, kante: 60, kanteMin: 58, farbe: '#f3ecd9', pixel: 20 },
    rot: { name: '25 Zacken', titel: 'Stern mit 25 Zacken', normal: 250.57, min: 230, max: 400, kante: 40, kanteMin: 40, farbe: '#f3ecd9', pixel: 25 }
  };
  var STANDARD = { stern: 'zwoelf', d_zwoelf: 250, d_zwanzig: 250, d_rot: 250, spitz: 100, led: 12.2, magnetD: 4, magnetH: 2, spielM: 0.1, spielZ: 0.15, wand_zwoelf: 0.8, wand_zwanzig: 1, wand_rot: 1, krone: 0 }; // krone 1: Kabeltülle des 25ers leuchtet mit

  function fehler(t) { var e = new Error(t); e.stern = true; return e; }

  // ---------- Vielecke ----------
  // n-Eck mit Inkreis r; dreh = 0: eine Seite liegt unten (−y)
  function neck(n, r, dreh) {
    var p = [], R = r / Math.cos(Math.PI / n), i, w;
    for (i = 0; i < n; i++) { w = -Math.PI / 2 + Math.PI / n + i * 2 * Math.PI / n + (dreh || 0) * GRAD; p.push([R * Math.cos(w), R * Math.sin(w)]); }
    return p;
  }
  // gewölbtes Vieleck mit runden Ecken
  function runde(p, c) {
    if (!c) return p;
    var out = [], n = p.length, i, k;
    for (i = 0; i < n; i++) {
      var a = p[(i + n - 1) % n], b = p[i], d = p[(i + 1) % n];
      var u = norm([a[0] - b[0], a[1] - b[1]]), v = norm([d[0] - b[0], d[1] - b[1]]);
      var halb = Math.acos(Math.max(-1, Math.min(1, u[0] * v[0] + u[1] * v[1]))) / 2, bis = norm([u[0] + v[0], u[1] + v[1]]), l = c / Math.sin(halb);
      var m = [b[0] + bis[0] * l, b[1] + bis[1] * l], w0 = Math.atan2(-u[0] * 0 + (b[1] + u[1] * c / Math.tan(halb)) - m[1], (b[0] + u[0] * c / Math.tan(halb)) - m[0]), bogen = Math.PI - 2 * halb, st = 6;
      for (k = 0; k <= st; k++) out.push([m[0] + c * Math.cos(w0 + bogen * k / st), m[1] + c * Math.sin(w0 + bogen * k / st)]);
    }
    return out;
  }
  function norm(v) { var l = Math.hypot.apply(null, v) || 1; return v.map(function (x) { return x / l; }); }
  function kreuz(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
  // Lage: Ursprung o, z-Richtung z, x-Richtung x (Spalten einer 4×4-Matrix)
  function lage(o, z, x) { z = norm(z); x = norm(x); var y = kreuz(z, x); return [x[0], x[1], x[2], 0, y[0], y[1], y[2], 0, z[0], z[1], z[2], 0, o[0], o[1], o[2], 1]; }
  function mal(A, B) { var C = [], i, j, k; for (j = 0; j < 4; j++) for (i = 0; i < 4; i++) { var s = 0; for (k = 0; k < 4; k++) s += A[k * 4 + i] * B[j * 4 + k]; C.push(s); } return C; }
  function drehZ(g) { var c = Math.cos(g * GRAD), s = Math.sin(g * GRAD); return [c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]; }
  function schieb(x, y, z) { return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1]; }
  var KOPF = [1, 0, 0, 0, 0, -1, 0, 0, 0, 0, -1, 0, 0, 0, 0, 1]; // auf den Kopf stellen (um x)

  // ---------- Werkzeug um den Geometriekern ----------
  function werkzeug(M) {
    var muell = [], T = {};
    function h(o) { muell.push(o); return o; }
    T.h = h;
    T.fl = function (p) { return h(new M.CrossSection([p])); };
    T.kreis = function (r, x, y, n) { var c = h(M.CrossSection.circle(r, n || 48)); return x || y ? h(c.translate(x || 0, y || 0)) : c; };
    T.eck = function (b, t, x, y, g) { var c = h(M.CrossSection.square([b, t], true)); if (x || y) c = h(c.translate(x || 0, y || 0)); return g ? h(c.rotate(g)) : c; };
    T.fplus = function (l) { return h(M.CrossSection.union(l)); };
    T.fminus = function (a, b) { return h(a.subtract(b)); };
    T.fund = function (a, b) { return h(a.intersect(b)); };
    T.saeule = function (c, z0, z1) { return h(h(c.extrude(z1 - z0)).translate(0, 0, z0)); };
    T.kegel = function (a, za, b, zb) { var p = []; a.forEach(function (q) { p.push([q[0], q[1], za]); }); b.forEach(function (q) { p.push([q[0], q[1], zb]); }); return h(M.Manifold.hull(p)); };
    T.huelle = function (p) { return h(M.Manifold.hull(p)); };
    T.setze = function (k, m) { return h(k.transform(m)); };
    T.plus = function (l) { return l.length === 1 ? l[0] : h(M.Manifold.union(l)); };
    T.minus = function (a, b) { return h(a.subtract(Array.isArray(b) ? T.plus(b) : b)); };
    T.und = function (a, b) { return h(a.intersect(b)); };
    T.rund = function (k, n, start) { var l = [], i; for (i = 0; i < n; i++) l.push(T.setze(k, drehZ((start || 0) + 360 / n * i))); return l; };
    T.ab = function (k, z, unten) { return h(k.trimByPlane([0, 0, unten ? 1 : -1], unten ? z : -z)); }; // unten: alles unter z weg
    T.dreh = function (p, n) { return h(h(new M.CrossSection([p])).revolve(n || 64)); };
    T.frei = function () { muell.forEach(function (o) { try { o.delete(); } catch (e) { /* schon frei */ } }); muell = []; };
    return T;
  }
  function netz(k) {
    var m = k.getMesh(), np = m.numProp, vp = m.vertProperties, n = vp.length / np, pos = new Float32Array(n * 3), i, lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9], a;
    for (i = 0; i < n; i++) for (a = 0; a < 3; a++) { var v = vp[i * np + a]; pos[i * 3 + a] = v; if (v < lo[a]) lo[a] = v; if (v > hi[a]) hi[a] = v; }
    return { pos: pos, idx: new Uint32Array(m.triVerts), dreiecke: m.triVerts.length / 3, volumen: k.volume(), groesse: [hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]], lo: lo, hi: hi };
  }

  // Hohle Pyramide mit runder Spitze (Dreieck oder Viereck): für den 20er und den roten Stern
  function pyramide(T, n, rb, tip, L, wand) {
    var k = (rb - tip) / L, wn = wand * Math.sqrt(1 + k * k), a = 1 / Math.cos(Math.PI / n), q = a * a * k * k;
    var sb = a * k / Math.sqrt(1 + q), cb = 1 / Math.sqrt(1 + q), tr = tip / k / (1 / sb - 1) + 0.05, zc = L - tr, i, p, w;
    var f = function (r) { return neck(n, r); }, oben = L - 9;
    var aussen = T.kegel(f(rb), 0, f(tip), L);
    // Kugelkappe, die nach unten in einen Kegel übergeht
    p = [[0, -2], [tr * cb + (zc + tr * sb + 2) * sb / cb, -2]];
    for (i = 0; i <= 10; i++) { w = Math.asin(sb) + (Math.PI / 2 - Math.asin(sb)) * i / 10; p.push(i === 10 ? [0, L] : [tr * Math.cos(w), zc + tr * Math.sin(w)]); }
    aussen = T.und(aussen, T.dreh(p, 48));
    var ri = rb - k * oben - wn;
    return { koerper: aussen, hohl: [T.kegel(f(rb - wn + k), -1, f(ri), oben), T.kegel(f(ri), oben - 0.01, f(Math.min(0.25, ri)), oben + 2.2)], k: k, wn: wn };
  }
  // Wulst am Fuß, die unter die Rastnasen des Kerns schnappt
  function wulst(T, n, rb, k, wn, sitz, lang) {
    var bl = sitz * lang, bo = rb - wn + 0.2, bi = sitz + 0.05, bt = rb - 1.3 * k - wn - 0.02;
    return T.rund(T.kegel([[-bl, -bo], [bl, -bo], [bl, -bi], [-bl, -bi]], 0, [[-bl, -bo], [bl, -bo], [bl, -bt], [-bl, -bt]], 1.3), n);
  }
  // Fläche mit Steckkragen und Rastnasen, liegt auf z = 0 und schaut nach +z
  function kragenflaeche(T, n, ri, wand, c, h, fang, e1, e2, e3, e4) {
    var ring = T.fminus(T.fl(runde(neck(n, c), e1)), T.fl(runde(neck(n, c - 1.2), e2)));
    var nase = T.fund(T.fminus(T.fl(runde(neck(n, c + fang), e1)), T.fl(runde(neck(n, c - 0.6), e4))), T.kreis(c * 1.25));
    return T.plus([T.saeule(T.fl(neck(n, ri)), -wand, 0), T.saeule(ring, -0.3, h), T.saeule(nase, 1.05, 1.75)]);
  }

  // ---------- Kaufteile: nur für die Ansicht, werden nie mit ausgegeben ----------
  function kaufPixel(T, w, orte) {
    return { id: 'pixel', name: 'LED-Pixel 12 mm', farbe: '#f4f4f0', k: T.dreh([[0, -w - 19.6], [6.75, -w - 19.6], [6.75, -w - 1.6], [7.5, -w - 1.6], [7.5, -w], [6, -w], [6, 5], [4, 5], [4, 6.4], [3, 7], [0, 7]], 32), orte: orte };
  }
  function kaufUsb(T, orte) {
    var lang = function (b, h) { return T.fplus([T.eck(b - h, h), T.kreis(h / 2, (b - h) / 2, 0, 24), T.kreis(h / 2, -(b - h) / 2, 0, 24)]); };
    return { id: 'usb', name: 'USB-C-Einbaubuchse', farbe: '#2a2a2c', k: T.minus(T.plus([T.saeule(T.fl(runde([[-6.1, -2.75], [6.1, -2.75], [6.1, 2.75], [-6.1, 2.75]], 1)), -9, 0.1), T.saeule(lang(15.8, 9.3), 0, 2)]), T.saeule(lang(9, 3), -4, 3)), orte: orte };
  }
  function kaufEsp(T, orte) {
    return { id: 'esp', name: 'ESP-Board (D1 mini)', farbe: '#1f4f8a', k: T.plus([T.saeule(T.fl(runde([[-17.1, -12.8], [17.1, -12.8], [17.1, 12.8], [-17.1, 12.8]], 1)), 0, 1.6), T.saeule(T.eck(15, 12, 6, 0), 1.5, 4), T.saeule(T.eck(5.6, 7.6, -14.2, 0), 1.5, 4.2)]), orte: orte };
  }
  function kaufSchraube(T, id, name, orte) { return { id: id, name: name, farbe: '#9aa0a8', k: T.minus(T.dreh([[0, -12], [1.5, -12], [1.5, 0], [2.75, 0], [2.75, 3], [0, 3]], 32), T.saeule(T.fl(neck(6, 1.25)), 1.4, 4)), orte: orte }; }

  // ---------- Größe ----------
  // Aus dem gewünschten Durchmesser (Spitze bis Spitze) folgen Kantenlänge des Kerns und Länge der Zacken.
  // Kleiner als kanteMin wird der Kern nie: darunter passen LEDs und Kabel nicht mehr hinein. Dann werden nur die Zacken kürzer.
  function masse(z) {
    var S = STERNE[z.stern] || STERNE.zwoelf, D = +z['d_' + z.stern], m = { stern: z.stern, S: S, D: D };
    if (!(D >= S.min)) throw fehler('Unter ' + S.min / 10 + ' cm passen LEDs, Kabel und Verschraubung nicht mehr in den Kern.');
    if (D > S.max) throw fehler('Über ' + S.max / 10 + ' cm wird der Kern zu groß für die Schrauben und die Zacken zu lang für dünne Wände.');
    var f = D / S.normal * (z.spitz ? 100 / z.spitz : 1);
    m.kante = Math.min(S.kante * 1.7, Math.max(S.kanteMin, S.kante * f));
    m.kernFest = S.kante * f < S.kanteMin - 0.01;
    var e = m.kante;
    if (z.stern === 'zwoelf') {
      m.rf = e / (2 * Math.tan(36 * GRAD)); m.rin = e / 2 * Math.sqrt((25 + 11 * W5) / 10); m.rmid = e * (3 + W5) / 4;
      m.L = D / 2 - m.rin; m.kern = 2 * m.rin;
    } else if (z.stern === 'zwanzig') {
      m.ri = e / (2 * W3); m.rin = e * (3 + W5) / (4 * W3); m.rout = e * Math.sqrt(10 + 2 * W5) / 4; m.L = D / 2 - m.rin; m.kern = 2 * m.rin;
    } else {
      m.halb = e / 2; m.rin = m.halb * (1 + W2); m.ri = e / (2 * W3); m.rtri = e * (3 + W2) / (2 * W3); m.L = D / 2 - m.rin; m.Lt = D / 2 - m.rtri; m.kern = 2 * m.rin;
    }
    if (m.L < 40 || m.Lt < 40) throw fehler('Die Zacken würden kürzer als 4 cm. Mach den Stern größer oder die Zacken schlanker.');
    return m;
  }

  // Wandstärke der Zacken, 0,8 bis 1,2 mm. Bis 1 mm bleibt der Kern gleich, darüber rückt der Steckkragen etwas nach innen.
  function dicke(z) { return Math.min(1.2, Math.max(0.8, +z['wand_' + z.stern] || 1)); }

  // ---------- Stern mit 12 Zacken ----------
  function zwoelf(T, z, m) {
    var wand = 3, haut = 0.6, led = z.led, web = 2, rin = m.rin, rf = m.rf, c = 1 / W5, s = 2 / W5, teile = [];
    var mr = Math.max(10.5, led / 2 + 0.5 + z.magnetD / 2 + 1.9), md = z.magnetD, mh = z.magnetH;
    var ringA = mr + md / 2 + 1, ringI = led / 2 + 0.5;
    if (mr + md / 2 + 1.2 > rf - 2.4) throw fehler('Diese Magnete passen nicht mehr auf die Kernflächen. Nimm kleinere Magnete oder einen größeren Stern.');
    if (mh + haut + 0.4 > wand) wand = mh + haut + 0.4;
    var oben = lage([0, 0, rin], [0, 0, 1], [1, 0, 0]), unten = lage([0, 0, -rin], [0, 0, -1], [1, 0, 0]);
    var auf0 = lage([0, -rin * s, rin * c], [0, -s, c], [1, 0, 0]), ab0 = lage([0, rin * s, -rin * c], [0, s, -c], [-1, 0, 0]);
    var steht = T.fl(neck(5, rf)), haengt = T.fl(neck(5, rf, 180));
    var platte = function (f, k) { return T.setze(T.saeule(f, -wand, 0), k); };
    var bohr = function (gedreht, k) {
      var l = [T.saeule(T.kreis(led / 2), -wand - 1, 1), T.saeule(T.kreis(led / 2 + 1.65), -wand - 1, -web)];
      T.rund(T.saeule(T.kreis((md + z.spielM) / 2, 0, -mr, 32), -wand - 1, -haut), 5, gedreht ? 180 : 0).forEach(function (q) { l.push(q); });
      return T.setze(T.plus(l), k);
    };
    var ring = function (k) { return T.rund(k, 5); };
    // Buchse, Schnurlöcher: mitten auf einer Kante der Fuge
    var mx = Math.cos(-72 * GRAD), my = Math.sin(-72 * GRAD), grat = lage([m.rmid * mx, m.rmid * my, 0], [mx, my, 0], [0.80902, 0.26287, 0.52573]);
    var tr = 3.06, pan = 1.6;
    var polster = T.setze(T.saeule(T.eck(19.6, 8), -tr - pan, -tr), grat);
    var buchse = T.setze(T.plus([T.saeule(T.eck(16.6, 14), -tr, 8), T.saeule(T.fplus([T.fl(runde([[-6.3, -2.9], [6.3, -2.9], [6.3, 2.9], [-6.3, 2.9]], 1.5)), T.eck(14.5, 3.6)]), -tr - pan - 2, 1),
      T.saeule(T.fplus([T.kreis(1.2, 10.2, 0, 24), T.kreis(1.2, -10.2, 0, 24)]), -9, 1)]), grat);
    // Schraube immer gleich weit über der Fuge, damit Lasche und Schraubenlänge gleich bleiben
    var schraubY = 5.267 - rin / 2, reich = (rin - wand) / s / Math.cos(18 * GRAD) + 1.4;

    // untere Hälfte
    var schale = T.plus([platte(steht, unten)].concat(ring(platte(steht, ab0)), ring(platte(haengt, auf0)), [polster]));
    var schnitt = [bohr(false, unten)].concat(ring(bohr(false, ab0)));
    var hu = T.ab(T.minus(schale, schnitt.concat(ring(T.setze(T.saeule(T.kreis(led / 2), -wand - 1, 1), auf0)))), 0);
    var fy = function (d, v) { return -(rin - d) * s + v * c; }, fz = function (d, v) { return (rin - d) * c + v * s; }, vs = function (d) { return -(rin - d) / 2; };
    var lp = [[wand + 0.15, vs(wand + 0.15) + 8], [wand + 3.15, vs(wand + 0.15) + 8], [wand + 3.15, vs(wand + 3.15) - 2], [wand - 0.5, vs(wand + 3.15) - 8], [wand - 0.5, vs(wand - 0.5)], [wand + 0.15, vs(wand + 0.15)]]
      .map(function (q) { return [fy(q[0], q[1]), fz(q[0], q[1])]; });
    // Lasche: Umriss in (y, z), 16 mm breit quer dazu
    var yz = [0, 1, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0, 0, 1];
    var lasche = T.setze(T.saeule(T.fl(umlauf(lp)), -4, 4), yz);
    var pilot = T.setze(T.saeule(T.kreis(1.25, 0, schraubY, 24), -wand - 4, 1), auf0);
    var ohr = [[reich - 9, 5.65], [reich - 1.79, 5.65], [reich + 0.2, 0], [reich - 1.79, -5.65], [reich - 9, -5.65]].reverse();
    var ohren = [36, 180].map(function (g) { return T.setze(T.saeule(T.fl(ohr), -1.75, 1), drehZ(g)); });
    hu = T.minus(T.plus([hu].concat(ring(lasche))), ring(pilot).concat([buchse], ohren));
    teile.push({ id: 'unten', name: 'Kern unten', k: hu, anzahl: 1, art: 'kern', druck: schieb(0, 0, rin), orte: [schieb(0, 0, 0)], farbe: 'kern' });

    // obere Hälfte
    schale = T.plus([platte(steht, oben)].concat(ring(platte(haengt, auf0)), ring(platte(steht, ab0)), [polster]));
    var schraube = T.setze(T.plus([T.saeule(T.kreis(1.7, 0, schraubY, 32), -wand - 0.3, 1), T.setze(T.dreh([[0, -1.5], [1.7, -1.5], [3.25, 0.05], [3.25, 6], [0, 6]], 40), schieb(0, schraubY, 0))]), auf0);
    var ho = T.ab(T.minus(schale, [bohr(false, oben)].concat(ring(bohr(true, auf0)), ring(T.setze(T.saeule(T.kreis(led / 2), -wand - 1, 1), ab0)))), 0, true);
    ho = T.minus(ho, ring(schraube).concat([buchse]));
    teile.push({ id: 'oben', name: 'Kern oben', k: ho, anzahl: 1, art: 'kern', druck: mal(schieb(0, 0, rin), KOPF), orte: [schieb(0, 0, 0)], farbe: 'kern' });

    // Träger für das ESP-Board
    var ex = -32 + 34.6 / 2, arm = [[8, 5.5], [reich - 1.79, 5.5], [reich, 0], [reich - 1.79, -5.5], [8, -5.5]].reverse();
    var plan = T.fplus([T.fl(runde([[-33.5, -15], [6.5, -15], [6.5, 15], [-33.5, 15]], 3)), T.h(T.fl(arm).rotate(108)), T.h(T.fl(arm).rotate(-108))]);
    plan = T.fminus(plan, T.fplus([T.eck(4, 1.4, ex, 14.5), T.eck(4, 1.4, ex, -14.5)]));
    var rahmen = T.fminus(T.eck(37, 28.4, ex, 0), T.fplus([T.eck(34.6, 26, ex, 0), T.eck(6, 30, ex, 0), T.eck(38.6, 10, ex, 0)]));
    var tr2 = T.setze(T.plus([T.saeule(plan, -1.6, 0), T.saeule(rahmen, -0.2, 2.5)]), drehZ(-72));
    teile.push({ id: 'traeger', name: 'ESP-Träger', k: tr2, anzahl: 1, art: 'kern', druck: schieb(0, 0, 1.6), orte: [schieb(0, 0, 0)], farbe: 'kern' });

    // Zacke mit Magnetring
    var L = m.L, g = z.spielZ, mh0 = 1.5, mm = (W5 - 1) / 2, rb0 = rf - g, rb = rf + mm * mh0 - g, rt = 1.6, k = (rb - rt) / (L - mh0), dw = dicke(z);
    var wn = dw * Math.sqrt(1 + k * k), wm = dw * Math.sqrt(1 + mm * mm), ho2 = L - 6, f = function (r) { return neck(5, r); };
    var a5 = 1 / Math.cos(36 * GRAD), q = a5 * a5 * k * k, sb = a5 * k / Math.sqrt(1 + q), cb = 1 / Math.sqrt(1 + q), trr = rt / k / (1 / sb - 1) + 0.05, zc = L - trr, i, w;
    var huelle = [[0, -2], [trr * cb + (zc + trr * sb + 2) * sb / cb + 5, -2]];
    for (i = 0; i <= 10; i++) { w = Math.asin(sb) + (Math.PI / 2 - Math.asin(sb)) * i / 10; huelle.push(i === 10 ? [0, L] : [trr * Math.cos(w), zc + trr * Math.sin(w)]); }
    var kap = T.dreh(huelle, 60);
    var leib = T.plus([T.kegel(f(rb0), 0, f(rb), mh0), T.und(T.kegel(f(rb), mh0, f(rt), L), kap)]);
    var hohl = [T.kegel(f(rb0 - wm - mm), -1, f(rb - wn), mh0), T.kegel(f(rb - wn), mh0, f(Math.max(0.3, rb - k * (ho2 - mh0) - wn)), ho2)];
    leib = T.minus(leib, hohl);
    var rh = haut + mh + 1, eckR = rb0 / Math.cos(36 * GRAD);
    var steg = [0, 1, 2, 3, 4].map(function (n2) { return T.eck(2.4, eckR, 0, ringA - 1 + eckR / 2, 72 * n2); });
    var stege = T.saeule(T.fund(T.fplus(steg), T.fl(f(rb0 - 0.3))), 0, 2.4);
    var mring = T.saeule(T.fminus(T.kreis(ringA, 0, 0, 72), T.kreis(ringI, 0, 0, 60)), 0, rh);
    var weg = md + 0.1, nase = 0.15;
    var fach = T.fplus([T.kreis(weg / 2, 0, -mr, 32), T.eck(weg, ringA + 3 - mr, 0, -(mr + ringA + 3) / 2), T.eck(1.2, mr - ringI + 1, 0, -(mr + ringI - 1) / 2)]);
    fach = T.fminus(fach, T.fplus([T.kreis(0.5, weg / 2 + 0.5 - nase, -(mr + md * 0.3), 20), T.kreis(0.5, -(weg / 2 + 0.5 - nase), -(mr + md * 0.3), 20)]));
    var taschen = T.rund(T.saeule(fach, haut, haut + mh + 0.2), 5);
    // Die Fächer dürfen die Außenwand nie anschneiden: auf den Raum innerhalb des Rings begrenzen
    var raum = T.saeule(T.kreis(ringA + 1, 0, 0, 72), 0, rh + 1);
    var zacke = T.plus([leib, T.minus(T.plus([stege, mring]), T.und(T.plus(taschen), raum))]);
    var orte = [oben, unten], j;
    for (j = 0; j < 5; j++) { orte.push(mal(drehZ(72 * j), mal(auf0, drehZ(180)))); orte.push(mal(drehZ(72 * j), ab0)); }
    // Die zwei Zacken neben der USB-Buchse bekommen eine Kerbe für Stecker und Schnur
    var hw = 58.2825 * GRAD, kh = (6.5 / 2 + 0.7 - (g - (mm + k) * mh0) * Math.sin(hw)) / (k * Math.sin(hw) + Math.cos(hw));
    var kerben = T.setze(T.plus([T.saeule(T.eck(13.9, 6, 0, -rb), -0.1, kh), T.saeule(T.fplus([T.eck(2.6, 6, 10.2, -rb), T.eck(2.6, 6, -10.2, -rb)]), -0.1, 2.4)]), drehZ(216));
    var amKabel = [orte[2], orte[9]], frei = orte.filter(function (o) { return amKabel.indexOf(o) < 0; });
    teile.push({ id: 'zacke', name: 'Zacke', k: zacke, anzahl: 10, art: 'zacke', druck: schieb(0, 0, 0), orte: frei, farbe: 'zacke' });
    teile.push({ id: 'zackeKabel', name: 'Zacke mit Kerbe', k: T.minus(zacke, kerben), anzahl: 2, art: 'zacke', druck: schieb(0, 0, 0), orte: amKabel, farbe: 'zacke' });
    var alle = frei.concat(amKabel), mag = function (z0) { return T.plus(T.rund(T.saeule(T.kreis(md / 2, 0, -mr, 28), z0, z0 + mh), 5)); }, gradL = mal(grat, schieb(0, 0, -tr)), espL = mal(drehZ(-72), schieb(ex, 0, 0));
    teile.kauf = [
      kaufPixel(T, web, alle),
      { id: 'magnetKern', name: 'Magnete im Kern', stueck: 60, farbe: '#b9bec6', k: mag(-haut - mh), orte: alle },
      { id: 'magnetZacke', name: 'Magnete in den Zacken', stueck: 60, farbe: '#b9bec6', k: mag(haut), orte: alle },
      kaufUsb(T, [gradL]), kaufEsp(T, [espL]),
      { id: 'schraube', name: 'Senkschraube M3', farbe: '#9aa0a8', k: T.dreh([[0, -6], [1.5, -6], [1.5, -1.5], [3, 0], [0, 0]], 32), orte: [0, 1, 2, 3, 4].map(function (i) { return mal(drehZ(72 * i), mal(auf0, schieb(0, schraubY, 0))); }) }];
    return teile;
  }
  // Umlaufsinn gegen den Uhrzeiger
  function umlauf(p) { var a = 0, i, n = p.length; for (i = 0; i < n; i++) a += p[i][0] * p[(i + 1) % n][1] - p[(i + 1) % n][0] * p[i][1]; return a < 0 ? p.slice().reverse() : p; }

  // ---------- Stern mit 20 Zacken ----------
  function zwanzig(T, z, m) {
    var wand = 2.4, kh = 3, fang = 0.38, ri = m.ri, rin = m.rin, rout = m.rout, zr = rout / W5, gap = Math.max(0.15, z.spielZ * 2), kz0 = (ri - gap - 1.4) / m.L,
      cr = ri - Math.max(2.1, gap + Math.max(1, dicke(z)) * Math.sqrt(1 + kz0 * kz0) + kz0 * 3 + 0.19), // bei breiten Zacken rückt der Kragen nach innen
      led = (z.led) / 2, teile = [];
    var c1 = Math.sqrt((5 + 2 * W5) / 15), s1 = Math.sqrt(1 - c1 * c1), c2 = Math.sqrt((5 - 2 * W5) / 15), s2 = Math.sqrt(1 - c2 * c2);
    // Schraube so weit vom LED-Loch, dass M3×12 bei jeder Größe gleich tief greift
    var sd = 2 * (rin * c1 - zr - 6.254) / s1, sx = sd * Math.cos(30 * GRAD), sy = -rin * s1 - sd / 2 * c1, sz = rin * c1 - sd / 2 * s1;
    var kap = lage([0, -rin * s1, rin * c1], [0, -s1, c1], [1, 0, 0]), auf0 = lage([0, -rin * s2, rin * c2], [0, -s2, c2], [1, 0, 0]);
    var ab0 = lage([0, rin * s2, -rin * c2], [0, s2, -c2], [1, 0, 0]), bod = lage([0, rin * s1, -rin * c1], [0, s1, -c1], [1, 0, 0]);
    var flaeche = kragenflaeche(T, 3, ri, wand, cr, kh, fang, 6, 4.8, 0, 5.4), kopf = T.setze(flaeche, drehZ(180)), loch = T.saeule(T.kreis(led), -wand - 1, kh + 2);
    // Drehungen: Kappe und Boden stehen mit der Seite nach unten, die Gürtel mit der Seite nach oben
    var teileKern = T.rund(T.setze(kopf, auf0), 5).concat(T.rund(T.setze(kopf, ab0), 5), T.rund(T.setze(flaeche, bod), 5));
    var loecher = [auf0, ab0, bod].reduce(function (l, f) { return l.concat(T.rund(T.setze(loch, f), 5)); }, []);
    var kern = T.ab(T.minus(T.plus(teileKern), loecher), zr);
    // Steg vom Schraubdom bis kurz in die Außenwand
    var br = Math.hypot(sx, sy), weit = (Math.sqrt(Math.pow(2 / W5 * rout, 2) - Math.pow(m.kante / 2, 2)) / Math.cos(Math.PI / 2 - Math.atan2(-sy, sx)) - 2.9) / br;
    var dom = [0, 1, 2, 3, 4].map(function (i) { return T.h(T.fplus([T.kreis(3.75, sx, sy, 32), T.kreis(2.5, sx * weit, sy * weit, 24), T.fl(umlauf(leiste(sx, sy, sx * weit, sy * weit, 5)))]).rotate(72 * i)); });
    kern = T.minus(T.plus([kern, T.saeule(T.fplus(dom), zr - 12, zr)]), [0, 1, 2, 3, 4].map(function (i) { return T.setze(T.saeule(T.kreis(1.3, sx, sy, 24), zr - 11, zr + 1), drehZ(72 * i)); }));
    teile.push({ id: 'kern', name: 'Kern', k: kern, anzahl: 1, art: 'kern', druck: mal(schieb(0, 0, zr), KOPF), orte: [schieb(0, 0, 0)], farbe: 'kern' });

    // Deckel mit Hals für die USB-C-Buchse
    var ht = rout + 2, kz = sz - 2.9;
    var domD = T.und(T.saeule(T.kreis(4.5, sx, sy, 32), zr - 4, sz + 10), T.setze(T.saeule(T.eck(400, 400), -200, -0.01), kap));
    var deckel = T.plus(T.rund(T.plus([T.setze(flaeche, kap), domD]), 5));
    deckel = T.ab(deckel, zr, true);
    deckel = T.minus(deckel, T.rund(T.plus([T.setze(loch, kap), T.saeule(T.kreis(3.3, sx, sy, 32), kz, ht + 20), T.saeule(T.kreis(1.7, sx, sy, 32), zr - 5, ht)]), 5));
    deckel = T.plus([deckel, T.saeule(T.kreis(9.5, 0, 0, 72), rout - 10, ht)]);
    var schlitz = function (l, b) { return T.fplus([T.eck(l - b, b), T.kreis(b / 2, (l - b) / 2, 0, 32), T.kreis(b / 2, -(l - b) / 2, 0, 32)]); };
    deckel = T.minus(deckel, [T.saeule(schlitz(16.2, 6.6), ht - 13.6, ht - 1.6), T.saeule(T.fplus([T.fl(runde([[-6.25, -2.9], [6.25, -2.9], [6.25, 2.9], [-6.25, 2.9]], 1)), T.eck(14.4, 3.6)]), ht - 2.1, ht + 1), T.saeule(T.kreis(1.3, 0, -6.5, 24), ht - 13, ht + 1)]);
    teile.push({ id: 'deckel', name: 'Deckel', k: deckel, anzahl: 1, art: 'kern', druck: schieb(0, 0, -zr), orte: [schieb(0, 0, 0)], farbe: 'kern' });

    // Zacke; bei den fünf oberen ist eine Ecke für den Hals frei
    var rb = ri - gap, P = pyramide(T, 3, rb, 1.4, m.L, dicke(z)), kr = P.k, wn = P.wn;
    var inn = [T.kegel(runde(neck(3, rb - wn), 4), -0.01, runde(neck(3, rb - 8 * kr - wn), 0.8), 8), T.kegel(runde(neck(3, rb - 6 * kr - wn - 0.06), 0.8), 6, runde(neck(3, rb - kr * (m.L - 9) - wn), 0.6), m.L - 9), P.hohl[1]];
    var roh = T.plus([T.minus(P.koerper, inn)].concat(wulst(T, 3, rb, kr, wn, cr, 0.75)));
    var kerbe = function (x, y, d) { return T.setze(T.saeule(T.kreis(d / 2, 0, 0, 48), -30, 40), lage([x, y, 0], [x / rout, y / rout, rin / rout], [y || 1, -x, 0])); };
    var ecken = [[0, 2 * ri], [-ri * W3, -ri], [ri * W3, -ri]], ds = 3;
    roh = T.minus(roh, ecken.map(function (e) { return kerbe(e[0], e[1], ds); }));
    var hals = T.minus(roh, kerbe(0, 2 * ri, 19.8));
    var fuenf = function (f) { var l = [], i; for (i = 0; i < 5; i++) l.push(mal(drehZ(72 * i), f)); return l; };
    teile.push({ id: 'zackeHals', name: 'Zacke oben', k: hals, anzahl: 5, art: 'zacke', druck: schieb(0, 0, 0), orte: fuenf(kap), farbe: 'zacke' });
    teile.push({ id: 'zacke', name: 'Zacke', k: roh, anzahl: 15, art: 'zacke', druck: schieb(0, 0, 0), orte: fuenf(mal(auf0, drehZ(180))).concat(fuenf(mal(ab0, drehZ(180))), fuenf(bod)), farbe: 'zacke' });
    // Schale: deckt die Lötseite des ESP-Boards ab, liegt lose in der Mitte
    var schale = T.minus(T.saeule(T.fl(runde([[-18.1, -13.8], [18.1, -13.8], [18.1, 13.8], [-18.1, 13.8]], 1.5)), 0, 4.4), [T.saeule(T.fl(runde([[-17.3, -13], [17.3, -13], [17.3, 13], [-17.3, 13]], 1)), 1, 5), T.saeule(T.eck(3.4, 30), 2.4, 5)]);
    teile.push({ id: 'schale', name: 'ESP-Schale', k: schale, anzahl: 1, art: 'kern', druck: schieb(0, 0, 0), orte: [schieb(0, 0, -2.2)], farbe: 'kern' });
    teile.kauf = [kaufPixel(T, wand, fuenf(kap).concat(fuenf(auf0), fuenf(ab0), fuenf(bod))), kaufUsb(T, [schieb(0, 0, ht)]), kaufEsp(T, [schieb(0, 0, -1.2)]),
      kaufSchraube(T, 'schraube', 'Schraube M3 × 12', fuenf(schieb(sx, sy, kz)))];
    return teile;
  }
  function leiste(x0, y0, x1, y1, b) { var u = norm([x1 - x0, y1 - y0]), n = [-u[1] * b / 2, u[0] * b / 2]; return [[x0 + n[0], y0 + n[1]], [x0 - n[0], y0 - n[1]], [x1 - n[0], y1 - n[1]], [x1 + n[0], y1 + n[1]]]; }

  // ---------- Roter Stern mit 25 Zacken ----------
  function rot(T, z, m) {
    var wand = 2.4, kh = 3, fang = 0.38, h = m.halb, rin = m.rin, ri = m.ri, rt = m.rtri, s = Math.SQRT1_2, w = 1 / W3, st = 1.6, fuge = 2, pw = Math.max(1, dicke(z)), led = z.led / 2, teile = [];
    var qf = h - fuge, tf = ri - fuge, qk = (qf - 1.4) / m.L, tk = (tf - 1) / m.Lt;
    var qc = qf - pw * Math.sqrt(1 + qk * qk) - qk * kh - 0.2, tc = tf - pw * Math.sqrt(1 + tk * tk) - tk * kh - 0.35;
    // Deckelschraube so, dass M3×12 bei jeder Größe gleich tief greift
    var kz = h + 4.03, sv = rin - (kz + wand / s) / s, sx = 11, sy = -(rin + sv) * s;
    var ringL = lage([0, -rin, 0], [0, -1, 0], [1, 0, 0]), tiefL = lage([0, -rin * s, -rin * s], [0, -1, -1], [1, 0, 0]), hochL = lage([0, -rin * s, rin * s], [0, -1, 1], [1, 0, 0]);
    var dU = lage([rt * w, -rt * w, -rt * w], [1, -1, -1], [1, 1, 0]), dO = lage([rt * w, -rt * w, rt * w], [1, -1, 1], [1, 1, 0]), bod = lage([0, 0, -rin], [0, 0, -1], [1, 0, 0]);
    var q = kragenflaeche(T, 4, h, wand, qc, kh, fang, 1.5, 0.5, 0, 0.9), d = kragenflaeche(T, 3, ri, wand, tc, kh, fang, 1.5, 0.5, 0, 0.9), dk = T.setze(d, drehZ(180));
    var loch = T.saeule(T.kreis(led), -wand - 1, kh + 2), acht = function (r) { return neck(8, r); };
    // Seitenflächen im Ring: nur links und rechts Leisten, oben schräg, damit sie ohne Stützen drucken
    var schiene = function (x0) {
      var p = []; [x0, x0 + 1.2].forEach(function (x) { [[-0.5, -qc], [kh, -qc], [kh, qc - kh], [0, qc], [-0.5, qc]].forEach(function (a) { p.push([x, a[1], a[0]]); }); });
      return T.huelle(p);
    };
    var seite = T.plus([T.saeule(T.fl(neck(4, h)), -wand, 0), schiene(qc - 1.2), schiene(-qc), T.saeule(T.fminus(T.eck(2 * (qc + fang), 1.5 * qc), T.eck(2 * (qc - 0.6), 2 * qc)), 1.05, 1.75)]);
    var kern = T.plus(T.rund(T.setze(seite, ringL), 8).concat(T.rund(T.setze(q, tiefL), 4), T.rund(T.setze(dk, dU), 4), [T.setze(q, bod)]));
    kern = T.minus(kern, T.rund(T.setze(loch, ringL), 8).concat(T.rund(T.setze(loch, tiefL), 4), T.rund(T.setze(loch, dU), 4), [T.setze(loch, bod)]));
    var dom = T.plus([T.saeule(T.fplus([T.kreis(3.75, sx, sy, 32), T.eck(5, -rin + 3.3 > sy ? 0.1 : sy + rin - 3.3, sx, (sy - rin + 3.3) / 2), T.kreis(2.5, sx, -rin + 3.3, 24)]), h - 12, h), T.saeule(T.kreis(3.75, sx, sy, 32), h - 1, h + st)]);
    var stufe = T.minus(T.plus([T.saeule(T.fl(acht(rin - 1.5)), h - 2.4, h), T.kegel(acht(rin - 1.5), h - 0.01, acht(rin - 1.5 - st), h + st)]), T.saeule(T.fl(acht(rin - 4.3)), h - 3, h + st + 1));
    kern = T.minus(T.plus([kern, stufe].concat(T.rund(dom, 4))), T.rund(T.saeule(T.kreis(1.3, sx, sy, 24), h + st - 12.6, h + st + 1), 4).concat([T.setze(T.saeule(T.kreis(2, 9, 9, 24), -wand - 2, 1), bod)]));
    teile.push({ id: 'kern', name: 'Kern', k: kern, anzahl: 1, art: 'kern', druck: mal(schieb(0, 0, h + st), KOPF), orte: [schieb(0, 0, 0)], farbe: 'kern' });

    // Deckel mit Sockel für den Einbaustecker SP13
    var pz = rin + 0.5, ph = qf - 1.8, dy = qf - 18, pt = 3, lx = 12.2, lh = 7.2, leisteT = 1.5;
    var kopfD = T.und(T.saeule(T.kreis(4.5, sx, sy, 32), h - 3, rin * 2), T.setze(T.saeule(T.eck(600, 600), -300, -0.01), hochL));
    var deckel = T.plus(T.rund(T.plus([T.setze(q, hochL), kopfD]), 4).concat(T.rund(T.setze(d, dO), 4), [T.saeule(T.fl(neck(4, h)), rin - wand, rin), T.saeule(T.fl(neck(4, h - 0.5)), rin - 4.4, rin - 1), T.saeule(T.fl(neck(4, ph)), rin - wand + 0.1, pz)]));
    deckel = T.minus(deckel, [T.saeule(T.fminus(T.fl(neck(4, h + 1.3)), T.fl(neck(4, ph))), rin - leisteT, rin + 4), T.saeule(T.fl(neck(4, 14.4)), pz - pt - 5, pz - pt), T.saeule(T.fund(T.kreis(6.65, 0, 0, 64), T.eck(20, 12.4)), pz - pt - 1, pz + 1)]);
    var lasche = T.minus(T.saeule(T.eck(4.4, 10.8, lx, -7.4 - dy), pz - 0.5, pz + 10.1), T.setze(T.saeule(T.kreis(1.3, lx, rin + lh, 24), 0, 13.8 + dy), [1, 0, 0, 0, 0, 0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1]));
    // Bohrung wie im Modell nur 11 mm tief
    lasche = T.minus(T.saeule(T.eck(4.4, 10.8, lx, -7.4 - dy), pz - 0.5, pz + 10.1), T.setze(T.saeule(T.kreis(1.3, lx, rin + lh, 24), 1.8 + dy, 13.8 + dy), [1, 0, 0, 0, 0, 0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1]));
    deckel = T.ab(T.plus([deckel].concat(T.rund(lasche, 2))), h, true);
    deckel = T.minus(deckel, [T.kegel(acht(rin - 1.25 + 0.1), h - 0.1, acht(rin - 1.35 - st), h + st + 0.1)].concat(T.rund(T.setze(loch, hochL), 4), T.rund(T.setze(loch, dO), 4), T.rund(T.plus([T.saeule(T.kreis(3.3, sx, sy, 32), kz, rin), T.saeule(T.kreis(1.7, sx, sy, 32), 0, rin)]), 4)));
    // Beleuchtete Spitze: zwei bedrahtete 8-mm-LEDs neben dem Stecker, von innen eingesteckt bis zum Bund. Der Rand hält Wasser ab.
    var pc = 10.8;
    if (z.krone) {
      deckel = T.plus([deckel].concat(T.rund(T.saeule(T.kreis(5.2, pc, pc, 48), pz - 0.5, pz + 1), 2)));
      deckel = T.minus(deckel, T.rund(T.plus([T.saeule(T.kreis(4, pc, pc, 64), pz - pt - 0.5, pz + 2), T.saeule(T.kreis(5.1, pc, pc, 48), pz - pt - 5, pz - pt)]), 2));
    }
    teile.push({ id: 'deckel', name: 'Deckel', k: deckel, anzahl: 1, art: 'kern', druck: schieb(0, 0, -h), orte: [schieb(0, 0, 0)], farbe: 'kern' });

    // Kabeltülle: Höhe bleibt 70 mm, weil darunter der 49 mm lange Stecker sitzt
    var H = 70, o = 6.4, cw = 1.4, kk = (qf - o) / H, cn = cw * Math.sqrt(1 + kk * kk), cab = z.kabel || 5.2, ct = H - 2.8, cl = 8, cr = cab / 2 + 1, ck = 0.1405, dz = ct - cl, dh = qf - kk * dz - cn, hy = 14.4 + dy, v = function (r) { return neck(4, r); };
    var tuelle = T.plus([T.kegel(v(qf + kk * leisteT), -leisteT, v(o + 2 * kk), H - 2), T.kegel(v(o + 2 * kk), H - 2, v(4.6), H)]);
    tuelle = T.minus(tuelle, [T.kegel(v(qf + kk * (leisteT + 1) - cn), -leisteT - 1, v(dh), dz), T.kegel(v(dh), dz - 0.01, v(3.5), dz + dh - 3.5), T.dreh([[0, dz], [cr + cl * ck, dz], [cr, ct], [0, ct]], 64), T.saeule(T.kreis(cab / 2 + 0.2, 0, 0, 48), dz, H + 1)]);
    var quer = [1, 0, 0, 0, 0, 0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1]; // (x, z, −y)
    var dick = []; [lx - 4, lx + 3.6].forEach(function (x) { [[-16.2, 0.8], [-13, 4], [-13, 12.4], [-15.6, 12.4]].forEach(function (a) { dick.push([x, a[0] - dy, a[1]]); }); });
    // Verdickung nur innerhalb der Außenform
    var dickK = T.und(T.huelle(dick), T.kegel(v(qf + kk * leisteT - 0.05), -leisteT, v(o + 2 * kk - 0.05), H - 2));
    var schr = T.setze(T.plus([T.saeule(T.kreis(3.2, lx, lh, 32), hy, 40 + dy), T.saeule(T.kreis(1.7, lx, lh, 32), 12 + dy, 40 + dy)]), quer);
    tuelle = T.minus(T.plus([tuelle].concat(T.rund(dickK, 2))), T.rund(schr, 2).concat([T.saeule(T.fplus([T.eck(4 * h, 4), T.eck(4, 4 * h)]), -1 - leisteT, 1 - leisteT)]));
    teile.push({ id: 'tuelle', name: z.krone ? 'Kabeltülle, durchscheinend' : 'Kabeltülle', k: tuelle, anzahl: 1, art: 'kern', druck: schieb(0, 0, leisteT), orte: [schieb(0, 0, rin)], farbe: 'kern' });

    // Kabelklemme: zwei gleiche Halbkonen
    var tr = cr - 0.05, ur = tr + cl * ck, gr = cab / 2 + 1, ende = cl + 3.8;
    var klemme = T.dreh([[0, -ende], [gr + 0.6, -ende], [gr, -ende + 0.6], [gr, -cl - 0.7], [ur, -cl - 0.1], [ur, -cl], [tr, 0], [0, 0]], 64);
    var rillen = [T.saeule(T.kreis(cab / 2, 0, 0, 48), -ende - 1, 1)]; [0, 1, 2].forEach(function (i) { rillen.push(T.saeule(T.kreis(cab / 2 + 0.35, 0, 0, 48), -2.4 - 2.4 * i, -1.5 - 2.4 * i)); });
    klemme = T.und(T.minus(klemme, rillen), T.saeule(T.eck(30, 12, 0, -6.4), -30, 1));
    teile.push({ id: 'klemme', name: 'Kabelklemme', k: klemme, anzahl: 2, art: 'kern', druck: KOPF, orte: [schieb(0, 0, rin + ct), mal(schieb(0, 0, rin + ct), drehZ(180))], farbe: 'kern' });

    // Zacken; die nach unten zeigen, haben ein Ablaufloch kurz vor der Spitze
    var zacke = function (n, rb, tip, L, sitz, lochD) {
      var P = pyramide(T, n, rb, tip, L, dicke(z)), roh = T.minus(P.koerper, P.hohl), w0 = wulst(T, n, rb, P.k, P.wn, sitz, 0.7);
      var bohr = T.setze(T.saeule(T.kreis(lochD / 2, 0, L - 10, 24), n === 4 ? -0.5 : -0.5, 10), n === 4 ? quer : [1, 0, 0, 0, 0, 0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1]);
      return [T.plus([roh].concat(w0)), T.plus([T.minus(roh, bohr)].concat(w0))];
    };
    var vq = zacke(4, qf, 1.4, m.L, qc, 2.5), vd = zacke(3, tf, 1, m.Lt, tc, 2);
    var mehr = function (f, n) { var l = [], i; for (i = 0; i < n; i++) l.push(mal(drehZ(360 / n * i), f)); return l; };
    teile.push({ id: 'quadrat', name: 'Zacke viereckig', k: vq[0], anzahl: 12, art: 'zacke', druck: schieb(0, 0, 0), orte: mehr(ringL, 8).concat(mehr(hochL, 4)), farbe: 'zacke' });
    teile.push({ id: 'quadratLoch', name: 'Zacke viereckig mit Ablaufloch', k: vq[1], anzahl: 5, art: 'zacke', druck: schieb(0, 0, 0), orte: mehr(tiefL, 4).concat([bod]), farbe: 'zacke' });
    teile.push({ id: 'dreieck', name: 'Zacke dreieckig', k: vd[0], anzahl: 4, art: 'zacke', druck: schieb(0, 0, 0), orte: mehr(dO, 4), farbe: 'zacke' });
    teile.push({ id: 'dreieckLoch', name: 'Zacke dreieckig mit Ablaufloch', k: vd[1], anzahl: 4, art: 'zacke', druck: schieb(0, 0, 0), orte: mehr(mal(dU, drehZ(180)), 4), farbe: 'zacke' });
    var drei = T.rund(T.saeule(T.kreis(0.8, 0, 3, 16), 1, 8.4), 3), kelche = T.rund(T.saeule(T.kreis(1, 0, 3, 16), -12.9, -9.2), 3), oben = pz + 1.8;
    var einbau = T.plus([T.minus(T.plus([T.saeule(T.kreis(9.75), 0, 1.5), T.saeule(T.kreis(8.3), 1.4, 5.9), T.saeule(T.kreis(7.6), 5.8, 9.8), T.saeule(T.fund(T.kreis(6.45), T.eck(20, 12)), -9.4, 0.1)]), T.saeule(T.kreis(6.1), 1.2, 11))].concat(drei, kelche));
    var stecker = T.minus(T.dreh([[0, 0], [5.9, 0], [5.9, 4.1], [9.35, 4.1], [9.35, 14.7], [7.65, 14.7], [6.9, 33], [6, 33], [6, 36.6], [7.6, 36.6], [7.6, 46.5], [5.4, 49], [0, 49]], 48), [T.saeule(T.fminus(T.kreis(7.7), T.kreis(5.9)), 4, 8.5), T.saeule(T.kreis(cab / 2), 37, 50)].concat(T.rund(T.saeule(T.kreis(1.1, 0, 3, 16), -1, 8), 3)));
    var band = function (r) { return T.saeule(T.fplus([T.fminus(T.kreis(r + 1.2), T.kreis(r)), T.eck(4, 3.4, r + 1.8, 0)]), -2.5, 0); };
    var seitlich = [1, 0, 0, 0, 0, 0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1];
    teile.kauf = [kaufPixel(T, wand, mehr(ringL, 8).concat(mehr(tiefL, 4), mehr(hochL, 4), mehr(dU, 4), mehr(dO, 4), [bod])),
      kaufSchraube(T, 'schraube', 'Schraube M3 × 12 im Deckel', mehr(schieb(sx, sy, kz), 4)),
      kaufSchraube(T, 'schraubeTuelle', 'Schraube M3 × 12 an der Tülle', [0, 180].map(function (g) { return mal(drehZ(g), mal(schieb(0, 0, rin), mal(seitlich, schieb(lx, lh, hy)))); })),
      { id: 'einbau', name: 'Einbaustecker SP13', farbe: '#2b2d31', k: einbau, orte: [schieb(0, 0, pz)] },
      { id: 'mutter', name: 'Mutter zum Einbaustecker', farbe: '#3a3d42', k: T.saeule(T.fminus(T.fl(neck(6, 8.5)), T.kreis(6.55)), -2.8, 0), orte: [schieb(0, 0, pz - pt)] },
      { id: 'stecker', name: 'Kabelstecker SP13', farbe: '#1f5fb8', k: stecker, orte: [schieb(0, 0, oben)] },
      { id: 'kabel', name: 'Kabel, 3-adrig', farbe: '#26272a', k: T.saeule(T.kreis(cab / 2 - 0.02), oben + 37.1, rin + H + 45), orte: [schieb(0, 0, 0)] },
      { id: 'binder', name: 'Kabelbinder an der Klemme', farbe: '#e8e8e8', stueck: 2, k: T.plus([T.setze(band(cab / 2 + 1.05), schieb(0, 0, -8.8)), T.setze(band(cab / 2 + 0.05), schieb(0, 0, -11.9))]), orte: [mal(schieb(0, 0, rin + ct), drehZ(45))] }];
    if (z.krone) teile.kauf.push({ id: 'ledSpitze', name: 'LED 8 mm für die Spitze', farbe: '#f4f4f0', k: T.plus([T.dreh([[0, -1.5], [4.7, -1.5], [4.7, 0], [3.95, 0], [3.95, 5.5], [3.42, 7.5], [2, 8.96], [0, 9.5]], 40)].concat([-1.9, -0.63, 0.63, 1.9].map(function (x) { return T.saeule(T.eck(0.5, 0.5, x, 0), -7, -1.4); }))), orte: [schieb(pc, pc, pz - pt), schieb(-pc, -pc, pz - pt)] });
    return teile;
  }

  // ---------- Bauen ----------
  function erzeuge(M, z) {
    var m = masse(z), T = werkzeug(M);
    try {
      var teile = { zwoelf: zwoelf, zwanzig: zwanzig, rot: rot }[z.stern](T, z, m), vol = 0, tri = 0;
      var kauf = teile.kauf.map(function (t) { return { id: t.id, name: t.name, anzahl: t.stueck || t.orte.length, art: 'kauf', farbe: t.farbe, orte: t.orte, netz: netz(t.k) }; });
      teile = teile.map(function (t) { var n = netz(t.k), st = t.k.status && t.k.status(); n.ok = !st || st === 'NoError' || st.value === 0; n.stuecke = t.k.decompose().map(function (d) { var v = d.volume(); d.delete(); return v; }); vol += n.volumen * t.anzahl; tri += n.dreiecke * t.anzahl; return { id: t.id, name: t.name, anzahl: t.anzahl, art: t.art, farbe: t.farbe, druck: t.druck, orte: t.orte, netz: n }; });
      return { teile: teile, kauf: kauf, masse: m, volumen: vol, dreiecke: tri };
    } finally { T.frei(); }
  }
  // Teil in Drucklage: steht mit der flachen Seite auf z = 0
  function gedreht(n, A) {
    var P = n.pos, o = new Float32Array(P.length), i, lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9], a;
    for (i = 0; i < P.length; i += 3) for (a = 0; a < 3; a++) { var v = A[a] * P[i] + A[4 + a] * P[i + 1] + A[8 + a] * P[i + 2] + A[12 + a]; o[i + a] = v; if (v < lo[a]) lo[a] = v; if (v > hi[a]) hi[a] = v; }
    return { pos: o, idx: n.idx, dreiecke: n.dreiecke, lo: lo, hi: hi, groesse: [hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]] };
  }
  // Teile auf Druckplatten verteilen: Reihe für Reihe, höchste Grundfläche zuerst. Liefert [{teil, x, y, platte}]
  function platten(teile, breite, tiefe, abstand) {
    var stuecke = [], plan = [], p = 0, x = 0, y = 0, reihe = 0;
    teile.forEach(function (t, i) { var g = gedreht(t.netz, t.druck); for (var k = 0; k < t.anzahl; k++) stuecke.push({ teil: i, g: g }); });
    stuecke.sort(function (a, b) { return b.g.groesse[1] - a.g.groesse[1] || a.teil - b.teil; });
    stuecke.forEach(function (s) {
      var b = s.g.groesse[0], t = s.g.groesse[1];
      if (x > 0 && x + b > breite) { x = 0; y += reihe + abstand; reihe = 0; }
      if (y > 0 && y + t > tiefe) { p++; x = 0; y = 0; reihe = 0; }
      plan.push({ teil: s.teil, x: x - s.g.lo[0], y: y - s.g.lo[1], z: -s.g.lo[2], platte: p, passt: b <= breite && t <= tiefe });
      x += b + abstand; reihe = Math.max(reihe, t);
    });
    return { plan: plan, anzahl: p + 1 };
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
  // 3MF mit allen Teilen: jedes Teil einmal als Objekt, auf Platten nebeneinander gelegt
  function dreiMF(teile, titel, plan) {
    var R = [], B = [];
    teile.forEach(function (t, i) {
      var v = [], d = [], P = t.g.pos, I = t.g.idx, n;
      for (n = 0; n < P.length; n += 3) v.push('<vertex x="' + P[n].toFixed(4) + '" y="' + P[n + 1].toFixed(4) + '" z="' + P[n + 2].toFixed(4) + '"/>');
      for (n = 0; n < I.length; n += 3) d.push('<triangle v1="' + I[n] + '" v2="' + I[n + 1] + '" v3="' + I[n + 2] + '"/>');
      R.push('<object id="' + (i + 1) + '" type="model" name="' + xml(t.name) + '">\n<mesh>\n<vertices>\n' + v.join('\n') + '\n</vertices>\n<triangles>\n' + d.join('\n') + '\n</triangles>\n</mesh>\n</object>');
    });
    plan.forEach(function (s) { B.push('<item objectid="' + (s.teil + 1) + '" transform="1 0 0 0 1 0 0 0 1 ' + s.x.toFixed(3) + ' ' + s.y.toFixed(3) + ' ' + s.z.toFixed(3) + '"/>'); });
    var model = '<?xml version="1.0" encoding="UTF-8"?>\n<model unit="millimeter" xml:lang="de-DE" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">\n<metadata name="Title">' + xml(titel) + '</metadata>\n<metadata name="Application">Sternwerk</metadata>\n<resources>\n' + R.join('\n') + '\n</resources>\n<build>\n' + B.join('\n') + '\n</build>\n</model>\n';
    var typen = '<?xml version="1.0" encoding="UTF-8"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>';
    var rels = '<?xml version="1.0" encoding="UTF-8"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>';
    return zip([{ name: '[Content_Types].xml', daten: utf8(typen) }, { name: '_rels/.rels', daten: utf8(rels) }, { name: '3D/3dmodel.model', daten: utf8(model) }]);
  }

  var api = { STERNE: STERNE, STANDARD: STANDARD, fehler: fehler, neck: neck, runde: runde, norm: norm, lage: lage, mal: mal, drehZ: drehZ, schieb: schieb, KOPF: KOPF, werkzeug: werkzeug, netz: netz, pyramide: pyramide, wulst: wulst, kragenflaeche: kragenflaeche, masse: masse, umlauf: umlauf, leiste: leiste, erzeuge: erzeuge, gedreht: gedreht, platten: platten, stl: stl, zip: zip, dreiMF: dreiMF };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Stern = api;
})(typeof window !== 'undefined' ? window : this);
