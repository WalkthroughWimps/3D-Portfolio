(() => {
  'use strict';

  const body = document.body;
  if (!body || body.dataset.mode === 'admin' || body.dataset.mode === 'preview') return;

  const settingsApi = window.CakeAppearanceSettings;
  const defaultSettings = settingsApi?.defaults?.() || { random: true, defaultCake: 'redVelvet', pages: {} };
  const pageByPath = new Map([
    ['/', 'home'], ['/index.html', 'home'], ['/flavors', 'flavors'], ['/cake/flavors.html', 'flavors'],
    ['/gallery', 'gallery'], ['/gallery.html', 'gallery'], ['/about', 'about'], ['/about.html', 'about'],
    ['/order', 'order'], ['/cake/order.html', 'order'], ['/order-status', 'order'], ['/cake/order-status.html', 'order'], ['/custom', 'custom'], ['/custom.html', 'custom']
  ]);
  const normalizedPath = (location.pathname.replace(/^\/cake(?=\/|$)/, '').replace(/\/$/, '') || '/');
  const page = pageByPath.get(normalizedPath) || body.dataset.page || 'home';
  const cakeArt = page === 'home' ? body.querySelector('.home-cake-art') : null;
  let selectedBackground = '';
  let menuPromise = window.CakeMenuPromise;
  if (!menuPromise || typeof menuPromise.then !== 'function') {
    menuPromise = fetch('/api/menu', { cache: 'no-store' }).then(response => {
      if (!response.ok) throw new Error('Menu settings unavailable.');
      return response.json();
    });
    window.CakeMenuPromise = menuPromise;
  }

  function availableBases(menu) {
    const native = settingsApi?.CAKE_IDS || ['redVelvet', 'vanilla', 'lemon', 'white', 'chocolate', 'carrot', 'pistachio'];
    const cakes = Array.isArray(menu?.cakes) ? menu.cakes : [];
    const active = cakes.filter(entry => Array.isArray(entry) && entry.length && entry[3] !== false).map(entry => entry[0]);
    const visuals = menu?.visuals?.cakes || {};
    const bases = active.map(id => visuals[id]?.base || id).filter(id => native.includes(id));
    return [...new Set(bases)];
  }

  // Icing changes along with the cake. Look-alike creams share one turn so pink and chocolate come up as often.
  const toRGB = hex => /^#[\da-f]{6}$/i.test(hex || '') ? [1, 3, 5].map(at => parseInt(hex.slice(at, at + 2), 16)) : null;
  const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const luminance = rgb => rgb.map(v => (v /= 255) <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4).reduce((sum, v, i) => sum + v * [.2126, .7152, .0722][i], 0);
  const contrast = (a, b) => { const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x); return (hi + .05) / (lo + .05); };
  const usesIcing = ['home', 'about', 'gallery', 'custom'].includes(page);
  let selectedIcing = null;

  function chooseIcing(menu, cakeId) {
    const cake = window.CAKE_PRESET_BY_ID?.[cakeId]?.medianRGB || [113, 7, 6];
    const colors = (Array.isArray(menu?.icings) ? menu.icings : [])
      .filter(entry => Array.isArray(entry) && entry[3] !== false)
      .map(entry => menu.visuals?.icings?.[entry[0]]?.color || entry[2]).filter(toRGB);
    const looks = [];
    for (const color of colors) {
      const look = looks.find(group => distance(toRGB(group[0]), toRGB(color)) < 60);
      if (look) look.push(color); else looks.push([color]);
    }
    const visible = looks.filter(group => distance(toRGB(group[0]), cake) >= 70); // chocolate on chocolate would vanish
    const look = visible[Math.floor(Math.random() * visible.length)];
    return look ? look[Math.floor(Math.random() * look.length)] : null;
  }

  // Everything that sits on the icing takes its colors from here, so it stays readable on any of them.
  function applyIcing() {
    const root = document.documentElement, rgb = toRGB(selectedIcing);
    if (!usesIcing || !rgb) return;
    const pick = (...choices) => choices.find(color => contrast(toRGB(color), rgb) >= 5.5) || choices.sort((a, b) => contrast(toRGB(b), rgb) - contrast(toRGB(a), rgb))[0];
    const dark = contrast([255, 244, 223], rgb) > contrast([76, 32, 40], rgb);
    root.style.setProperty('--icing', selectedIcing);
    root.style.setProperty('--copy-color', pick('#591123', '#3d0a17', '#fff4df'));
    root.style.setProperty('--title-color', pick('#77152a', '#5a0d1d', '#fff4df'));
    root.style.setProperty('--eyebrow-color', pick('#5e1021', '#3d0a17', '#fff4df'));
    root.style.setProperty('--icing-button', dark ? '#fff4df' : '#6d2034');
    root.style.setProperty('--icing-button-hover', dark ? '#ffffff' : '#52182a');
    root.style.setProperty('--icing-button-ink', dark ? '#4c2028' : '#fffaf2');
    root.style.setProperty('--icing-line', dark ? 'rgb(255 244 223 / .34)' : 'rgb(105 43 52 / .24)');
    root.style.setProperty('--icing-wash', dark ? 'rgb(255 244 223 / .1)' : 'rgb(255 255 255 / .34)');
    root.style.setProperty('--title-shadow', dark ? '0 1px 2px rgb(20 5 2 / .5)' : '0 1px 0 rgb(255 255 255 / .4)');
  }

  function apply(id) {
    const preset = window.CAKE_PRESET_BY_ID?.[id];
    if (!preset) return;
    selectedBackground = id;
    const root = document.documentElement;
    root.style.setProperty('--cake-tint', preset.tint);
    root.style.setProperty('--cake-texture', `url("${preset.texture}")`);
    root.style.setProperty('--cake-texture-size', preset.backgroundSize || `${preset.tileSize || 1024}px ${preset.tileSize || 1024}px`);
    root.style.setProperty('--cake-texture-repeat', preset.backgroundRepeat || 'repeat');
    root.style.setProperty('--cake-texture-position', preset.backgroundPosition || 'center center');
    root.style.setProperty('--cake-texture-attachment', preset.backgroundAttachment || 'fixed');
    root.style.setProperty('--cake-texture-blend', preset.defaultBlend || 'normal');
    const channels = preset.medianRGB || [113, 7, 6];
    const luma = channels[0] * .2126 + channels[1] * .7152 + channels[2] * .0722;
    const light = luma >= 150;
    root.style.setProperty('--cake-nav-ink', light ? '#39251d' : '#fff4df');
    root.style.setProperty('--cake-nav-surface', light ? 'rgb(255 244 223 / .88)' : 'rgb(35 20 23 / .88)');

    // Content pages and the order form use a cover image; home and About keep the calibrated crumb tile their icing edge is built from.
    if (page !== 'home' && page !== 'about') {
      body.style.backgroundColor = preset.tint;
      body.style.backgroundImage = `linear-gradient(rgb(20 15 18 / .08), rgb(20 15 18 / .08)), url("${preset.texture}")`;
      body.style.backgroundPosition = 'center, center';
      body.style.backgroundSize = 'auto, cover';
      body.style.backgroundRepeat = 'no-repeat';
      body.style.backgroundAttachment = 'scroll, fixed';
      body.style.backgroundBlendMode = 'multiply, normal';
    }
    body.dataset.cakePageBackground = id;
    applyIcing();
    if (page === 'home' || page === 'about') return window.decorateIcing?.(); // rebuild the icing edge from this cake's own crumb
  }

  // Every cake gets a turn before any comes back, across refreshes and page changes, and never the same one twice in a row.
  const TURNS_KEY = 'cake-background-turns';
  function unseen(allowed) {
    let seen = [];
    try { seen = JSON.parse(localStorage.getItem(TURNS_KEY)) || []; } catch {}
    if (!Array.isArray(seen)) seen = [];
    const fresh = allowed.filter(id => !seen.includes(id));
    if (fresh.length) return fresh;
    const last = seen[seen.length - 1];
    try { localStorage.removeItem(TURNS_KEY); } catch {}
    return allowed.length > 1 ? allowed.filter(id => id !== last) : allowed;
  }
  function tookTurn(id) {
    try {
      const seen = JSON.parse(localStorage.getItem(TURNS_KEY)) || [];
      localStorage.setItem(TURNS_KEY, JSON.stringify([...seen.filter(other => other !== id), id]));
    } catch {}
  }

  const loadMenu = Promise.resolve(menuPromise).catch(() => null);
  function applyNext(menu, reroll) {
    const settings = settingsApi?.normalize ? settingsApi.normalize(menu?.appearance ?? defaultSettings) : (menu?.appearance || defaultSettings);
    const allowed = availableBases(menu), next = unseen(allowed);
    const choices = reroll && next.length > 1 ? next.filter(id => id !== selectedBackground) : next;
    const id = settingsApi?.choose ? settingsApi.choose(settings, page, Math.random, choices) : settings.pages?.[page] || settings.defaultCake || 'redVelvet';
    if (settings.random !== false) tookTurn(id);
    // A studio that turned random cakes off keeps its own icing color too.
    if (settings.random !== false) selectedIcing = chooseIcing(menu, id);
    return apply(id);
  }

  function motionEnabled() {
    return document.documentElement.classList.contains('cake-motion-enabled');
  }

  async function fadeCake(dimmed) {
    const grey = 'var(--cake-grey-filter)';
    const filters = dimmed ? ['none', grey] : [grey, 'none'];
    const animation = motionEnabled() && cakeArt.animate?.(filters.map(filter => ({ filter })), {
      duration: dimmed ? 240 : 380, easing: 'ease-in-out', fill: 'forwards'
    });
    if (animation) await animation.finished.catch(() => {});
    cakeArt.toggleAttribute('data-dimmed', dimmed && motionEnabled());
    animation?.cancel?.();
  }

  // Keep the painted icing and toppings visible while the live canvases rebuild.
  // The copy has no renderer classes, so an update can only touch the live layers.
  function snapshotCake() {
    const copy = cakeArt.cloneNode(true);
    const layers = [cakeArt, ...cakeArt.querySelectorAll('*')];
    const copies = [copy, ...copy.querySelectorAll('*')];
    const properties = [
      'display', 'position', 'inset', 'width', 'height', 'overflow', 'transform', 'transform-origin',
      'background', 'background-blend-mode', 'z-index', 'border-radius', 'clip-path',
      'visibility', 'opacity', 'object-fit', 'object-position', 'pointer-events', '--cake-grey-filter'
    ];
    layers.forEach((layer, index) => {
      const style = getComputedStyle(layer);
      const node = copies[index];
      node.removeAttribute('class');
      for (const property of properties) node.style.setProperty(property, style.getPropertyValue(property));
      if (layer instanceof HTMLCanvasElement) node.getContext('2d').drawImage(layer, 0, 0);
    });
    copy.className = 'home-cake-snapshot';
    cakeArt.after(copy);
    return copy;
  }

  let changing = false;
  const picker = cakeArt && body.querySelector('.home-topping-picker');
  const garnish = window.CakeGarnishRenderer;
  let manualToppings = [];
  const toppingButtons = new Map();
  function updateToppingButtons() {
    for (const [id, button] of toppingButtons) {
      button.setAttribute('aria-pressed', String(manualToppings.includes(id)));
      button.disabled = changing;
    }
  }
  if (picker && garnish) {
    const grid = picker.querySelector('.home-topping-options');
    for (const [id, label] of window.CakeOrderOptions.toppers) {
      const visual = window.CakeToppingVisuals[id];
      if (visual?.homeHidden || (!visual?.cutFace && !visual?.sliceImage)) continue;
      const button = document.createElement('button');
      const art = document.createElement('img');
      art.src = 'assets/images/' + (visual.sliceImage || visual.image);
      art.alt = '';
      art.loading = 'lazy';
      button.type = 'button';
      button.append(art, label);
      button.addEventListener('click', () => {
        if (manualToppings.includes(id)) {
          manualToppings = manualToppings.filter(topping => topping !== id);
        } else manualToppings = [...manualToppings.slice(-1), id];
        garnish.setHomeToppings(manualToppings);
        updateToppingButtons();
        void window.decorateIcing?.();
      });
      toppingButtons.set(id, button);
      grid.append(button);
    }
    picker.hidden = false;
  }
  async function showNextCake(reroll = false) {
    if (changing) return;
    changing = true;
    manualToppings = [];
    updateToppingButtons();
    let outgoing;
    try {
      if (cakeArt && reroll) {
        await fadeCake(true);
        outgoing = snapshotCake();
      }
      if (cakeArt) garnish?.rollHomeToppings();
      try {
        await applyNext(await loadMenu, reroll);
      } catch {
        await apply(defaultSettings.pages?.[page] || defaultSettings.defaultCake || 'redVelvet');
      }
      if (cakeArt) {
        // A resize can supersede the request that began this swap.
        await window.whenAppearanceRenderIdle?.();
        outgoing?.remove();
        await fadeCake(false);
      }
    } finally {
      outgoing?.remove();
      cakeArt?.removeAttribute('data-dimmed');
      changing = false;
      updateToppingButtons();
    }
  }

  if (cakeArt) {
    window.dimHomeCake = async () => {
      if (changing) return;
      changing = true;
      await fadeCake(true);
    };
    const homeLink = body.querySelector('.universal-nav a[aria-current="page"]');
    homeLink?.addEventListener('click', event => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      void showNextCake(true);
    });
  }
  void showNextCake();

  // The home editor recalculates its native cake material on resize. Reapply this page's selected native base afterward.
  window.addEventListener('resize', () => { if (selectedBackground) apply(selectedBackground); });
})();
