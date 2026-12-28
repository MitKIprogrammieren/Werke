// Selbsttest Stapelwerk: baut Boxen in allen Größen und prüft Maße, geschlossene Netze, Überhänge und ob Fuß und Rand ineinanderpassen.
// Aufruf: node tools/stapelwerk_test.mjs <stapelwerk> <node_modules mit manifold-3d 4.x>
import path from 'path';
import { createRequire } from 'module';
import { pathToFileURL } from 'url';
const ordner = path.resolve(process.argv[2]), nm = path.resolve(process.argv[3]);
const Stapel = createRequire(import.meta.url)(path.join(ordner, 'src', 'stapel.js'));
const M = await (await import(pathToFileURL(path.join(nm, 'manifold-3d', 'manifold.js')).href)).default();
M.setup();
let ok = true;
const soll = (name, b, info = '') => { if (!b) { ok = false; console.log('FEHLER', name, info); } };
function geschlossen(t) {
  const n = t.pos.length / 3, kanten = new Map();
  for (let i = 0; i < t.idx.length; i += 3) for (let k = 0; k < 3; k++) {
    const a = t.idx[i + k], b = t.idx[i + (k + 1) % 3], s = a < b ? a * n + b : b * n + a;
    kanten.set(s, (kanten.get(s) || 0) + (a < b ? 1 : 1000));
  }
  for (const v of kanten.values()) if (v !== 1001) return false;
  return true;
}
// Fläche mit mehr als 46° Überhang, ohne Druckbett. Erlaubt ist nur die kurze Brücke oben im Griffloch.
function ueberhang(t, bruecke) {
  let f = 0; const P = t.pos, I = t.idx;
  for (let i = 0; i < I.length; i += 3) {
    const a = I[i] * 3, b = I[i + 1] * 3, c = I[i + 2] * 3;
    const u = [P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]], v = [P[c] - P[a], P[c + 1] - P[a + 1], P[c + 2] - P[a + 2]];
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...n);
    if (l < 1e-6 || n[2] / l > -Math.sin(46 * Math.PI / 180)) continue;
    const z = (P[a + 2] + P[b + 2] + P[c + 2]) / 3;
    if (z < 0.01 || (bruecke && Math.abs(z - bruecke) < 0.02)) continue;
    f += l / 2;
  }
  return f;
}
const alsManifold = (t) => new M.Manifold(new M.Mesh({ numProp: 3, vertProperties: t.pos, triVerts: t.idx }));
const faelle = [];
for (const [laenge, breite, hoehe] of Stapel.GROESSEN) for (const muster of ['korb', 'koeper']) faelle.push({ laenge, breite, hoehe, muster });
faelle.push({ ecke: 40, laenge: 180, breite: 180 }, { relief: 1, bandbreite: 5 }, { relief: 3.5, bandbreite: 18, stakenabstand: 24 }, { laenge: 320, breite: 240, hoehe: 250 }, { laenge: 60, breite: 60, hoehe: 50, ecke: 8 });
for (const f of faelle) {
  const name = JSON.stringify(f), t0 = performance.now();
  const n = Stapel.erzeuge(M, Object.assign({}, f, { zweifarbig: false }));
  if (process.env.LAUT) console.log(name, Math.round(performance.now() - t0) + ' ms', n.dreiecke, 'Dreiecke', n.masse.innenmass.map((x) => x.toFixed(1)).join('x'), n.masse.griffAn, n.masse.hinweis.join(' '), n.volumen);
  const box = n.teile.find((t) => t.gruppe === 'Box'), dk = n.teile.find((t) => t.gruppe === 'Deckel');
  for (const t of n.teile) {
    soll(name + ' ' + t.name + ' geschlossen', geschlossen(t));
    const u = ueberhang(t, t.gruppe === 'Box' && n.masse.griffAn ? n.masse.loch.oben : 0);
    soll(name + ' ' + t.name + ' ohne Stützen', u < 0.5, u.toFixed(2) + ' mm²');
  }
  const A = alsManifold(box), D = alsManifold(dk), bb = A.boundingBox();
  soll(name + ' Außenmaß', Math.abs(bb.max[0] - bb.min[0] - n.masse.laenge) < 0.05 && Math.abs(bb.max[1] - bb.min[1] - n.masse.breite) < 0.05 && Math.abs(bb.max[2] - n.masse.hoehe) < 0.001, JSON.stringify(bb));
  soll(name + ' ein Stück', A.decompose().length === 1 && D.decompose().length === 1);
  // Stapeln: aufgesetzt darf sich nichts durchdringen, 0,1 mm tiefer muss es aufsitzen
  const s = n.masse.stapelSchritt, sd = n.masse.deckelHoehe - 3;
  for (const [was, unten, oben, z] of [['Box auf Box', A, A, s], ['Deckel auf Box', A, D, s], ['Box auf Deckel', D, A, sd]]) {
    soll(name + ' ' + was + ' passt', unten.intersect(oben.translate(0, 0, z + 0.001)).volume() < 0.01);
    soll(name + ' ' + was + ' sitzt auf', unten.intersect(oben.translate(0, 0, z - 0.1)).volume() > 5);
  }
  // Zweifarbig: gleiche Form, die Teile überlappen nicht
  const z = Stapel.erzeuge(M, Object.assign({}, f, { zweifarbig: true }));
  for (const g of ['Box', 'Deckel']) soll(name + ' zweifarbig ' + g, Math.abs(z.volumen[g] - n.volumen[g]) < 0.002 * n.volumen[g], z.volumen[g] + ' statt ' + n.volumen[g]);
  for (const t of z.teile) soll(name + ' zweifarbig ' + t.name + ' geschlossen', geschlossen(t));
}
let klartext = 0;
for (const f of [{ hoehe: 25 }, { laenge: 60, breite: 60, ecke: 40 }]) try { Stapel.erzeuge(M, f); } catch (e) { klartext += e.stapel ? 1 : 0; }
soll('unbaubare Werte werden abgelehnt', klartext === 2);
const n = Stapel.erzeuge(M, {}), alles = Stapel.auswahl(n, 'alles'), eins = Stapel.verbinden(alles);
soll('STL und 3MF', Stapel.stl(eins).length === 84 + 50 * n.dreiecke && Stapel.dreiMF(alles, 'Test').length > 1000);
console.log(ok);
