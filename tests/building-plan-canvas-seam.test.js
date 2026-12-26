import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';

import {
  cancelLengthEdit,
  closeQuestion,
  fieldKey,
  fieldLeft,
  fieldTyped,
  moveView,
  openQuestion,
  planText,
  planTextParts,
  questionPointer,
  stopViewMotion,
  updateLengthTip,
  VIEW_MOTION_MS,
} from '../src/building-plan/canvas/internals.js';

// What the shared plan code asks of the screen around it (`canvas/index.js`), on a canvas object
// with no page at all: the web's answers are form0-react's `plan-page.js`.

/** A canvas object at 2x zoom, panned by (5, 5); what it is told, asked and shown is kept. */
function planCanvas(own = {}) {
  const told = [];
  const asked = [];
  const frames = new Map();
  let frame = 0;
  return {
    told,
    asked,
    frames,
    tell: (name, detail) => told.push([name, detail]),
    setCursor: (name) => asked.push(['cursor', name]),
    holdPointer: (id) => asked.push(['hold', id]),
    releasePointer: (id) => asked.push(['release', id]),
    nextFrame: (callback) => (frames.set(++frame, callback), frame),
    cancelFrame: (id) => frames.delete(id),
    lessMotion: () => false,
    zoomLevel: 2,
    panOffset: { x: 5, y: 5 },
    getViewSize: () => ({ width: 600, height: 400 }),
    px: (value) => value / 2,
    worldToScreen: (point) => ({ x: point.x * 2 + 5, y: point.y * 2 + 5 }),
    render() {},
    updateCursor() {},
    updateStatusLine() {},
    notifyZoomChange() {},
    ...own,
  };
}

const runFrames = (canvas, time) => {
  const due = [...canvas.frames.values()];
  canvas.frames.clear();
  for (const callback of due) callback(time);
};

/** A length being typed, as `LengthEdit` holds it; `done`: whether applying it works. */
function typedLength(done = true) {
  const calls = [];
  return {
    calls,
    key: 'a',
    measure: 'length',
    text: '1.00',
    status: 'ready',
    canSwap: true,
    value: 1,
    type: (text) => calls.push(`type ${text}`),
    apply: async () => (calls.push('apply'), done),
    cancel: () => calls.push('cancel'),
  };
}
const typing = (edit) =>
  planCanvas({ lengthEdit: edit, lengthEditAnchor: { x: 10, y: 20 }, lengthPills: [] });

test('a typed length: the field is told what to show, once per change, and null when it ends', () => {
  const canvas = typing(typedLength());
  fieldTyped(canvas, '1.2');
  fieldTyped(canvas, '1.2');
  clearTimeout(canvas.lengthPreviewTimer);
  assert.deepEqual(canvas.told, [
    ['lengthField', { key: 'a', text: '1.2', status: 'ready', imperial: false, x: 25, y: 45 }],
  ]);
  cancelLengthEdit(canvas);
  assert.equal(canvas.told.length, 2);
  assert.deepEqual(canvas.told[1], ['lengthField', null]);
});

test("the field's keys on a typed length: Enter applies, Tab goes on, Esc cancels", async () => {
  for (const [key, shift, calls, step] of [
    ['Enter', false, ['type 1.00', 'apply'], null],
    ['Tab', false, ['type 1.00', 'apply'], 1],
    ['Tab', true, ['type 1.00', 'apply'], -1],
    ['Escape', false, ['cancel'], null],
  ]) {
    const edit = typedLength();
    const canvas = typing(edit);
    await fieldKey(canvas, key, shift);
    assert.deepEqual(edit.calls, calls, key);
    assert.equal(canvas.lengthEdit, null, key);
    assert.equal(canvas.pendingLengthStep?.step ?? null, step, key);
  }
});

test('the field left: a length that can be applied is, one that is refused is dropped', async () => {
  const kept = typedLength();
  await fieldLeft(typing(kept));
  assert.deepEqual(kept.calls, ['type 1.00', 'apply']);
  const refused = { ...typedLength(), status: 'refused' };
  const canvas = typing(refused);
  await fieldLeft(canvas);
  assert.ok(!refused.calls.includes('apply'));
  assert.equal(canvas.lengthEdit, null);
});

test("a tooltip's box is from the canvas's top left", () => {
  const pill = { centre: { x: 100, y: 100 }, angle: 0, width: 40, height: 18, dimension: {} };
  const canvas = planCanvas({
    mode: 'select',
    readOnly: false,
    controller: { previewLength() {}, scope: { roomId: 'r' }, canEdit: () => true },
    lengthPills: [{ ...pill, dimension: { id: 'fixed', ends: null } }],
  });
  updateLengthTip(canvas, { x: 101, y: 100 });
  updateLengthTip(canvas, { x: 102, y: 100 });
  updateLengthTip(canvas, null);
  assert.deepEqual(canvas.told, [
    [
      'tooltip',
      {
        text: planText('plan.length.readOnly'),
        box: { left: 185, top: 196, right: 225, bottom: 214, width: 40, height: 18 },
      },
    ],
    ['tooltip', null],
  ]);
});

test('a plan question: a drag pans, its pointer held until released; other buttons do nothing', () => {
  const canvas = planCanvas({ walls: [{ id: 'w' }], selection: { collection: 'walls', id: 'w' } });
  const at = (x, y, more) => ({ pointerId: 7, button: 0, x, y, ...more });
  assert.equal(questionPointer(canvas, 'down', at(0, 0)), false);
  openQuestion(canvas);
  assert.equal(questionPointer(canvas, 'down', at(10, 10, { button: 2 })), true);
  assert.equal(canvas.questionPan ?? null, null);
  questionPointer(canvas, 'down', at(10, 10));
  questionPointer(canvas, 'move', at(90, 90, { pointerId: 8 }));
  questionPointer(canvas, 'move', at(40, 30));
  questionPointer(canvas, 'up', at(40, 30));
  assert.deepEqual(canvas.panOffset, { x: 35, y: 25 });
  assert.deepEqual(canvas.asked, [
    ['cursor', 'grab'],
    ['hold', 7],
    ['cursor', 'grabbing'],
    ['release', 7],
    ['cursor', 'grab'],
  ]);
  closeQuestion(canvas);
  assert.deepEqual(canvas.selection, { collection: 'walls', id: 'w' });
});

test('the view glides over frames, stops where it is, and moves at once with less motion', () => {
  const target = { zoom: 2, pan: { x: 105, y: 5 } };
  const canvas = planCanvas();
  moveView(canvas, target);
  runFrames(canvas, 1000);
  assert.deepEqual(canvas.panOffset, { x: 5, y: 5 });
  runFrames(canvas, 1000 + VIEW_MOTION_MS / 2);
  assert.ok(Math.abs(canvas.panOffset.x - 55) < 1e-9);
  stopViewMotion(canvas);
  assert.equal(canvas.frames.size, 0);
  moveView(canvas, target);
  runFrames(canvas, 0);
  runFrames(canvas, VIEW_MOTION_MS);
  assert.deepEqual(canvas.panOffset, target.pan);
  assert.equal(canvas.frames.size, 0);
  const still = planCanvas({ lessMotion: () => true });
  moveView(still, target);
  assert.deepEqual(still.panOffset, target.pan);
  assert.equal(still.frames.size, 0);
});

test('every text the shared code names has its words', () => {
  const folder = new URL('../src/building-plan/canvas/', import.meta.url);
  const files = readdirSync(folder, { recursive: true }).filter((name) => name.endsWith('.js'));
  const keys = files
    .filter((name) => name !== 'plan-text.js')
    .flatMap((name) => readFileSync(new URL(name, folder), 'utf8').match(/'plan\.[\w.]+'/g) || [])
    .map((key) => key.slice(1, -1))
    // Compared with, not said: the start of a family of keys.
    .filter((key) => key !== 'plan.status.length');
  assert.ok(keys.length > 15);
  for (const key of keys) assert.notEqual(planText(key), key, key);
  assert.deepEqual(planTextParts('plan.status.lineTyping'), [
    { key: 'enter' },
    { text: ' draws · ' },
    { key: 'esc' },
    { text: ' cancels' },
  ]);
});
