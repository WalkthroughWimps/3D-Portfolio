import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const context = {};
const source = readFileSync(new URL('../_7-shared-scripts/core/projected-overlap-ui.js', import.meta.url), 'utf8')
  .replaceAll('export function', 'function');
vm.runInNewContext(`${source}\nglobalThis.createProjectedOverlapUi = createProjectedOverlapUi; globalThis.projectModelBounds = projectModelBounds;`, context);
const { createProjectedOverlapUi, projectModelBounds, projectObjectBounds, projectObjectFootprint } = context;

function target(rect) {
  const attrs = new Map();
  return { style: {}, inert: false, isConnected: true, rect,
    getBoundingClientRect() { return this.rect; },
    getAttribute(name) { return attrs.has(name) ? attrs.get(name) : null; },
    setAttribute(name, value) { attrs.set(name, value); }, removeAttribute(name) { attrs.delete(name); },
    contains() { return false; } };
}

test('projected overlap hides only intersecting targets, holds through hysteresis, and restores styles', () => {
  const first = target({left: 10, right: 30, top: 10, bottom: 30});
  const second = target({left: 80, right: 100, top: 10, bottom: 30});
  first.style.position = 'absolute'; first.style.left = '5px'; first.style.top = '7px';
  const root = {activeElement: null, body: {}, defaultView: {matchMedia: () => ({matches: false})}};
  const overlap = createProjectedOverlapUi({root, targets: [first, second], hysteresis: 10});

  overlap.update({left: 0, right: 20, top: 0, bottom: 20});
  assert.equal(first.inert, true);
  assert.equal(first.style.left, '-10000px');
  assert.equal(second.inert, false);
  overlap.update({left: 40, right: 60, top: 0, bottom: 20});
  assert.equal(first.inert, true, 'hysteresis retains hidden state near the edge');
  overlap.update({left: 50, right: 70, top: 0, bottom: 20});
  assert.equal(first.inert, false);
  assert.equal(first.style.position, 'absolute');
  assert.equal(first.style.left, '5px');
  assert.equal(first.style.top, '7px');
  overlap.update({left: 0, right: 20, top: 0, bottom: 20});
  overlap.dispose();
  assert.equal(first.inert, false);
  assert.equal(first.getAttribute('aria-hidden'), null);
});

test('null projection restores hidden controls and dispose is safe repeatedly', () => {
  const node = target({left: 0, right: 20, top: 0, bottom: 20});
  const overlap = createProjectedOverlapUi({root: {activeElement: null, body: {}, defaultView: {}}, targets: [node]});
  overlap.update({left: 0, right: 10, top: 0, bottom: 10});
  overlap.update(null);
  assert.equal(node.inert, false);
  overlap.dispose(); overlap.dispose();
});

test('a tilted model clears only controls inside its outline and preserves their layout during motion', () => {
  const identity = { elements: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] };
  const tilt = Math.SQRT1_2;
  const matrixWorld = { elements: [tilt, -tilt, 0, 0, tilt, tilt, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] };
  const camera = { matrixWorldInverse: identity, projectionMatrix: identity, near: 1 };
  const model = { isMesh: true, matrixWorld, material: { visible: true }, geometry: {
    boundingBox: { min: { x: -1, y: -.08, z: -3 }, max: { x: 1, y: .08, z: -2 } }
  } };
  const viewport = { left: 0, top: 0, width: 100, height: 100 };
  const footprint = projectObjectFootprint(model, camera, viewport);
  const first = target({ left: 17, right: 27, top: 17, bottom: 27 });
  const right = target({ left: 75, right: 85, top: 17, bottom: 27 });
  first.style.left = '17px';
  const win = { getComputedStyle: node => ({ translate: node.shift || 'none' }) };
  const controller = createProjectedOverlapUi({ root: { activeElement: null, body: {}, defaultView: win },
    targets: [first, right], motion: true });
  controller.update(footprint);
  assert.equal(first.inert, true);
  assert.equal(first.style.left, '17px');
  assert.equal(first.getAttribute('data-projected-overlap-hidden'), '');
  assert.equal(right.inert, false, 'the empty corner of the box is clear');

  first.shift = '0px -24px';
  first.rect = { left: 17, right: 27, top: -7, bottom: 3 };
  controller.update(footprint);
  assert.equal(first.inert, true, 'measure the resting hit box while hidden');
  controller.update(null);
  assert.equal(first.inert, false);
  assert.equal(first.getAttribute('data-projected-overlap-hidden'), null);
  controller.dispose();
  assert.equal(first.getAttribute('data-projected-overlap-motion'), null);
});

test('projectModelBounds transforms local bounds, clips the viewport, and clips near-plane crossings', () => {
  const identity = { elements: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] };
  const camera = { matrixWorldInverse: identity, projectionMatrix: identity, near: 1 };
  assert.deepEqual(JSON.parse(JSON.stringify(projectModelBounds({ min: {x:-.5,y:-.5,z:-4}, max: {x:.5,y:.5,z:-3} }, camera,
    {left:10, top:20, width:100, height:80}))), {left:35, right:85, top:40, bottom:80});
  assert.deepEqual(JSON.parse(JSON.stringify(projectModelBounds({ min: {x:-4,y:-1,z:-3}, max: {x:4,y:1,z:-2} }, camera,
    {left:0, top:0, width:100, height:100}))), {left:0, right:100, top:0, bottom:100});
  const clipped = projectModelBounds({ min: {x:-.1,y:-.1,z:-2}, max: {x:.1,y:.1,z:-.5} }, camera,
    {left:5, top:7, width:50, height:40});
  assert.ok(clipped.right - clipped.left < 50, 'near-plane clipping should not expand to the full viewport');
  const translated = projectModelBounds({ min: {x:-.2,y:-.2,z:-4}, max: {x:.2,y:.2,z:-3} }, camera,
    {left:0, top:0, width:100, height:100}, {elements:[1,0,0,0, 0,1,0,0, 0,0,1,0, .5,0,0,1]});
  assert.deepEqual(JSON.parse(JSON.stringify(translated)), {left:65, right:85, top:40, bottom:60});
  assert.equal(projectModelBounds({ min: {x:0,y:0,z:1}, max: {x:1,y:1,z:2} }, camera,
    {left:0, top:0, width:100, height:100}), null);
});

test('targets can be added after mount, external placement survives restore, and video presentation suspends hiding', () => {
  const attrs = new Map();
  const win = {listeners:new Map(), addEventListener(type, callback) { this.listeners.set(type, callback); },
    removeEventListener(type) { this.listeners.delete(type); }, queueMicrotask};
  const root = {activeElement:null, body:{dataset:{}}, defaultView:win,
    querySelectorAll() { return [node]; }};
  const node = target({left:0,right:20,top:0,bottom:20});
  node.getAttribute = name => attrs.has(name) ? attrs.get(name) : null;
  node.setAttribute = (name, value) => attrs.set(name, value);
  node.removeAttribute = name => attrs.delete(name);
  const overlap = createProjectedOverlapUi({root});
  overlap.update({left:0,right:10,top:0,bottom:10});
  overlap.setTargets('.top-controls');
  assert.equal(node.inert, true);
  node.style.left = '22px'; // another owner took over placement while hidden
  overlap.update(null);
  assert.equal(node.style.left, '22px');
  overlap.update({left:0,right:10,top:0,bottom:10});
  win.listeners.get('site:video-presentation-change')({detail:{source:'videos',active:true}});
  root.body.dataset.videoPresentation = 'active';
  assert.equal(node.inert, false);
  win.listeners.get('site:video-presentation-change')({detail:{source:'games',active:true}});
  win.listeners.get('site:video-presentation-change')({detail:{source:'videos',active:false}});
  assert.equal(node.inert, false, 'one source stopping must not resume while another is active');
  win.listeners.get('site:video-presentation-change')({detail:{source:'games',active:false}});
  delete root.body.dataset.videoPresentation;
  return Promise.resolve().then(() => {
    assert.equal(node.inert, true);
    overlap.dispose();
    assert.equal(win.listeners.size, 0);
  });
});

test('constructor resolves selector and resolver targets after mounting', () => {
  const node = target({left:0,right:20,top:0,bottom:20});
  const root = {activeElement:null, body:{dataset:{}}, defaultView:{}, querySelectorAll:()=>[node]};
  const overlap = createProjectedOverlapUi({root, targets:'.page-controls'});
  overlap.update({left:0,right:10,top:0,bottom:10});
  assert.equal(node.inert, true);
  overlap.setTargets(() => [node]);
  overlap.dispose();
  assert.equal(node.inert, false);
});

test('styles are snapshotted immediately before hiding and focused targets wait until focus leaves', () => {
  const node = target({left:0,right:20,top:0,bottom:20});
  const child = {isConnected:true, blurCalled:false, blur() { this.blurCalled = true; }};
  node.contains = value => value === node || value === child;
  const root = {activeElement:child, body:{}, defaultView:{}};
  const overlap = createProjectedOverlapUi({root, targets:[node]});

  node.style.position = 'absolute'; node.style.left = '18px'; node.style.top = '22px';
  node.style.transition = 'opacity 1s'; node.inert = true; node.setAttribute('aria-hidden', 'false');
  overlap.update({left:0,right:10,top:0,bottom:10});
  assert.equal(node.style.left, '18px', 'do not move a target while it contains keyboard focus');
  assert.equal(child.blurCalled, false, 'leave focus in place');

  root.activeElement = root.body;
  overlap.update({left:0,right:10,top:0,bottom:10});
  assert.equal(node.inert, true);
  assert.equal(node.style.left, '-10000px');
  overlap.update(null);
  assert.equal(node.style.position, 'absolute');
  assert.equal(node.style.left, '18px');
  assert.equal(node.style.top, '22px');
  assert.equal(node.style.transition, 'opacity 1s');
  assert.equal(node.inert, true);
  assert.equal(node.getAttribute('aria-hidden'), 'false');
  overlap.dispose();
});

test('projectObjectBounds unions visible opaque mesh bounds and caches geometry boxes', () => {
  const identity = {elements:[1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1]};
  const camera = {matrixWorldInverse:identity, projectionMatrix:identity, near:1};
  let computes = 0;
  const mesh = (x, {visible=true, transparent=false, colorWrite=true}={}) => ({isMesh:true, visible, matrixWorld:identity,
    material:{visible:true, transparent, opacity:1, colorWrite}, geometry:{boundingBox:null,
      computeBoundingBox() { computes++; this.boundingBox={min:{x:x-.1,y:-.1,z:-3},max:{x:x+.1,y:.1,z:-2}}; }}});
  const object = {updateWorldMatrix(){}, traverse(callback) { callback(this); callback(mesh(0)); callback(mesh(.5));
    callback(mesh(0,{visible:false})); callback(mesh(0,{transparent:true})); callback(mesh(0,{colorWrite:false})); }};
  const rect = projectObjectBounds(object, camera, {left:0,top:0,width:100,height:100});
  assert.deepEqual(Object.fromEntries(Object.entries(rect).map(([key, value]) => [key, Math.round(value * 100) / 100])),
    {left:45,right:80,top:45,bottom:55});
  assert.equal(computes, 2, 'only included mesh geometry boxes are computed and cached');
});

test('restoring a target emits a scoped positioning event without a header layout event', () => {
  const node = target({left:0,right:20,top:0,bottom:20});
  node.style.left = '0px';
  const win = {listeners:new Map(), CustomEvent:class { constructor(type, init) { this.type=type; this.detail=init.detail; } },
    addEventListener(type, callback) { this.listeners.set(type, callback); },
    removeEventListener(type) { this.listeners.delete(type); },
    dispatchEvent(event) { this.listeners.get(event.type)?.(event); }};
  win.addEventListener('site:overlap-control-restored', () => { node.style.left = '168px'; });
  let headerLayoutEvents = 0;
  win.addEventListener('site:header-layout-change', () => { headerLayoutEvents++; });
  const overlap = createProjectedOverlapUi({root:{activeElement:null,body:{},defaultView:win}, targets:[node]});
  overlap.update({left:0,right:10,top:0,bottom:10});
  assert.equal(node.style.left, '-10000px');
  overlap.update(null);
  assert.equal(node.style.left, '168px', 'positioning owner recalculates after the control returns');
  assert.equal(headerLayoutEvents, 0, 'restore does not trigger unrelated layout consumers');
  overlap.dispose();
});
