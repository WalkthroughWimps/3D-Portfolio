import { createGeneralConstructor } from '../../_7-shared-scripts/constructor/general.js';
import { getSharedSettings } from '../../_7-shared-scripts/core/settings.js';
import { mountSettingsControls } from '../../_7-shared-scripts/core/settings-controls.js';
import { initPanelShell } from '../../debug/panel-shell.js';

const root = document.documentElement;
const buttons = [...document.querySelectorAll('.navigation .nav-icon[data-page]')];
const pageNames = ['about', 'videos', 'graphics', 'games', 'music', 'docs'];
const pageFiles = Object.fromEntries(pageNames.map((name, i) => [name, `../../_${i + 1}-${name}/${name}.html`]));
const tileUrl = name => new URL(`../../assets/overlays/overlay-${name}-dark.png`, import.meta.url).href;
const roughUrl = new URL('../../assets/overlays/rough-pattern.png', import.meta.url).href;
const modelUrl = name => new URL(`../../assets/navbar-models/${name}.png`, import.meta.url).href;
const tiles = Object.fromEntries(pageNames.map(name => [name, tileUrl(name)]));
const textureHeights = {about: 650, videos: 411, graphics: 650, games: 682, music: 649, docs: 650};
const headPicColors = {about: 'var(--red-secondary)', videos: 'var(--blue-secondary)', graphics: 'var(--orange-secondary)', games: 'var(--purple-secondary)', music: 'var(--green-secondary)', docs: 'var(--black-secondary)'};
const railColors = {about: 'var(--red-grey)', videos: 'var(--blue-grey)', graphics: 'var(--orange-grey)', games: 'var(--purple-grey)', music: 'var(--green-grey)', docs: 'var(--black-grey)'};
const pageThemes = {
  about: ['--black-primary', '--red-primary', '--red-secondary', '--red-tertiary', '--red-grey', '--red-text-color'],
  videos: ['--blue-dark', '--blue-primary', '--blue-secondary', '--blue-tertiary', '--blue-grey', '--blue-text-color'],
  graphics: ['--orange-dark', '--orange-primary', '--orange-secondary', '--orange-tertiary', '--orange-grey', '--orange-text-color'],
  games: ['--purple-dark', '--purple-primary', '--purple-secondary', '--purple-tertiary', '--purple-grey', '--purple-text-color'],
  music: ['--green-dark', '--green-primary', '--green-secondary', '--green-tertiary', '--green-grey', '--green-text-color'],
  docs: ['--black-dark', '--black-primary', '--black-secondary', '--black-tertiary', '--black-grey', '--black-text-color']
};
const PREFS_KEY = 'navbar-icon-tester:appearance:v2';
let selected = 'about';
let animationFrame = 0;
let portraitRequest = 0;

const generalConstructor = createGeneralConstructor({ root: document });
const controls = document.createElement('section');
controls.className = 'navbar-icon-tester-controls';
controls.innerHTML = `
  <h3>Navbar icon appearance</h3>
  <label><span>Pattern source</span><select id="pattern-source"><option value="page">Current page pattern</option><option value="headpic">Head-pic background pattern</option><option value="checks">Checks</option><option value="floral">Floral</option></select></label>
  <label id="page-source-row"><span>Preview page</span><select id="page-texture">${pageNames.map(name => `<option value="${name}">${name[0].toUpperCase()}${name.slice(1)}</option>`).join('')}</select></label>
  <label><span>Selected icon offset <output id="offset-value">48 px</output></span><input id="offset" type="range" min="0" max="84" value="48"></label>
  <label><span>Navbar grayscale <output id="gray-value">100%</output></span><input id="gray" type="range" min="0" max="100" value="100"></label>
  <label><span>Pattern fill <output id="fill-value">82%</output></span><input id="fill" type="range" min="0" max="100" value="82"></label>
  <label><span>Gradient width <output id="gradient-value">58%</output></span><input id="gradient" type="range" min="10" max="100" value="58"></label>
  <label><span>Selected treatment</span><select id="treatment"><option value="pattern">Pattern fade</option><option value="solid">Solid silhouette</option><option value="off">Grayscale only</option></select></label>
  <label class="check-row"><input id="show-labels" type="checkbox" checked><span>Show navbar labels</span></label>
  <button id="reset" type="button">Reset appearance</button>
`;
generalConstructor.append(controls);
const shell = initPanelShell();
shell.registerConstructorContext('general', 'General', generalConstructor);
shell.openConstructor('general');
const sharedSettings = getSharedSettings();
const sharedControls = mountSettingsControls(generalConstructor, { store: sharedSettings, afterRefresh(snapshot) {
  generalConstructor.querySelector('[data-scrollbar-thickness]').textContent = `${snapshot.interface.scrollbarThickness} px`;
} });
window.addEventListener('pagehide', () => { sharedControls.dispose(); shell.dispose(); }, { once: true });

const options = {
  source: controls.querySelector('#pattern-source'), page: controls.querySelector('#page-texture'),
  offset: controls.querySelector('#offset'), gray: controls.querySelector('#gray'), fill: controls.querySelector('#fill'),
  gradient: controls.querySelector('#gradient'), treatment: controls.querySelector('#treatment'), labels: controls.querySelector('#show-labels')
};
try {
  const saved = JSON.parse(localStorage.getItem(PREFS_KEY) || 'null');
  if (saved && typeof saved === 'object') {
    for (const key of ['source', 'page', 'offset', 'gray', 'fill', 'gradient', 'treatment']) if (saved[key] != null) options[key].value = String(saved[key]);
    if (typeof saved.labels === 'boolean') options.labels.checked = saved.labels;
    if (pageNames.includes(saved.selected)) selected = saved.selected;
  }
} catch { /* Local preview remains usable when storage is unavailable. */ }

function setSelected(name) {
  selected = name;
  for (const button of buttons) {
    const active = button.dataset.page === name;
    button.classList.toggle('is-selected', active);
    button.setAttribute('aria-pressed', String(active));
  }
  const request = ++portraitRequest;
  fetch(new URL(pageFiles[name], import.meta.url)).then(response => {
    if (!response.ok) throw new Error(`Portrait source: ${response.status}`);
    return response.text();
  }).then(html => {
    if (request !== portraitRequest) return;
    const source = new DOMParser().parseFromString(html, 'text/html').querySelector('.head-pic-container svg');
    if (!source) return;
    const portrait = document.importNode(source, true);
    portrait.classList.add('head-pic');
    portrait.setAttribute('aria-hidden', 'true');
    document.querySelector('.head-pic-container').replaceChildren(portrait);
  }).catch(() => { /* Keep the current portrait if its page is unavailable. */ });
  scheduleAlignment();
}

function patternForControls() {
  const source = options.source.value;
  if (source === 'headpic') return { url: roughUrl, kind: 'headpic' };
  if (source === 'checks') return { kind: 'checks' };
  if (source === 'floral') return { kind: 'floral' };
  return { url: tiles[options.page.value], kind: 'texture' };
}

function alignPatterns() {
  animationFrame = 0;
  const tile = patternForControls();
  const body = document.body;
  const pagePattern = tiles[options.page.value];
  const graphicsCentered = options.page.value === 'graphics';
  body.style.backgroundImage = `url('${pagePattern}')`;
  body.style.backgroundSize = '650px auto';
  body.style.backgroundAttachment = graphicsCentered ? 'fixed' : 'scroll';
  body.style.backgroundPosition = graphicsCentered ? 'center center' : '0 0';
  const [dark, primary, secondary, tertiary, grey, text] = pageThemes[options.page.value];
  for (const [property, value] of Object.entries({'--dark-color': dark, '--primary-color': primary, '--secondary-color': secondary, '--tertiary-color': tertiary, '--grey-color': grey, '--text-color': text})) body.style.setProperty(property, `var(${value})`);
  body.style.backgroundColor = `var(${dark})`;
  const tileHeight = textureHeights[options.page.value];
  const stageOriginX = graphicsCentered ? (innerWidth - 650) / 2 : 0;
  const stageOriginY = graphicsCentered ? (innerHeight - tileHeight) / 2 : 0;
  const headpic = document.querySelector('.head-pic-container');
  headpic.style.backgroundColor = headPicColors[options.page.value];
  const headpicRect = headpic.getBoundingClientRect();
  const headOriginX = headpicRect.left - 4;
  const headOriginY = headpicRect.top - 4;
  for (const button of buttons) {
    const layer = button.querySelector('.icon-pattern');
    const rect = layer.getBoundingClientRect();
    // Recover the unrotated layout box. The pattern plane inside the rotated
    // mask counter-rotates so the tile remains fixed to the page background.
    const layerLeft = rect.left + rect.width / 2 - layer.offsetWidth / 2;
    const layerTop = rect.top + rect.height / 2 - layer.offsetHeight / 2;
    button.style.setProperty('--icon-mask', `url('${modelUrl(button.dataset.page)}')`);
    const offsetX = stageOriginX - layerLeft + scrollX;
    const offsetY = stageOriginY - layerTop + scrollY;
    let layers;
    let patternSize = '18px 18px';
    let patternPosition = '0 0';
    if (tile.kind === 'checks') layers = 'repeating-linear-gradient(45deg, #e8d5c4 0 4px, #433a42 4px 8px)';
    else if (tile.kind === 'floral') { layers = 'radial-gradient(ellipse at 50% 28%, #f2d9c5 0 13%, transparent 14%), radial-gradient(ellipse at 28% 52%, #d9a5b7 0 11%, transparent 12%), radial-gradient(ellipse at 72% 52%, #d9a5b7 0 11%, transparent 12%), repeating-linear-gradient(0deg, #58434f 0 6px, #2b252d 6px 12px)'; patternSize = '56px 56px, 56px 56px, 56px 56px, 18px 18px'; }
    else if (tile.kind === 'headpic') { layers = `url('${roughUrl}')`; patternSize = '9px 9px'; patternPosition = `${headOriginX - layerLeft}px ${headOriginY - layerTop}px`; }
    else { layers = `url('${tile.url}')`; patternSize = '650px auto'; patternPosition = `${offsetX}px ${offsetY}px`; }
    layer.style.setProperty('--pattern-image', layers);
    layer.style.setProperty('--pattern-size', patternSize);
    layer.style.setProperty('--pattern-position', patternPosition);
    layer.style.setProperty('--pattern-color', '#686868');
    layer.style.setProperty('--pattern-blend', 'screen');
  }
}

function scheduleAlignment() {
  if (!animationFrame) animationFrame = requestAnimationFrame(alignPatterns);
}

function update() {
  root.style.setProperty('--nav-offset', `${options.offset.value}px`);
  root.style.setProperty('--icon-gray', String(Number(options.gray.value) / 100));
  root.style.setProperty('--pattern-fill', String(Number(options.fill.value) / 100));
  root.style.setProperty('--gradient-width', `${options.gradient.value}%`);
  controls.querySelector('#offset-value').value = `${options.offset.value} px`;
  controls.querySelector('#gray-value').value = `${options.gray.value}%`;
  controls.querySelector('#fill-value').value = `${options.fill.value}%`;
  controls.querySelector('#gradient-value').value = `${options.gradient.value}%`;
  root.style.setProperty('--rail-color', railColors[options.page.value]);
  for (const button of buttons) button.dataset.treatment = options.treatment.value;
  document.querySelectorAll('.nav-model-label').forEach(label => { label.hidden = !options.labels.checked; });
  try { localStorage.setItem(PREFS_KEY, JSON.stringify({source: options.source.value, page: options.page.value, offset: options.offset.value, gray: options.gray.value, fill: options.fill.value, gradient: options.gradient.value, treatment: options.treatment.value, labels: options.labels.checked, selected})); } catch { /* The controls remain functional without saved preview preferences. */ }
  scheduleAlignment();
}

buttons.forEach(button => button.addEventListener('click', () => {
  setSelected(button.dataset.page);
  options.page.value = button.dataset.page;
  update();
}));
buttons.forEach(button => button.addEventListener('transitionend', event => { if (event.propertyName === 'transform') scheduleAlignment(); }));
Object.values(options).forEach(control => {
  control.addEventListener('input', update);
  control.addEventListener('change', update);
});
controls.querySelector('#reset').addEventListener('click', () => {
  options.source.value = 'page'; options.page.value = 'about'; options.offset.value = '48'; options.gray.value = '100';
  options.fill.value = '82'; options.gradient.value = '58'; options.treatment.value = 'pattern'; options.labels.checked = true;
  setSelected('about'); update();
});
window.addEventListener('resize', scheduleAlignment, { passive: true });
window.addEventListener('scroll', scheduleAlignment, { passive: true });
setSelected(selected);
update();
