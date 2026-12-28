import assert from 'node:assert/strict';
import test from 'node:test';

import { draw3dNames } from '../src/building-plan/canvas/view-3d/view-3d-names.js';
import { DEFAULT_PLAN_THEME } from '../src/building-plan/canvas/index.js';

// The names over 3D, on a context that only has what a phone's has (form0-react-native's draw with
// `arcTo`, not with curves).

const CAMERA = { target: [0, 0, 0], turn: 0, tilt: 45, distance: 20, whole: 20 };
const PLACE = { camera: CAMERA, box: { width: 390, top: 60, height: 500 } };

function drawn(labels) {
  const said = [];
  const nothing = () => {};
  const ctx = Object.fromEntries(
    'save restore beginPath closePath moveTo lineTo arcTo fill stroke strokeText'
      .split(' ')
      .map((name) => [name, nothing])
  );
  Object.assign(ctx, {
    measureText: (text) => ({ width: text.length * 7 }),
    fillText: (text, x, y) => said.push({ text, x, y, color: ctx.fillStyle }),
  });
  draw3dNames(ctx, labels, PLACE, DEFAULT_PLAN_THEME);
  return said;
}
const room = (text, at) => ({ kind: 'room', id: text, text, at });

test('a room’s name is in the middle of its floor; the entry’s element over it, in the accent', () => {
  const [kitchen, wall] = drawn([
    { kind: 'subject', id: 'w', text: 'W2', at: [0, 0, 0] },
    room('Kitchen', [0, 0, 0]),
  ]);
  assert.deepEqual(kitchen, {
    text: 'Kitchen',
    x: 195,
    y: 310,
    color: DEFAULT_PLAN_THEME.labelMuted,
  });
  assert.equal(wall.text, 'W2');
  assert.ok(wall.y < kitchen.y);
  assert.equal(wall.color, DEFAULT_PLAN_THEME.accent);
});

test('of two names one over the other the nearer room’s is drawn; none behind the camera', () => {
  const names = (labels) => drawn(labels).map(({ text }) => text);
  assert.deepEqual(names([room('Far', [0, 0, -0.3]), room('Near', [0, 0, 0])]), ['Near']);
  assert.deepEqual(names([room('Far', [0, 0, -4]), room('Near', [0, 0, 0])]), ['Near', 'Far']);
  assert.deepEqual(names([room('Behind', [0, 0, 60])]), []);
});

test('what has no height says so', () => {
  const [{ text }] = drawn([{ kind: 'height_unknown', id: 'c', text: 'C1', at: [0, 0, 0] }]);
  assert.equal(text, 'C1 · height unknown');
});
