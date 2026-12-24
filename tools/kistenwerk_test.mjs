// Selbsttest Kistenwerk: baut Kisten in allen Fußformen und prüft Maße, Volumen und geschlossene Netze.
// Aufruf: node tools/kistenwerk_test.mjs <kistenwerk> <node_modules mit manifold-3d 4.x>
import path from 'path';
import { createRequire } from 'module';
import { pathToFileURL } from 'url';
const ordner = path.resolve(process.argv[2]), nm = path.resolve(process.argv[3]);
const require = createRequire(import.meta.url);
const Kiste = require(path.join(ordner, 'src', 'kiste.js')), Schrift = require(path.join(ordner, 'src', 'schrift.js'));
const M = await (await import(pathToFileURL(path.join(nm, 'manifold-3d', 'manifold.js')).href)).default();
M.setup();

// Jede Kante muss genau zweimal vorkommen, einmal je Richtung: dann ist das Netz geschlossen.
function geschlossen(n) {
  const kanten = new Map();
  for (let i = 0; i < n.idx.length; i += 3) for (let k = 0; k < 3; k++) {
    const a = n.idx[i + k], b = n.idx[i + (k + 1) % 3], s = a < b ? a + '_' + b : b + '_' + a;
    const alt = kanten.get(s) || [0, 0];
    alt[a < b ? 0 : 1]++; kanten.set(s, alt);
  }
  for (const v of kanten.values()) if (v[0] !== 1 || v[1] !== 1) return false;
  return true;
}
const nah = (a, b, t) => Math.abs(a - b) <= t;
const bau = (z) => Kiste.erzeuge(M, Object.assign({}, Kiste.STANDARD, z), Schrift);
let ok = true;
const soll = (name, bedingung) => { if (!bedingung) { ok = false; console.log('FEHLER', name); } };

// Vorlagen in den Maßen der Originaldateien: Volumen wie nachgemessen
const aaa = bau(Kiste.ORIGINAL.aaa), aa = bau(Kiste.ORIGINAL.aa);
soll('Original AAA', nah(aaa.volumen, 26785.5, 2) && nah(aaa.groesse[0], 68.4, 0.01) && nah(aaa.groesse[2], 52, 0.001) && geschlossen(aaa));
soll('Original AA', nah(aa.volumen, 24394.9, 2) && nah(aa.groesse[1], 54.41, 0.02) && geschlossen(aa));
// Ecknasen: 1,5 mm höher, Volumen wie die stapelbare Vorlage ohne Etiketten
const nasen = bau(Object.assign({}, Kiste.ORIGINAL.aa, { nasen: true }));
soll('Ecknasen', nah(nasen.volumen, 24502.8, 2) && nah(nasen.groesse[2], 53.5, 0.001) && nah(nasen.masse.stapelSchritt, 52.23, 0.001) && geschlossen(nasen));
// Stapelrand in drei Höhen, mit Schrift
for (const rand of [1, 2, 5]) {
  const k = bau({ randhoehe: rand });
  soll('Stapelrand ' + rand, nah(k.groesse[2], 52 + rand, 0.001) && k.volumen > 26000 && geschlossen(k));
}
// Größen von einem Fach bis 20 × 20, andere Batterien, lange Schrift wird verkleinert
soll('1 × 1', geschlossen(bau({ batterie: 'aa', nx: 1, ny: 1, textLang: 'X', textKurz: '' })));
soll('20 × 20', geschlossen(bau({ nx: 20, ny: 20 })));
const d = bau({ batterie: 'd', nx: 3, ny: 2, hoehe: 63, unterteil: 34, trennhoehe: 32, textLang: 'Größe D – Vorrat für den Winter', textKurz: 'D' });
soll('Batterie D mit langer Schrift', geschlossen(d) && d.hinweis.length === 1);
// Unbaubare Einstellung meldet sich mit Klartext statt mit einem Absturz
let klartext = false;
try { bau({ hoehe: 20 }); } catch (e) { klartext = !!e.kiste; }
soll('zu niedrige Kiste wird abgelehnt', klartext);
// Ausgabe
soll('STL und 3MF', Kiste.stl(aa).length === 84 + 50 * aa.dreiecke && Kiste.dreiMF(aa, 'Test').length > 1000);
console.log(ok);
