import test from 'node:test';
import assert from 'node:assert/strict';
import { buildingPlanLengthEnds, createBuildingPlanSession } from '../src/index.js';
import { createBuildingPlanExample } from '../examples/building-plan/create-example.js';
import { buildingPlanRoomSides } from '../src/building-plan/room-sides.js';
import { buildingPlanLengthReached } from '../src/building-plan/length-commands.js';

// G37 (2026-12-21, found by D11's survey). Room 2's north-east corner moved from (8, 3.2) to
// (8, 2.6) (G4's c1 plan) bends the Bedroom's south line where the shared wall ends, at x 2.988:
// W3.1 slants from W2's corner (5, 2.759) to the bend, W3 runs on from it to (0, 3). The bend is a
// station (where Room 2's wall meets the Bedroom's), not a corner the Bedroom was drawn with. A
// typed length never moves it, as a split point (T4): the other end moves and the length is what
// was typed. Before, the bend was moved: W3 stepped at it (G4, option B) and the length stayed.
// With Room 2's north-west corner raised instead (c0), the Bedroom's slant ends at a drawn corner,
// which still moves.

const f = createBuildingPlanExample();

function plan(name = 'c1') {
  const session = createBuildingPlanSession({
    snapshot: structuredClone(f.snapshot),
    properties: f.meta.properties,
  });
  const room2 = f.snapshot.floors[0].rooms[1];
  const vertex = room2.vertices.find((v) => v.x === (name === 'c1' ? 8 : 3) && v.y === 3.2);
  const moved = session.apply({
    floorId: f.floorId,
    type: 'move_corner',
    roomId: room2.id,
    vertexId: vertex.id,
    point: { x: vertex.x, y: 2.6 },
  });
  assert.equal(moved.status, 'applied', JSON.stringify(moved.issues));
  const floor = () => session.getSnapshot().floors[0];
  const bedroom = () => floor().rooms[0];
  const label = (faceId) => {
    const face = bedroom().faces.find((entry) => entry.id === faceId);
    return floor().walls.find((wall) => wall.id === face?.wallId)?.autoLabel;
  };
  // The Bedroom's side a wall stands on, and its whole length's ends as the canvas types them.
  const side = (wall) =>
    buildingPlanRoomSides(floor(), bedroom(), 1).find((entry) =>
      entry.pieces.some((piece) => label(piece.faceId) === wall)
    );
  const whole = (wall) => {
    const found = side(wall);
    return {
      side: found,
      ends: buildingPlanLengthEnds(found.stations[0], found.stations.at(-1)),
      length: Math.hypot(found.end.x - found.start.x, found.end.y - found.start.y),
    };
  };
  const vertexAt = (x, y) =>
    bedroom().vertices.find((v) => Math.abs(v.x - x) < 1e-3 && Math.abs(v.y - y) < 1e-3);
  const setLength = (ends, keep, length) =>
    session.apply({
      type: 'set_length',
      floorId: f.floorId,
      roomId: bedroom().id,
      from: ends.from,
      to: ends.to,
      keep,
      length,
    });
  const outline = () => JSON.stringify(floor().rooms.map((room) => room.vertices));
  return { session, floor, bedroom, side, whole, vertexAt, setLength, outline };
}

// Which end of a length is the corner at `vertexId`.
const endOf = (ends, vertexId) => (ends.from.vertexId === vertexId ? 'from' : 'to');
const other = (end) => (end === 'from' ? 'to' : 'from');

test('the bend where the shared wall ends is a station, and stays by default on both its sides', () => {
  const t = plan();
  const bend = t.vertexAt(2.988, 3);
  assert.ok(bend?.physicalBoundaryId, 'the bend is a station');
  for (const wall of ['W3.1', 'W3']) {
    const { ends } = t.whole(wall);
    const at = endOf(ends, bend.id);
    assert.equal(ends[at].vertexId, bend.id, `${wall}: one end is the bend`);
    assert.equal(ends.keep, at, `${wall}: the bend stays`);
    assert.equal(ends.movable[at], false, `${wall}: the bend can't be swapped to move`);
    assert.equal(ends.movable[other(at)], true, `${wall}: the other end moves`);
  }
});

test('W3.1 typed longer: the bend stays, W2 moves out, the length is the typed value', () => {
  const t = plan();
  const bend = t.vertexAt(2.988, 3);
  const { ends, length } = t.whole('W3.1');
  const result = t.setLength(ends, ends.keep, length + 0.3);
  assert.equal(result.status, 'applied', JSON.stringify(result.issues));
  const after = t.whole('W3.1');
  assert.ok(Math.abs(after.length - (length + 0.3)) < 1e-5, `W3.1 is ${after.length}`);
  const still = t.vertexAt(2.988, 3);
  assert.equal(still?.id, bend.id, 'the bend is where it was');
  assert.deepEqual(t.session.validate(), []);
});

test('W3 typed shorter: the bend stays, W4 moves in', () => {
  const t = plan();
  const { ends, length } = t.whole('W3');
  const result = t.setLength(ends, ends.keep, length - 0.3);
  assert.equal(result.status, 'applied', JSON.stringify(result.issues));
  assert.ok(Math.abs(t.whole('W3').length - (length - 0.3)) < 1e-5);
  assert.ok(t.vertexAt(2.988, 3), 'the bend is where it was');
});

test('asked to move the bend, a typed length is refused and nothing changes', () => {
  const t = plan();
  const bend = t.vertexAt(2.988, 3);
  for (const [wall, delta] of [
    ['W3.1', 0.3],
    ['W3.1', -0.3],
    ['W3', 0.3],
  ]) {
    const before = t.outline();
    const { ends, length } = t.whole(wall);
    const result = t.setLength(ends, other(endOf(ends, bend.id)), length + delta);
    assert.notEqual(result.status, 'applied', `${wall} ${delta}`);
    assert.deepEqual(
      result.issues.map((issue) => issue.code),
      ['length_end_fixed'],
      `${wall} ${delta}`
    );
    assert.equal(t.outline(), before, `${wall} ${delta}: nothing moved`);
  }
});

test('a drawn corner at the end of a slant still moves (c0)', () => {
  const t = plan('c0');
  const corner = t.vertexAt(2.8, 2.375);
  assert.ok(corner && !corner.physicalBoundaryId, 'a corner the room was drawn with');
  const { ends, length } = t.whole('W3.1');
  assert.equal(ends.movable[endOf(ends, corner.id)], true);
  const result = t.setLength(ends, other(endOf(ends, corner.id)), length + 0.3);
  assert.equal(result.status, 'applied', JSON.stringify(result.issues));
  assert.ok(Math.abs(t.whole('W3.1').length - (length + 0.3)) < 1e-5);
});

test("the guard: a typed length the plan doesn't show is not reached", () => {
  const t = plan();
  const { ends, length } = t.whole('W3.1');
  const command = { floorId: f.floorId, roomId: t.bedroom().id, from: ends.from, to: ends.to };
  const plan0 = t.session.getSnapshot();
  assert.equal(buildingPlanLengthReached(plan0, { ...command, length }), true);
  // Within half a millimetre lands (T10); a millimetre doesn't.
  assert.equal(buildingPlanLengthReached(plan0, { ...command, length: length + 0.0004 }), true);
  assert.equal(buildingPlanLengthReached(plan0, { ...command, length: length + 0.001 }), false);
  // What the typed W3.1 used to give: W3 stepped 36 mm at the bend, W3.1 as it was.
  const w3 = t
    .bedroom()
    .faces.find(
      (face) => t.floor().walls.find((wall) => wall.id === face.wallId)?.autoLabel === 'W3'
    );
  const stepped = t.session.apply({
    floorId: f.floorId,
    type: 'resize_face',
    faceId: w3.id,
    distance: 0.036,
  });
  assert.equal(stepped.status, 'applied', JSON.stringify(stepped.issues));
  assert.equal(
    buildingPlanLengthReached(t.session.getSnapshot(), { ...command, length: length + 0.3 }),
    false
  );
  // A length whose ends it can't find here (a column's) is not its to tell.
  assert.equal(
    buildingPlanLengthReached(plan0, {
      ...command,
      from: { kind: 'column', columnId: 'none', side: 'left' },
      length: 1,
    }),
    null
  );
});
