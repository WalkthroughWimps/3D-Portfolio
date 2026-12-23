import test from 'node:test';
import assert from 'node:assert/strict';
import { installTablePointer } from '../_3-graphics/shelf/tabletop-pointer.mjs';
import { Tabletop } from '../_3-graphics/shelf/tabletop-model.mjs';

function setup() {
  const element = Object.assign(new EventTarget(), { style: {}, setPointerCapture() {} });
  const log = []; let drag = null, hit = null, camera = true;
  const input = installTablePointer({ element, ready: () => true, getHit: () => hit, getDrag: () => drag,
    startDrag: e => { drag = { pointer: e.pointerId }; }, moveDrag: () => log.push('move'),
    endDrag: (e, click) => { drag = null; log.push(click ? 'click' : 'drop'); }, cancelDrag: () => { drag = null; log.push('cancel'); },
    select: id => log.push(`select:${id}`), rightClick: id => log.push(`right:${id}`), setCameraEnabled: on => { camera = on; } });
  const send = (type, values) => element.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), { pointerId: 1, clientX: 0, clientY: 0, buttons: 0, button: 0, ...values }));
  return { log, input, send, over: id => { hit = id ? { body: { id } } : null; }, camera: () => camera };
}

test('left click acts at once, and pauses the camera only while a piece is held', () => {
  const t = setup(); t.over('deck');
  t.send('pointerdown', { buttons: 1 }); assert.equal(t.camera(), false);
  t.send('pointerup', {}); assert.equal(t.camera(), true);
  assert.deepEqual(t.log, ['select:deck', 'click']);
});

test('right click flips, but a right drag over a card only turns the view', () => {
  const t = setup(); t.over('deck');
  t.send('pointerdown', { button: 2, buttons: 2 }); t.send('pointerup', { button: 2 });
  t.send('pointerdown', { button: 2, buttons: 2 }); assert.equal(t.camera(), true);
  t.send('pointermove', { buttons: 2, clientX: 40 }); t.send('pointerup', { button: 2, clientX: 40 });
  assert.deepEqual(t.log, ['select:deck', 'right:deck', 'select:deck']);
});

test('empty clicks clear the selection and a second finger cannot steal a drag', () => {
  const t = setup(); t.send('pointerdown', { buttons: 1 }); t.send('pointerup', {});
  t.over('piece'); t.send('pointerdown', { buttons: 1 }); t.send('pointerdown', { pointerId: 2, buttons: 1 });
  t.send('pointerup', { pointerId: 2 }); t.send('pointermove', { buttons: 1, clientX: 20 }); t.input.cancel();
  assert.deepEqual(t.log, ['select:', 'select:piece', 'move', 'cancel']);
});

test('cards dropped on a matching pile go on top; other families are refused', () => {
  const table = new Tabletop({ mode: 'manor', board: { width: 8, height: 6 }, colors: [], decks: [{ id: 'a', label: 'A', cards: ['1', '2', '3'] }, { id: 'b', label: 'B', cards: ['1'] }] });
  const [a, b] = table.bodies.filter(body => body.kind === 'cards');
  const [card] = table.draw(a.id);
  assert.equal(table.addToPile(card.id, b.id), false);
  assert.equal(table.addToPile(card.id, a.id), true);
  assert.deepEqual(a.cards, ['a:1', 'a:2', 'a:3']);
  assert.equal(table.get(card.id), undefined);
});
