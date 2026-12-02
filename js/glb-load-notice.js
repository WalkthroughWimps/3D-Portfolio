import {localPreferences} from '../_7-shared-scripts/local-preferences.js';

const SETTING_KEY = 'GLB_LOAD_NOTICE_ENABLED';
const SETTING_EVENT = 'glb-load-notice-setting-change';
const installedLoaders = new WeakSet();
let notice = null;
let hideTimer = 0;

export function isGlbLoadNoticeEnabled() {
  // Off unless switched on from the Debug panel.
  return localPreferences.getItem(SETTING_KEY) === '1';
}

function hideGlbLoadNotice() {
  if (hideTimer) clearTimeout(hideTimer);
  hideTimer = 0;
  if (notice) notice.hidden = true;
}

export function setGlbLoadNoticeEnabled(enabled) {
  const value = Boolean(enabled);
  localPreferences.setItem(SETTING_KEY, value ? '1' : '0');
  if (!value) hideGlbLoadNotice();
  window.dispatchEvent(new CustomEvent(SETTING_EVENT, {detail: {enabled: value}}));
  return value;
}

function getNotice() {
  if (notice?.isConnected) return notice;
  notice = document.createElement('div');
  notice.id = 'glb-load-notice';
  notice.className = 'glb-load-notice';
  notice.setAttribute('role', 'status');
  notice.setAttribute('aria-live', 'polite');
  notice.setAttribute('aria-atomic', 'true');
  notice.textContent = 'LOAD';

  const style = document.createElement('style');
  style.textContent = `
    .glb-load-notice {
      position: fixed;
      z-index: 2147483647;
      top: 12px;
      left: 50%;
      transform: translateX(-50%);
      padding: .45rem 1rem;
      border: 1px solid rgba(221, 190, 133, .8);
      border-radius: 999px;
      background: rgba(7, 20, 34, .9);
      box-shadow: 0 3px 16px rgba(0, 0, 0, .42), inset 0 0 0 1px rgba(255,255,255,.08);
      color: #f4dfb6;
      font: 700 1rem/1.2 system-ui, sans-serif;
      letter-spacing: .22em;
      text-indent: .22em;
      pointer-events: none;
    }
    .glb-load-notice[hidden] { display: none !important; }
  `;
  document.head.append(style);
  document.body.append(notice);
  return notice;
}

export function announceGlbLoaded() {
  if (!isGlbLoadNoticeEnabled() || !document.body) return;
  const element = getNotice();
  element.hidden = false;
  if (hideTimer) clearTimeout(hideTimer);
  hideTimer = window.setTimeout(hideGlbLoadNotice, 2000);
}

export function installGlbLoadNotice(GLTFLoaderClass) {
  const prototype = GLTFLoaderClass?.prototype;
  if (!prototype || installedLoaders.has(prototype)) return;
  installedLoaders.add(prototype);

  const load = prototype.load;
  if (typeof load === 'function') {
    prototype.load = function loadWithNotice(url, onLoad, onProgress, onError) {
      const pathname = String(url).split(/[?#]/, 1)[0];
      const track = /\.glb$/i.test(pathname);
      return load.call(this, url, (...args) => {
        if (track) announceGlbLoaded();
        return onLoad?.(...args);
      }, onProgress, onError);
    };
  }

  const parseAsync = prototype.parseAsync;
  if (typeof parseAsync === 'function') {
    prototype.parseAsync = function parseAsyncWithNotice(...args) {
      return parseAsync.apply(this, args).then(gltf => {
        announceGlbLoaded();
        return gltf;
      });
    };
  }
}

window.addEventListener(SETTING_EVENT, event => {
  if (!event.detail?.enabled) hideGlbLoadNotice();
});

window.addEventListener('storage', event => {
  if (event.key === SETTING_KEY && event.newValue === '0') hideGlbLoadNotice();
});
