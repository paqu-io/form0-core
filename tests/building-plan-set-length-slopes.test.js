import test from 'node:test';
import assert from 'node:assert/strict';
import * as core from '../src/index.js';
import { createBuildingPlanExample } from '../examples/building-plan/create-example.js';
import { buildingPlanRoomSides } from '../src/building-plan/room-sides.js';
import { buildingPlanLengthReached } from '../src/building-plan/length-commands.js';
import {
  faceCentreline,
  newFreeWallFace,
  newFreeWallWidth,
} from '../src/building-plan/free-wall-lines.js';

// D11 (2026-12-21): a diagonal's run and rise (along the plan's x and y) and its angle (from the
// run, 0° to 90°), typed as `set_length` with `run`, `rise` or `angle` in place of `length`. The
// same ends and kept end as a typed length (T3, G37's bend, T4). A typed run keeps the rise and a
// typed rise keeps the run; a typed angle keeps the length. The side turns about the kept end and
// the wall beyond the moving corner slides parallel (today's `move_corner` along that wall, then
// `set_length` along the side, in one edit; the other way round when that is refused). Only a
// whole diagonal side, corner to corner; a free wall's or beam's free end moves.
//
// c1 (G4's plan): Room 2's north-east corner (8, 3.2) moved to (8, 2.6). Room 2's top side runs
// from (3, 3.2) to (8, 2.6), shared with the Bedroom from x 3 to 5: the Bedroom's slanted side
// runs from its corner (5, 2.759) to the bend (2.988, 3) where its bottom wall goes on flat.

const { createBuildingPlanSession } = core;
const f = createBuildingPlanExample();
const near = (actual, expected, label, within = 1e-3) =>
  assert.ok(Math.abs(actual - expected) <= within, `${label}: ${actual} is not ${expected}`);
const at = (p, q, within = 1e-3) => Math.abs(p.x - q.x) <= within && Math.abs(p.y - q.y) <= within;
const has = (room, point, label) =>
  assert.ok(
    room.vertices.some((vertex) => at(vertex, point)),
    `${label}: no corner at (${point.x}, ${point.y}) in ${JSON.stringify(room.vertices.map(({ x, y }) => [x, y]))}`
  );
const applied = (result) => assert.equal(result.status, 'applied', JSON.stringify(result.issues));
const refused = (result, code) => {
  assert.equal(result.status, 'conflict', JSON.stringify(result));
  assert.equal(result.issues[0].code, code, JSON.stringify(result.issues));
};

function c1() {
  const session = createBuildingPlanSession({
    snapshot: structuredClone(f.snapshot),
    properties: f.meta.properties,
  });
  const room2 = f.snapshot.floors[0].rooms[1];
  const vertex = room2.vertices.find((v) => v.x === 8 && v.y === 3.2);
  applied(
    session.apply({
      floorId: f.floorId,
      type: 'move_corner',
      roomId: room2.id,
      vertexId: vertex.id,
      point: { x: 8, y: 2.6 },
    })
  );
  const floor = () => session.getSnapshot().floors[0];
  const bedroom = () => floor().rooms[0];
  const room = () => floor().rooms[1];
  const sides = (which) => buildingPlanRoomSides(floor(), which, 1);
  // A station's ref at a point of a room's side: its corner.
  const corner = (which, point) => {
    for (const side of sides(which))
      for (const station of side.stations)
        if (at(station.at, point)) return station.refs.find((ref) => ref.kind === 'corner');
    assert.fail(`no station at (${point.x}, ${point.y})`);
  };
  const type = (which, from, to, keep, value) =>
    session.apply({
      floorId: f.floorId,
      type: 'set_length',
      roomId: which().id,
      from: corner(which(), from),
      to: corner(which(), to),
      keep,
      ...value,
    });
  // The side from a corner to another, as it lies now.
  const side = (which, from, to) =>
    sides(which).find(
      (entry) =>
        (at(entry.start, from) && at(entry.end, to)) || (at(entry.start, to) && at(entry.end, from))
    );
  return { session, floor, bedroom, room, corner, type, side };
}

const A = { x: 3, y: 3.2 };
const B = { x: 8, y: 2.6 };

test('a typed run keeps the rise: the far corner moves along x, the wall beyond slides parallel', () => {
  const t = c1();
  const before = t.floor();
  applied(t.type(t.room, A, B, 'from', { run: 4.5 }));
  has(t.room(), { x: 7.5, y: 2.6 }, 'the moved corner');
  has(t.room(), { x: 7.5, y: 6.2 }, 'the wall beyond, parallel');
  const top = t.side(t.room(), A, { x: 7.5, y: 2.6 });
  assert.ok(top, 'the top side runs from the kept corner');
  // The Bedroom's face across the shared wall turns with it: its right wall gets shorter.
  has(t.bedroom(), { x: 5, y: 2.732 }, "the Bedroom's corner");
  // One edit: one Undo gives the plan back.
  assert.equal(t.session.undo().status, 'undone');
  assert.deepEqual(t.floor().rooms, before.rooms);
});

test('a typed rise keeps the run; a typed angle keeps the length', () => {
  let t = c1();
  applied(t.type(t.room, A, B, 'from', { rise: 0.3 }));
  has(t.room(), { x: 8, y: 2.9 }, 'rise 0.3');
  has(t.bedroom(), { x: 5, y: 2.88 }, "the Bedroom's corner");
  t = c1();
  applied(t.type(t.room, A, B, 'from', { angle: 10 }));
  const length = Math.hypot(5, 0.6);
  const corner = {
    x: 3 + length * Math.cos((10 * Math.PI) / 180),
    y: 3.2 - length * Math.sin((10 * Math.PI) / 180),
  };
  has(t.room(), corner, 'angle 10°');
  has(t.room(), { x: corner.x, y: 6.2 }, 'the wall beyond, parallel');
  has(t.bedroom(), { x: 5, y: 2.644 }, "the Bedroom's corner");
});

test('the other end kept: the shared wall turns first, so the room across keeps one slant', () => {
  const t = c1();
  applied(t.type(t.room, A, B, 'to', { run: 4.5 }));
  has(t.room(), { x: 3.5, y: 3.2 }, 'the moved corner');
  has(t.room(), { x: 3.5, y: 6.2 }, 'the wall beyond, parallel');
  has(t.room(), B, 'the kept corner');
  // No step left in the Bedroom where the shared wall used to end: its slant runs from its corner
  // to the new bend, its bottom wall flat beyond.
  assert.equal(t.bedroom().vertices.length, 5, JSON.stringify(t.bedroom().vertices));
  has(t.bedroom(), { x: 5, y: 2.798 }, "the Bedroom's corner");
  has(t.bedroom(), { x: 3.487, y: 3 }, 'the bend');
});

test("the bend kept (G37): the Bedroom's slant turns about it, its right wall slides", () => {
  const t = c1();
  const bend = t.bedroom().vertices.find((v) => at(v, { x: 2.988, y: 3 }));
  const corner = t.bedroom().vertices.find((v) => v.x === 5 && v.y > 2.7 && v.y < 2.8);
  assert.ok(bend && corner);
  // Turning first meets Room 2's wall beyond the shared stretch; sliding first doesn't.
  applied(t.type(t.bedroom, bend, corner, 'from', { run: 2.3 }));
  has(t.bedroom(), { x: 2.988 + 2.3, y: corner.y }, 'the moved corner (the rise kept)');
  has(t.bedroom(), { x: 2.988 + 2.3, y: 0 }, 'its right wall, parallel');
  has(t.bedroom(), { x: bend.x, y: bend.y }, 'the bend');
});

test('a run or rise of 0 straightens the side', () => {
  const t = c1();
  applied(t.type(t.room, A, B, 'from', { rise: 0 }));
  has(t.room(), { x: 8, y: 3.2 }, 'flat');
  has(t.bedroom(), { x: 5, y: 3 }, "the Bedroom's corner");
});

test('refused: a negative value, an angle past 90°, two values, a piece, a straight side, the bend', () => {
  const t = c1();
  refused(t.type(t.room, A, B, 'from', { run: -1 }), 'invalid_length');
  refused(t.type(t.room, A, B, 'from', { angle: 91 }), 'invalid_length');
  refused(t.type(t.room, A, B, 'from', { length: 5, run: 4 }), 'invalid_length');
  // Room 2's top side has stations along it, where the Bedroom's walls meet it.
  const station = buildingPlanRoomSides(t.floor(), t.room(), 1)
    .find((entry) => at(entry.start, A) || at(entry.end, A))
    .stations.find((entry) => !at(entry.at, A) && !at(entry.at, B));
  assert.ok(station, 'a station along the top side');
  refused(t.type(t.room, A, station.at, 'from', { run: 1 }), 'slope_needs_whole_side');
  refused(t.type(t.room, B, { x: 8, y: 6.2 }, 'from', { rise: 3 }), 'slope_needs_diagonal');
  const bend = t.bedroom().vertices.find((v) => at(v, { x: 2.988, y: 3 }));
  const corner = t.bedroom().vertices.find((v) => v.x === 5 && v.y > 2.7 && v.y < 2.8);
  refused(t.type(t.bedroom, corner, bend, 'from', { run: 2.3 }), 'length_end_fixed');
});

test('the reach check reads a run, a rise and an angle', () => {
  const t = c1();
  const command = {
    floorId: f.floorId,
    roomId: t.room().id,
    from: t.corner(t.room(), A),
    to: t.corner(t.room(), B),
  };
  const plan = t.session.getSnapshot();
  assert.equal(buildingPlanLengthReached(plan, { ...command, run: 5 }), true);
  assert.equal(buildingPlanLengthReached(plan, { ...command, run: 4.5 }), false);
  assert.equal(buildingPlanLengthReached(plan, { ...command, rise: 0.6 }), true);
  assert.equal(buildingPlanLengthReached(plan, { ...command, rise: 0.3 }), false);
  const angle = (Math.atan2(0.6, 5) * 180) / Math.PI;
  assert.equal(buildingPlanLengthReached(plan, { ...command, angle }), true);
  assert.equal(buildingPlanLengthReached(plan, { ...command, angle: 10 }), false);
});

test("the hosts' figures: run, rise and angle of a diagonal; none along x or y", () => {
  const slope = core.buildingPlanSlope(A, B);
  near(slope.run, 5, 'run', 1e-9);
  near(slope.rise, 0.6, 'rise', 1e-9);
  near(slope.angle, (Math.atan2(0.6, 5) * 180) / Math.PI, 'angle', 1e-9);
  assert.equal(core.buildingPlanSlope(B, { x: 8, y: 6.2 }), null);
  // Within half a millimetre of x or y counts as along it.
  assert.equal(core.buildingPlanSlope(A, { x: 8, y: 3.2004 }), null);
});

// The example's Bedroom, 0..5 × 0..3, on the square plan; free walls 20 cm thick, given by their
// centreline.
function square() {
  const session = createBuildingPlanSession({
    snapshot: structuredClone(f.snapshot),
    properties: f.meta.properties,
  });
  const floor = () => session.getSnapshot().floors[0];
  const room = () => floor().rooms[0];
  const apply = (operation) => session.apply({ floorId: f.floorId, ...operation });
  const freeWall = (points) => {
    const before = new Set(room().faces.map((face) => face.id));
    applied(
      apply({
        type: 'create_wall',
        roomId: room().id,
        vertices: newFreeWallFace(
          points.map(([x, y]) => ({ x, y })),
          newFreeWallWidth(floor(), room().id, f.meta.properties)
        ),
        values: {},
      })
    );
    return room().faces.find((face) => face.freePath && !before.has(face.id)).id;
  };
  const beam = (start, end) =>
    apply({
      type: 'create_element',
      roomId: room().id,
      collection: 'beams',
      element: { start, end, width: 0.25, height: 0.3 },
    }).created.id;
  const centre = (faceId) =>
    faceCentreline(
      floor(),
      room(),
      room().faces.find((face) => face.id === faceId)
    );
  const ends = (ref) => ({ from: { ...ref, end: 'start' }, to: { ...ref, end: 'end' } });
  const type = (ref, keep, value) =>
    apply({ type: 'set_length', roomId: room().id, ...ends(ref), keep, ...value });
  const beamOf = (id) => room().beams.find((entry) => entry.id === id);
  const door = (faceId, offset, width) => {
    const wallId = room().faces.find((face) => face.id === faceId).wallId;
    applied(
      apply({
        type: 'create_opening',
        kind: 'door',
        wallId,
        offset,
        width,
        height: 2.1,
        values: {},
      })
    );
  };
  return { freeWall, beam, centre, type, beamOf, door };
}

test("a free wall's free end moves: run, rise, angle from its kept end", () => {
  let t = square();
  let id = t.freeWall([
    [1, 1],
    [3, 2],
  ]);
  applied(t.type({ kind: 'free_wall', faceId: id }, 'from', { run: 1.5 }));
  let [start, end] = t.centre(id);
  assert.ok(at(start, { x: 1, y: 1 }) && at(end, { x: 2.5, y: 2 }), JSON.stringify([start, end]));
  t = square();
  id = t.freeWall([
    [1, 1],
    [3, 2],
  ]);
  applied(t.type({ kind: 'free_wall', faceId: id }, 'to', { rise: 0.5 }));
  [start, end] = t.centre(id);
  assert.ok(at(start, { x: 1, y: 1.5 }) && at(end, { x: 3, y: 2 }), JSON.stringify([start, end]));
  t = square();
  id = t.freeWall([
    [1, 1],
    [3, 2],
  ]);
  applied(t.type({ kind: 'free_wall', faceId: id }, 'from', { angle: 45 }));
  [start, end] = t.centre(id);
  const reach = Math.sqrt(5) / Math.SQRT2;
  assert.ok(at(end, { x: 1 + reach, y: 1 + reach }), JSON.stringify([start, end]));
  // Along x: run, rise and angle aren't for it.
  id = t.freeWall([
    [3.5, 0.5],
    [4.5, 0.5],
  ]);
  refused(t.type({ kind: 'free_wall', faceId: id }, 'from', { rise: 1 }), 'slope_needs_diagonal');
});

test("a free wall with a door: its whole length's ends decide, not its chain's", () => {
  let t = square();
  let id = t.freeWall([
    [1, 1],
    [3, 2],
  ]);
  t.door(id, 0.5, 0.8);
  applied(t.type({ kind: 'free_wall', faceId: id }, 'from', { run: 1.5 }));
  const [start, end] = t.centre(id);
  assert.ok(at(start, { x: 1, y: 1 }) && at(end, { x: 2.5, y: 2 }), JSON.stringify([start, end]));
  // Its end rests on the Bedroom's right wall: that end can't move, door or not.
  t = square();
  id = t.freeWall([
    [1, 1],
    [5, 2],
  ]);
  t.door(id, 0.5, 0.8);
  refused(t.type({ kind: 'free_wall', faceId: id }, 'from', { run: 3 }), 'length_end_fixed');
});

test("a beam's free end moves; one from wall to wall can't", () => {
  const t = square();
  const id = t.beam({ x: 1, y: 1 }, { x: 4, y: 2.5 });
  applied(t.type({ kind: 'beam', beamId: id }, 'from', { rise: 1 }));
  assert.ok(at(t.beamOf(id).start, { x: 1, y: 1 }) && at(t.beamOf(id).end, { x: 4, y: 2 }));
  const span = t.beam({ x: 0, y: 1 }, { x: 5, y: 2 });
  refused(t.type({ kind: 'beam', beamId: span }, 'from', { run: 4 }), 'length_end_fixed');
});
