import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const source = await readFile(new URL('../_7-shared-scripts/core/panel-viewport.js', import.meta.url), 'utf8');
const { panelViewport } = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);

test('navigation-aware centering uses the area between the rail and an open drawer', () => {
  const canvas = { getBoundingClientRect: () => ({ left: 0, right: 800, top: 0, bottom: 600, width: 800, height: 600 }) };
  const rail = { rect: { left: 0, right: 150, top: 100, bottom: 600, width: 150, height: 500 }, getBoundingClientRect() { return this.rect; } };
  const drawer = { rect: { left: 700, right: 800, top: 0, bottom: 600, width: 100, height: 600 }, getBoundingClientRect() { return this.rect; } };
  const oldDocument = globalThis.document, oldStyle = globalThis.getComputedStyle;
  globalThis.document = { querySelector: selector => selector.startsWith('.nav-wrap') ? rail : selector.endsWith('--right') ? drawer : null };
  globalThis.getComputedStyle = () => ({ display: 'block' });
  try {
    assert.deepEqual(panelViewport(canvas, { includeNavigation: true }), { left: 150, right: 700, width: 800, offsetX: -25 });
    assert.equal(panelViewport(canvas).offsetX, 50);
    rail.rect = { left: -150, right: 0, top: 100, bottom: 600, width: 150, height: 500 };
    assert.equal(panelViewport(canvas, { includeNavigation: true }).offsetX, 50);
    rail.rect = { left: 0, right: 800, top: 0, bottom: 80, width: 800, height: 80 };
    assert.equal(panelViewport(canvas, { includeNavigation: true }).offsetX, 50);
  } finally {
    globalThis.document = oldDocument;
    globalThis.getComputedStyle = oldStyle;
  }
});
