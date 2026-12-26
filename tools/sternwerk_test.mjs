// Selbsttest Sternwerk: baut alle drei Sterne in vielen Größen und prüft geschlossene Netze, zusammenhängende Teile,
// Durchmesser, gleiche Magnet- und LED-Maße und dass sich zusammengesteckte Teile nicht durchdringen.
// Aufruf: node tools/sternwerk_test.mjs <sternwerk> <node_modules mit manifold-3d 4.x>
import path from 'path';
import { createRequire } from 'module';
import { pathToFileURL } from 'url';
const ordner = path.resolve(process.argv[2]), nm = path.resolve(process.argv[3]), laut = process.argv[4] === 'laut';
const Stern = createRequire(import.meta.url)(path.join(ordner, 'src', 'stern.js'));
const M = await (await import(pathToFileURL(path.join(nm, 'manifold-3d', 'manifold.js')).href)).default();
M.setup();
let ok = true;
const soll = (name, bed) => { if (!bed) { ok = false; console.log('FEHLER', name); } };
function geschlossen(n) {
  const k = new Map();
  for (let i = 0; i < n.idx.length; i += 3) for (let j = 0; j < 3; j++) { const a = n.idx[i + j], b = n.idx[i + (j + 1) % 3], s = a < b ? a * 1e7 + b : b * 1e7 + a, v = k.get(s) || [0, 0]; v[a < b ? 0 : 1]++; k.set(s, v); }
  for (const v of k.values()) if (v[0] !== 1 || v[1] !== 1) return false;
  return true;
}
const koerper = (n) => new M.Manifold(new M.Mesh({ numProp: 3, vertProperties: n.pos, triVerts: n.idx }));
const bau = (z) => Stern.erzeuge(M, Object.assign({}, Stern.STANDARD, z));

// Maße der Vorlage: Volumen wie im 3D-Modell
const vorlage = { zwoelf: { unten: 35620, oben: 34194, traeger: 3190, zacke: 8754, zackeKabel: 8668 }, zwanzig: { kern: 60054, deckel: 19689, zacke: 7834, zackeHals: 7693 }, rot: { kern: 59407, deckel: 25409, tuelle: 10207, klemme: 182, quadrat: 5901, dreieck: 3744 } };
for (const s in vorlage) {
  const e = bau({ stern: s, ['d_' + s]: Stern.STERNE[s].normal, kabel: 6.4 });
  for (const id in vorlage[s]) { const v = e.teile.find((t) => t.id === id).netz.volumen; soll(s + ' ' + id + ' weicht von der Vorlage ab: ' + v.toFixed(0), Math.abs(v / vorlage[s][id] - 1) < 0.006); }
}
for (const s in Stern.STERNE) {
  const S = Stern.STERNE[s];
  for (const [D, spitz] of [[S.min, 100], [250, 100], [250, 130], [300, 100], [300, 80], [350, 100], [S.max, 100], [S.max, 80], [S.max, 130]]) {
    const name = s + ' ' + D + ' mm Form ' + spitz;
    let e; try { e = bau({ stern: s, ['d_' + s]: D, spitz }); } catch (x) { soll(name + ': ' + x.message, false); continue; }
    let r = 0; const alle = [];
    for (const t of e.teile) {
      soll(name + ' ' + t.id + ' Netz', t.netz.ok && geschlossen(t.netz));
      soll(name + ' ' + t.id + ' hat ' + t.netz.stuecke.length + ' Stücke', t.netz.stuecke.length === 1);
      soll(name + ' ' + t.id + ' zu groß fürs Bett', Math.max(...Stern.gedreht(t.netz, t.druck).groesse) < 250);
      const k = koerper(t.netz);
      t.orte.forEach((o, i) => { const q = k.transform(o), b = q.boundingBox(); alle.push([t.id + i, q, b]); if (t.art === 'zacke') for (let n = 0; n < t.netz.pos.length; n += 3) { const P = t.netz.pos; r = Math.max(r, Math.hypot(o[0] * P[n] + o[4] * P[n + 1] + o[8] * P[n + 2] + o[12], o[1] * P[n] + o[5] * P[n + 1] + o[9] * P[n + 2] + o[13], o[2] * P[n] + o[6] * P[n + 1] + o[10] * P[n + 2] + o[14])); } });
    }
    soll(name + ' Durchmesser ' + (2 * r).toFixed(1), Math.abs(2 * r - D) < 1.5);
    // Kaufteile: sitzen an ihrem Platz, ohne in Druckteilen oder ineinander zu stecken (Gewinde und Presssitz ausgenommen)
    for (const t of e.kauf) { soll(name + ' Kaufteil ' + t.id + ' Netz', geschlossen(t.netz)); const k = koerper(t.netz); t.orte.forEach((o, i) => { const q = k.transform(o); alle.push(['*' + t.id + i, q, q.boundingBox()]); }); }
    const gewinde = /\*(schraube|schraubeTuelle)\d.*\/?|\*einbau0\/\*mutter0/;
    let worst = 0, wer = '';
    for (let i = 0; i < alle.length; i++) for (let j = i + 1; j < alle.length; j++) {
      const a = alle[i][2], b = alle[j][2]; if ([0, 1, 2].some((x) => a.min[x] > b.max[x] - 0.01 || b.min[x] > a.max[x] - 0.01)) continue;
      if (gewinde.test(alle[i][0] + '/' + alle[j][0])) continue;
      const d = alle[i][1].intersect(alle[j][1]).volume(); if (d > worst) { worst = d; wer = alle[i][0] + '/' + alle[j][0]; }
    }
    soll(name + ' Teile überschneiden sich: ' + worst.toFixed(1) + ' mm³ ' + wer, worst < 1.5);
    if (laut) console.log(name, 'Kern', e.masse.kern.toFixed(0), 'Zacke', e.masse.L.toFixed(0), 'Überschneidung', worst.toFixed(2), wer);
    alle.forEach((a) => a[1].delete());
  }
}
// Bauanleitung: alle genannten Teile gibt es, und am Ende ist jedes Teil eingebaut
const Anleitung = createRequire(import.meta.url)(path.join(ordner, 'src', 'anleitung.js'));
for (const [s, krone] of [['zwoelf', 0], ['zwanzig', 0], ['rot', 0], ['rot', 1]]) {
  const e = bau({ stern: s, krone }), ids = new Set(e.teile.concat(e.kauf).map((t) => t.id)), dran = new Set();
  for (const l of Anleitung.schritte({ stern: s, krone })) for (const w of [...l.neu, ...(l.zeig || []), ...(l.ohne || []), ...(l.still || []), ...(l.nah || [])]) { const id = w.split(/[:#]/)[0]; soll('Anleitung ' + s + ': unbekanntes Teil ' + w, ids.has(id)); if (l.neu.includes(w) && !l.allein) dran.add(id); }
  for (const id of ids) soll('Anleitung ' + s + ': ' + id + ' wird nie eingebaut', dran.has(id));
}
// Kabelklemme und Tülle bei jedem erlaubten Kabel: ganz, geschlossen, und der Konus sitzt in der Tülle ohne Überschneidung
for (const kabel of [5, 5.2, 5.8, 6.5]) {
  const e = bau({ stern: 'rot', kabel }), t = (id) => e.teile.concat(e.kauf).find((x) => x.id === id), k = (id) => koerper(t(id).netz).transform(t(id).orte[0]);
  for (const id of ['tuelle', 'klemme', 'binder', 'kabel']) soll('Kabel ' + kabel + ' ' + id, geschlossen(t(id).netz) && (id === 'binder' || !t(id).netz.stuecke || t(id).netz.stuecke.length === 1));
  soll('Kabel ' + kabel + ': Klemme passt nicht in die Tülle', k('klemme').intersect(k('tuelle')).volume() < 0.5);
  soll('Kabel ' + kabel + ': Klemme rutscht durch die Tülle', k('klemme').translate([0, 0, 1.5]).intersect(k('tuelle')).volume() > 5);
  soll('Kabel ' + kabel + ': Binder stößt an', k('binder').intersect(k('tuelle')).volume() < 1.5);
}
// Beleuchtete Spitze: LEDs haben Platz neben Stecker, Mutter und Tülle, und aus bleibt der Deckel wie vorher
for (const D of [230, 250, 300, 400]) {
  const e = bau({ stern: 'rot', d_rot: D, krone: 1 }), alle = e.teile.concat(e.kauf), d = e.teile.find((x) => x.id === 'deckel');
  soll('Spitze ' + D + ' Deckel', geschlossen(d.netz) && d.netz.stuecke.length === 1);
  const l = []; alle.forEach((t) => t.orte.forEach((o) => l.push([t.id, koerper(t.netz).transform(o)])));
  for (const id of ['ledSpitze', 'deckel', 'tuelle']) for (const a of l.filter((x) => x[0] === id)) for (const b of l) {
    if (a === b || !(id === 'ledSpitze' || b[0] === 'deckel' || b[0] === 'tuelle') || /schraube/.test(b[0]) || /^(quadrat|dreieck|einbau|pixel|klemme|binder|kabel)/.test(b[0]) && id !== 'ledSpitze') continue;
    soll('Spitze ' + D + ': ' + id + ' stößt an ' + b[0], a[1].intersect(b[1]).volume() < 0.5);
  }
  const p = l.filter((x) => x[0] === 'ledSpitze')[0][1]; if (laut) for (const n of ['tuelle', 'einbau', 'stecker']) console.log('Luft LED', D, n, p.minGap(l.find((x) => x[0] === n)[1], 5).toFixed(2));
  soll('Spitze ' + D + ': zu wenig Luft', ['tuelle', 'einbau', 'stecker'].every((n) => p.minGap(l.find((x) => x[0] === n)[1], 5) > 0.15));
}
// Wandstärke der Zacken: Teile bleiben ganz, sitzen ohne Überschneidung auf dem Kern, und bis 1 mm bleibt der Kern gleich
for (const s in Stern.STERNE) { const kern = {}; for (const D of [Stern.STERNE[s].min, 250, Stern.STERNE[s].max]) for (const w of [0.8, 0.9, 1, 1.1, 1.2]) {
  const n = s + ' ' + D + ' Wand ' + w, e = bau({ stern: s, ['d_' + s]: D, ['wand_' + s]: w }), z = e.teile.filter((t) => t.art === 'zacke'), k = e.teile.filter((t) => t.art === 'kern' && !/schale|traeger|klemme/.test(t.id));
  z.forEach((t) => soll(n + ' ' + t.id, geschlossen(t.netz) && t.netz.stuecke.length === 1));
  const K = k.flatMap((t) => t.orte.map((o) => koerper(t.netz).transform(o)));
  let stoss = 0; z.forEach((t) => { const q = koerper(t.netz).transform(t.orte[0]); K.forEach((x) => { stoss = Math.max(stoss, q.intersect(x).volume()); }); });
  if (laut) console.log(n, 'Stoß', stoss.toFixed(2), 'Gramm', (z.reduce((a, t) => a + t.netz.volumen * t.anzahl, 0) * 1.27 / 1000).toFixed(0));
  soll(n + ' stößt an den Kern: ' + stoss.toFixed(2), stoss < 0.5);
  const v = k.reduce((a, t) => a + t.netz.volumen, 0); if (w <= 1) { kern[D] = kern[D] || v; soll(n + ' Kern ändert sich', Math.abs(v - kern[D]) < 0.5); }
} }
// Magnetfächer bleiben gleich groß: gleicher Aushub bei jeder Größe
const loch = (D) => { const a = bau({ d_zwoelf: D }).teile.find((t) => t.id === 'unten').netz, b = bau({ d_zwoelf: D, spielM: 0.3 }).teile.find((t) => t.id === 'unten').netz; return a.volumen - b.volumen; };
soll('Magnetfächer ändern sich mit der Größe', Math.abs(loch(250) - loch(380)) < 0.5);
let klartext = 0; for (const z of [{ d_zwoelf: 90 }, { magnetD: 14 }]) try { bau(z); } catch (e) { klartext += e.stern ? 1 : 0; } soll('Klartext bei unbaubaren Werten', klartext === 2);
const e = bau({}), g = e.teile.map((t) => ({ name: t.name, g: Stern.gedreht(t.netz, t.druck) })), p = Stern.platten(e.teile, 250, 250, 5);
soll('Platten', p.plan.length === e.teile.reduce((n, t) => n + t.anzahl, 0) && p.plan.every((x) => x.passt) && Stern.dreiMF(g, 'Test', p.plan).length > 1e5);
console.log(ok);
