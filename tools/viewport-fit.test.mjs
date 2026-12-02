import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

// The module's runtime imports need a browser; the framing math is pure.
const source = (await readFile(new URL('../_7-shared-scripts/scene/viewport-fit.js', import.meta.url), 'utf8'))
  .replace(/^import .*$/gm, '')
  .replace(/^/, 'const prefersReducedMotion = () => false; const panelViewport = () => ({ width: 0 });\n');
const fit = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);

const close = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) <= eps * Math.max(1, Math.abs(a), Math.abs(b)), `${a} != ${b}`);
const perspective = (aspect, fovY = 50, offX = 0, offY = 0) => {
  const t = 1 / Math.tan(fovY * Math.PI / 360), e = new Array(16).fill(0);
  e[0] = t / aspect; e[5] = t; e[8] = offX; e[9] = offY; e[10] = -1; e[11] = -1; e[14] = -.2;
  return e;
};

test('pixel framing round-trips through the projection elements', () => {
  const rect = { left: 30, top: 10, width: 800, height: 450 };
  const e = perspective(800 / 450, 40, .1, -.2), copy = e.slice();
  fit.writeFraming(copy, fit.framingFromMatrix(e, rect), rect);
  for (const i of [0, 5, 8, 9]) close(copy[i], e[i]);
});

test('a camera with the wrong aspect is shown without stretch', () => {
  const rect = { left: 0, top: 0, width: 420, height: 330 };
  const page = fit.framingFromMatrix(perspective(16 / 9), rect);
  assert.ok(Math.abs(page.sx - page.sy) > 1);
  const shown = fit.targetFraming(page, rect, null);
  close(shown.sx, shown.sy);
  close(shown.ox, 210);
});

test('narrower than the reference aspect zooms out uniformly about the center', () => {
  const rect = { left: 0, top: 0, width: 400, height: 400 };
  const page = fit.framingFromMatrix(perspective(1), rect);
  const shown = fit.targetFraming(page, rect, 16 / 9);
  close(shown.sx / page.sx, 9 / 16);
  close(shown.sy / page.sy, 9 / 16);
  close(shown.ox, 200); close(shown.oy, 200);
  const wide = { left: 0, top: 0, width: 1600, height: 900 };
  const unchanged = fit.targetFraming(fit.framingFromMatrix(perspective(16 / 9), wide), wide, 16 / 9);
  close(unchanged.sx, fit.framingFromMatrix(perspective(16 / 9), wide).sx);
});

test('blending keeps equal scales equal and reaches both ends', () => {
  const from = { sx: 100, ox: 50, sy: 100, oy: 40 }, to = { sx: 400, ox: 250, sy: 400, oy: 140 };
  for (const k of Object.keys(from)) close(fit.blendFraming(from, to, 0)[k], from[k]);
  for (const k of Object.keys(to)) close(fit.blendFraming(from, to, 1)[k], to[k]);
  const mid = fit.blendFraming(from, to, .5);
  close(mid.sx, 200); close(mid.sx, mid.sy); close(mid.ox, 150);
});

test('shown NDC converts back to page NDC', () => {
  const camera = { userData: { viewportFit: { ax: .5, bx: .1, ay: .5, by: -.2 } } };
  const ndc = fit.toPageNdc(camera, { x: .5 * .4 + .1, y: .5 * -.6 - .2 });
  close(ndc.x, .4); close(ndc.y, -.6);
});

test('a drawer narrows the fit to the visible strip and scales about its center', () => {
  const rect = { left: 0, top: 0, width: 1200, height: 800 };
  const page = { sx: 400, ox: 800, sy: 400, oy: 400 };
  const strip = { left: 400, right: 1200 };
  const t = fit.targetFraming(page, rect, 1.5, strip);
  assert.ok(Math.abs(t.sx - 400 * (1 / 1.5)) < 1e-9);
  assert.ok(Math.abs(t.ox - 800) < 1e-9);
});
