// Gemeinsame Bedienung der Generatoren: Gruppen auf- und zuklappen, Zahlen eintippen, Werke wechseln.
// Zahlen: das ursprüngliche Feld (Regler oder Zahl) bleibt versteckt und hält Wert und Grenzen, davor steht das Feld mit Minus und Plus.
window.Bedienung = (() => {
  const zeichen = (d, g) => `<svg class="i" width="${g}" height="${g}" viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
  const PFEIL = 'm6 9 6 6 6-6';
  let felder = [], nr = 0, offen = null;
  const stellen = (s) => (String(s).split('.')[1] || '').length;
  const rund = (x) => Math.round(x * 100) / 100;
  const grenzen = (f) => { const lo = parseFloat(f.regler.min), hi = parseFloat(f.regler.max); return [Number.isNaN(lo) ? -Infinity : lo, Number.isNaN(hi) ? Infinity : hi]; };
  const komma = (x) => String(x).replace('.', ',').replace('-', '−');

  const plus = (f) => +f.regler.dataset.plus || 0;
  function text(f) {
    const v = parseFloat(f.regler.value);
    if (Number.isNaN(v)) return '';
    if (f.null && v === 0) return f.null;
    const w = v * f.mal + plus(f);
    return w.toFixed(Math.max(f.min, stellen(rund(w)))).replace('.', ',');
  }
  function zeige() {
    felder = felder.filter((f) => f.feld.isConnected);
    felder.forEach((f) => {
      if (document.activeElement !== f.feld || !f.tippt) f.feld.value = text(f);
      const v = parseFloat(f.regler.value), [lo, hi] = grenzen(f);
      const zu = f.regler.disabled;
      f.feld.disabled = zu; f.weg.disabled = zu || v <= lo; f.dazu.disabled = zu || v >= hi;
      if (f.einheit) f.einheit.hidden = !!(f.null && v === 0) || Number.isNaN(v);
    });
  }
  function setze(f, v) {
    f.regler.value = v === '' ? '' : rund(v);
    f.regler.dispatchEvent(new Event('input', { bubbles: true }));
    f.regler.dispatchEvent(new Event('change', { bubbles: true }));
    zeige();
  }
  function schritt(f, richtung) {
    f.grenze.hidden = true; f.tippt = false;
    const s = f.schritt, alt = parseFloat(f.regler.value), [lo, hi] = grenzen(f);
    if (Number.isNaN(alt)) { setze(f, f.start); return; }
    // auf den nächsten vollen Schritt, damit aus 52,3 mit Plus 52,5 wird
    const v = alt / s, neu = (richtung > 0 ? Math.floor(v + 1e-6) + 1 : Math.ceil(v - 1e-6) - 1) * s;
    setze(f, Math.min(hi, Math.max(lo, neu)));
  }
  function uebernehmen(f) {
    if (!f.tippt) return;
    f.tippt = false;
    const roh = f.feld.value.trim().replace(/\s|mm|%|°/g, '').replace(',', '.').replace('−', '-');
    if (roh === '' && f.leer) { f.grenze.hidden = true; setze(f, ''); return; }
    const v = f.null && /^(auto|ohne)/i.test(roh) ? 0 : (Number(roh) - plus(f)) / f.mal;
    const [lo, hi] = grenzen(f), falsch = roh === '' || !Number.isFinite(v);
    f.grenze.hidden = !(falsch || v < lo - 1e-9 || v > hi + 1e-9);
    if (!f.grenze.hidden) {
      const e = f.einheit ? ' ' + f.einheit.textContent : '';
      f.grenze.textContent = lo > -Infinity && hi < Infinity ? 'Möglich sind ' + komma(rund(lo * f.mal + plus(f))) + ' bis ' + komma(rund(hi * f.mal + plus(f))) + e + '.' : lo > -Infinity ? 'Möglich ist ab ' + komma(lo) + e + '.' : 'Bitte eine Zahl eintippen.';
    }
    if (falsch) { zeige(); return; }
    const merken = f.grenze.hidden ? '' : f.grenze.textContent;
    setze(f, Math.min(hi, Math.max(lo, v)));
    // Baut die Seite das Formular dabei neu auf, gehört der Hinweis ins neue Feld
    if (merken && !f.feld.isConnected) { const n = felder.find((x) => x.name === f.name); if (n) { n.grenze.textContent = merken; n.grenze.hidden = false; } }
  }
  // Knopf gedrückt halten zählt weiter
  let lauf = 0;
  const aus = () => { clearTimeout(lauf); lauf = 0; };
  ['pointerup', 'pointercancel', 'blur'].forEach((n) => window.addEventListener(n, aus, true));
  function halten(f, knopf, richtung) {
    let lief = false;
    knopf.addEventListener('pointerdown', (e) => {
      if (e.button) return;
      lief = false; let pause = 130;
      const tick = () => { const [lo, hi] = grenzen(f), v = parseFloat(f.regler.value); if (richtung > 0 ? v >= hi : v <= lo) return aus(); lief = true; pause = Math.max(45, pause * 0.94); schritt(f, richtung); lauf = setTimeout(tick, pause); };
      aus(); lauf = setTimeout(tick, 420);
    });
    knopf.addEventListener('pointerleave', () => { if (knopf.isConnected) aus(); });
    knopf.addEventListener('contextmenu', (e) => e.preventDefault());
    knopf.addEventListener('click', () => { if (lief) { lief = false; return; } schritt(f, richtung); });
  }
  // Zeile mit Zahl: o = { name, einheit, null, leer, start, mal }
  function zahl(z, regler, label, o) {
    const s = parseFloat(regler.step) || 1, id = 'w_' + (regler.id || 'z' + (++nr)), mal = o.mal || 1;
    const f = { regler, name: o.name, schritt: s, mal, min: Math.min(2, stellen(rund(s * mal))) || (o.einheit === 'mm' && s % 1 ? 1 : 0), null: o.null || '', leer: !!o.leer, start: o.start || 0, tippt: false };
    if (o.einheit === 'mm') regler.step = '0.01'; else if (regler.type === 'number') regler.step = 'any';
    regler.hidden = true;
    const k = document.createElement('div');
    k.className = 'zahl' + (o.einheit ? '' : ' ohne');
    k.innerHTML = `<button type="button">${zeichen('M5 12h14', 20)}</button><input type="text" id="${id}" inputmode="decimal" enterkeyhint="done" autocomplete="off">${o.einheit ? `<i>${o.einheit}</i>` : ''}<button type="button">${zeichen('M5 12h14M12 5v14', 20)}</button>`;
    z.append(k); label.htmlFor = id;
    [f.weg, f.dazu] = k.querySelectorAll('button'); f.feld = k.querySelector('input'); f.einheit = k.querySelector('i');
    f.weg.setAttribute('aria-label', o.name + ': weniger'); f.dazu.setAttribute('aria-label', o.name + ': mehr');
    if (o.leer) f.feld.placeholder = o.leer;
    f.grenze = document.createElement('p'); f.grenze.className = 'grenze'; f.grenze.hidden = true; f.grenze.setAttribute('role', 'alert'); z.after(f.grenze);
    halten(f, f.weg, -1); halten(f, f.dazu, 1);
    f.feld.addEventListener('focus', () => f.feld.select());
    f.feld.addEventListener('input', () => { f.tippt = true; });
    f.feld.addEventListener('blur', () => uebernehmen(f));
    f.feld.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); uebernehmen(f); f.feld.blur(); }
      if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); uebernehmen(f); schritt(f, e.key === 'ArrowUp' ? 1 : -1); }
    });
    felder.push(f);
  }
  function zahlenfelder() {
    document.querySelectorAll('.zeile').forEach((z) => {
      const regler = z.querySelector('input[type=range],input[type=number]'), label = z.querySelector('label');
      if (!regler) return;
      zahl(z, regler, label, { name: label.firstChild.textContent.trim(), leer: regler.placeholder, einheit: z.dataset.einheit === undefined ? 'mm' : z.dataset.einheit, null: z.dataset.null, mal: +z.dataset.mal || 1 });
    });
  }

  // ---------- Formulare, die das Werk selbst aufbaut (Gridwerk, Lichtwerk, Backwerk) ----------
  // Überschriften (h3) werden zu Gruppen, Beschriftungen mit Feld zu Zeilen. data-kurz am h3 ist der Kurzwert rechts.
  function beschriften(label, roh) {
    let name = roh.trim(), klein = '', einheit = '';
    const e = name.match(/\s*(?:\((mm|%|°)\)|\s(mm|%|°))$/);
    if (e) { einheit = e[1] || e[2]; name = name.slice(0, e.index).trim(); }
    const k = name.match(/^(.*?)\s*\((.+)\)$/);
    if (k) { name = k[1]; klein = k[2]; }
    const t = document.createElement('span'); t.className = 'name'; t.textContent = name;
    if (klein) { const s = document.createElement('small'); s.textContent = klein; t.append(s); }
    return { t, name, einheit };
  }
  function feld(label) {
    const ein = label.querySelector('input,select,textarea');
    if (!ein || label.classList.contains('fertig')) { label.classList.add('stapel'); return; }
    label.classList.add('fertig');
    if (ein.type === 'checkbox') { label.classList.add('zeile', 'schalter'); const t = beschriften(label, label.textContent).t; label.replaceChildren(t, ein); return; }
    const b = beschriften(label, [...label.childNodes].filter((n) => n !== ein).map((n) => n.textContent).join(''));
    if (ein.type === 'number' || ein.type === 'range') {
      const z = document.createElement('div'); z.className = 'zeile';
      const l = document.createElement('label'); l.append(b.t);
      label.replaceWith(z); z.append(l, ein);
      zahl(z, ein, l, { name: b.name, einheit: ein.dataset.einheit === undefined ? b.einheit : ein.dataset.einheit, null: ein.dataset.null, leer: ein.placeholder, start: +ein.dataset.start || 0, mal: +ein.dataset.mal || 1 });
    } else {
      label.classList.add(ein.type === 'color' || ein.tagName === 'SELECT' ? 'zeile' : 'textfeld');
      label.replaceChildren(b.t, ein);
    }
  }
  function gruppeBauen(titel, kurz, warn) {
    const g = document.createElement('div'), an = titel === offen, id = 'd' + (++nr);
    g.className = 'gruppe';
    g.innerHTML = `<h2><button type="button" class="zu" aria-expanded="${an}" aria-controls="${id}"><span></span><em></em>${zeichen(PFEIL, 19)}</button></h2><div class="innen" id="${id}"></div>`;
    const b = g.querySelector('.zu'); b.dataset.gruppe = titel; b.children[0].textContent = titel; b.children[1].textContent = kurz || ''; b.children[1].classList.toggle('warn', !!warn);
    const i = g.lastChild; i.hidden = !an;
    return [g, i];
  }
  function aufruesten(kasten) {
    const kinder = [...kasten.children];
    if (!kinder.length || kinder[0].classList.contains('gruppe')) return;
    const raus = []; let innen = null;
    kinder.forEach((k) => {
      if (k.tagName === 'H3' || !innen) {
        const h3 = k.tagName === 'H3', [g, i] = gruppeBauen(h3 ? k.firstChild.textContent : kasten.dataset.titel || 'Einstellungen', h3 ? k.dataset.kurz : kasten.dataset.kurz, h3 && k.dataset.warn);
        raus.push(g); innen = i;
        if (h3) { [...k.children].forEach((c) => { c.classList.add('klein'); i.append(c); }); return; }
      }
      innen.append(k);
    });
    kasten.replaceChildren(...raus);
    kasten.querySelectorAll('label').forEach(feld);
    zeige();
  }

  // Erst den gedrückten Knopf zeigen, dann rechnen: nachMalen startet die Arbeit nach dem nächsten Bild, erledigen holt sie sofort nach
  let arbeit = null;
  function erledigen() { const f = arbeit; arbeit = null; if (f) f(); }
  function nachMalen(f) {
    arbeit = f;
    const los = () => { if (arbeit === f) erledigen(); };
    requestAnimationFrame(() => setTimeout(los, 0)); setTimeout(los, 250);
  }

  let neuZeichnen = null;
  function klappen(b) {
    const auf = b.getAttribute('aria-expanded') !== 'true', titel = b.dataset.gruppe || b.getAttribute('aria-controls'), oben = b.getBoundingClientRect().top;
    offen = auf ? titel : null;
    if (neuZeichnen) neuZeichnen();
    let ziel = null;
    document.querySelectorAll('.zu').forEach((x) => {
      const an = (x.dataset.gruppe || x.getAttribute('aria-controls')) === offen;
      x.setAttribute('aria-expanded', String(an)); document.getElementById(x.getAttribute('aria-controls')).hidden = !an;
      if ((x.dataset.gruppe || x.getAttribute('aria-controls')) === titel) ziel = x;
    });
    if (!ziel) return;
    if (auf) ziel.closest('.gruppe').scrollIntoView({ block: 'nearest' });
    if (!ziel.contains(document.activeElement)) ziel.focus({ preventScroll: true });
  }
  document.addEventListener('click', (e) => { const b = e.target.closest && e.target.closest('.zu'); if (b) klappen(b); });

  // Kamera beim Ändern der Bühne mitziehen: Modell bleibt ganz im Bild, die Drehung bleibt
  function mitziehen(kamera, ziel, aspekt) {
    const v = kamera.fov * Math.PI / 180, eng = (a) => Math.sin(Math.min(v, 2 * Math.atan(Math.tan(v / 2) * a)) / 2);
    kamera.position.sub(ziel).multiplyScalar(eng(kamera.aspect) / eng(aspekt)).add(ziel);
    kamera.aspect = aspekt; kamera.updateProjectionMatrix();
  }

  // Andere Werke: Auswahl am Namen. Auf der Werke-Startseite wechselt sie den Reiter, sonst direkt die Seite.
  const WERKE = [['Gridwerk', 8099], ['Etikettwerk', 8096], ['Lichtwerk', 8100], ['Backwerk', 8106], ['Flechtwerk', 8142], ['Kistenwerk', 8143], ['Stapelwerk', 8147], ['Sternwerk', 8144], ['Schnitzwerk', 8145], ['Lithowerk', 8137], ['Konturwerk', 8089], ['Tracefinity', 8087]];
  function wechsler() {
    const h = document.querySelector('.kopf h1'), name = h.textContent.trim();
    if (window.claude) return;
    const wirt = 'http://' + location.hostname + ':', imRahmen = window.self !== window.top;
    const ziel = (w) => imRahmen ? wirt + '8090/#g=Generatorwerk&w=' + w[0] : wirt + w[1] + '/';
    h.innerHTML = `<button type="button" aria-expanded="false" aria-controls="werkeListe">${name}${zeichen(PFEIL, 20)}</button>`;
    const n = document.createElement('nav'); n.className = 'werke'; n.id = 'werkeListe'; n.hidden = true; n.setAttribute('aria-label', 'Andere Werke');
    n.innerHTML = WERKE.map((w) => `<a target="_top" href="${ziel(w)}"${w[0] === name ? ' aria-current="page"' : ''}>${w[0]}</a>`).join('') + `<a target="_top" href="${wirt}8090/#">Alle Werke</a>`;
    h.after(n);
    const b = h.firstChild, stelle = (an) => { n.hidden = !an; b.setAttribute('aria-expanded', String(an)); };
    b.addEventListener('click', (e) => { e.stopPropagation(); stelle(n.hidden); });
    n.addEventListener('click', () => stelle(false));
    document.addEventListener('pointerdown', (e) => { if (!n.contains(e.target) && !b.contains(e.target)) stelle(false); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !n.hidden) { stelle(false); b.focus(); } });
  }
  function auge() {
    const k = document.getElementById('augeKnopf'), app = document.querySelector('.app');
    if (k) k.addEventListener('click', () => { const an = app.classList.toggle('ansicht'); k.setAttribute('aria-pressed', String(an)); document.querySelector('.tafel').scrollTop = 0; });
  }
  // Rückgängig: Streifen über „Speichern“ nach Löschen oder Vorlage, verschwindet von selbst
  let streifen = null, streifenZeit = 0;
  function rueckWeg() { clearTimeout(streifenZeit); if (streifen) streifen.hidden = true; }
  function rueckgaengig(meldung, zurueck) {
    if (!streifen) {
      streifen = document.createElement('div'); streifen.className = 'rueck';
      streifen.innerHTML = '<span role="status"></span><button type="button">Rückgängig</button>';
      document.querySelector('.speichern').prepend(streifen);
    }
    clearTimeout(streifenZeit); streifen.hidden = false;
    streifen.firstChild.textContent = meldung;
    streifen.lastChild.onclick = () => { rueckWeg(); zurueck(); };
    streifenZeit = setTimeout(rueckWeg, 10000);
  }
  zahlenfelder(); wechsler(); auge();
  return {
    zeige, aufruesten, rueckgaengig, rueckWeg, mitziehen, nachMalen, erledigen,
    felder: (kasten) => { kasten.querySelectorAll('label').forEach(feld); zeige(); },
    beimKlappen: (f) => { neuZeichnen = f; },
    oeffne: (titel) => { offen = titel; },
    wert: (id, inhalt, warnung) => { const e = document.getElementById(id); e.textContent = inhalt; e.classList.toggle('warn', !!warnung); },
  };
})();
