// Schnittwerk – Oberfläche (STL → STEP, Bearbeiten, Schnitt-Generator)
import * as THREE from './vendor/three.module.js';
import { OrbitControls } from './vendor/OrbitControls.js';

const $ = (id) => document.getElementById(id);
const fmt = (x, d = 2) => (Math.round(x * 10 ** d) / 10 ** d).toLocaleString('de-DE', { maximumFractionDigits: d });
const fmtInt = (n) => n.toLocaleString('de-DE');

// ------------------------------------------------------------------ Farben der Flächenarten
const ARTEN = [
  { k: 0, name: 'Ebenen', farbe: '#378ADD' },
  { k: 1, name: 'Zylinder', farbe: '#D85A30' },
  { k: 2, name: 'Kegel', farbe: '#1D9E75' },
  { k: 3, name: 'Kugeln', farbe: '#7F77DD' },
  { k: 4, name: 'Tori', farbe: '#EF9F27' },
  { k: 5, name: 'Freiform', farbe: '#D4537E' },
  { k: 6, name: 'Facetten', farbe: '#c2423c' },
];
const ART_FARBE = {};
for (const a of ARTEN) ART_FARBE[a.k] = new THREE.Color(a.farbe);
const NEUTRAL = new THREE.Color('#b9bcc2');
const AUSWAHL = new THREE.Color('#9FE1CB');

// ------------------------------------------------------------------ Ansicht
const canvas = $('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 100000);
camera.up.set(0, 0, 1);
camera.position.set(120, -160, 110);
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.dampingFactor = 0.12;
controls.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: -1 };
scene.add(new THREE.HemisphereLight(0xffffff, 0x30343a, 1.6));
const licht = new THREE.DirectionalLight(0xffffff, 1.6);
scene.add(licht);
scene.add(licht.target);
const gSolid = new THREE.Group();
const gSchnitt = new THREE.Group();
scene.add(gSolid, gSchnitt);
gSchnitt.visible = false;

let neuZeichnen = true;
let messPunkte = [];
let reiter = 'solid';
const zeichnen = () => (neuZeichnen = true);
controls.addEventListener('change', zeichnen);
function groesse() {
  const r = canvas.parentElement.getBoundingClientRect();
  renderer.setSize(r.width, r.height, false);
  camera.aspect = r.width / Math.max(r.height, 1);
  camera.updateProjectionMatrix();
  zeichnen();
}
new ResizeObserver(groesse).observe(canvas.parentElement);
(function schleife() {
  requestAnimationFrame(schleife);
  if (controls.update() || neuZeichnen) {
    licht.position.copy(camera.position);
    licht.target.position.copy(controls.target);
    renderer.render(scene, camera);
    neuZeichnen = false;
    messLabel();
  }
})();

function status(t, dauer = 3500) {
  const s = $('status');
  if (!t) return (s.style.display = 'none');
  s.textContent = t;
  s.style.display = 'block';
  clearTimeout(status.t);
  if (dauer) status.t = setTimeout(() => (s.style.display = 'none'), dauer);
}

// ------------------------------------------------------------------ Netz-Daten
// Vorschau vom Server: u32 n, u32 e, f32 pos[n*9], u8 art[n] (auf 4), u32 flaeche[n], f32 kanten[e*6]
function lesen(buf) {
  const dv = new DataView(buf);
  const n = dv.getUint32(0, true), e = dv.getUint32(4, true);
  let o = 8;
  const pos = new Float32Array(buf.slice(o, o + n * 36)); o += n * 36;
  const art = new Uint8Array(buf.slice(o, o + n)); o += n; o = (o + 3) & ~3;
  const flaeche = new Uint32Array(buf.slice(o, o + n * 4)); o += n * 4;
  const kanten = new Float32Array(buf.slice(o, o + e * 24));
  return { pos, art, flaeche, kanten: e ? kanten : null };
}

function stlAus(pos) {
  const n = pos.length / 9;
  const buf = new ArrayBuffer(84 + n * 50);
  const dv = new DataView(buf);
  const kopf = 'Schnittwerk';
  for (let i = 0; i < kopf.length; i++) dv.setUint8(i, kopf.charCodeAt(i));
  dv.setUint32(80, n, true);
  let o = 84;
  for (let t = 0; t < n; t++) {
    const b = t * 9;
    const ax = pos[b + 3] - pos[b], ay = pos[b + 4] - pos[b + 1], az = pos[b + 5] - pos[b + 2];
    const bx = pos[b + 6] - pos[b], by = pos[b + 7] - pos[b + 1], bz = pos[b + 8] - pos[b + 2];
    let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
    const l = Math.hypot(nx, ny, nz) || 1;
    dv.setFloat32(o, nx / l, true); dv.setFloat32(o + 4, ny / l, true); dv.setFloat32(o + 8, nz / l, true);
    o += 12;
    for (let k = 0; k < 9; k++, o += 4) dv.setFloat32(o, pos[b + k], true);
    o += 2;
  }
  return new Uint8Array(buf);
}

function bbox(pos) {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < pos.length; i += 3) for (let k = 0; k < 3; k++) {
    const v = pos[i + k];
    if (v < lo[k]) lo[k] = v;
    if (v > hi[k]) hi[k] = v;
  }
  return { lo, hi, groesse: [hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]] };
}

async function api(pfad, rumpf, typ = 'json') {
  const r = await fetch(pfad, { method: 'POST', body: rumpf, headers: { 'Content-Type': 'application/octet-stream' } });
  if (!r.ok) {
    let m = `Fehler ${r.status}`;
    try { m = (await r.json()).fehler || m; } catch {}
    throw new Error(m);
  }
  return typ === 'json' ? r.json() : r.arrayBuffer();
}

function leseDatei(file) {
  return new Promise((ok, fehl) => {
    const fr = new FileReader();
    fr.onload = () => ok(new Uint8Array(fr.result));
    fr.onerror = () => fehl(new Error('Datei kann nicht gelesen werden'));
    fr.readAsArrayBuffer(file);
  });
}

function dateiOk(f) {
  if (/\.(stl|3mf)$/i.test(f.name)) return true;
  status(`„${f.name}“ ist keine STL- oder 3MF-Datei`, 6000);
  return false;
}
function ablage(zone, input, cb) {
  if (zone.tagName !== 'LABEL') zone.addEventListener('click', () => input.click());
  input.addEventListener('change', () => {
    const f = input.files[0];
    input.value = '';
    if (f && dateiOk(f)) cb(f);
  });
}

// ------------------------------------------------------------------ Darstellung eines Netzes
class Darstellung {
  constructor(gruppe, durchsichtig = false) {
    this.gruppe = gruppe;
    this.mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0.05, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1, transparent: durchsichtig, opacity: durchsichtig ? 0.35 : 1, depthWrite: !durchsichtig });
    this.kantenMat = new THREE.LineBasicMaterial({ color: 0x15171a, transparent: true, opacity: 0.85 });
    this.netzMat = new THREE.LineBasicMaterial({ color: 0x5DCAA5, transparent: true, opacity: 0.28 });
    this.mesh = this.kanten = this.netz = null;
  }
  setzen(d, farben) {
    this.leeren();
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(d.pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(farben, 3));
    g.computeVertexNormals();
    g.computeBoundingSphere();
    this.mesh = new THREE.Mesh(g, this.mat);
    this.gruppe.add(this.mesh);
    let kg;
    if (d.kanten) {
      kg = new THREE.BufferGeometry();
      kg.setAttribute('position', new THREE.BufferAttribute(d.kanten, 3));
    } else kg = new THREE.EdgesGeometry(g, 28);
    this.kanten = new THREE.LineSegments(kg, this.kantenMat);
    this.gruppe.add(this.kanten);
    this.netzGeo = null;
    zeichnen();
  }
  netzZeigen(an) {
    if (an && this.mesh && !this.netz) {
      this.netz = new THREE.LineSegments(new THREE.WireframeGeometry(this.mesh.geometry), this.netzMat);
      this.gruppe.add(this.netz);
    }
    if (this.netz) this.netz.visible = an;
    zeichnen();
  }
  farben(f) {
    if (!this.mesh) return;
    this.mesh.geometry.attributes.color.array.set(f);
    this.mesh.geometry.attributes.color.needsUpdate = true;
    zeichnen();
  }
  leeren() {
    for (const o of [this.mesh, this.kanten, this.netz]) if (o) { this.gruppe.remove(o); o.geometry.dispose(); }
    this.mesh = this.kanten = this.netz = null;
  }
}

function einpassen(pos) {
  if (!pos || !pos.length) return;
  const b = bbox(pos);
  const c = new THREE.Vector3((b.lo[0] + b.hi[0]) / 2, (b.lo[1] + b.hi[1]) / 2, (b.lo[2] + b.hi[2]) / 2);
  const r = Math.max(Math.hypot(...b.groesse) / 2, 1);
  const dir = camera.position.clone().sub(controls.target).normalize();
  if (!isFinite(dir.x) || dir.length() < 0.5) dir.set(0.55, -0.7, 0.45).normalize();
  const dist = r / Math.sin((camera.fov * Math.PI) / 360) * 1.15;
  controls.target.copy(c);
  camera.position.copy(c).addScaledVector(dir, dist);
  camera.near = dist / 200;
  camera.far = dist * 50;
  camera.updateProjectionMatrix();
  zeichnen();
}

// ------------------------------------------------------------------ Zustand: Volumenkörper
const S = {
  datei: null,          // { name, bytes }
  d: null,              // aktuelles Netz (lesen())
  umgewandelt: false,   // d stammt aus der Umwandlung (Flächenkarte gültig)
  bearbeitet: false,    // seit der letzten Umwandlung verändert
  auftrag: null,
  stepBereit: false,
  auswahl: new Set(),
  verlauf: [],
  wz: 'waehlen',
  bearbeiten: false,
  karte: true,
  ansicht: 'kanten',
};
const solid = new Darstellung(gSolid);

function farbenBerechnen() {
  const d = S.d;
  const n = d.art.length;
  const f = new Float32Array(n * 9);
  const karte = S.karte && S.umgewandelt && !S.bearbeitet;
  for (let t = 0; t < n; t++) {
    let c = karte ? ART_FARBE[d.art[t]] || NEUTRAL : NEUTRAL;
    if (S.auswahl.has(d.flaeche[t])) c = AUSWAHL;
    for (let k = 0; k < 3; k++) { f[t * 9 + k * 3] = c.r; f[t * 9 + k * 3 + 1] = c.g; f[t * 9 + k * 3 + 2] = c.b; }
  }
  return f;
}

function netzSetzen(d, { umgewandelt = false, passen = false } = {}) {
  S.d = d;
  S.umgewandelt = umgewandelt;
  S.auswahl.clear();
  S.ebenenIndex = null;
  solid.setzen(d, farbenBerechnen());
  solid.netzZeigen($('t-netz').classList.contains('an'));
  ansichtSetzen(S.ansicht);
  $('leer').style.display = 'none';
  const n = d.art.length;
  $('netz-info').textContent = `${fmtInt(n)} Dreiecke`;
  const b = bbox(d.pos);
  const m = $('masse');
  m.classList.remove('versteckt');
  m.innerHTML = ['X', 'Y', 'Z'].map((a, i) => `<div class="wert"><div>${a}</div><b>${fmt(b.groesse[i], 2)} mm</b></div>`).join('');
  if (passen) einpassen(d.pos);
  auswahlInfo();
  schnittEbeneAktualisieren();
}

function ansichtSetzen(a) {
  S.ansicht = a;
  document.querySelectorAll('[data-ansicht]').forEach((b) => b.classList.toggle('an', b.dataset.ansicht === a));
  for (const dar of [solid, schnittDar]) {
    dar.mat.wireframe = a === 'draht';
    if (dar.kanten) dar.kanten.visible = a === 'kanten';
  }
  zeichnen();
}
document.querySelectorAll('[data-ansicht]').forEach((b) => b.addEventListener('click', () => ansichtSetzen(b.dataset.ansicht)));
$('t-netz').addEventListener('click', (e) => {
  const an = e.currentTarget.classList.toggle('an');
  solid.netzZeigen(an);
  schnittDar.netzZeigen(an);
});
$('t-karte').addEventListener('click', (e) => {
  S.karte = e.currentTarget.classList.toggle('an');
  if (S.d) solid.farben(farbenBerechnen());
});
$('t-fit').addEventListener('click', () => einpassen(reiter === 'solid' ? S.d?.pos : T.d?.pos));

// ------------------------------------------------------------------ 01 Netz laden
const MAX_DREIECKE = 120000;
function zuGrossPruefen() {
  const n = S.d ? S.d.art.length : 0;
  const zu = n > MAX_DREIECKE;
  $('zu-gross').classList.toggle('versteckt', !zu);
  if (zu) $('zu-gross-text').textContent = `Das Netz hat ${fmtInt(n)} Dreiecke. Zum Umwandeln sind höchstens ${fmtInt(MAX_DREIECKE)} erlaubt – erst vereinfachen.`;
  $('umwandeln').disabled = zu || !S.d;
}
async function dateiLaden(file) {
  const z = $('ablage-text');
  $('netz-fehler').classList.add('versteckt');
  try {
    $('ablage').classList.add('laedt');
    z.innerHTML = `<span class="datei">${file.name}</span><br>wird gelesen …`;
    status('Netz wird gelesen …', 0);
    const bytes = await leseDatei(file);
    z.innerHTML = `<span class="datei">${file.name}</span><br>wird hochgeladen (${fmt(bytes.length / 1048576, 1)} MB) …`;
    const buf = await api(`api/netz?name=${encodeURIComponent(file.name)}`, bytes, 'bin');
    S.datei = { name: file.name.replace(/\.(stl|3mf)$/i, ''), bytes };
    S.verlauf = [];
    S.bearbeitet = false;
    S.stepBereit = false;
    S.auftrag = null;
    $('ablage-text').innerHTML = `<span class="datei">${file.name}</span>`;
    netzSetzen(lesen(buf), { passen: true });
    $('umwandeln').disabled = false;
    $('bearbeiten').disabled = false;
    $('step-laden').disabled = true;
    $('bericht').classList.add('versteckt');
    $('umw-fehler').classList.add('versteckt');
    $('dl-info').textContent = '';
    status(`${fmtInt(S.d.art.length)} Dreiecke geladen`);
    knoepfe();
    zuGrossPruefen();
  } catch (e) {
    z.innerHTML = 'STL hier ablegen oder <u>Datei wählen</u>';
    status(e.message, 8000);
    $('netz-fehler').textContent = e.message;
    $('netz-fehler').classList.remove('versteckt');
  } finally {
    $('ablage').classList.remove('laedt');
  }
}
$('vereinfachen').addEventListener('click', async () => {
  if (!S.d) return;
  $('vereinfachen').disabled = true;
  $('vereinfachen').textContent = 'Wird vereinfacht …';
  sichern();
  await serverSchritt('api/vereinfachen?ziel=110000', stlAus(S.d.pos), 'Vereinfacht');
  $('vereinfachen').disabled = false;
  $('vereinfachen').textContent = 'Auf 110.000 Dreiecke vereinfachen';
  zuGrossPruefen();
});
ablage($('ablage'), $('datei'), dateiLaden);

// ------------------------------------------------------------------ 02 Umwandlung
function tolWert() {
  const i = +$('tol').value;
  return i === 0 ? 0 : 0.005 * Math.pow(200, (i - 1) / 39);
}
$('tol').addEventListener('input', () => {
  const t = tolWert();
  $('tol-wert').textContent = t === 0 ? 'automatisch' : `${fmt(t, t < 0.1 ? 3 : 2)} mm`;
});

async function umwandeln() {
  if (!S.d) return;
  const rumpf = S.bearbeitet || !S.datei ? stlAus(S.d.pos) : S.datei.bytes;
  const modus = $('modus').value;
  const q = `modus=${modus}&tol=${tolWert()}&name=${encodeURIComponent(S.datei?.name || 'Teil')}`;
  $('umw-fehler').classList.add('versteckt');
  $('umwandeln').disabled = true;
  $('bauen').disabled = true;
  $('abbrechen').classList.remove('versteckt');
  $('balken').classList.remove('versteckt');
  $('schritt-text').classList.remove('versteckt');
  $('balken').firstElementChild.style.width = '2%';
  $('schritt-text').textContent = 'Hochladen …';
  try {
    const { id } = await api(`api/umwandeln?${q}`, rumpf);
    S.auftrag = id;
    let st;
    for (;;) {
      await new Promise((r) => setTimeout(r, 300));
      st = await (await fetch(`api/auftrag/${id}`)).json();
      $('balken').firstElementChild.style.width = `${Math.max(2, st.fortschritt * 100)}%`;
      $('schritt-text').textContent = st.schritt || '';
      if (st.fertig) break;
    }
    if (st.fehler) throw new Error(st.fehler);
    const buf = await (await fetch(`api/vorschau/${id}`)).arrayBuffer();
    const vorher = S.verlauf;
    S.bearbeitet = false;
    netzSetzen(lesen(buf), { umgewandelt: true });
    S.verlauf = vorher;
    S.stepBereit = true;
    bericht(st.bericht);
    $('step-laden').disabled = false;
    $('dl-info').textContent = `${S.datei?.name || 'Teil'}.step`;
    status('Umwandlung fertig');
  } catch (e) {
    $('umw-fehler').textContent = e.message;
    $('umw-fehler').classList.remove('versteckt');
  } finally {
    $('bauen').disabled = false;
    zuGrossPruefen();
    $('abbrechen').classList.add('versteckt');
    setTimeout(() => { $('balken').classList.add('versteckt'); $('schritt-text').classList.add('versteckt'); }, 600);
    knoepfe();
  }
}
$('umwandeln').addEventListener('click', umwandeln);
$('abbrechen').addEventListener('click', () => S.auftrag && fetch(`api/abbrechen/${S.auftrag}`, { method: 'POST' }));

function bericht(b) {
  if (!b) return;
  $('bericht').classList.remove('versteckt');
  $('w-fl').textContent = fmtInt(b.flaechen);
  $('w-kp').textContent = b.koerper;
  $('w-ab').textContent = `${fmt(b.abweichung, b.abweichung < 0.01 ? 4 : 3)} mm`;
  $('umw-zeit').textContent = `${fmt(b.sekunden, 1)} s`;
  const name2k = { Ebenen: 0, Zylinder: 1, Kegel: 2, Kugeln: 3, Tori: 4, Rundungen: 4, Freiform: 5, 'Freiformflächen': 5, 'Extrusionsflächen': 5, Facetten: 6 };
  const zaehl = {};
  for (const [n, z] of Object.entries(b.arten || {})) {
    const k = name2k[n] ?? (n.startsWith('Frei') ? 5 : n.startsWith('Kug') ? 3 : n.startsWith('Tor') || n.startsWith('Rohr') ? 4 : 6);
    zaehl[k] = (zaehl[k] || 0) + z;
  }
  // Einzelfacetten aus der Vorschau zählen (nicht als Fläche im Bericht)
  let fac = 0;
  for (const a of S.d.art) if (a === 6) fac++;
  if (fac && !zaehl[6]) zaehl[6] = fac;
  $('karte').innerHTML = ARTEN.filter((a) => zaehl[a.k]).map((a) => `<span><i class="punkt" style="background:${a.farbe}"></i>${a.name}<b>${fmtInt(zaehl[a.k])}</b></span>`).join('');
  const li = [];
  li.push(`<li>Toleranz ${fmt(b.toleranz, 4)} mm${b.engine ? ' · ' + b.engine : ''}</li>`);
  for (const h of b.bohrungen || []) li.push(`<li>${h.anzahl}× Bohrung Ø ${fmt(h.d, 2)} mm${h.durch ? ' durchgehend' : h.tiefe ? `, ${fmt(h.tiefe, 1)} mm tief` : ''}${h.hinweis ? ' · ' + h.hinweis : ''}</li>`);
  for (const h of b.hinweise || []) li.push(`<li>${h}</li>`);
  for (const w of b.warnungen || []) li.push(`<li class="warn">${w}</li>`);
  if ((b.pruefung || []).length) li.push(`<li class="warn">${b.pruefung.length} Hinweis(e) aus der Prüfung des Volumenkörpers</li>`);
  $('b-liste').innerHTML = li.join('');
}

// ------------------------------------------------------------------ 04 Download
$('step-laden').addEventListener('click', () => {
  if (!S.auftrag || !S.stepBereit) return;
  if (S.bearbeitet && !confirm('Seit der letzten Umwandlung wurde bearbeitet. Trotzdem die alte STEP-Datei laden? (Sonst erst „Bauen“.)')) return;
  const a = document.createElement('a');
  a.href = `api/step/${S.auftrag}`;
  a.download = `${S.datei?.name || 'Teil'}.step`;
  a.click();
});

// ------------------------------------------------------------------ 03 Bearbeiten
function knoepfe() {
  $('rueck').disabled = !S.verlauf.length;
  $('bauen').textContent = S.bearbeitet ? 'Bauen ●' : 'Bauen';
}
function bearbeitenAn(an = true) {
  S.bearbeiten = an;
  $('bearbeiten').classList.toggle('an', an);
  $('werkzeugbox').classList.toggle('versteckt', !an);
  if (!an) { messReset(); schnittEbene.visible = false; zeichnen(); }
  else werkzeug(S.wz);
}
$('bearbeiten').addEventListener('click', () => bearbeitenAn(!S.bearbeiten));

function werkzeug(w) {
  S.wz = w;
  document.querySelectorAll('[data-wz]').forEach((b) => b.classList.toggle('an', b.dataset.wz === w));
  for (const o of ['schneiden', 'bohrung', 'zapfen']) $(`opt-${o}`).classList.toggle('an', o === w);
  if (w !== 'messen') messReset();
  schnittEbene.visible = w === 'schneiden' && !!S.d;
  schnittEbeneAktualisieren();
  zeichnen();
}
document.querySelectorAll('[data-wz]').forEach((b) => b.addEventListener('click', () => werkzeug(b.dataset.wz)));

function sichern() {
  S.verlauf.push({ d: S.d, umgewandelt: S.umgewandelt, bearbeitet: S.bearbeitet });
  if (S.verlauf.length > 20) S.verlauf.shift();
}
function geaendert(d, kopie = false) {
  const v = S.verlauf;
  S.bearbeitet = true;
  netzSetzen(kopie ? d : d, { umgewandelt: false });
  S.verlauf = v;
  knoepfe();
  zuGrossPruefen();
}
$('rueck').addEventListener('click', () => {
  const z = S.verlauf.pop();
  if (!z) return;
  const v = S.verlauf;
  S.bearbeitet = z.bearbeitet;
  netzSetzen(z.d, { umgewandelt: z.umgewandelt });
  S.verlauf = v;
  knoepfe();
  status('Rückgängig gemacht');
});

function auswahlInfo() {
  if (!S.d) return;
  let n = 0;
  if (S.auswahl.size) for (let t = 0; t < S.d.flaeche.length; t++) if (S.auswahl.has(S.d.flaeche[t])) n++;
  let txt = 'Keine Fläche gewählt';
  if (S.auswahl.size) {
    const arten = new Set();
    if (S.umgewandelt) for (let t = 0; t < S.d.flaeche.length; t++) if (S.auswahl.has(S.d.flaeche[t])) arten.add(S.d.art[t]);
    const an = [...arten].map((k) => ARTEN.find((a) => a.k === k)?.name).filter(Boolean).join(', ');
    txt = `${S.auswahl.size} Fläche(n) gewählt · ${fmtInt(n)} Dreiecke${an ? ' · ' + an : ''}`;
  }
  $('auswahl-info').textContent = txt;
}

// Treffer in der Ansicht
const ray = new THREE.Raycaster();
function treffer(ev) {
  const dar = reiter === 'solid' ? solid : schnittDar;
  if (!dar.mesh) return null;
  const r = canvas.getBoundingClientRect();
  const p = new THREE.Vector2(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
  ray.setFromCamera(p, camera);
  const h = ray.intersectObject(dar.mesh, false)[0];
  if (!h) return null;
  const t = h.faceIndex;
  const d = reiter === 'solid' ? S.d : T.d;
  const b = t * 9, q = d.pos;
  const a = new THREE.Vector3(q[b], q[b + 1], q[b + 2]);
  const n = new THREE.Vector3(q[b + 3], q[b + 4], q[b + 5]).sub(a).cross(new THREE.Vector3(q[b + 6], q[b + 7], q[b + 8]).sub(a)).normalize();
  if (n.dot(ray.ray.direction) > 0) n.negate();
  return { t, punkt: h.point.clone(), normale: n, flaeche: d.flaeche[t] };
}

function waehlen(h, hinzu = true) {
  if (!h) { S.auswahl.clear(); }
  else if (S.auswahl.has(h.flaeche)) S.auswahl.delete(h.flaeche);
  else { if (!hinzu) S.auswahl.clear(); S.auswahl.add(h.flaeche); }
  solid.farben(farbenBerechnen());
  auswahlInfo();
  schnittEbeneAktualisieren();
}

function gewaehlteDreiecke() {
  const out = [];
  for (let t = 0; t < S.d.flaeche.length; t++) if (S.auswahl.has(S.d.flaeche[t])) out.push(t);
  return out;
}

function ebeneDerAuswahl() {
  const ts = gewaehlteDreiecke();
  if (!ts.length) return null;
  const q = S.d.pos;
  const n = new THREE.Vector3(), c = new THREE.Vector3();
  let fl = 0;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), d = new THREE.Vector3();
  for (const t of ts) {
    const o = t * 9;
    a.set(q[o], q[o + 1], q[o + 2]); b.set(q[o + 3], q[o + 4], q[o + 5]); d.set(q[o + 6], q[o + 7], q[o + 8]);
    const cr = b.clone().sub(a).cross(d.clone().sub(a));
    const f = cr.length() / 2;
    n.add(cr);
    c.addScaledVector(a.clone().add(b).add(d), f / 3);
    fl += f;
  }
  if (fl <= 0) return null;
  return { mitte: c.divideScalar(fl), normale: n.normalize(), dreiecke: ts };
}

// Fläche löschen (Loch wird gleich geschlossen)
async function flaecheLoeschen() {
  if (!S.auswahl.size) return status('Erst eine Fläche wählen');
  const q = S.d.pos, n = q.length / 9;
  const bleib = [];
  for (let t = 0; t < n; t++) if (!S.auswahl.has(S.d.flaeche[t])) bleib.push(t);
  if (!bleib.length) return status('Dann bliebe nichts übrig');
  const pos = new Float32Array(bleib.length * 9);
  bleib.forEach((t, i) => pos.set(q.subarray(t * 9, t * 9 + 9), i * 9));
  sichern();
  await serverSchritt('api/reparieren', stlAus(pos), 'Fläche gelöscht, Loch geschlossen');
}

// Gewählte Flächen auf eine Ebene drücken (Ecken an gleicher Stelle wandern mit)
function alsEbene() {
  const e = ebeneDerAuswahl();
  if (!e) return status('Erst eine Fläche wählen');
  sichern();
  const q = new Float32Array(S.d.pos);
  const key = (i) => `${Math.round(q[i] * 1e4)},${Math.round(q[i + 1] * 1e4)},${Math.round(q[i + 2] * 1e4)}`;
  const idx = new Map();
  for (let i = 0; i < q.length; i += 3) {
    const k = key(i);
    let l = idx.get(k);
    if (!l) idx.set(k, (l = []));
    l.push(i);
  }
  const fertig = new Set();
  let max = 0;
  for (const t of e.dreiecke) for (let k = 0; k < 3; k++) {
    const i = t * 9 + k * 3;
    const s = key(i);
    if (fertig.has(s)) continue;
    fertig.add(s);
    const dist = (q[i] - e.mitte.x) * e.normale.x + (q[i + 1] - e.mitte.y) * e.normale.y + (q[i + 2] - e.mitte.z) * e.normale.z;
    max = Math.max(max, Math.abs(dist));
    for (const j of idx.get(s)) {
      q[j] -= dist * e.normale.x; q[j + 1] -= dist * e.normale.y; q[j + 2] -= dist * e.normale.z;
    }
  }
  const auswahl = new Set(S.auswahl);
  geaendert({ ...S.d, pos: q, art: new Uint8Array(S.d.art.length).fill(255), kanten: null });
  S.auswahl = auswahl;
  solid.farben(farbenBerechnen());
  auswahlInfo();
  status(`Als Ebene geglättet · größte Verschiebung ${fmt(max, 3)} mm`);
}

async function serverSchritt(pfad, rumpf, meldung) {
  try {
    status('Wird berechnet …', 0);
    const stl = await api(`${pfad}${pfad.includes('?') ? '&' : '?'}name=${encodeURIComponent(S.datei?.name || 'Teil')}`, rumpf, 'bin');
    const buf = await api('api/netz', new Uint8Array(stl), 'bin');
    geaendert(lesen(buf));
    status(meldung);
  } catch (e) {
    S.verlauf.pop();
    status(e.message, 6000);
  }
}

$('wz-loeschen').addEventListener('click', flaecheLoeschen);
$('wz-ebene').addEventListener('click', alsEbene);
$('wz-loecher').addEventListener('click', () => { if (!S.d) return; sichern(); serverSchritt('api/reparieren', stlAus(S.d.pos), 'Netz repariert, Löcher geschlossen'); });
$('stl-laden').addEventListener('click', () => {
  if (!S.d) return;
  const url = URL.createObjectURL(new Blob([stlAus(S.d.pos)], { type: 'model/stl' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `${S.datei?.name || 'Teil'}${S.bearbeitet ? '_bearbeitet' : ''}.stl`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
});
$('bauen').addEventListener('click', umwandeln);

// Bohrung / Zapfen: Zylinder senkrecht zur Fläche
function zylinderStl(start, richtung, laenge, r) {
  const seg = 48;
  const w = richtung.clone().normalize();
  const u = new THREE.Vector3(1, 0, 0);
  if (Math.abs(w.dot(u)) > 0.9) u.set(0, 1, 0);
  u.sub(w.clone().multiplyScalar(w.dot(u))).normalize();
  const v = w.clone().cross(u);
  const ende = start.clone().addScaledVector(w, laenge);
  const ring = (m) => Array.from({ length: seg }, (_, i) => {
    const a = (i / seg) * Math.PI * 2;
    return m.clone().addScaledVector(u, Math.cos(a) * r).addScaledVector(v, Math.sin(a) * r);
  });
  const A = ring(start), B = ring(ende);
  const tris = [];
  for (let i = 0; i < seg; i++) {
    const j = (i + 1) % seg;
    tris.push([A[i], A[j], B[j]], [A[i], B[j], B[i]]);
    tris.push([start, A[j], A[i]], [ende, B[i], B[j]]);
  }
  const pos = new Float32Array(tris.length * 9);
  tris.forEach((t, k) => t.forEach((p, m) => pos.set([p.x, p.y, p.z], k * 9 + m * 3)));
  return stlAus(pos);
}

async function bohrungOderZapfen(h, art) {
  if (!h) return;
  const n = h.normale;
  const gr = Math.hypot(...bbox(S.d.pos).groesse);
  let stl;
  if (art === 'bohrung') {
    const r = Math.max(0.1, +$('bo-d').value / 2);
    const tiefe = $('bo-durch').checked ? gr * 2 : Math.max(0.2, +$('bo-t').value);
    stl = zylinderStl(h.punkt.clone().addScaledVector(n, 0.5), n.clone().negate(), tiefe + 0.5, r);
  } else {
    const r = Math.max(0.1, +$('za-d').value / 2);
    const hoehe = Math.max(0.2, +$('za-h').value);
    stl = zylinderStl(h.punkt.clone().addScaledVector(n, -0.4), n, hoehe + 0.4, r);
  }
  const a = stlAus(S.d.pos);
  const rumpf = new Uint8Array(4 + a.length + stl.length);
  new DataView(rumpf.buffer).setUint32(0, a.length, true);
  rumpf.set(a, 4);
  rumpf.set(stl, 4 + a.length);
  sichern();
  await serverSchritt(`api/boolesch?art=${art === 'bohrung' ? 'minus' : 'plus'}`, rumpf, art === 'bohrung' ? 'Bohrung eingebracht' : 'Zapfen angesetzt');
}

// Schneiden mit Ebene
const schnittEbene = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: 0x5DCAA5, transparent: true, opacity: 0.18, side: THREE.DoubleSide, depthWrite: false }));
schnittEbene.add(new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.PlaneGeometry(1, 1)), new THREE.LineBasicMaterial({ color: 0x5DCAA5 })));
schnittEbene.visible = false;
gSolid.add(schnittEbene);
function schnittDaten() {
  if (!S.d) return null;
  const b = bbox(S.d.pos);
  const achse = $('sn-achse').value;
  const t = +$('sn-lage').value / 1000;
  const gr = Math.hypot(...b.groesse) || 1;
  if (achse === 'flaeche') {
    const e = ebeneDerAuswahl();
    if (!e) return { fehlt: true, gr };
    const off = (t - 0.5) * gr;
    return { o: e.mitte.clone().addScaledVector(e.normale, off), n: e.normale.clone(), gr, wert: off };
  }
  const k = { x: 0, y: 1, z: 2 }[achse];
  const wert = b.lo[k] + (b.hi[k] - b.lo[k]) * t;
  const o = new THREE.Vector3((b.lo[0] + b.hi[0]) / 2, (b.lo[1] + b.hi[1]) / 2, (b.lo[2] + b.hi[2]) / 2);
  o.setComponent(k, wert);
  const n = new THREE.Vector3();
  n.setComponent(k, 1);
  return { o, n, gr, wert };
}
function schnittEbeneAktualisieren() {
  if (!schnittEbene) return;
  const s = schnittDaten();
  if (!s || s.fehlt) { schnittEbene.visible = false; zeichnen(); return; }
  schnittEbene.visible = S.bearbeiten && S.wz === 'schneiden';
  schnittEbene.position.copy(s.o);
  schnittEbene.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), s.n);
  schnittEbene.scale.set(s.gr * 1.1, s.gr * 1.1, 1);
  if (document.activeElement !== $('sn-zahl')) $('sn-zahl').value = s.wert.toFixed(2);
  zeichnen();
}
$('sn-lage').addEventListener('input', schnittEbeneAktualisieren);
$('sn-achse').addEventListener('change', schnittEbeneAktualisieren);
$('sn-zahl').addEventListener('change', () => {
  if (!S.d) return;
  const b = bbox(S.d.pos);
  const achse = $('sn-achse').value;
  const v = parseFloat($('sn-zahl').value.replace(',', '.'));
  if (!isFinite(v)) return;
  let t;
  if (achse === 'flaeche') t = v / (Math.hypot(...b.groesse) || 1) + 0.5;
  else { const k = { x: 0, y: 1, z: 2 }[achse]; t = (v - b.lo[k]) / ((b.hi[k] - b.lo[k]) || 1); }
  $('sn-lage').value = Math.round(Math.min(1, Math.max(0, t)) * 1000);
  schnittEbeneAktualisieren();
});
$('sn-los').addEventListener('click', async () => {
  const s = schnittDaten();
  if (!s) return;
  if (s.fehlt) return status('Für „an gewählter Fläche“ erst eine Fläche wählen');
  sichern();
  const q = `ox=${s.o.x}&oy=${s.o.y}&oz=${s.o.z}&nx=${s.n.x}&ny=${s.n.y}&nz=${s.n.z}&seite=${$('sn-seite').value}`;
  await serverSchritt(`api/schneiden?${q}`, stlAus(S.d.pos), 'Geschnitten, Schnittfläche geschlossen');
});

// Messen
const messGruppe = new THREE.Group();
gSolid.add(messGruppe);
function messReset() {
  messPunkte = [];
  for (const c of [...messGruppe.children]) { messGruppe.remove(c); c.geometry?.dispose(); }
  $('mess').style.display = 'none';
  zeichnen();
}
function messPunkt(h) {
  if (!h) return;
  if (messPunkte.length >= 2) messReset();
  messPunkte.push(h.punkt);
  const gr = Math.hypot(...bbox(S.d.pos).groesse) || 50;
  const m = new THREE.Mesh(new THREE.SphereGeometry(gr * 0.006, 16, 12), new THREE.MeshBasicMaterial({ color: 0x9FE1CB, depthTest: false }));
  m.renderOrder = 5;
  m.position.copy(h.punkt);
  messGruppe.add(m);
  if (messPunkte.length === 2) {
    const g = new THREE.BufferGeometry().setFromPoints(messPunkte);
    const l = new THREE.Line(g, new THREE.LineBasicMaterial({ color: 0x9FE1CB, depthTest: false }));
    l.renderOrder = 5;
    messGruppe.add(l);
    const d = messPunkte[1].clone().sub(messPunkte[0]);
    status(`Abstand ${fmt(d.length(), 3)} mm · ΔX ${fmt(Math.abs(d.x), 2)} · ΔY ${fmt(Math.abs(d.y), 2)} · ΔZ ${fmt(Math.abs(d.z), 2)}`, 12000);
  }
  zeichnen();
}
function messLabel() {
  const el = $('mess');
  if (messPunkte.length !== 2) return (el.style.display = 'none');
  const m = messPunkte[0].clone().add(messPunkte[1]).multiplyScalar(0.5).project(camera);
  const r = canvas.getBoundingClientRect();
  el.style.left = `${((m.x + 1) / 2) * r.width}px`;
  el.style.top = `${((1 - m.y) / 2) * r.height}px`;
  el.textContent = `${fmt(messPunkte[0].distanceTo(messPunkte[1]), 3)} mm`;
  el.style.display = 'block';
}

// Klicks in der Ansicht
let druck = null;
canvas.addEventListener('pointerdown', (e) => {
  druck = { x: e.clientX, y: e.clientY, knopf: e.button, zeit: Date.now(), typ: e.pointerType };
  menueZu();
  if (e.pointerType === 'touch') {
    clearTimeout(druck.lang);
    druck.lang = setTimeout(() => { if (druck) { menueAuf(e); druck = null; } }, 550);
  }
});
canvas.addEventListener('pointermove', (e) => {
  if (druck && Math.hypot(e.clientX - druck.x, e.clientY - druck.y) > 6) { clearTimeout(druck.lang); druck.bewegt = true; }
});
canvas.addEventListener('pointerup', (e) => {
  if (!druck) return;
  clearTimeout(druck.lang);
  const klick = !druck.bewegt && druck.knopf === 0 && Date.now() - druck.zeit < 600;
  druck = null;
  if (!klick) return;
  klickAnsicht(e);
});
function klickAnsicht(e) {
  if (reiter !== 'solid' || !S.d) return;
  const h = treffer(e);
  if (!S.bearbeiten) { if (h) { bearbeitenAn(true); werkzeug('waehlen'); waehlen(h, false); } return; }
  switch (S.wz) {
    case 'messen': return messPunkt(h);
    case 'bohrung': return bohrungOderZapfen(h, 'bohrung');
    case 'zapfen': return bohrungOderZapfen(h, 'zapfen');
    default: return waehlen(h, true);
  }
}

// Rechtsklick-Menü
const menue = $('menue');
function menueZu() { menue.style.display = 'none'; }
function menueAuf(e) {
  if (reiter !== 'solid' || !S.d) return;
  const h = treffer(e);
  const r = canvas.getBoundingClientRect();
  const eintrag = (t, f, an = true) => (an ? `<button data-m="${f}">${t}</button>` : '');
  menue.innerHTML = [
    eintrag('Fläche wählen', 'waehlen', !!h),
    eintrag('Fläche löschen und schließen', 'loeschen', !!h || S.auswahl.size),
    eintrag('Als Ebene glätten', 'ebene', !!h || S.auswahl.size),
    eintrag('Hier schneiden (an Fläche)', 'schnitt', !!h),
    '<hr>',
    eintrag('Bohrung hier', 'bohrung', !!h),
    eintrag('Zapfen hier', 'zapfen', !!h),
    eintrag('Messen ab hier', 'messen', !!h),
    '<hr>',
    eintrag('Löcher schließen', 'loecher'),
    eintrag('Auswahl aufheben', 'keine', S.auswahl.size > 0),
    eintrag('Rückgängig', 'rueck', S.verlauf.length > 0),
    eintrag('Einpassen', 'fit'),
  ].join('').replace(/^(<hr>)+|(<hr>)+$/g, '').replace(/(<hr>){2,}/g, '<hr>');
  menue.style.left = `${Math.min(e.clientX - r.left, r.width - 200)}px`;
  menue.style.top = `${Math.min(e.clientY - r.top, r.height - 330)}px`;
  menue.style.display = 'block';
  menue.onclick = async (ev) => {
    const f = ev.target.closest('button')?.dataset.m;
    if (!f) return;
    menueZu();
    if (!S.bearbeiten && f !== 'fit') bearbeitenAn(true);
    const sicherWaehlen = () => { if (h && !S.auswahl.has(h.flaeche)) waehlen(h, false); };
    switch (f) {
      case 'waehlen': werkzeug('waehlen'); waehlen(h, true); break;
      case 'loeschen': sicherWaehlen(); await flaecheLoeschen(); break;
      case 'ebene': sicherWaehlen(); alsEbene(); break;
      case 'schnitt': waehlen(h, false); $('sn-achse').value = 'flaeche'; $('sn-lage').value = 500; werkzeug('schneiden'); break;
      case 'bohrung': werkzeug('bohrung'); await bohrungOderZapfen(h, 'bohrung'); break;
      case 'zapfen': werkzeug('zapfen'); await bohrungOderZapfen(h, 'zapfen'); break;
      case 'messen': werkzeug('messen'); messPunkt(h); break;
      case 'loecher': $('wz-loecher').click(); break;
      case 'keine': waehlen(null); break;
      case 'rueck': $('rueck').click(); break;
      case 'fit': einpassen(S.d.pos); break;
    }
  };
}
canvas.addEventListener('contextmenu', (e) => { e.preventDefault(); menueAuf(e); });
document.addEventListener('keydown', (e) => {
  if (e.target.matches('input,select')) return;
  if (e.key === 'Escape') { menueZu(); if (S.d) waehlen(null); messReset(); }
  if ((e.key === 'Delete' || e.key === 'Backspace') && S.auswahl.size) flaecheLoeschen();
  if ((e.metaKey || e.ctrlKey) && e.key === 'z') { e.preventDefault(); $('rueck').click(); }
});

// ------------------------------------------------------------------ Schnitt-Generator
const T = { datei: null, d: null, id: null, linien: null };
const schnittDar = new Darstellung(gSchnitt, true);
const faktor = () => ({ mm: 1, cm: 10, m: 1000, in: 25.4 }[$('s-einheit').value]);
function bereichSetzen() {
  if (!T.d) return;
  const b = bbox(T.d.pos);
  const k = { XY: 2, XZ: 1, YZ: 0 }[$('s-achse').value];
  const f = faktor();
  $('s-von').value = (b.lo[k] * f).toFixed(2);
  $('s-bis').value = (b.hi[k] * f).toFixed(2);
}
async function schnittDateiLaden(file) {
  try {
    status('Netz wird gelesen …', 0);
    const bytes = await leseDatei(file);
    const buf = await api(`api/netz?name=${encodeURIComponent(file.name)}`, bytes, 'bin');
    $('s-netz-fehler').classList.add('versteckt');
    T.datei = { name: file.name.replace(/\.(stl|3mf)$/i, ''), bytes };
    T.d = lesen(buf);
    const n = T.d.art.length;
    const f = new Float32Array(n * 9).fill(0.72);
    schnittDar.setzen(T.d, f);
    schnittDar.netzZeigen($('t-netz').classList.contains('an'));
    ansichtSetzen(S.ansicht);
    linienLeeren();
    $('s-ablage-text').innerHTML = `<span class="datei">${file.name}</span>`;
    $('s-netz-info').textContent = `${fmtInt(n)} Dreiecke`;
    $('leer').style.display = 'none';
    $('s-los').disabled = false;
    $('s-zip').disabled = true;
    $('s-liste').innerHTML = '';
    $('s-fehler').classList.add('versteckt');
    bereichSetzen();
    einpassen(T.d.pos);
    status('');
  } catch (e) {
    status(e.message, 8000);
    $('s-netz-fehler').textContent = e.message;
    $('s-netz-fehler').classList.remove('versteckt');
  }
}
ablage($('s-ablage'), $('s-datei'), schnittDateiLaden);
$('s-achse').addEventListener('change', bereichSetzen);
$('s-einheit').addEventListener('change', bereichSetzen);
$('s-anzahl').addEventListener('input', () => ($('s-anzahl-wert').textContent = $('s-anzahl').value));
function linienLeeren() {
  if (T.linien) { gSchnitt.remove(T.linien); T.linien.geometry.dispose(); T.linien = null; zeichnen(); }
}
$('s-los').addEventListener('click', async () => {
  if (!T.datei) return;
  const p = new URLSearchParams({
    name: T.datei.name, achse: $('s-achse').value, anzahl: $('s-anzahl').value, von: $('s-von').value, bis: $('s-bis').value,
    lagen: $('s-lagen').value, neig_x: $('s-nx').value || 0, neig_y: $('s-ny').value || 0, einheit: $('s-einheit').value,
  });
  $('s-los').disabled = true;
  $('s-fehler').classList.add('versteckt');
  try {
    status('Schnitte werden berechnet …', 0);
    const r = await api(`api/schnitte?${p}`, T.datei.bytes);
    T.id = r.id;
    linienLeeren();
    const pts = [];
    for (const s of r.schnitte) for (const l of s.linien) for (let i = 0; i < l.length; i++) {
      const a = l[i], b = l[(i + 1) % l.length];
      pts.push(a[0], a[1], a[2], b[0], b[1], b[2]);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    T.linien = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0x5DCAA5, depthTest: false, transparent: true }));
    T.linien.renderOrder = 3;
    gSchnitt.add(T.linien);
    zeichnen();
    $('s-anzahl-info').textContent = `${r.schnitte.length} Schnitte`;
    $('s-liste').innerHTML = r.schnitte.map((s, i) => `<li${s.linien.length ? '' : ' class="warn"'}>${String(i + 1).padStart(2, '0')} · ${s.name} · ${s.linien.length ? `${s.linien.length} Kontur(en), ${s.segmente} Linien/Bögen` : 'trifft nichts'}</li>`).join('');
    $('s-zip').disabled = false;
    status(r.leer ? `${r.leer} Schnitt(e) treffen das Teil nicht` : 'Schnitte fertig');
  } catch (e) {
    status('');
    $('s-fehler').textContent = e.message;
    $('s-fehler').classList.remove('versteckt');
  } finally {
    $('s-los').disabled = false;
  }
});
$('s-zip').addEventListener('click', () => { if (T.id) location.href = `api/schnitte/${T.id}.zip`; });
$('s-addin').addEventListener('click', () => (location.href = 'fusion-addin.zip'));

// ------------------------------------------------------------------ Datei überall ablegen
let ziehZaehler = 0;
const hatDatei = (e) => [...(e.dataTransfer?.types || [])].includes('Files');
window.addEventListener('dragenter', (e) => { if (!hatDatei(e)) return; e.preventDefault(); ziehZaehler++; $('fallen').style.display = 'flex'; });
window.addEventListener('dragleave', (e) => { if (!hatDatei(e)) return; if (--ziehZaehler <= 0) { ziehZaehler = 0; $('fallen').style.display = 'none'; } });
window.addEventListener('dragover', (e) => { if (!hatDatei(e)) return; e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; });
window.addEventListener('drop', (e) => {
  if (!hatDatei(e)) return;
  e.preventDefault();
  ziehZaehler = 0;
  $('fallen').style.display = 'none';
  const f = e.dataTransfer.files[0];
  if (f && dateiOk(f)) (reiter === 'solid' ? dateiLaden : schnittDateiLaden)(f);
});

// ------------------------------------------------------------------ Reiter
function reiterSetzen(r) {
  reiter = r;
  $('r-solid').classList.toggle('an', r === 'solid');
  $('r-schnitt').classList.toggle('an', r === 'schnitt');
  $('seite-solid').classList.toggle('versteckt', r !== 'solid');
  $('seite-schnitt').classList.toggle('versteckt', r !== 'schnitt');
  gSolid.visible = r === 'solid';
  gSchnitt.visible = r === 'schnitt';
  $('t-karte').classList.toggle('versteckt', r !== 'solid');
  const d = r === 'solid' ? S.d : T.d;
  $('leer').style.display = d ? 'none' : 'flex';
  menueZu();
  if (d) einpassen(d.pos);
  zeichnen();
}
$('r-solid').addEventListener('click', () => reiterSetzen('solid'));
$('r-schnitt').addEventListener('click', () => reiterSetzen('schnitt'));
groesse();
