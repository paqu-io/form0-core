import test from 'node:test';
import assert from 'node:assert/strict';
import { createBuildingPlanSession } from '../src/index.js';
import { createBuildingPlanExample } from '../examples/building-plan/create-example.js';

// Step 4, 4b (2026-11-30): a typed length whose moving end is a corner moves the side beyond that
// corner, parallel, so the length becomes the typed value; a side made of several rows moves
// whole, every row in line, one undo step (T5: `resize_face` with `wholeLine`). The example's
// Bedroom is 0..5 × 0..3 m: top (0, 0)→(5, 0), right (5, 0)→(5, 3) (W2), bottom (5, 3)→(0, 3)
// (W3 to x 3, shared with Room 2 below it, then W3.2), left (0, 3)→(0, 0) (W4). Room 2 is
// 3..8 × 3.2..6.2.

function plan() {
  const f = createBuildingPlanExample();
  const session = createBuildingPlanSession({
    snapshot: f.snapshot,
    properties: f.meta.properties,
    derivedCommands: true,
  });
  const floor = () => session.getSnapshot().floors[0];
  const room = (index) => floor().rooms[index];
  const wall = (label) => floor().walls.find((entry) => entry.autoLabel === label);
  const faceOf = (label, index = 0) =>
    room(index).faces.find((face) => face.wallId === wall(label).id);
  const vertexId = (index, x, y) =>
    room(index).vertices.find((v) => Math.abs(v.x - x) < 1e-9 && Math.abs(v.y - y) < 1e-9).id;
  const corner = (x, y, index = 0) => ({ kind: 'corner', vertexId: vertexId(index, x, y) });
  const run = (operation) => session.apply({ floorId: f.floorId, ...operation });
  const setLength = (from, to, length, keep = 'from', extra = {}) =>
    run({ type: 'set_length', roomId: room(0).id, from, to, length, keep, ...extra });
  const applied = (result) => assert.equal(result.status, 'applied', JSON.stringify(result.issues));
  // A room's corners, rounded to the millimetre, from its top left, clockwise.
  const corners = (index) =>
    room(index).vertices.map((v) => [Math.round(v.x * 1000) / 1000, Math.round(v.y * 1000) / 1000]);
  const door = () => wall('W3').doors[0];
  return { f, session, run, setLength, applied, corners, corner, faceOf, door, wall, room };
}

test("the bottom side's whole length: its start stays, the left side moves out", () => {
  const t = plan();
  t.applied(t.setLength(t.corner(5, 3), t.corner(0, 3), 5.5));
  assert.deepEqual(t.corners(0), [
    [-0.5, 0],
    [5, 0],
    [5, 3],
    [3, 3],
    [-0.5, 3],
  ]);
});

test('the right side typed longer: the whole bottom side moves down, both rows in line (T5)', () => {
  const t = plan();
  t.applied(t.setLength(t.corner(5, 0), t.corner(5, 3), 3.5));
  // No vertex left at y 3: W3 and W3.2 moved together, no jog. The right side grew past Room 2's
  // wall: a split point at (5, 3.2) on it (W2.1 beside Room 2's notch), still one straight side.
  assert.deepEqual(t.corners(0), [
    [0, 0],
    [5, 0],
    [5, 3.2],
    [5, 3.5],
    [3, 3.5],
    [0, 3.5],
  ]);
  // Room 2 shares W3: its top follows the wall down.
  assert.ok(
    t.corners(1).some(([x, y]) => x === 3 && y === 3.7),
    JSON.stringify(t.corners(1))
  );
  // One undo step takes it all back.
  t.session.undo();
  assert.deepEqual(t.corners(0), [
    [0, 0],
    [5, 0],
    [5, 3],
    [3, 3],
    [0, 3],
  ]);
});

test('a row dragged alone makes a jog; the same row moved whole does not', () => {
  const jog = plan();
  jog.applied(jog.run({ type: 'resize_face', faceId: jog.faceOf('W3.2').id, distance: 0.5 }));
  assert.ok(
    jog.corners(0).some(([, y]) => y === 3),
    'a drag of W3.2 alone leaves W3 at y 3'
  );
  const whole = plan();
  whole.applied(
    whole.run({
      type: 'resize_face',
      faceId: whole.faceOf('W3.2').id,
      distance: 0.5,
      wholeLine: true,
    })
  );
  assert.ok(
    whole.corners(0).every(([, y]) => y !== 3),
    JSON.stringify(whole.corners(0))
  );
});

test('the gap from the corner to the door, the door kept: the right side moves', () => {
  const t = plan();
  const start = { kind: 'opening', openingId: t.door().id, edge: 'start' };
  // The door's start is 0.5 m from the corner at x 5; 0.8 with the door kept: the right side
  // moves out 0.3 m, the door stays where it is (x 4.5..3.6).
  t.applied(t.setLength(t.corner(5, 3), start, 0.8, 'to'));
  assert.deepEqual(t.corners(0).slice(1, 3), [
    [5.3, 0],
    [5.3, 3],
  ]);
  const segment = t.wall('W3').segments[0];
  const at = (offset) =>
    segment.start.x +
    ((segment.end.x - segment.start.x) * offset) /
      Math.hypot(segment.end.x - segment.start.x, segment.end.y - segment.start.y);
  assert.deepEqual(
    [at(t.door().offset), at(t.door().offset + t.door().width)].map(
      (x) => Math.round(x * 1000) / 1000
    ),
    [4.5, 3.6]
  );
});

test('a pinned side refuses; a row stretch keeps its corner (T4)', () => {
  const t = plan();
  const result = t.setLength(t.corner(5, 0), t.corner(5, 3), 3.5, 'from', {
    pinnedFaceIds: [t.faceOf('W3.2').id],
  });
  assert.equal(result.status, 'conflict');
  assert.equal(result.issues[0].code, 'pinned_wall_conflict', JSON.stringify(result.issues));
  // W3.2's own stretch, split point (3, 3) to the corner (0, 3): the corner is not to move.
  const split = {
    kind: 'split',
    vertexId: t.room(0).vertices.find((v) => v.x === 3 && v.y === 3).id,
  };
  const refused = t.setLength(split, t.corner(0, 3), 3.5);
  assert.equal(refused.issues[0].code, 'length_end_fixed');
});
