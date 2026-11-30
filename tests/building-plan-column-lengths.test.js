import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BuildingPlanCanvasController,
  buildingPlanColumnLengths,
  createBuildingPlanSession,
  writeBuildingPlanRecord,
} from '../src/index.js';
import { buildingPlanRoomSides } from '../src/building-plan/room-sides.js';
import { createBuildingPlanExample } from '../examples/building-plan/create-example.js';

// Step 4, 4d-1 (E1 to E8, 2026-11-30): a column's lengths, typed. Core gives a column's
// clearances (one per axis, the nearer side, to the room's inside face it reaches, by id) and its
// sizes (the width on the side away from the up-down clearance, the depth away from the left-right
// one), each with its ends; `set_length` with a column's ends becomes an `update_element`. The
// example's Bedroom is 0..5 × 0..3; column C stands at (1.2, 0.8), 0.3 wide and 0.4 deep
// (x 1.05..1.35, y 0.6..1.0).

const near = (actual, expected, label = '') =>
  assert.ok(Math.abs(actual - expected) < 1e-9, `${label} ${actual} is not ${expected}`);
const nearPoint = (actual, expected, label) => {
  near(actual.x, expected.x, `${label} x`);
  near(actual.y, expected.y, `${label} y`);
};

function plan({ position = { x: 1.2, y: 0.8 }, width = 0.3, height = 0.4 } = {}) {
  const f = createBuildingPlanExample();
  const session = createBuildingPlanSession({
    snapshot: f.snapshot,
    properties: f.meta.properties,
    derivedCommands: true,
  });
  const floor = () => session.getSnapshot().floors[0];
  const bedroom = () => floor().rooms[0];
  const columnId = session.apply({
    type: 'create_element',
    floorId: f.floorId,
    roomId: bedroom().id,
    collection: 'columns',
    element: { position, width, height },
  }).created.id;
  const column = () => bedroom().columns.find((entry) => entry.id === columnId);
  const sides = () => buildingPlanRoomSides(floor(), bedroom(), 1);
  // The face of the side along x = value (or y = value).
  const faceAt = (axis, value) =>
    sides().find(
      (side) => Math.abs(side.start[axis] - value) + Math.abs(side.end[axis] - value) < 1e-9
    ).pieces[0].faceId;
  const lengths = () => {
    const c = column();
    return buildingPlanColumnLengths(
      sides(),
      {
        id: c.id,
        rect: {
          x: c.position.x - c.width / 2,
          y: c.position.y - c.height / 2,
          width: c.width,
          height: c.height,
        },
      },
      { minLength: 0.005 }
    );
  };
  const side = (name) => ({ kind: 'column', columnId, side: name });
  const setLength = (from, to, length, keep) =>
    session.apply({
      type: 'set_length',
      floorId: f.floorId,
      roomId: bedroom().id,
      from,
      to,
      length,
      keep,
    });
  const applied = (result) => assert.equal(result.status, 'applied', JSON.stringify(result.issues));
  const refused = (result, code) => {
    assert.equal(result.status, 'conflict');
    assert.equal(result.issues[0].code, code, JSON.stringify(result.issues));
  };
  return { f, session, column, lengths, faceAt, side, setLength, applied, refused, columnId };
}

test("a column's lengths: a clearance per axis, the nearer side, and its sizes", () => {
  const t = plan();
  const [x, y, width, depth] = t.lengths();
  assert.equal(x.kind, 'clearance');
  nearPoint(x.from, { x: 1.05, y: 0.8 }, 'x from');
  nearPoint(x.to, { x: 0, y: 0.8 }, 'x to');
  assert.deepEqual(x.ends, {
    from: t.side('left'),
    to: { kind: 'face', faceId: t.faceAt('x', 0) },
    keep: 'to',
    movable: { from: true, to: false },
  });
  nearPoint(y.from, { x: 1.2, y: 0.6 }, 'y from');
  nearPoint(y.to, { x: 1.2, y: 0 }, 'y to');
  assert.deepEqual(y.ends.to, { kind: 'face', faceId: t.faceAt('y', 0) });
  // The width along the bottom side (the clearance runs up), its left side kept (towards the
  // clearance); the depth along the right side, its top kept.
  assert.equal(width.kind, 'size');
  nearPoint(width.from, { x: 1.05, y: 1 }, 'width from');
  nearPoint(width.to, { x: 1.35, y: 1 }, 'width to');
  assert.deepEqual(width.normal, { x: 0, y: 1 });
  assert.deepEqual(width.ends, {
    from: t.side('left'),
    to: t.side('right'),
    keep: 'from',
    movable: { from: true, to: true },
  });
  nearPoint(depth.from, { x: 1.35, y: 0.6 }, 'depth from');
  nearPoint(depth.to, { x: 1.35, y: 1 }, 'depth to');
  assert.deepEqual(depth.normal, { x: 1, y: 0 });
  assert.equal(depth.ends.keep, 'from');
});

test('a column against a wall: no clearance across it; its side on the wall stays', () => {
  const t = plan({ position: { x: 0.15, y: 1.8 } });
  const lengths = t.lengths();
  // x 0..0.3, on the left face: only the clearance up and down (the bottom is nearer, 1 m).
  const clearances = lengths.filter((entry) => entry.kind === 'clearance');
  assert.deepEqual(
    clearances.map((entry) => entry.ends.from.side),
    ['bottom']
  );
  const width = lengths.find((entry) => entry.kind === 'size' && entry.ends.from.side === 'left');
  assert.deepEqual(width.ends.movable, { from: false, to: true });
  assert.equal(width.ends.keep, 'from');
  // 4d-1b (hand test, 2026-11-30): its depth stands off its free side, not over the wall.
  const depth = lengths.find((entry) => entry.kind === 'size' && entry.axis === 'y');
  assert.deepEqual(depth.normal, { x: 1, y: 0 });
  nearPoint(depth.from, { x: 0.3, y: 1.6 }, 'depth from');
  nearPoint(depth.to, { x: 0.3, y: 2 }, 'depth to');
  // Against the top wall instead: its width stands off its bottom.
  const top = plan({ position: { x: 2.5, y: 0.2 } }).lengths();
  assert.deepEqual(top.find((entry) => entry.kind === 'size' && entry.axis === 'x').normal, {
    x: 0,
    y: 1,
  });
});

test('typing a clearance moves the column; typing a size keeps one side', () => {
  const t = plan();
  const left = { kind: 'face', faceId: t.faceAt('x', 0) };
  t.applied(t.setLength(t.side('left'), left, 1.5, 'to'));
  near(t.column().position.x, 1.65, 'moved right');
  near(t.column().position.y, 0.8, 'not up or down');
  // The width, its left side kept: the right side moves.
  t.applied(t.setLength(t.side('left'), t.side('right'), 0.5, 'from'));
  near(t.column().width, 0.5, 'width');
  near(t.column().position.x, 1.75, 'left side at 1.5');
  // Its right side kept instead (the arrow): the left side moves.
  t.applied(t.setLength(t.side('left'), t.side('right'), 0.4, 'to'));
  near(t.column().position.x, 1.8, 'right side at 2.0');
  // The depth, named the other way round, its bottom kept.
  t.applied(t.setLength(t.side('bottom'), t.side('top'), 0.6, 'from'));
  near(t.column().height, 0.6, 'depth');
  near(t.column().position.y, 0.7, 'bottom at 1.0');
  // Undo: one step each.
  t.session.undo();
  near(t.column().height, 0.4, 'undone');
});

test('the snapshot carries each column’s lengths in canvas units', () => {
  const t = plan();
  let record = writeBuildingPlanRecord({ meta: t.f.meta, plan: t.session.getSnapshot() });
  const controller = new BuildingPlanCanvasController({
    meta: t.f.meta,
    derivedCommands: true,
    readRecord: () => record,
    writeRecord: (next) => ((record = next), true),
  });
  controller.setGridSize(100);
  const column = controller.getSnapshot().columns.find((entry) => entry.id === t.columnId);
  const [x] = column.lengths;
  nearPoint(x.from, { x: 105, y: 80 }, 'x from');
  assert.equal(x.ends.from.columnId, t.columnId);
  controller.dispose();
});

test('refused: the wall end kept the other way, a fixed side, no width, ends apart', () => {
  const t = plan({ position: { x: 0.15, y: 1.8 } });
  // The bottom side has two rows (W3.2 under the column): the one its clearance reaches.
  const bottom = t.lengths().find((entry) => entry.kind === 'clearance').ends.to;
  t.refused(t.setLength(t.side('bottom'), bottom, 0.5, 'from'), 'length_end_fixed');
  // Its left side stands on the wall: it doesn't move.
  t.refused(t.setLength(t.side('left'), t.side('right'), 0.5, 'to'), 'length_end_fixed');
  t.refused(t.setLength(t.side('left'), t.side('right'), 0, 'from'), 'invalid_length');
  t.refused(t.setLength(t.side('left'), t.side('top'), 0.5, 'from'), 'length_ends_apart');
  // The left face isn't what its bottom side faces.
  const left = { kind: 'face', faceId: t.faceAt('x', 0) };
  t.refused(t.setLength(t.side('bottom'), left, 0.5, 'to'), 'length_ends_apart');
});

// The drag's clearances (3c-4), moved here with the geometry from form0-react (4d-1, E6): a room's
// sides made from its inside polygon, one row each, at 100 canvas units a metre.
const sidesOf = (vertices) =>
  vertices.map((from, index) => ({
    pieces: [{ from, to: vertices[(index + 1) % vertices.length], faceId: `f${index}` }],
  }));
const square = sidesOf([
  { x: 0, y: 0 },
  { x: 500, y: 0 },
  { x: 500, y: 360 },
  { x: 0, y: 360 },
]);
const clearancesOf = (sides, rect) =>
  buildingPlanColumnLengths(sides, { id: 'c', rect }, { minLength: 0.5 }).filter(
    (entry) => entry.kind === 'clearance'
  );
const size = (entry) =>
  Math.round(Math.hypot(entry.to.x - entry.from.x, entry.to.y - entry.from.y));

test('clearances: one per axis, the nearer side, from the middle of its side', () => {
  const [x, y] = clearancesOf(square, { x: 80, y: 250, width: 30, height: 30 });
  assert.deepEqual([size(x), size(y)], [80, 80]);
  nearPoint(x.from, { x: 80, y: 265 }, 'x from');
  nearPoint(x.to, { x: 0, y: 265 }, 'x to');
  nearPoint(y.from, { x: 95, y: 280 }, 'y from');
  nearPoint(y.to, { x: 95, y: 360 }, 'y to');
  // A side on a wall: that axis shows nothing.
  const flush = clearancesOf(square, { x: 0, y: 100, width: 30, height: 30 });
  assert.equal(flush.length, 1);
  nearPoint(flush[0].to, { x: 15, y: 0 }, 'up');
});

test('clearances meet the nearest face the way they look, in a room with a notch', () => {
  // An L: the top right corner cut away to x 300, y 150.
  const notched = sidesOf([
    { x: 0, y: 0 },
    { x: 300, y: 0 },
    { x: 300, y: 150 },
    { x: 500, y: 150 },
    { x: 500, y: 360 },
    { x: 0, y: 360 },
  ]);
  // Right 80 to x 500 (left 400); down 40 to y 360 (up 150 to the notch's side at y 150).
  assert.deepEqual(
    clearancesOf(notched, { x: 400, y: 300, width: 20, height: 20 }).map(size),
    [80, 40]
  );
  const high = clearancesOf(notched, { x: 400, y: 170, width: 20, height: 20 });
  nearPoint(high[1].to, { x: 410, y: 150 }, 'the notch');
  assert.equal(high[1].ends.to.faceId, 'f2');
});
