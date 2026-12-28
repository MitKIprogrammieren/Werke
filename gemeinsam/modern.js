// Reiter fürs Handy: je Gruppe ein Reiter, genau eine Gruppe ist offen. Am Mac bleibt die Klappliste.
// Gruppen dürfen jederzeit neu gezeichnet werden (Gridwerk, Lichtwerk, Backwerk), die Reiter ziehen nach.
(() => {
  const app = document.querySelector('.app'), klein = matchMedia('(max-width:820px)');
  const karte = [...app.querySelectorAll('.tafel>.karte')].find((k) => k.querySelector('.zu'));
  if (!karte) return;
  const band = document.createElement('div');
  let gewaehlt = null, bild = '', versuch = null;
  app.classList.add('modern'); karte.classList.add('mitreitern');
  band.className = 'reiterband'; band.setAttribute('role', 'tablist'); band.setAttribute('aria-label', 'Einstellungen');
  karte.before(band);
  const schluessel = (b) => b.dataset.gruppe || b.getAttribute('aria-controls');
  const offen = (b) => b.getAttribute('aria-expanded') === 'true';
  // Gruppen mit data-reiter gehören zu einem Bereich (Konturwerk: Foto, Layout) und zeigen sich nur dort
  const sichtbar = (b) => { if (klein.matches && b.dataset.reiter && app.dataset.bereich && b.dataset.reiter !== app.dataset.bereich) return false; for (let e = b.closest('.gruppe'); e && e !== karte; e = e.parentElement) if (e.hidden || getComputedStyle(e).display === 'none') return false; return true; };
  const gruppen = () => [...karte.querySelectorAll('.zu')].filter(sichtbar);
  function zeigen() {
    const g = gruppen(), neu = g.map((b) => schluessel(b) + '|' + b.querySelector('span').textContent).join('\n');
    band.hidden = karte.hidden || !g.length;
    if (neu !== bild) {
      const fokus = band.contains(document.activeElement); bild = neu;
      band.replaceChildren(...g.map((b) => {
        const k = document.createElement('button'); k.type = 'button'; k.setAttribute('role', 'tab');
        k.textContent = b.querySelector('span').textContent; k.dataset.k = schluessel(b);
        k.addEventListener('click', () => waehle(k.dataset.k)); return k;
      }));
      if (fokus) { const k = [...band.children].find((x) => x.dataset.k === gewaehlt); if (k) k.focus(); }
    }
    g.forEach((b, i) => {
      const k = band.children[i], an = offen(b), em = b.querySelector('em'), warn = !!em && em.classList.contains('warn');
      k.setAttribute('aria-selected', String(an)); k.tabIndex = an ? 0 : -1; k.setAttribute('aria-controls', b.getAttribute('aria-controls'));
      k.classList.toggle('warn', warn); k.title = warn ? em.textContent : '';
      if (an) { gewaehlt = schluessel(b); versuch = null; }
    });
    // Am Handy ist immer eine Gruppe offen, auch nach dem Neuzeichnen oder Wechsel des Bereichs
    if (klein.matches && g.length && !g.some(offen)) {
      const ziel = g.find((b) => schluessel(b) === gewaehlt) || g[0];
      if (versuch !== schluessel(ziel)) { versuch = schluessel(ziel); ziel.click(); }
    }
  }
  function waehle(k) {
    const b = gruppen().find((x) => schluessel(x) === k);
    if (b && !offen(b)) b.click();
    zeigen(); karte.scrollTop = 0;
    const r = [...band.children].find((x) => x.dataset.k === k);
    if (r) band.scrollTo({ left: r.offsetLeft - band.offsetLeft - (band.clientWidth - r.offsetWidth) / 2, behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' });
  }
  band.addEventListener('keydown', (e) => {
    const l = [...band.children], i = l.indexOf(document.activeElement), n = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: l.length - 1 }[e.key];
    if (i < 0 || n === undefined) return;
    e.preventDefault(); const k = l[(n + l.length) % l.length].dataset.k; waehle(k);
    const r = [...band.children].find((x) => x.dataset.k === k); if (r) r.focus();
  });
  new MutationObserver(zeigen).observe(karte, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['class', 'hidden', 'style', 'aria-expanded'] });
  new MutationObserver(zeigen).observe(app, { attributes: true, attributeFilter: ['data-bereich'] });
  // data-handy="id": am Handy sitzt das Element dort, am Mac an seinem alten Platz
  const umzug = [...app.querySelectorAll('[data-handy]')].map((e) => { const m = document.createComment(''); e.before(m); return [e, m, document.getElementById(e.dataset.handy)]; });
  const umziehen = () => umzug.forEach(([e, m, ziel]) => { if (klein.matches) ziel.append(e); else m.after(e); });
  klein.addEventListener('change', () => { umziehen(); zeigen(); }); umziehen(); zeigen();
})();
