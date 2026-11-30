import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BuildingPlanCanvasController,
  buildingPlanLinearLengths,
  createBuildingPlanSession,
  writeBuildingPlanRecord,
} from '../src/index.js';
import { buildingPlanRoomSides } from '../src/building-plan/room-sides.js';
import {
  faceCentreline,
  newFreeWallFace,
  newFreeWallWidth,
} from '../src/building-plan/free-wall-lines.js';
import { createBuildingPlanExample } from '../examples/building-plan/create-example.js';

// Step 4, 4d-2 (E4, E5, E6; 2026-11-30): a free wall's and a room beam's lengths, typed. Core
// gives a straight free wall's or beam's length (an end on a room face, another free wall or a
// beam stays; both on: read-only) and its clearances across and along it (the nearer side, to the
// room's face it reaches, none when that side or end is on a face); `set_length` with their ends
// becomes an `update_wall` (a free wall's face, from its new centreline) or an `update_element`.
// The example's Bedroom is 0..5 × 0..3; free walls 20 cm thick, given by their centreline.

const near = (actual, expected, label = '') =>
  assert.ok(Math.abs(actual - expected) < 1e-6, `${label} ${actual} is not ${expected}`);
const size = (entry) => Math.hypot(entry.to.x - entry.from.x, entry.to.y - entry.from.y);

function plan() {
  const f = createBuildingPlanExample();
  const session = createBuildingPlanSession({
    snapshot: f.snapshot,
    properties: f.meta.properties,
    derivedCommands: true,
  });
  const floor = () => session.getSnapshot().floors[0];
  const room = () => floor().rooms[0];
  const apply = (operation) => session.apply({ floorId: f.floorId, ...operation });
  const freeWall = (points) => {
    const before = new Set(room().faces.map((face) => face.id));
    const result = apply({
      type: 'create_wall',
      roomId: room().id,
      vertices: newFreeWallFace(
        points.map(([x, y]) => ({ x, y })),
        newFreeWallWidth(floor(), room().id, f.meta.properties)
      ),
      values: {},
    });
    assert.equal(result.status, 'applied', JSON.stringify(result.issues));
    return room().faces.find((face) => face.freePath && !before.has(face.id)).id;
  };
  const beam = (start, end, width = 0.25) =>
    apply({
      type: 'create_element',
      roomId: room().id,
      collection: 'beams',
      element: { start, end, width, height: 0.3 },
    }).created.id;
  const centre = (faceId) =>
    faceCentreline(
      floor(),
      room(),
      room().faces.find((face) => face.id === faceId)
    );
  const sides = () => buildingPlanRoomSides(floor(), room(), 1);
  const faceAt = (axis, value) =>
    sides().find(
      (side) => Math.abs(side.start[axis] - value) + Math.abs(side.end[axis] - value) < 1e-9
    ).pieces[0].faceId;
  // The lengths the canvas snapshot gives an element, in metres (grid size 1).
  const lengthsOf = (id) => {
    let record = writeBuildingPlanRecord({ meta: f.meta, plan: session.getSnapshot() });
    const controller = new BuildingPlanCanvasController({
      meta: f.meta,
      derivedCommands: true,
      readRecord: () => record,
      writeRecord: (next) => ((record = next), true),
    });
    controller.setGridSize(1);
    const view = controller.getSnapshot();
    const entry = [...view.walls, ...view.beams].find((item) => item.id === id);
    controller.dispose();
    return entry?.lengths;
  };
  const setLength = (from, to, length, keep) =>
    apply({ type: 'set_length', roomId: room().id, from, to, length, keep });
  const applied = (result) => assert.equal(result.status, 'applied', JSON.stringify(result.issues));
  const refused = (result, code) => {
    assert.equal(result.status, 'conflict');
    assert.equal(result.issues[0].code, code, JSON.stringify(result.issues));
  };
  return { room, freeWall, beam, centre, faceAt, lengthsOf, setLength, applied, refused };
}

// The free wall's end at `x`, as its lengths name it.
const endAt = (lengths, point) => {
  const [length] = lengths;
  const atFrom = Math.hypot(length.from.x - point.x, length.from.y - point.y) < 1e-6;
  return atFrom ? length.ends.from : length.ends.to;
};

test('a free-standing free wall: its length, and a clearance across and along', () => {
  const t = plan();
  const id = t.freeWall([
    [1, 1.2],
    [3, 1.2],
  ]);
  const [length, across, along] = t.lengthsOf(id);
  assert.equal(length.kind, 'length');
  near(size(length), 2, 'length');
  assert.deepEqual(length.ends.movable, { from: true, to: true });
  assert.equal(length.ends.keep, 'from');
  // Across: up from its top face (1.1 to y 0), nearer than down (1.7).
  assert.equal(across.kind, 'clearance');
  near(size(across), 1.1, 'across');
  assert.deepEqual(across.ends.to, { kind: 'face', faceId: t.faceAt('y', 0) });
  assert.equal(across.ends.from.kind, 'free_wall');
  assert.ok(['left', 'right'].includes(across.ends.from.side));
  // Along: from its end at x 1 to the left face (1.0), nearer than the right (2.0).
  near(size(along), 1, 'along');
  assert.deepEqual(along.ends.to, { kind: 'face', faceId: t.faceAt('x', 0) });
  assert.deepEqual(along.ends.from, endAt([length], { x: 1, y: 1.2 }));
});

test('typing a free wall: its length from the kept end, its clearances move it', () => {
  const t = plan();
  const id = t.freeWall([
    [1, 1.2],
    [3, 1.2],
  ]);
  const lengths = t.lengthsOf(id);
  const left = endAt(lengths, { x: 1, y: 1.2 });
  const right = endAt(lengths, { x: 3, y: 1.2 });
  t.applied(t.setLength(left, right, 2.5, 'from'));
  const xs = () =>
    t
      .centre(id)
      .map((p) => p.x)
      .sort((a, b) => a - b);
  near(xs()[0], 1, 'kept');
  near(xs()[1], 3.5, 'moved');
  const [, across] = t.lengthsOf(id);
  t.applied(t.setLength(across.ends.from, across.ends.to, 0.8, 'to'));
  near(t.centre(id)[0].y, 0.9, 'its top face 0.8 from the top');
  const [, , along] = t.lengthsOf(id);
  t.applied(t.setLength(along.ends.from, along.ends.to, 0.5, 'to'));
  near(xs()[0], 0.5, 'its end 0.5 from the left');
  near(xs()[1], 3, 'its length kept');
});

test('a free wall from the top face: that end stays; across, it slides along the face', () => {
  const t = plan();
  const id = t.freeWall([
    [2, 0],
    [2, 1.5],
  ]);
  const lengths = t.lengthsOf(id);
  const [length] = lengths;
  const top = endAt(lengths, { x: 2, y: 0 });
  const free = endAt(lengths, { x: 2, y: 1.5 });
  assert.equal(length.ends[length.ends.keep], top);
  assert.equal(length.ends.movable[length.ends.from === top ? 'from' : 'to'], false);
  // No clearance along it: its end is on the face.
  assert.deepEqual(
    lengths
      .filter((entry) => entry.kind === 'clearance')
      .map((entry) => Boolean(entry.ends.from.side)),
    [true]
  );
  t.refused(
    t.setLength(top, free, 1, length.ends.from === top ? 'to' : 'from'),
    'length_end_fixed'
  );
  t.applied(t.setLength(top, free, 1, length.ends.from === top ? 'from' : 'to'));
  const ys = () =>
    t
      .centre(id)
      .map((p) => p.y)
      .sort((a, b) => a - b);
  near(ys()[0], 0, 'on the face');
  near(ys()[1], 1, 'shorter');
  const across = t.lengthsOf(id).find((entry) => entry.kind === 'clearance');
  t.applied(t.setLength(across.ends.from, across.ends.to, 1, 'to'));
  near(t.centre(id)[0].x, 1.1, 'moved left');
  near(ys()[0], 0, 'still on the face');
});

test('room beams: as a free wall; one from wall to wall has a read-only length', () => {
  const t = plan();
  const id = t.beam({ x: 1, y: 2 }, { x: 4, y: 2 });
  const [length, across] = t.lengthsOf(id);
  near(size(length), 3, 'length');
  assert.equal(length.ends.from.kind, 'beam');
  // Down from its bottom side (0.875), nearer than up (1.875).
  near(size(across), 0.875, 'across');
  t.applied(t.setLength(across.ends.from, across.ends.to, 0.5, 'to'));
  const beam = () => t.room().beams.find((entry) => entry.id === id);
  near(beam().start.y, 2.375, 'moved down');
  near(beam().end.y, 2.375, 'both ends');
  const span = t.beam({ x: 0, y: 1 }, { x: 5, y: 1 });
  const [spanLength, spanAcross] = t.lengthsOf(span);
  assert.equal(spanLength.ends, null);
  assert.ok(spanAcross.ends);
});

test('the pure lengths: an end on another free wall stays; a bent run is read-only', () => {
  const sides = [
    [
      { x: 0, y: 0 },
      { x: 5, y: 0 },
    ],
    [
      { x: 5, y: 0 },
      { x: 5, y: 3 },
    ],
    [
      { x: 5, y: 3 },
      { x: 0, y: 3 },
    ],
    [
      { x: 0, y: 3 },
      { x: 0, y: 0 },
    ],
  ].map(([from, to], index) => ({ pieces: [{ from, to, faceId: `f${index}` }] }));
  // B runs down from free wall A's bottom side (y 1.3).
  const element = {
    kind: 'free_wall',
    id: 'b',
    start: { x: 2, y: 1.3 },
    end: { x: 2, y: 2.5 },
    half: 0.1,
  };
  const lines = [
    [
      { x: 1, y: 1.3 },
      { x: 3, y: 1.3 },
    ],
  ];
  const [length] = buildingPlanLinearLengths(sides, element, { minLength: 0.005, lines });
  assert.deepEqual(length.ends.movable, { from: false, to: true });
  const fixed = buildingPlanLinearLengths(sides, element, { minLength: 0.005, fixed: true });
  assert.equal(fixed.length, 1);
  assert.equal(fixed[0].ends, null);
});

// The drag's clearances (3c-4), moved here with the geometry from form0-react (4d-2, E6): a room's
// sides made from its inside polygon, one row each, at 100 canvas units a metre.
const sidesOf = (vertices) =>
  vertices.map((from, index) => ({
    pieces: [{ from, to: vertices[(index + 1) % vertices.length], faceId: `f${index}` }],
  }));
const room = sidesOf([
  { x: 0, y: 0 },
  { x: 500, y: 0 },
  { x: 500, y: 360 },
  { x: 0, y: 360 },
]);
const clearancesOf = (sides, start, end, half) =>
  buildingPlanLinearLengths(
    sides,
    { kind: 'free_wall', id: 'w', start, end, half },
    { minLength: 0.5 }
  ).filter((entry) => entry.kind === 'clearance');
const round = (p) => ({ x: Math.round(p.x * 100) / 100 + 0, y: Math.round(p.y * 100) / 100 + 0 });

test('clearances: across from its sides and along from its ends, the nearer of each', () => {
  const [across, along] = clearancesOf(room, { x: 100, y: 200 }, { x: 300, y: 200 }, 5);
  // Across: 195 up from its top side, 155 down from its bottom one; along: 200 right, 100 left.
  assert.deepEqual([size(across), size(along)].map(Math.round), [155, 100]);
  assert.deepEqual(round(across.from), { x: 200, y: 205 });
  assert.deepEqual(round(along.from), { x: 100, y: 200 });
  assert.deepEqual(round(along.to), { x: 0, y: 200 });
});

test('a slanted one is measured the way it runs; none outside a room', () => {
  const [, along] = clearancesOf(room, { x: 200, y: 200 }, { x: 300, y: 100 }, 0);
  const direction = { x: along.to.x - along.from.x, y: along.to.y - along.from.y };
  assert.ok(Math.abs(Math.abs(direction.x) - Math.abs(direction.y)) < 1e-9);
  assert.deepEqual(clearancesOf([], { x: 0, y: 0 }, { x: 100, y: 0 }, 5), []);
  assert.deepEqual(clearancesOf(room, { x: 600, y: 400 }, { x: 700, y: 400 }, 5), []);
});
