// Gemeinsame Bedienung der Generatoren: Gruppen auf- und zuklappen, Zahlen eintippen, Werke wechseln.
// Jede .zeile enthält einen versteckten Regler (input type=range) mit Grenzen; davor kommt das Zahlenfeld mit Minus und Plus.
window.Bedienung = (() => {
  const zeichen = (d, g) => `<svg class="i" width="${g}" height="${g}" viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
  const felder = [];
  const stellen = (s) => (String(s).split('.')[1] || '').length;
  const rund = (x) => Math.round(x * 100) / 100;

  function text(f) {
    const v = parseFloat(f.regler.value);
    if (f.null && v === 0) return f.null;
    return v.toFixed(Math.max(f.min, stellen(rund(v)))).replace('.', ',');
  }
  function zeige() {
    felder.forEach((f) => {
      if (document.activeElement !== f.feld || !f.tippt) f.feld.value = text(f);
      const v = parseFloat(f.regler.value);
      f.weg.disabled = v <= parseFloat(f.regler.min); f.dazu.disabled = v >= parseFloat(f.regler.max);
      if (f.einheit) f.einheit.hidden = !!(f.null && v === 0);
    });
  }
  function setze(f, v) {
    f.regler.value = rund(v);
    f.regler.dispatchEvent(new Event('input', { bubbles: true }));
    zeige();
  }
  function schritt(f, richtung) {
    f.grenze.hidden = true; f.tippt = false;
    const s = f.schritt, v = parseFloat(f.regler.value) / s;
    // auf den nächsten vollen Schritt, damit aus 52,3 mit Plus 52,5 wird
    setze(f, (richtung > 0 ? Math.floor(v + 1e-6) + 1 : Math.ceil(v - 1e-6) - 1) * s);
  }
  function uebernehmen(f) {
    if (!f.tippt) return;
    f.tippt = false;
    const roh = f.feld.value.trim().replace(/\s|mm/g, '').replace(',', '.');
    const v = f.null && /^auto/i.test(roh) ? 0 : Number(roh);
    const lo = parseFloat(f.regler.min), hi = parseFloat(f.regler.max);
    const falsch = roh === '' || !Number.isFinite(v);
    f.grenze.hidden = !(falsch || v < lo || v > hi);
    if (!f.grenze.hidden) f.grenze.textContent = 'Möglich sind ' + String(lo).replace('.', ',') + ' bis ' + String(hi).replace('.', ',') + (f.einheit ? ' ' + f.einheit.textContent : '') + '.';
    if (falsch) { zeige(); return; }
    setze(f, Math.min(hi, Math.max(lo, v)));
  }
  // Knopf gedrückt halten zählt weiter
  function halten(knopf, tun) {
    let t = 0, lief = false;
    const aus = () => { clearTimeout(t); t = 0; };
    knopf.addEventListener('pointerdown', (e) => {
      if (e.button) return;
      lief = false; let pause = 130;
      const lauf = () => { if (knopf.disabled) return aus(); lief = true; tun(); pause = Math.max(45, pause * 0.94); t = setTimeout(lauf, pause); };
      t = setTimeout(lauf, 420);
    });
    ['pointerup', 'pointerleave', 'pointercancel'].forEach((n) => knopf.addEventListener(n, aus));
    knopf.addEventListener('contextmenu', (e) => e.preventDefault());
    knopf.addEventListener('click', () => { if (lief) { lief = false; return; } tun(); });
  }
  function zahlenfelder() {
    document.querySelectorAll('.zeile').forEach((z) => {
      const regler = z.querySelector('input[type=range]'), label = z.querySelector('label'), name = label.firstChild.textContent.trim();
      const einheit = z.dataset.einheit === undefined ? 'mm' : z.dataset.einheit, s = parseFloat(regler.step);
      const f = { regler, schritt: s, min: Math.min(2, stellen(regler.step)) || (einheit === 'mm' ? 1 : 0), null: z.dataset.null || '', tippt: false };
      if (einheit === 'mm') regler.step = '0.01';
      regler.hidden = true;
      const k = document.createElement('div');
      k.className = 'zahl' + (einheit ? '' : ' ohne');
      k.innerHTML = `<button type="button" aria-label="${name}: weniger">${zeichen('M5 12h14', 20)}</button><input type="text" id="w_${regler.id}" inputmode="decimal" enterkeyhint="done" autocomplete="off">${einheit ? `<i>${einheit}</i>` : ''}<button type="button" aria-label="${name}: mehr">${zeichen('M5 12h14M12 5v14', 20)}</button>`;
      z.append(k); label.htmlFor = 'w_' + regler.id;
      [f.weg, f.dazu] = k.querySelectorAll('button'); f.feld = k.querySelector('input'); f.einheit = k.querySelector('i');
      f.grenze = document.createElement('p'); f.grenze.className = 'grenze'; f.grenze.hidden = true; f.grenze.setAttribute('role', 'alert'); z.after(f.grenze);
      halten(f.weg, () => schritt(f, -1)); halten(f.dazu, () => schritt(f, 1));
      f.feld.addEventListener('focus', () => f.feld.select());
      f.feld.addEventListener('input', () => { f.tippt = true; });
      f.feld.addEventListener('blur', () => uebernehmen(f));
      f.feld.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { uebernehmen(f); f.feld.blur(); }
        if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); uebernehmen(f); schritt(f, e.key === 'ArrowUp' ? 1 : -1); }
      });
      felder.push(f);
    });
  }
  function gruppen() {
    const alle = [...document.querySelectorAll('.zu')];
    alle.forEach((b) => b.addEventListener('click', () => {
      const auf = b.getAttribute('aria-expanded') !== 'true';
      alle.forEach((x) => { const an = x === b && auf; x.setAttribute('aria-expanded', String(an)); document.getElementById(x.getAttribute('aria-controls')).hidden = !an; });
      if (auf) b.closest('.gruppe').scrollIntoView({ block: 'nearest' });
    }));
  }
  // Andere Werke: nur wenn die Seite einzeln läuft. Auf der Werke-Startseite stehen die Reiter schon darüber.
  const WERKE = [['Gridwerk', 8099], ['Etikettwerk', 8096], ['Lichtwerk', 8100], ['Backwerk', 8106], ['Flechtwerk', 8142], ['Kistenwerk', 8143], ['Lithowerk', 8137], ['Konturwerk', 8089], ['Tracefinity', 8087]];
  function wechsler() {
    const h = document.querySelector('.kopf h1'), name = h.textContent.trim();
    if (window.self !== window.top || window.claude) return;
    const wirt = 'http://' + location.hostname + ':';
    h.innerHTML = `<button type="button" aria-expanded="false" aria-controls="werkeListe">${name}${zeichen('m6 9 6 6 6-6', 20)}</button>`;
    const n = document.createElement('nav'); n.className = 'werke'; n.id = 'werkeListe'; n.hidden = true; n.setAttribute('aria-label', 'Andere Werke');
    n.innerHTML = WERKE.map((w) => `<a href="${wirt}${w[1]}/"${w[0] === name ? ' aria-current="page"' : ''}>${w[0]}</a>`).join('') + `<a href="${wirt}8090/">Alle Werke</a>`;
    h.after(n);
    const b = h.firstChild, stelle = (an) => { n.hidden = !an; b.setAttribute('aria-expanded', String(an)); };
    b.addEventListener('click', (e) => { e.stopPropagation(); stelle(n.hidden); });
    document.addEventListener('pointerdown', (e) => { if (!n.contains(e.target) && !b.contains(e.target)) stelle(false); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !n.hidden) { stelle(false); b.focus(); } });
  }
  function auge() {
    const k = document.getElementById('augeKnopf'), app = document.querySelector('.app');
    k.addEventListener('click', () => { const an = app.classList.toggle('ansicht'); k.setAttribute('aria-pressed', String(an)); document.querySelector('.tafel').scrollTop = 0; });
  }
  zahlenfelder(); gruppen(); wechsler(); auge();
  return { zeige, wert: (id, inhalt, warnung) => { const e = document.getElementById(id); e.textContent = inhalt; e.classList.toggle('warn', !!warnung); } };
})();
