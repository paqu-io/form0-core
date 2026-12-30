import test from 'node:test';
import assert from 'node:assert/strict';
import { createBuildingPlanExample } from '../examples/building-plan/create-example.js';
import { BuildingPlanCanvasController, createBuildingPlanInteraction } from '../src/index.js';
import { NoScreen } from './helpers/no-screen.js';

// The small web items, 5 (agreed 2026-12-29): Shift while the end of a room beam or a free wall is
// dragged, or drawn, keeps it horizontal or vertical with the other end, however far the pointer
// is; without Shift it locks only when close, as before. 100 canvas units a metre: the 1 cm step is
// 1 unit. A 10 × 10 m room, a 30 × 30 column in it at (8, 8).
const square = [
  { x: 0, y: 0 },
  { x: 1000, y: 0 },
  { x: 1000, y: 1000 },
  { x: 0, y: 1000 },
];
const scene = {
  gridSize: 100,
  rooms: [{ id: 'a', vertices: square, rect: { x: 0, y: 0, width: 1000, height: 1000 } }],
  walls: [],
  columns: [{ id: 'c', roomId: 'a', centerU: 0.8, centerV: 0.8, width: 0.3, height: 0.3 }],
  beams: [],
};
const interaction = () => createBuildingPlanInteraction({ scene: () => scene });
const from = { x: 300, y: 300 };

for (const [what, snap] of [
  ['a free wall', (it, point, options) => it.snapFreeWallEnd(point, { roomId: 'a', ...options })],
  [
    'a beam',
    (it, point, options) => it.snapBeamEnd(point, { roomId: 'a', width: 0.2, ...options }),
  ],
]) {
  test(`${what}'s end with Shift: the nearer of horizontal and vertical, on the step`, () => {
    const it = interaction();
    const free = snap(it, { x: 520.4, y: 380.2 }, { from });
    assert.deepEqual(free, { x: 520, y: 380 });
    assert.deepEqual(snap(it, { x: 520.4, y: 380.2 }, { from, level: true }), { x: 520, y: 300 });
    assert.deepEqual(snap(it, { x: 380.2, y: 520.4 }, { from, level: true }), { x: 300, y: 520 });
    assert.deepEqual(snap(it, { x: 90.3, y: 120.8 }, { from, level: true }), { x: 90, y: 300 });
  });

  test(`${what}'s end with Shift: still pulled along its line, not off it`, () => {
    // Beside the column's left side (785), far above it.
    const lined = snap(interaction(), { x: 782, y: 420 }, { from, level: true });
    assert.deepEqual(lined, { x: 785, y: 300 });
    // With Alt too: no pull, still level.
    const alone = snap(interaction(), { x: 782, y: 420 }, { from, level: true, bypass: true });
    assert.deepEqual(alone, { x: 782, y: 300 });
  });

  test(`${what}'s end with Shift, pointed out of the room: on the face its line meets`, () => {
    const it = interaction();
    // Where it last fitted without Shift is off the line: it isn't gone back towards.
    snap(it, { x: 700, y: 500 }, { from });
    assert.deepEqual(snap(it, { x: 1400, y: 700 }, { from, level: true }), { x: 1000, y: 300 });
  });
}

/** The example's Bedroom, 5 × 3 m, open; a mouse on it, in metres. */
function open() {
  const f = createBuildingPlanExample();
  let record = f.record;
  const controller = new BuildingPlanCanvasController({
    meta: f.meta,
    readRecord: () => record,
    writeRecord: (next) => ((record = next), true),
  });
  const view = new NoScreen({ controller });
  view.open({ roomId: view.rooms[0].id });
  const event = (x, y, keys = {}) => ({
    pointerId: 1,
    pointerType: 'mouse',
    button: 0,
    ...view.worldToScreen({ x: x * 100, y: y * 100 }),
    shiftKey: false,
    altKey: false,
    ...keys,
  });
  return {
    view,
    press: (...at) => view.pointerDown(event(...at)),
    move: (...at) => (view.pointerMove(event(...at)), view.flushPointerMove()),
    release: (...at) => view.pointerUp(event(...at)),
    key: (key, down) => view.dragKey({ key, shiftKey: key === 'Shift' && down, altKey: false }),
  };
}

const SHIFT = { shiftKey: true };

test('a beam drawn by a drag, then its end dragged: Shift levels it at once, and lets it go', async () => {
  const { view, press, move, release, key } = open();
  view.setTool('draw-beam');
  await press(1, 1);
  move(3, 1.8);
  assert.equal(view.beamDraft.current.y, 180);
  assert.equal(view.statusTextKey(), 'plan.status.endKeys.m');
  assert.equal(key('Shift', true), true);
  assert.deepEqual(view.beamDraft.current, { x: 300, y: 100 });
  await release(3, 1.8, SHIFT);
  const drawn = view.beams.at(-1);
  assert.equal(drawn.startV, drawn.endV);

  view.setTool('select');
  view.select({ collection: 'beams', id: drawn.id });
  view.render();
  await press(3, 1);
  move(3.4, 1.9, SHIFT);
  const end = () => view.beams.find(({ id }) => id === drawn.id).preview.endPoint;
  assert.deepEqual(end(), { x: 340, y: 100 });
  assert.equal(view.statusTextKey(), 'plan.status.endKeys.m');
  assert.equal(key('Shift', false), true);
  assert.deepEqual(end(), { x: 340, y: 190 });
  await release(3.4, 1.9);
});

test('a free wall drawn by a drag with Shift: level where the button is let go', async () => {
  const { view, press, move, release } = open();
  view.setTool('draw-wall');
  await press(1, 1);
  move(1.5, 2.2, SHIFT);
  assert.deepEqual(view.wallDraft.end, { x: 100, y: 220 });
  await release(1.5, 2.2, SHIFT);
  await new Promise((resolve) => setTimeout(resolve, 20));
  const free = view.walls.find((wall) => wall.sidePoints);
  assert.deepEqual(
    free.points.map(({ x }) => Math.round(x)),
    [100, 100]
  );
});
