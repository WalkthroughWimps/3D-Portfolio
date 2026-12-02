const PALETTE_KEY = 'site.color-picker.custom-colors.v1';
// The site's page and complementary settings accents, ordered by hue.
const SITE_COLORS = ['#ffb0bf', '#ba929f', '#ffc083', '#ffdbb5', '#b9edac', '#93b59d', '#b8f4c3', '#86b99a', '#a9d7ff', '#8fa9c7', '#b6d9ff', '#dfb8ff', '#dcb4ff', '#9c8bb0', '#65baff', '#65c878'];
const valid = value => /^#[\da-f]{6}$/i.test(value);

function hslFromHex(hex) {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min, l = (max + min) / 2;
  const s = d ? d / (1 - Math.abs(2 * l - 1)) : 0;
  let h = 0;
  if (d) h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [Math.round((h * 60 + 360) % 360), Math.round(s * 100), Math.round(l * 100)];
}
function hexFromHsl(h, s, l) {
  s /= 100; l /= 100;
  const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs((h / 60) % 2 - 1)), m = l - c / 2;
  const rgb = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return `#${rgb.map(v => Math.round((v + m) * 255).toString(16).padStart(2, '0')).join('')}`;
}

export function mountSiteColorPicker(root = document) {
  const dialog = root.createElement('dialog');
  dialog.className = 'site-color-picker';
  dialog.setAttribute('aria-labelledby', 'site-color-picker-title');
  dialog.innerHTML = '<h2 id="site-color-picker-title">Color</h2><div class="site-color-picker-columns"><div class="site-color-picker-palettes"><h3>Basic colors:</h3><div class="site-color-picker-basic"></div><h3>Custom colors:</h3><div class="site-color-picker-swatch-frame"><div class="site-color-picker-swatches"></div></div></div><div class="site-color-picker-mixer"><div class="site-color-picker-spectrum-row"><div class="site-color-picker-spectrum" role="application" aria-label="Color spectrum: click or drag to choose hue and saturation"><span></span></div><input class="site-color-picker-lightness" type="range" min="0" max="100" data-color-l aria-label="Lightness"></div><div class="site-color-picker-values"><div><div class="site-color-picker-preview" aria-hidden="true"></div><span>Color | Solid</span></div><div class="site-color-picker-numbers"><label>Hue: <input type="number" min="0" max="359" data-color-h></label><label>Sat: <input type="number" min="0" max="100" data-color-s></label><label>Lum: <input type="number" min="0" max="100" data-color-l-number></label></div><div class="site-color-picker-numbers"><label>Red: <input type="number" min="0" max="255" data-color-r></label><label>Green: <input type="number" min="0" max="255" data-color-g></label><label>Blue: <input type="number" min="0" max="255" data-color-b></label></div></div></div></div><div class="site-color-picker-actions"><button type="button" data-color-ok>OK</button><button type="button" data-color-cancel>Cancel</button><label>Hex <input data-color-hex maxlength="7" spellcheck="false" aria-label="Hex color"></label><button type="button" data-color-add>Add to Custom Colors</button></div>';
  const style = root.createElement('link'); style.rel = 'stylesheet'; style.href = new URL('./site-color-picker.css', import.meta.url).href;
  root.head.append(style); root.body.append(dialog);
  const signal = new AbortController(), options = {signal: signal.signal};
  const swatches = dialog.querySelector('.site-color-picker-swatches'), frame = swatches.parentElement;
  const sliders = ['h', 's', 'l'].map(key => dialog.querySelector(`[data-color-${key}]`));
  const rgb = ['r', 'g', 'b'].map(key => dialog.querySelector(`[data-color-${key}]`));
  const lightnessNumber = dialog.querySelector('[data-color-l-number]');
  const spectrum = dialog.querySelector('.site-color-picker-spectrum');
  const hex = dialog.querySelector('[data-color-hex]'), preview = dialog.querySelector('.site-color-picker-preview');
  let target = null, color = '#000000', colors = [...SITE_COLORS].sort((a, b) => hslFromHex(a)[0] - hslFromHex(b)[0]);
  try { const saved = JSON.parse(localStorage.getItem(PALETTE_KEY)); if (Array.isArray(saved) && saved.every(valid)) colors = saved; } catch { /* Use the site palette. */ }
  function setColor(value, syncHex = true) {
    if (!valid(value)) return;
    color = value.toLowerCase(); preview.style.backgroundColor = color;
    if (syncHex) hex.value = color;
    const [h, s, l] = hslFromHex(color);
    sliders.forEach((slider, i) => { slider.value = [h, s, l][i]; });
    lightnessNumber.value = l;
    rgb.forEach((input, i) => { input.value = parseInt(color.slice(1 + i * 2, 3 + i * 2), 16); });
    spectrum.firstElementChild.style.left = `${h / 359 * 100}%`;
    spectrum.firstElementChild.style.top = `${100 - s}%`;
    sliders[2].style.setProperty('--color-mid', `hsl(${h} ${s}% 50%)`);
    hex.setCustomValidity('');
  }
  const basic = dialog.querySelector('.site-color-picker-basic');
  for (let row = 0; row < 6; row++) for (let col = 0; col < 8; col++) {
    const value = hexFromHsl(col * 45, row === 5 ? 0 : 100, row === 5 ? col * 100 / 7 : 18 + row * 16);
    const button = root.createElement('button'); button.type = 'button'; button.className = 'site-color-picker-swatch'; button.style.backgroundColor = value;
    button.setAttribute('aria-label', `Choose ${value}`); button.addEventListener('click', () => setColor(value)); basic.append(button);
  }
  function renderSwatches(animate = false) {
    const before = frame.getBoundingClientRect().height;
    swatches.replaceChildren(...colors.map(value => {
      const button = root.createElement('button'); button.type = 'button'; button.className = 'site-color-picker-swatch';
      button.style.backgroundColor = value; button.setAttribute('aria-label', `Choose ${value}`);
      button.addEventListener('click', () => setColor(value)); return button;
    }));
    const after = swatches.scrollHeight;
    frame.style.height = `${animate ? before : after}px`;
    if (animate) requestAnimationFrame(() => { frame.style.height = `${after}px`; });
  }
  function open(input) {
    target = input; setColor(valid(input.value) ? input.value : '#000000');
    dialog.showModal(); renderSwatches(); hex.focus(); hex.select();
  }
  root.addEventListener('click', event => {
    const input = event.target.closest?.('input[type="color"]');
    if (!input || input.disabled || input.closest('.site-color-picker')) return;
    event.preventDefault(); event.stopPropagation(); open(input);
  }, {capture:true, ...options});
  sliders.forEach(slider => slider.addEventListener('input', () => setColor(hexFromHsl(...sliders.map(input => Number(input.value)))), options));
  lightnessNumber.addEventListener('input', () => { if (lightnessNumber.validity.valid) setColor(hexFromHsl(Number(sliders[0].value), Number(sliders[1].value), Number(lightnessNumber.value))); }, options);
  rgb.forEach(input => input.addEventListener('input', () => {
    if (rgb.every(field => field.validity.valid && field.value !== '')) setColor(`#${rgb.map(field => Number(field.value).toString(16).padStart(2, '0')).join('')}`);
  }, options));
  function chooseSpectrum(event) {
    const bounds = spectrum.getBoundingClientRect();
    const h = Math.round(Math.max(0, Math.min(1, (event.clientX - bounds.left) / bounds.width)) * 359);
    const s = Math.round((1 - Math.max(0, Math.min(1, (event.clientY - bounds.top) / bounds.height))) * 100);
    setColor(hexFromHsl(h, s, Number(sliders[2].value)));
  }
  spectrum.addEventListener('pointerdown', event => { if (event.button !== 0) return; event.preventDefault(); spectrum.setPointerCapture(event.pointerId); chooseSpectrum(event); }, options);
  spectrum.addEventListener('pointermove', event => { if (spectrum.hasPointerCapture(event.pointerId)) chooseSpectrum(event); }, options);
  hex.addEventListener('input', () => { if (valid(hex.value)) setColor(hex.value, false); else hex.setCustomValidity('Enter a six-digit hex color, such as #65baff.'); }, options);
  dialog.querySelector('[data-color-add]').addEventListener('click', () => {
    if (!hex.reportValidity()) return;
    colors.push(color); try { localStorage.setItem(PALETTE_KEY, JSON.stringify(colors)); } catch { /* Palette remains available for this page. */ }
    renderSwatches(true);
  }, options);
  dialog.querySelector('[data-color-cancel]').addEventListener('click', () => dialog.close(), options);
  dialog.querySelector('[data-color-ok]').addEventListener('click', () => {
    if (!hex.reportValidity() || !target?.isConnected) return;
    const changed = target.value !== color; target.value = color;
    if (changed) { target.dispatchEvent(new Event('input', {bubbles:true})); target.dispatchEvent(new Event('change', {bubbles:true})); }
    dialog.close();
  }, options);
  dialog.addEventListener('close', () => { target?.focus({preventScroll:true}); target = null; }, options);
  return () => { signal.abort(); dialog.remove(); style.remove(); };
}
