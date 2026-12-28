// Reiter fürs Handy: je Gruppe ein Reiter, genau eine Gruppe ist offen. Am Mac bleibt die Klappliste.
(() => {
  const tafel = document.querySelector('.tafel'), karte = tafel.querySelector('.karte'), klein = matchMedia('(max-width:820px)');
  const gruppen = [...karte.querySelectorAll('.zu')], band = document.createElement('div');
  band.className = 'reiterband'; band.setAttribute('role', 'tablist'); band.setAttribute('aria-label', 'Einstellungen');
  const reiter = gruppen.map((b) => {
    const k = document.createElement('button'), inhalt = document.getElementById(b.getAttribute('aria-controls'));
    k.type = 'button'; k.textContent = b.firstElementChild.textContent; k.id = 'r_' + inhalt.id;
    k.setAttribute('role', 'tab'); k.setAttribute('aria-controls', inhalt.id);
    inhalt.setAttribute('role', 'group'); inhalt.setAttribute('aria-labelledby', k.id);
    k.addEventListener('click', () => waehle(k)); band.append(k); return k;
  });
  function zeigen() {
    gruppen.forEach((b, i) => {
      const an = b.getAttribute('aria-expanded') === 'true', warn = b.querySelector('em').classList.contains('warn');
      reiter[i].setAttribute('aria-selected', String(an)); reiter[i].tabIndex = an ? 0 : -1;
      reiter[i].classList.toggle('warn', warn); reiter[i].title = warn ? b.querySelector('em').textContent : '';
    });
  }
  function waehle(k) {
    const b = gruppen[reiter.indexOf(k)];
    if (b.getAttribute('aria-expanded') !== 'true') b.click();
    zeigen(); karte.scrollTop = 0;
    band.scrollTo({ left: k.offsetLeft - band.offsetLeft - (band.clientWidth - k.offsetWidth) / 2, behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' });
  }
  band.addEventListener('keydown', (e) => {
    const i = reiter.indexOf(document.activeElement), n = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: reiter.length - 1 }[e.key];
    if (i < 0 || n === undefined) return;
    e.preventDefault(); const k = reiter[(n + reiter.length) % reiter.length]; waehle(k); k.focus();
  });
  tafel.prepend(band);
  new MutationObserver(zeigen).observe(karte, { subtree: true, attributes: true, attributeFilter: ['class', 'aria-expanded'] });
  const pruefen = () => { if (klein.matches && !gruppen.some((b) => b.getAttribute('aria-expanded') === 'true')) waehle(reiter[0]); else zeigen(); };
  klein.addEventListener('change', pruefen); pruefen();
})();
