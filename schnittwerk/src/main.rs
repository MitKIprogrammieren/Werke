//! Schnittwerk – STL zu STEP im Browser (Nachbau von Cutaway) auf dem Mesh2STEP-Kern.
//!
//! Eine Seite (web/), ein kleiner HTTP-Server ohne Anmeldung. Alles läuft im Speicher;
//! Aufträge werden nach einer Stunde vergessen.

use mesh2step_core as m2s;
use m2s::math::{v3, V3};
use serde_json::{json, Value};
use std::collections::HashMap;
use std::io::Read;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tiny_http::{Header, Method, Request, Response, Server};

const VERSION: &str = env!("CARGO_PKG_VERSION");
const INDEX: &str = include_str!("../web/index.html");
const APP_JS: &str = include_str!("../web/app.js");
const THREE: &str = include_str!("../web/vendor/three.module.js");
const ORBIT: &str = include_str!("../web/vendor/OrbitControls.js");
const ADDIN_PY: &str = include_str!("../fusion-addin/Schnittwerk/Schnittwerk.py");
const ADDIN_MANIFEST: &str = include_str!("../fusion-addin/Schnittwerk/Schnittwerk.manifest");
const ADDIN_LIESMICH: &str = include_str!("../fusion-addin/LIESMICH.txt");

/// Höchstens so viele Dreiecke (wie bei Cutaway)
fn max_tris() -> usize {
    std::env::var("SCHNITTWERK_MAX_DREIECKE").ok().and_then(|s| s.parse().ok()).unwrap_or(120_000)
}

#[derive(Default)]
struct Job {
    name: String,
    progress: f32,
    step: String,
    done: bool,
    error: Option<String>,
    report: Option<Value>,
    step_text: Option<String>,
    preview: Option<Vec<u8>>,
    cancel: Arc<AtomicBool>,
    created: Option<Instant>,
}

#[derive(Default)]
struct State {
    jobs: Mutex<HashMap<String, Arc<Mutex<Job>>>>,
    sections: Mutex<HashMap<String, (Instant, String, Vec<u8>)>>,
}

fn new_id() -> String {
    use std::sync::atomic::AtomicU64;
    static N: AtomicU64 = AtomicU64::new(1);
    let t = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap_or_default().as_nanos() as u64;
    format!("{:x}{:x}", t & 0xffff_ffff_ffff, N.fetch_add(1, Ordering::Relaxed))
}

fn main() {
    let mut port: u16 = std::env::var("PORT").ok().and_then(|s| s.parse().ok()).unwrap_or(8095);
    let args: Vec<String> = std::env::args().collect();
    if let Some(i) = args.iter().position(|a| a == "--port") {
        port = args.get(i + 1).and_then(|s| s.parse().ok()).unwrap_or(port);
    }
    let server = Server::http(("0.0.0.0", port)).expect("Port belegt");
    eprintln!("Schnittwerk {VERSION} läuft auf http://0.0.0.0:{port}");
    let st = Arc::new(State::default());
    {
        let st = st.clone();
        std::thread::spawn(move || loop {
            std::thread::sleep(Duration::from_secs(300));
            let alt = Duration::from_secs(3600);
            st.jobs.lock().unwrap().retain(|_, j| j.lock().unwrap().created.map(|c| c.elapsed() < alt).unwrap_or(false));
            st.sections.lock().unwrap().retain(|_, s| s.0.elapsed() < alt);
        });
    }
    let threads = std::thread::available_parallelism().map(|n| n.get()).unwrap_or(4).max(4);
    let server = Arc::new(server);
    let mut hs = Vec::new();
    for _ in 0..threads {
        let (server, st) = (server.clone(), st.clone());
        hs.push(std::thread::spawn(move || {
            for rq in server.incoming_requests() {
                let st = st.clone();
                let r = std::panic::catch_unwind(std::panic::AssertUnwindSafe(move || handle(rq, &st)));
                if r.is_err() {
                    eprintln!("Anfrage abgestürzt");
                }
            }
        }));
    }
    for h in hs {
        let _ = h.join();
    }
}

fn hdr(k: &str, v: &str) -> Header {
    Header::from_bytes(k.as_bytes(), v.as_bytes()).unwrap()
}

fn send_bytes(rq: Request, code: u16, typ: &str, data: Vec<u8>, extra: &[(&str, String)]) {
    let mut r = Response::from_data(data).with_status_code(code).with_header(hdr("Content-Type", typ)).with_header(hdr("Cache-Control", "no-store"));
    for (k, v) in extra {
        r = r.with_header(hdr(k, v));
    }
    let _ = rq.respond(r);
}

fn send_json(rq: Request, code: u16, v: Value) {
    send_bytes(rq, code, "application/json; charset=utf-8", v.to_string().into_bytes(), &[]);
}

fn send_err(rq: Request, code: u16, msg: &str) {
    send_json(rq, code, json!({ "fehler": msg }));
}

fn attach(name: &str) -> (&'static str, String) {
    // RFC 5987, damit Umlaute im Dateinamen ankommen
    let enc: String = name
        .bytes()
        .map(|b| if b.is_ascii_alphanumeric() || b"-_.".contains(&b) { (b as char).to_string() } else { format!("%{b:02X}") })
        .collect();
    let ascii: String = name.chars().map(|c| if c.is_ascii_alphanumeric() || "-_.".contains(c) { c } else { '_' }).collect();
    ("Content-Disposition", format!("attachment; filename=\"{ascii}\"; filename*=UTF-8''{enc}"))
}

fn query(url: &str) -> HashMap<String, String> {
    let mut q = HashMap::new();
    if let Some((_, s)) = url.split_once('?') {
        for kv in s.split('&') {
            let (k, v) = kv.split_once('=').unwrap_or((kv, ""));
            q.insert(k.to_string(), urldecode(v));
        }
    }
    q
}

fn urldecode(s: &str) -> String {
    let b = s.as_bytes();
    let mut out = Vec::with_capacity(b.len());
    let mut i = 0;
    while i < b.len() {
        match b[i] {
            b'+' => out.push(b' '),
            b'%' if i + 2 < b.len() => {
                if let Ok(x) = u8::from_str_radix(&s[i + 1..i + 3], 16) {
                    out.push(x);
                    i += 2;
                } else {
                    out.push(b'%');
                }
            }
            c => out.push(c),
        }
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

fn num(q: &HashMap<String, String>, k: &str, d: f64) -> f64 {
    q.get(k).and_then(|s| s.replace(',', ".").parse().ok()).filter(|x: &f64| x.is_finite()).unwrap_or(d)
}

fn body(rq: &mut Request) -> Result<Vec<u8>, String> {
    let mut data = Vec::new();
    rq.as_reader().take(200 * 1024 * 1024).read_to_end(&mut data).map_err(|e| format!("Upload abgebrochen: {e}"))?;
    if data.is_empty() {
        return Err("Keine Datei empfangen".into());
    }
    Ok(data)
}

/// STL (binär oder Text) oder 3MF lesen
fn load(data: &[u8], name: &str) -> Result<Vec<m2s::io::RawMesh>, String> {
    load_max(data, name, max_tris())
}

/// Zum Ansehen und Vereinfachen sind auch große Netze erlaubt
const MAX_ANSICHT: usize = 3_000_000;

fn load_max(data: &[u8], name: &str, max: usize) -> Result<Vec<m2s::io::RawMesh>, String> {
    let ext = if data.starts_with(b"PK") { "3mf" } else { "stl" };
    let raws = m2s::io::load_bytes(data, ext, name)?;
    let n: usize = raws.iter().map(|r| r.tris.len()).sum();
    if n == 0 {
        return Err("Die Datei enthält keine Dreiecke".into());
    }
    if n > max {
        return Err(format!(
            "Das Netz hat {} Dreiecke – erlaubt sind höchstens {}. Bitte vorher vereinfachen.",
            fmt_int(n),
            fmt_int(max)
        ));
    }
    Ok(raws)
}

fn fmt_int(n: usize) -> String {
    let s = n.to_string();
    let mut out = String::new();
    for (i, c) in s.chars().enumerate() {
        if i > 0 && (s.len() - i) % 3 == 0 {
            out.push('.');
        }
        out.push(c);
    }
    out
}

fn handle(rq: Request, st: &State) {
    let url = rq.url().to_string();
    let path = url.split('?').next().unwrap_or("/").to_string();
    let q = query(&url);
    let get = *rq.method() == Method::Get;
    match (get, path.as_str()) {
        (true, "/") | (true, "/index.html") => send_bytes(rq, 200, "text/html; charset=utf-8", INDEX.replace("{{VERSION}}", VERSION).into_bytes(), &[]),
        (true, "/app.js") => send_bytes(rq, 200, "text/javascript; charset=utf-8", APP_JS.as_bytes().to_vec(), &[]),
        (true, "/vendor/three.module.js") => send_bytes(rq, 200, "text/javascript; charset=utf-8", THREE.as_bytes().to_vec(), &[]),
        (true, "/vendor/OrbitControls.js") => send_bytes(rq, 200, "text/javascript; charset=utf-8", ORBIT.as_bytes().to_vec(), &[]),
        (true, "/gesund") => send_json(rq, 200, json!({ "ok": true, "version": VERSION })),
        (true, "/fusion-addin.zip") => {
            let mut z = m2s::zip::ZipWriter::default();
            z.add("Schnittwerk/Schnittwerk.py", ADDIN_PY.as_bytes());
            z.add("Schnittwerk/Schnittwerk.manifest", ADDIN_MANIFEST.as_bytes());
            z.add("LIESMICH.txt", ADDIN_LIESMICH.as_bytes());
            let a = attach("Schnittwerk-Fusion-Addin.zip");
            send_bytes(rq, 200, "application/zip", z.finish(), &[a]);
        }
        (false, "/api/netz") => input_mesh(rq, &q),
        (false, "/api/umwandeln") => start_convert(rq, st, &q),
        (false, "/api/schnitte") => sections(rq, st, &q),
        (false, "/api/schneiden") => cut(rq, &q),
        (false, "/api/reparieren") => repair(rq, &q),
        (false, "/api/vereinfachen") => simplify(rq, &q),
        (false, "/api/steplesen") => step_read(rq, &q),
        (false, "/api/boolesch") => boolean(rq, &q),
        _ if get && path.starts_with("/api/auftrag/") => job_status(rq, st, &path["/api/auftrag/".len()..]),
        _ if get && path.starts_with("/api/vorschau/") => {
            let id = &path["/api/vorschau/".len()..];
            match find_job(st, id) {
                Some(j) => {
                    let p = j.lock().unwrap().preview.clone();
                    match p {
                        Some(p) => send_bytes(rq, 200, "application/octet-stream", p, &[]),
                        None => send_err(rq, 404, "Noch keine Vorschau"),
                    }
                }
                None => send_err(rq, 404, "Auftrag nicht gefunden"),
            }
        }
        _ if get && path.starts_with("/api/step/") => {
            let id = &path["/api/step/".len()..];
            match find_job(st, id) {
                Some(j) => {
                    let (t, n) = {
                        let j = j.lock().unwrap();
                        (j.step_text.clone(), j.name.clone())
                    };
                    match t {
                        Some(t) => {
                            let a = attach(&format!("{n}.step"));
                            send_bytes(rq, 200, "application/step", t.into_bytes(), &[a]);
                        }
                        None => send_err(rq, 404, "Noch keine STEP-Datei"),
                    }
                }
                None => send_err(rq, 404, "Auftrag nicht gefunden – bitte neu umwandeln"),
            }
        }
        _ if !get && path.starts_with("/api/abbrechen/") => {
            if let Some(j) = find_job(st, &path["/api/abbrechen/".len()..]) {
                j.lock().unwrap().cancel.store(true, Ordering::Relaxed);
            }
            send_json(rq, 200, json!({ "ok": true }));
        }
        _ if get && path.starts_with("/api/schnitte/") => {
            let id = path["/api/schnitte/".len()..].trim_end_matches(".zip").to_string();
            let hit = st.sections.lock().unwrap().get(&id).map(|s| (s.1.clone(), s.2.clone()));
            match hit {
                Some((n, z)) => {
                    let a = attach(&format!("{n}_Schnitte.zip"));
                    send_bytes(rq, 200, "application/zip", z, &[a]);
                }
                None => send_err(rq, 404, "Schnitte nicht mehr vorhanden – bitte neu erzeugen"),
            }
        }
        _ => send_err(rq, 404, "Nicht gefunden"),
    }
}

fn find_job(st: &State, id: &str) -> Option<Arc<Mutex<Job>>> {
    st.jobs.lock().unwrap().get(id).cloned()
}

fn clean_name(q: &HashMap<String, String>) -> String {
    let n = q.get("name").cloned().unwrap_or_default();
    let n = n.rsplit_once('.').map(|(a, _)| a.to_string()).unwrap_or(n);
    let n: String = n.chars().filter(|c| !"/\\:*?\"<>|".contains(*c)).collect();
    if n.trim().is_empty() {
        "Teil".into()
    } else {
        n.trim().to_string()
    }
}

// ---------------------------------------------------------------- Umwandeln

fn start_convert(mut rq: Request, st: &State, q: &HashMap<String, String>) {
    let data = match body(&mut rq) {
        Ok(d) => d,
        Err(e) => return send_err(rq, 400, &e),
    };
    let name = clean_name(q);
    let raws = match load(&data, &name) {
        Ok(r) => r,
        Err(e) => return send_err(rq, 400, &e),
    };
    let mode = match q.get("modus").map(|s| s.as_str()) {
        Some("ebenen") => m2s::Mode::Planes,
        Some("facetten") => m2s::Mode::Facets,
        _ => m2s::Mode::Full,
    };
    // Toleranz: 0 = automatisch aus der Bauteilgröße (folgt der Modellgröße)
    let tol = num(q, "tol", 0.0);
    let tol = if tol > 0.0 { Some(tol.clamp(0.001, 5.0)) } else { None };
    let id = new_id();
    let job = Arc::new(Mutex::new(Job { name: name.clone(), step: "Wartet".into(), created: Some(Instant::now()), ..Default::default() }));
    st.jobs.lock().unwrap().insert(id.clone(), job.clone());
    let cancel = job.lock().unwrap().cancel.clone();
    std::thread::spawn(move || {
        let j2 = job.clone();
        let prm = m2s::Params {
            mode,
            tol,
            smooth_angle_deg: 40.0,
            progress: Some(Arc::new(move |p: f32, s: &str| {
                let mut j = j2.lock().unwrap();
                j.progress = p;
                j.step = s.to_string();
            })),
            cancel: Some(cancel),
        };
        let res = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| m2s::convert_meshes(&raws, &name, &format!("{name}.step"), &prm)));
        let mut j = job.lock().unwrap();
        j.done = true;
        match res {
            Ok(Ok((text, rep))) => {
                j.report = Some(report_json(&rep));
                j.preview = rep.preview.as_ref().map(|p| preview_bin(p));
                j.step_text = Some(text);
                j.progress = 1.0;
                j.step = "Fertig".into();
            }
            Ok(Err(e)) => j.error = Some(e),
            Err(p) if p.is::<m2s::Cancelled>() => j.error = Some("Abgebrochen".into()),
            Err(_) => j.error = Some("Die Umwandlung ist abgestürzt. Netz vorher reparieren (Bearbeiten → Löcher schließen) und erneut versuchen.".into()),
        }
    });
    send_json(rq, 200, json!({ "id": id }));
}

fn job_status(rq: Request, st: &State, id: &str) {
    let Some(j) = find_job(st, id) else { return send_err(rq, 404, "Auftrag nicht gefunden") };
    let j = j.lock().unwrap();
    let v = json!({
        "fertig": j.done,
        "fortschritt": j.progress,
        "schritt": j.step,
        "fehler": j.error,
        "bericht": j.report,
    });
    drop(j);
    send_json(rq, 200, v);
}

fn report_json(r: &m2s::Report) -> Value {
    json!({
        "dreiecke": r.triangles,
        "koerper": r.bodies,
        "flaechen": r.faces,
        "arten": r.faces_by_kind,
        "kanten": r.edges,
        "toleranz": r.tolerance,
        "abweichung": r.max_deviation,
        "warnungen": r.warnings,
        "hinweise": r.notes,
        "pruefung": r.check_errors,
        "sekunden": r.seconds,
        "engine": r.engine,
        "volumen_delta": r.volume_delta_pct,
        "bohrungen": r.holes.iter().map(|h| json!({
            "d": h.diameter, "anzahl": h.count, "tiefe": h.depth, "durch": h.through, "hinweis": h.hint, "dreiecke": h.tris,
        })).collect::<Vec<_>>(),
    })
}

/// Vorschau binär: u32 Dreiecke, u32 Kanten, f32 Ecken (9 je Dreieck), u8 Art (auf 4 aufgefüllt),
/// u32 Fläche je Dreieck, f32 Kanten (6 je Kante).
fn preview_bin(p: &m2s::Preview) -> Vec<u8> {
    let n = p.tris.len();
    let region = regions(p);
    let mut out = Vec::with_capacity(8 + n * 41 + p.edges.len() * 24);
    out.extend((n as u32).to_le_bytes());
    out.extend((p.edges.len() as u32).to_le_bytes());
    for t in &p.tris {
        for v in t {
            for c in v {
                out.extend(c.to_le_bytes());
            }
        }
    }
    out.extend(&p.kind);
    while out.len() % 4 != 0 {
        out.push(0);
    }
    for r in &region {
        out.extend(r.to_le_bytes());
    }
    for (e, _, _) in &p.edges {
        for v in e {
            for c in v {
                out.extend(c.to_le_bytes());
            }
        }
    }
    out
}

/// Erkannte Fläche je Dreieck: Nachbarn verbinden, außer über eine Flächengrenze.
fn regions(p: &m2s::Preview) -> Vec<u32> {
    let n = p.tris.len();
    let mut parent: Vec<u32> = (0..n as u32).collect();
    fn find(p: &mut [u32], mut x: u32) -> u32 {
        while p[x as usize] != x {
            p[x as usize] = p[p[x as usize] as usize];
            x = p[x as usize];
        }
        x
    }
    let key = |v: &[f32; 3]| ((v[0] * 1e4).round() as i64, (v[1] * 1e4).round() as i64, (v[2] * 1e4).round() as i64);
    let mut vid: HashMap<(i64, i64, i64), u32> = HashMap::new();
    let mut ids = Vec::with_capacity(n);
    for t in &p.tris {
        let mut a = [0u32; 3];
        for k in 0..3 {
            let l = vid.len() as u32;
            a[k] = *vid.entry(key(&t[k])).or_insert(l);
        }
        ids.push(a);
    }
    let mut border: std::collections::HashSet<(u32, u32)> = std::collections::HashSet::new();
    for (_, a, b) in &p.edges {
        border.insert(((*a).min(*b), (*a).max(*b)));
    }
    // Ohne erkannte Flächen (Eingabe): Nachbarn mit ähnlicher Normale (< 20°) zusammenfassen
    let raw = p.edges.is_empty();
    let nrm: Vec<[f32; 3]> = if raw {
        p.tris
            .iter()
            .map(|t| {
                let a = [t[1][0] - t[0][0], t[1][1] - t[0][1], t[1][2] - t[0][2]];
                let b = [t[2][0] - t[0][0], t[2][1] - t[0][1], t[2][2] - t[0][2]];
                let n = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
                let l = (n[0] * n[0] + n[1] * n[1] + n[2] * n[2]).sqrt().max(1e-20);
                [n[0] / l, n[1] / l, n[2] / l]
            })
            .collect()
    } else {
        Vec::new()
    };
    let cos_lim = 20f32.to_radians().cos();
    let mut edge: HashMap<(u32, u32), u32> = HashMap::new();
    for (t, a) in ids.iter().enumerate() {
        for k in 0..3 {
            let (x, y) = (a[k], a[(k + 1) % 3]);
            let e = (x.min(y), x.max(y));
            if let Some(&o) = edge.get(&e) {
                let pair = (o.min(t as u32), o.max(t as u32));
                let join = if raw {
                    let (x, y) = (nrm[o as usize], nrm[t]);
                    x[0] * y[0] + x[1] * y[1] + x[2] * y[2] > cos_lim
                } else {
                    !border.contains(&pair) && p.kind[o as usize] == p.kind[t]
                };
                if join {
                    let (ra, rb) = (find(&mut parent, o), find(&mut parent, t as u32));
                    if ra != rb {
                        parent[ra as usize] = rb;
                    }
                }
            } else {
                edge.insert(e, t as u32);
            }
        }
    }
    let mut map: HashMap<u32, u32> = HashMap::new();
    (0..n as u32)
        .map(|t| {
            let r = find(&mut parent, t);
            let l = map.len() as u32;
            *map.entry(r).or_insert(l)
        })
        .collect()
}

/// Eingabe für die Ansicht: Netz wie bei der Umwandlung aufbereitet (alle Dreiecke nach außen).
fn input_mesh(mut rq: Request, q: &HashMap<String, String>) {
    let data = match body(&mut rq) {
        Ok(d) => d,
        Err(e) => return send_err(rq, 400, &e),
    };
    let name = clean_name(q);
    if let Err(e) = load_max(&data, &name, MAX_ANSICHT) {
        return send_err(rq, 400, &e);
    }
    let ext = if data.starts_with(b"PK") { "3mf" } else { "stl" };
    let tmp = std::env::temp_dir().join(format!("schnittwerk_{}.{ext}", new_id()));
    if let Err(e) = std::fs::write(&tmp, &data) {
        return send_err(rq, 500, &format!("Zwischenspeicher voll: {e}"));
    }
    let p = m2s::preview_input(&tmp);
    let _ = std::fs::remove_file(&tmp);
    match p {
        Ok(p) => send_bytes(rq, 200, "application/octet-stream", preview_bin(&p), &[]),
        Err(e) => send_err(rq, 400, &e),
    }
}

// ---------------------------------------------------------------- STEP lesen

/// STEP-Datei mit dem eigenen Mesh2STEP-Leser in ein Dreiecksnetz (binäre STL) umwandeln.
/// `?defl=` Sehnenfehler in mm (Standard 0,01). Kopfzeilen: X-Flaechen, X-Einheit, X-Warnungen.
fn step_read(mut rq: Request, q: &HashMap<String, String>) {
    let data = match body(&mut rq) {
        Ok(d) => d,
        Err(e) => return send_err(rq, 400, &e),
    };
    let defl = q.get("defl").and_then(|v| v.parse::<f64>().ok()).unwrap_or(0.01).clamp(0.001, 1.0);
    let res = std::panic::catch_unwind(|| m2s::stepread::read_bytes(&data, defl));
    match res {
        Ok(Ok(m)) => {
            if m.tris.is_empty() {
                return send_err(rq, 400, "In der STEP-Datei wurden keine Flächen gefunden");
            }
            let warn: Vec<String> = m.warnings.iter().take(20).map(|w| w.replace(['\n', '\r'], " ")).collect();
            let name = if m.name.is_empty() { "STEP".to_string() } else { m.name.clone() };
            let stl = stl_bytes(&m.verts, &m.tris, &name);
            let w = serde_json::to_string(&warn).unwrap_or_default();
            let w: String = w.chars().map(|c| if c.is_ascii() { c.to_string() } else { format!("\\u{:04x}", c as u32) }).collect();
            send_bytes(rq, 200, "application/octet-stream", stl, &[
                ("X-Flaechen", m.faces.len().to_string()),
                ("X-Einheit", m.unit.chars().filter(|c| c.is_ascii_alphanumeric()).collect()),
                ("X-Warnungen", w),
                ("Access-Control-Expose-Headers", "X-Flaechen, X-Einheit, X-Warnungen".into()),
            ]);
        }
        Ok(Err(e)) => send_err(rq, 400, &e),
        Err(_) => send_err(rq, 500, "STEP-Leser ist abgestürzt"),
    }
}

// ---------------------------------------------------------------- Bearbeiten

fn stl_bytes(verts: &[V3], tris: &[[u32; 3]], name: &str) -> Vec<u8> {
    let mut out = vec![0u8; 80];
    let h = format!("Schnittwerk {name}");
    for (i, b) in h.bytes().take(80).enumerate() {
        out[i] = b;
    }
    out.extend((tris.len() as u32).to_le_bytes());
    for t in tris {
        let (a, b, c) = (verts[t[0] as usize], verts[t[1] as usize], verts[t[2] as usize]);
        let n = (b - a).cross(c - a);
        let n = if n.norm() > 0.0 { n.normalized() } else { n };
        for v in [n, a, b, c] {
            for x in [v.x, v.y, v.z] {
                out.extend((x as f32).to_le_bytes());
            }
        }
        out.extend([0u8, 0]);
    }
    out
}

fn merged(raws: &[m2s::io::RawMesh]) -> (Vec<V3>, Vec<[u32; 3]>) {
    let m = m2s::compare::TriMesh::from_raws(raws);
    (m.verts, m.tris)
}

fn send_stl(rq: Request, verts: &[V3], tris: &[[u32; 3]], name: &str, info: Value) {
    let a = attach(&format!("{name}.stl"));
    let i = ("X-Schnittwerk", info.to_string().chars().filter(|c| c.is_ascii()).collect::<String>());
    send_bytes(rq, 200, "model/stl", stl_bytes(verts, tris, name), &[a, i]);
}

/// Mit einer Ebene schneiden und eine Seite behalten (Schnittfläche wird geschlossen).
fn cut(mut rq: Request, q: &HashMap<String, String>) {
    let data = match body(&mut rq) {
        Ok(d) => d,
        Err(e) => return send_err(rq, 400, &e),
    };
    let name = clean_name(q);
    let raws = match load(&data, &name) {
        Ok(r) => r,
        Err(e) => return send_err(rq, 400, &e),
    };
    let (verts, tris) = merged(&raws);
    let cm = m2s::paint::ColoredMesh { name: name.clone(), verts, col: vec![1; tris.len()], tris };
    let o = m2s::split::CutOpts {
        origin: v3(num(q, "ox", 0.0), num(q, "oy", 0.0), num(q, "oz", 0.0)),
        normal: v3(num(q, "nx", 0.0), num(q, "ny", 0.0), num(q, "nz", 1.0)),
        ..Default::default()
    };
    let n = o.normal.normalized();
    let (parts, warn) = m2s::split::cut(&cm, &o, 0);
    let oben = q.get("seite").map(|s| s != "unten").unwrap_or(true);
    // Teile der gewünschten Seite (Schwerpunkt vor bzw. hinter der Ebene) zusammenfassen
    let (mut v, mut t) = (Vec::new(), Vec::new());
    for p in &parts {
        if p.verts.is_empty() {
            continue;
        }
        let c = p.verts.iter().fold(V3::ZERO, |s, x| s + *x) * (1.0 / p.verts.len() as f64);
        if ((c - o.origin).dot(n) > 0.0) == oben {
            let base = v.len() as u32;
            v.extend_from_slice(&p.verts);
            t.extend(p.tris.iter().map(|x| [x[0] + base, x[1] + base, x[2] + base]));
        }
    }
    if t.is_empty() {
        return send_err(rq, 400, "Auf dieser Seite der Schnittebene bleibt nichts übrig");
    }
    send_stl(rq, &v, &t, &name, json!({ "hinweise": warn, "dreiecke": t.len() }));
}

/// Netz reparieren: Löcher schließen (z. B. nach dem Löschen von Flächen), Kleinteile entfernen.
fn repair(mut rq: Request, q: &HashMap<String, String>) {
    let data = match body(&mut rq) {
        Ok(d) => d,
        Err(e) => return send_err(rq, 400, &e),
    };
    let name = clean_name(q);
    let raws = match load(&data, &name) {
        Ok(r) => r,
        Err(e) => return send_err(rq, 400, &e),
    };
    let (verts, tris) = merged(&raws);
    let raw = m2s::io::RawMesh { name: name.clone(), verts, tris, ..Default::default() };
    let r = m2s::repair::repair(&raw, &m2s::repair::RepairOpts::default());
    send_stl(rq, &r.verts, &r.tris, &name, json!({ "protokoll": r.log, "dicht": r.after.issues.watertight(), "dreiecke": r.tris.len() }));
}

/// Großes Netz auf eine Ziel-Dreieckszahl verkleinern (Toleranz wird schrittweise erhöht).
fn simplify(mut rq: Request, q: &HashMap<String, String>) {
    let data = match body(&mut rq) {
        Ok(d) => d,
        Err(e) => return send_err(rq, 400, &e),
    };
    let name = clean_name(q);
    let raws = match load_max(&data, &name, MAX_ANSICHT) {
        Ok(r) => r,
        Err(e) => return send_err(rq, 400, &e),
    };
    let (verts, tris) = merged(&raws);
    let ziel = (num(q, "ziel", (max_tris() as f64) * 0.9) as usize).max(1000);
    if tris.len() <= ziel {
        return send_stl(rq, &verts, &tris, &name, json!({ "dreiecke": tris.len() }));
    }
    let mut cur = (verts, tris);
    let mut tol = 0.02;
    for _ in 0..12 {
        let ratio = (ziel as f64 / cur.1.len() as f64).clamp(0.01, 1.0);
        cur = m2s::simplify::simplify(&cur.0, &cur.1, &m2s::simplify::SimplifyOpts { ratio, tol });
        if cur.1.len() <= ziel {
            break;
        }
        tol *= 2.0;
    }
    send_stl(rq, &cur.0, &cur.1, &name, json!({ "dreiecke": cur.1.len(), "toleranz": tol }));
}

/// Körper hinzufügen oder abziehen. Rumpf: u32 Länge A, STL A, STL B (Werkzeugkörper).
fn boolean(mut rq: Request, q: &HashMap<String, String>) {
    let data = match body(&mut rq) {
        Ok(d) => d,
        Err(e) => return send_err(rq, 400, &e),
    };
    if data.len() < 8 {
        return send_err(rq, 400, "Unvollständige Daten");
    }
    let la = u32::from_le_bytes([data[0], data[1], data[2], data[3]]) as usize;
    if 4 + la > data.len() {
        return send_err(rq, 400, "Unvollständige Daten");
    }
    let name = clean_name(q);
    let a = match load(&data[4..4 + la], &name) {
        Ok(r) => merged(&r),
        Err(e) => return send_err(rq, 400, &e),
    };
    let b = match m2s::io::load_stl(&data[4 + la..], "werkzeug") {
        Ok(r) => merged(&[r]),
        Err(e) => return send_err(rq, 400, &e),
    };
    let minus = q.get("art").map(|s| s == "minus").unwrap_or(false);
    let res = std::panic::catch_unwind(|| {
        if minus {
            m2s::union::subtract(&a.0, &a.1, &b.0, &b.1)
        } else {
            let mut v = a.0.clone();
            let mut t = a.1.clone();
            let base = v.len() as u32;
            v.extend_from_slice(&b.0);
            t.extend(b.1.iter().map(|x| [x[0] + base, x[1] + base, x[2] + base]));
            m2s::union::union(&v, &t)
        }
    });
    let Ok(r) = res else { return send_err(rq, 500, "Die Verknüpfung ist fehlgeschlagen – Netz vorher reparieren") };
    let raw = m2s::io::RawMesh { name: name.clone(), verts: r.verts, tris: r.tris, ..Default::default() };
    let rp = m2s::repair::repair(&raw, &m2s::repair::RepairOpts { remove_small: false, ..Default::default() });
    send_stl(rq, &rp.verts, &rp.tris, &name, json!({ "dreiecke": rp.tris.len(), "dicht": rp.after.issues.watertight() }));
}

// ---------------------------------------------------------------- Schnitt-Generator

fn sections(mut rq: Request, st: &State, q: &HashMap<String, String>) {
    use m2s::slice;
    let data = match body(&mut rq) {
        Ok(d) => d,
        Err(e) => return send_err(rq, 400, &e),
    };
    let name = clean_name(q);
    let raws = match load_max(&data, &name, MAX_ANSICHT) {
        Ok(r) => r,
        Err(e) => return send_err(rq, 400, &e),
    };
    let unit = match q.get("einheit").map(|s| s.as_str()) {
        Some("cm") => slice::Unit::Cm,
        Some("m") => slice::Unit::M,
        Some("in") => slice::Unit::In,
        _ => slice::Unit::Mm,
    };
    let mut m = m2s::compare::TriMesh::from_raws(&raws);
    let k = unit.to_mm();
    for v in m.verts.iter_mut() {
        *v = *v * k;
    }
    let axis = match q.get("achse").map(|s| s.as_str()) {
        Some("XZ") => slice::Axis::XZ,
        Some("YZ") => slice::Axis::YZ,
        _ => slice::Axis::XY,
    };
    let (mut lo, mut hi) = (v3(f64::MAX, f64::MAX, f64::MAX), v3(f64::MIN, f64::MIN, f64::MIN));
    for v in &m.verts {
        lo = lo.min(*v);
        hi = hi.max(*v);
    }
    let c = axis.coord();
    let get = |p: V3| [p.x, p.y, p.z][c];
    let center = (lo + hi) * 0.5;
    let tx = num(q, "neig_x", 0.0);
    let ty = num(q, "neig_y", 0.0);
    // Lagen: einzelne Positionen („lagen=1,5;7“) oder Serie von–bis mit Anzahl
    let mut planes: Vec<(f64, m2s::trace::Plane)> = Vec::new();
    if let Some(l) = q.get("lagen").filter(|s| !s.trim().is_empty()) {
        for s in l.split(|c| c == ';' || c == ' ') {
            if let Ok(p) = s.trim().replace(',', ".").parse::<f64>() {
                planes.push((p, slice::planar(axis, p, tx, ty, center)));
            }
        }
    } else {
        let from = num(q, "von", get(lo));
        let to = num(q, "bis", get(hi));
        let count = (num(q, "anzahl", 5.0) as usize).clamp(1, 200);
        let len = to - from;
        for i in 0..count {
            let p = from + len * (i as f64 + 0.5) / count as f64;
            planes.push((p, slice::planar(axis, p, tx, ty, center)));
        }
    }
    if planes.is_empty() {
        return send_err(rq, 400, "Keine Schnittlage angegeben");
    }
    let tol = slice::auto_tol(&m);
    let secs: Vec<slice::Section> = planes.iter().map(|(p, pl)| slice::cut(&m, pl, &slice::planar_name(axis, *p, tx, ty), tol)).collect();
    // ZIP: DXF je Schnitt, 3D-DXF, Fusion-Skript, Beschreibung für das Add-in
    let mut z = m2s::zip::ZipWriter::default();
    let mut list = Vec::new();
    for (i, s) in secs.iter().enumerate() {
        let file = format!("{name}_{:02}.dxf", i + 1);
        z.add(&file, slice::to_dxf(s).as_bytes());
        let p = &s.plane;
        list.push(json!({
            "name": s.name, "datei": file, "lage": planes[i].0,
            "o": [p.o.x, p.o.y, p.o.z], "u": [p.u.x, p.u.y, p.u.z], "v": [p.v.x, p.v.y, p.v.z],
            "konturen": s.loops.len(), "segmente": s.segments(),
        }));
    }
    z.add(&format!("{name}_alle_Schnitte_3D.dxf"), slice::to_dxf_3d(&secs).as_bytes());
    let items: Vec<(String, m2s::trace::Plane, Vec<m2s::trace::Loop>)> = secs.iter().map(|s| (format!("Schnitt – {}", s.name), s.plane.clone(), s.loops.clone())).collect();
    z.add("schnitte_fusion.py", m2s::trace_export::sections_to_fusion(&items, &format!("{name} – Schnitte")).as_bytes());
    let manifest = json!({ "teil": name, "einheit": "mm", "achse": axis.name(), "schnitte": list, "schnittwerk": VERSION });
    z.add("schnitte.json", serde_json::to_string_pretty(&manifest).unwrap_or_default().as_bytes());
    let id = new_id();
    st.sections.lock().unwrap().insert(id.clone(), (Instant::now(), name.clone(), z.finish()));
    // Vorschau: Konturen im Raum (Modellkoordinaten in der Einheit des Netzes)
    let vor: Vec<Value> = secs
        .iter()
        .enumerate()
        .map(|(i, s)| {
            json!({
                "name": s.name, "lage": planes[i].0, "segmente": s.segments(),
                "linien": s.world.iter().map(|l| l.iter().map(|p| [p.x / k, p.y / k, p.z / k]).collect::<Vec<_>>()).collect::<Vec<_>>(),
            })
        })
        .collect();
    send_json(rq, 200, json!({
        "id": id, "schnitte": vor, "achse": axis.name(),
        "bereich": [get(lo) / k, get(hi) / k],
        "leer": secs.iter().filter(|s| s.loops.is_empty()).count(),
    }));
}

