// Selbsttest Messwerk: zeichnet Millimeterpapier mit einem Ring (Ø 60 / Ø 36) schräg gesehen und misst ihn.
// Aufruf: node tools/messwerk_test.js <messwerk>
const fs = require("fs"), o = process.argv[2] + "/src/";
const K = new Function(["kern.js", "teil.js", "auto.js"].map(n => fs.readFileSync(o + n, "utf8")).join("\n") + ";return Kern;")();
const w = 1200, h = 1500, g = new Float32Array(w * h);
const H = [10.5, 1.1, 600, 1.0, -10.8, 750, 0.0003, 0.0004, 1], I = K.inv(H); // mm -> Bild
const strich = v => { const r = Math.round(v), d = Math.abs(v - r), dick = r % 10 === 0; return d < (dick ? .2 : .08) ? (dick ? .75 : .3) : 0; };
for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
  let s = 0;
  for (const [a, b] of [[.25, .25], [.75, .25], [.25, .75], [.75, .75]]) {
    const [X, Y] = K.ap(I, x + a - .5, y + b - .5), r = Math.hypot(X - 3.3, Y + 4.1);
    s += r < 30 && r > 18 ? 70 : 205 * (1 - Math.max(strich(X), strich(Y)));
  }
  g[y * w + x] = s / 4;
}
const r = K.verzug(K.raster(g, w, h)), e = K.entzerren(g, null, w, h, r, 10), a = K.auto(e, K.papier(e), r);
const d = a.masse.map(m => 2 * m.r);
console.log(d.map(v => v && v.toFixed(2)).join(" / "));
console.log(d.length === 2 && Math.abs(d[0] - 60) < .3 && Math.abs(d[1] - 36) < .3);
