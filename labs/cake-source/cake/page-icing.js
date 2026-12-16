// About page: one thick layer of icing behind the words, drawn by the same renderer as the home page.
(() => {
  'use strict';
  const band = document.querySelector('.frosting-band'), content = document.querySelector('.page-content');
  if (!band || !content || !window.CakeContactRenderer) return;
  window.storedState = window.storedState || {}; // the home editor's saved look does not apply here

  let placed = '';
  function place() {
    const box = content.getBoundingClientRect(), next = `${Math.round(box.top)}|${Math.round(box.height)}`;
    if (next === placed) return false;
    placed = next;
    band.style.top = `${Math.round(box.top)}px`; band.style.height = `${Math.round(box.height)}px`;
    return true;
  }
  window.decorateIcing = () => { place(); return window.CakeContactRenderer.request({ presetId: document.body.dataset.cakePageBackground, layout: placed }); };

  let timer = 0;
  new ResizeObserver(() => {
    clearTimeout(timer);
    timer = setTimeout(() => { if (place() && document.body.dataset.cakePageBackground) window.decorateIcing(); }, 120);
  }).observe(content);

  // The choices come from the studio's own menu, so this list never goes stale.
  const list = document.querySelector('.about-menu');
  function showMenu(menu) {
    const rows = [['cakes', 'Cakes'], ['icings', 'Icings'], ['fillings', 'Fillings']].flatMap(([group, label]) => {
      const names = (menu?.[group] || []).filter(entry => Array.isArray(entry) && entry[0] !== 'none' && entry[3] !== false).map(entry => entry[1]);
      return names.length ? [[label, names.join(', ')]] : [];
    });
    for (const [label, names] of rows) {
      const dt = document.createElement('dt'), dd = document.createElement('dd');
      dt.textContent = label; dd.textContent = names; list.append(dt, dd);
    }
    list.hidden = !rows.length;
  }
  // page-background.js starts the menu request right after this file.
  addEventListener('DOMContentLoaded', () => window.CakeMenuPromise?.then(showMenu).catch(() => {}));
})();
