import assert from 'node:assert/strict';
import test from 'node:test';

import { bandAlong, outlineAround } from '../src/building-plan/canvas/internals.js';
import { show } from './fixtures/building-plan-canvas-shown.js';

// The strip that marks a selected wall or room: beside its faces, off the room, growing with the zoom
// between two limits.

const square = [
  { x: 0, y: 0 },
  { x: 100, y: 0 },
  { x: 100, y: 100 },
  { x: 0, y: 100 },
];
const rounded = (points) => points.map(({ x, y }) => [Math.round(x), Math.round(y)]);

test('a strip lies on the side of the wall that is not the room', () => {
  const inside = ({ x, y }) => x > 0 && x < 100 && y > 0 && y < 100;
  const top = [square[0], square[1]];
  const expected = [
    [0, 0],
    [100, 0],
    [100, -6],
    [0, -6],
  ];
  assert.deepEqual(rounded(bandAlong(top, 6, inside)[0]), expected);
  const turned = bandAlong([...top].reverse(), 6, inside)[0];
  assert.deepEqual(rounded(turned).sort(), [...expected].sort(), 'whichever way it runs');
  assert.deepEqual(bandAlong([square[0], square[0]], 6, inside), []);
});

test('around a room, sharp at its corners, whichever way it runs', () => {
  const around = [
    [-4, -4],
    [104, -4],
    [104, 104],
    [-4, 104],
  ];
  assert.deepEqual(rounded(outlineAround(square, 4)), around);
  const back = rounded(outlineAround([...square].reverse(), 4));
  assert.deepEqual(back.reverse(), around);
  // An L: its inner corner moves into the notch.
  const [a, b, , d] = square;
  const notch = [a, b, { x: 100, y: 40 }, { x: 40, y: 40 }, { x: 40, y: 100 }, d];
  assert.deepEqual(rounded(outlineAround(notch, 4))[3], [44, 44]);
});

test('a selected wall is marked with nothing cut out, growing with the zoom within limits', () => {
  const { view } = show();
  view.open({ roomId: view.rooms[0].id });
  const wall = view.walls.find((entry) => entry.roomId === view.rooms[0].id && entry.isBoundary);
  view.select({ collection: 'walls', id: wall.id });
  const accent = view.planTheme.accent;
  const widthAt = (zoom) => {
    view.setZoom(zoom);
    let path = [];
    const strips = [];
    const clips = [];
    const { measureText } = view.ctx;
    const ctx = {
      measureText,
      beginPath: () => (path = []),
      moveTo: (x, y) => path.push({ x, y }),
      lineTo: (x, y) => path.push({ x, y }),
      clip: () => clips.push(path),
      fill: () => ctx.fillStyle === accent && path.length === 4 && strips.push(path),
    };
    view.ctx = new Proxy(ctx, { get: (target, key) => target[key] ?? (() => {}) });
    view.render();
    assert.equal(clips.length, 0);
    const [a, , , d] = strips[0];
    return Math.hypot(d.x - a.x, d.y - a.y) * zoom;
  };
  // Six centimetres of the plan, as far as that is neither too thin to see nor too heavy.
  for (const [zoom, width] of [
    [0.3, 3],
    [1, 6],
    [2, 12],
    [4, 14],
  ])
    assert.ok(Math.abs(widthAt(zoom) - width) < 1e-6, `at ${zoom}: ${widthAt(zoom)}`);
});
