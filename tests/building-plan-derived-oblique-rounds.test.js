import test from 'node:test';
import assert from 'node:assert/strict';
import { createBuildingPlanSession } from '../src/index.js';
import { createBuildingPlanExample } from '../examples/building-plan/create-example.js';

// The slanted round (G4, diagonals; decided 2026-12-20, option B). Room 2's north-east corner moved
// from (8, 3.2) to (8, 2.6) turns the shared wall by about 6.8°, and the Bedroom's north line,
// turned about its station where the shared wall ends, bends there (x 2.988). That bend is where
// the shared wall ends, not a corner of the Bedroom: a stretch moved up to it ends as at a
// straight station (a return along Room 2's west wall, as on a square plan), whichever side of it
// moves. A wall dragged out and back returns: both rooms' outlines, their corners, the walls each
// room lists and their answers.

const f = createBuildingPlanExample();
const ANSWERS = { W3: 'W3 brick', 'W3.1': 'W3.1 concrete' };

/**
 * The example, optionally slanted: Room 2's north-west (c0) or north-east (c1) corner to y 2.6.
 * With `answers`, W3 and W3.1 hold different answers (so neither can become the other's cap).
 */
function plan(name = 'c1', sharedWallDrag = 'move_wall', scoped = false, answers = true) {
  const snapshot = structuredClone(f.snapshot);
  for (const wall of snapshot.floors[0].walls)
    if (answers && ANSWERS[wall.autoLabel])
      wall.values = { ...wall.values, material: ANSWERS[wall.autoLabel] };
  let serial = 0;
  const session = createBuildingPlanSession({
    snapshot,
    properties: f.meta.properties,
    createId: () => `oblique-round-${++serial}`,
    editingPolicy: { inheritedChangePolicy: 'apply', sharedWallDrag },
  });
  if (name !== 'square') {
    const room2 = snapshot.floors[0].rooms[1];
    const vertex = room2.vertices.find((v) => v.x === (name === 'c1' ? 8 : 3) && v.y === 3.2);
    const moved = session.apply({
      floorId: f.floorId,
      type: 'move_corner',
      roomId: room2.id,
      vertexId: vertex.id,
      point: { x: vertex.x, y: 2.6 },
    });
    assert.equal(moved.status, 'applied', JSON.stringify(moved.issues));
  }
  const options = scoped ? { scopeId: 'entry' } : undefined;
  if (scoped) session.beginScope({ id: 'entry' });
  const floor = () => session.getSnapshot().floors[0];
  const drag = (faceId, distance) =>
    session.apply({ floorId: f.floorId, type: 'resize_face', faceId, distance }, options);
  const applied = (faceId, distance) => {
    const result = drag(faceId, distance);
    assert.equal(result.status, 'applied', JSON.stringify(result.issues));
    assert.deepEqual(session.validate(), []);
  };
  return { session, floor, drag, applied };
}

const near = (p, q) => Math.hypot(p.x - q.x, p.y - q.y) < 5e-6;
const corners = (room) => room.vertices.filter((v) => !v.physicalBoundaryId).map((v) => v.id);
/** What a room shows and holds: its outline, corners, walls (face, label, material). */
function state(floor) {
  return floor.rooms.map((room) => ({
    outline: room.vertices.map(({ x, y }) => ({ x, y })),
    corners: corners(room),
    walls: room.faces
      .map((face) => {
        const wall = floor.walls.find((entry) => entry.id === face.wallId);
        return `${face.id} ${wall.autoLabel} ${wall.values?.material ?? ''}`;
      })
      .sort(),
  }));
}
/** Why `after` differs from `before` (empty when the round returns). */
function differences(before, after) {
  const found = [];
  before.forEach((room, index) => {
    const other = after[index];
    const name = ['Bedroom', 'Room 2'][index];
    if (
      room.outline.length !== other.outline.length ||
      !room.outline.every((point, i) => near(point, other.outline[i]))
    )
      found.push(`${name} outline ${JSON.stringify(other.outline.map(({ x, y }) => [x, y]))}`);
    if (room.corners.join() !== other.corners.join()) found.push(`${name} corners`);
    if (room.walls.join('|') !== other.walls.join('|'))
      found.push(`${name} walls ${other.walls.join(', ')}`);
  });
  return found;
}
const faceOf = (floor, roomIndex, label) => {
  const room = floor.rooms[roomIndex];
  const face = room.faces.find(
    (entry) => floor.walls.find((wall) => wall.id === entry.wallId).autoLabel === label
  );
  assert.ok(face, `${label} in room ${roomIndex}`);
  return face.id;
};
const lengthOf = (floor, roomIndex, label) => {
  const room = floor.rooms[roomIndex];
  const face = room.faces.find((entry) => entry.id === faceOf(floor, roomIndex, label));
  return face.edgeIds.reduce((sum, id) => {
    const edge = room.edges.find((entry) => entry.id === id);
    const [a, b] = [edge.startId, edge.endId].map((v) => room.vertices.find((x) => x.id === v));
    return sum + Math.hypot(b.x - a.x, b.y - a.y);
  }, 0);
};

test('the shared wall pushed into the room whose line bends where it ends, then back: both rooms return', () => {
  for (const [room, distance, policy, scoped] of [
    [1, 0.3, 'move_wall', false],
    [0, -0.3, 'move_wall', false],
    [1, 0.3, 'widen', true],
  ]) {
    const p = plan('c1', policy, scoped);
    const before = state(p.floor());
    const face = faceOf(p.floor(), room, 'W3.1');
    p.applied(face, distance);
    p.applied(face, -distance);
    assert.deepEqual(differences(before, state(p.floor())), [], `${room} ${distance} ${policy}`);
  }
});

test(
  "the shared wall's other end returns with its answers after a short push",
  {
    todo:
      'chunk 6 (found 2026-12-20, on HEAD too): pushed 0.1 m (or the Bedroom pulled 2 cm), a ' +
      "piece at the east end (the Bedroom's corner with W2) comes back as a wall of its own, " +
      'W5.1, when W3.1 has answers',
  },
  () => {
    for (const [room, distance] of [
      [1, 0.1],
      [0, -0.02],
    ]) {
      const p = plan('c1');
      const before = state(p.floor());
      const face = faceOf(p.floor(), room, 'W3.1');
      p.applied(face, distance);
      p.applied(face, -distance);
      assert.deepEqual(differences(before, state(p.floor())), [], `${room} ${distance}`);
    }
  }
);

test("pushed, the Bedroom's end returns along Room 2's west wall and W3 stays where it is", () => {
  const p = plan('c1');
  p.applied(faceOf(p.floor(), 1, 'W3.1'), 0.3);
  const bedroom = p.floor().rooms[0];
  // The return stands outside Room 2's west wall (x 3, 0.2 m thick): x 2.8, down to W3's line.
  assert.ok(
    bedroom.vertices.some((v) => near(v, { x: 2.8, y: 3 })),
    JSON.stringify(bedroom.vertices)
  );
  assert.ok(bedroom.vertices.some((v) => Math.abs(v.x - 2.8) < 5e-6 && v.y < 2.8));
  // Nothing of the Bedroom's north line west of the return moved: W3 runs from x 0 to x 2.8.
  assert.ok(bedroom.vertices.every((v) => v.x > 2.8 - 5e-6 || v.y === 0 || v.y === 3));
  assert.ok(Math.abs(lengthOf(p.floor(), 0, 'W3') - 2.8) < 5e-6, lengthOf(p.floor(), 0, 'W3'));
  const w3 = p.floor().walls.find((wall) => wall.autoLabel === 'W3');
  assert.equal(w3.values.material, 'W3 brick');
});

test("a short drag slides the bend along W3 until it would pass Room 2's wall, and returns", () => {
  // 2 cm into the Bedroom: the bend slides 0.17 m along W3 to x 2.82, short of Room 2's west
  // wall (outside it, x 2.8), as before; then on to 0.3 m it ends as a push of 0.3 m at once.
  const p = plan('c1');
  const before = state(p.floor());
  const face = faceOf(p.floor(), 1, 'W3.1');
  p.applied(face, 0.02);
  const bedroom = p.floor().rooms[0];
  assert.ok(
    bedroom.vertices.some((v) => near(v, { x: 2.820180513, y: 3 })),
    JSON.stringify(bedroom.vertices)
  );
  assert.ok(bedroom.vertices.every((v) => Math.abs(v.x - 2.8) > 1e-3));
  p.applied(face, 0.28);
  const once = plan('c1');
  once.applied(faceOf(once.floor(), 1, 'W3.1'), 0.3);
  assert.deepEqual(
    state(p.floor()).map((room) => room.outline.map(({ x, y }) => [x.toFixed(6), y.toFixed(6)])),
    state(once.floor()).map((room) => room.outline.map(({ x, y }) => [x.toFixed(6), y.toFixed(6)]))
  );
  p.applied(face, -0.3);
  assert.deepEqual(differences(before, state(p.floor())), []);
  // The other way, 2 cm: the Bedroom grows along Room 2's west wall line, its corner square on
  // W3's line.
  // Without answers: with them, the Bedroom's own 2 cm pull leaves chunk 6's piece at the shared
  // wall's other end (see the `todo` above).
  for (const [room, distance] of [
    [1, -0.02],
    [0, 0.02],
    [0, -0.02],
  ]) {
    const q = plan('c1', 'move_wall', false, false);
    const start = state(q.floor());
    const shared = faceOf(q.floor(), room, 'W3.1');
    q.applied(shared, distance);
    q.applied(shared, -distance);
    assert.deepEqual(differences(start, state(q.floor())), [], `${room} ${distance}`);
  }
});

test('the shared wall moved towards Room 2 applies on that plan, and returns', () => {
  for (const [room, distance, policy, scoped] of [
    [1, -0.1, 'move_wall', false],
    [1, -0.3, 'move_wall', false],
    [0, 0.1, 'move_wall', false],
    [0, 0.3, 'move_wall', false],
    [0, 0.3, 'widen', true],
  ]) {
    const p = plan('c1', policy, scoped);
    const before = state(p.floor());
    const face = faceOf(p.floor(), room, 'W3.1');
    const bend = p.floor().rooms[0].vertices.find((v) => near(v, { x: 2.988042892, y: 3 }));
    p.applied(face, distance);
    // The Bedroom grows along Room 2's west wall (its room face, x 3) down to W3's line, and its
    // corner squares up there as Room 2's does when Room 2 grows: W3 lengthens the 12 mm by which
    // the bend stood short of x 3, and no 12 mm piece of the old line stays. The bend's corner
    // moves with the line (the shared wall still ends there); back, it returns to its place.
    const bedroom = p.floor().rooms[0];
    assert.ok(
      bedroom.vertices.some((v) => near(v, { x: 3, y: 3 })),
      JSON.stringify(bedroom.vertices)
    );
    assert.ok(bedroom.vertices.every((v) => !near(v, bend)));
    assert.ok(
      bedroom.vertices.some((v) => v.id === bend.id && Math.abs(v.x - 3) < 5e-6 && v.y > 3.05)
    );
    assert.ok(Math.abs(lengthOf(p.floor(), 0, 'W3') - 3) < 5e-6, lengthOf(p.floor(), 0, 'W3'));
    p.applied(face, -distance);
    assert.deepEqual(differences(before, state(p.floor())), [], `${room} ${distance} ${policy}`);
  }
});

test('a drag back that stops within 0.15 mm of its start returns exactly', () => {
  // A host rounds the dragged points (the web: 3 decimals of canvas units, 0.05 mm), so a drag
  // back can miss the distance out by a few hundredths of a millimetre. Within SAME of where the
  // moved line passes a corner beyond its ends, the drag lands there (both rooms).
  for (const [name, room, out, back, policy, scoped] of [
    ['c1', 0, 0.3019, -0.30187, 'move_wall', false],
    ['c1', 0, 0.3019, -0.30193, 'move_wall', false],
    ['c1', 1, 0.3022, -0.30217, 'move_wall', false],
    ['c1', 0, 0.3022, -0.30217, 'widen', true],
    ['c1', 1, 0.3022, -0.30217, 'widen', true],
    ['square', 0, 0.3, -0.29997, 'move_wall', false],
    ['square', 0, 0.3, -0.30003, 'move_wall', false],
    ['square', 1, 0.3, -0.29997, 'move_wall', false],
  ]) {
    const p = plan(name, policy, scoped);
    const before = state(p.floor());
    const face = faceOf(p.floor(), room, 'W3.1');
    p.applied(face, out);
    p.applied(face, back);
    assert.deepEqual(differences(before, state(p.floor())), [], `${name} ${room} ${out} ${back}`);
  }
});

test("pushed into Room 2 and dragged back a little short, the Bedroom's wall applies", () => {
  // Short by more than 0.15 mm the drag back is a drag of its own: the corner stays a little off
  // (on the return or on W3), and nothing refuses it.
  for (const back of [-0.297, -0.2975, -0.2979, -0.3005, -0.3012]) {
    const p = plan('c1');
    const face = faceOf(p.floor(), 0, 'W3.1');
    p.applied(face, 0.3019);
    p.applied(face, back);
  }
});

test('W3 dragged up, then down past where it started, steps at the bend as a direct drag does', () => {
  // The step closes at the bend and the drag goes on as from the start: W3's end does not slide
  // along W3.1 (the shared wall stays where it ends), so W3 keeps its length beside the bend.
  const sorted = (floor) =>
    floor.rooms.map((room) =>
      room.vertices.map(({ x, y }) => `${x.toFixed(6)},${y.toFixed(6)}`).sort()
    );
  for (const [up, down] of [
    [-0.3, 0.4],
    [-0.3, 0.6],
    [-0.1, 0.4],
  ]) {
    const p = plan('c1');
    const bend = p.floor().rooms[0].vertices.find((v) => near(v, { x: 2.988042892, y: 3 }));
    const face = faceOf(p.floor(), 0, 'W3');
    p.applied(face, up);
    p.applied(face, down);
    const direct = plan('c1');
    direct.applied(faceOf(direct.floor(), 0, 'W3'), up + down);
    assert.deepEqual(sorted(p.floor()), sorted(direct.floor()), `${up} then ${down}`);
    assert.ok(p.floor().rooms[0].vertices.some((v) => v.id === bend.id && near(v, bend)));
  }
  // Dragged up again from there, W3 does not reach the Shared door (no confirmation is asked).
  const p = plan('c1');
  const face = faceOf(p.floor(), 0, 'W3');
  p.applied(face, -0.3);
  p.applied(face, 0.6);
  p.applied(face, -0.5);
});

test("the Bedroom's W3 dragged steps square at the bend, and returns", () => {
  for (const distance of [-0.1, -0.3, 0.1]) {
    const p = plan('c1');
    const before = state(p.floor());
    const bend = p.floor().rooms[0].vertices.find((v) => near(v, { x: 2.988042892, y: 3 }));
    assert.ok(bend, 'the bend');
    const shared = p.floor().rooms[0].vertices.filter((v) => v.y < 3 && v.x > 2.98);
    const face = faceOf(p.floor(), 0, 'W3');
    p.applied(face, distance);
    if (distance < 0) {
      // Pulled in: the bend stays where the shared wall ends, the step stands on it.
      const bedroom = p.floor().rooms[0];
      assert.ok(bedroom.vertices.some((v) => v.id === bend.id && near(v, bend)));
      assert.ok(bedroom.vertices.some((v) => near(v, { x: bend.x, y: 3 + distance })));
      for (const vertex of shared)
        assert.ok(
          bedroom.vertices.some((v) => near(v, vertex)),
          'the shared wall stays'
        );
    }
    p.applied(face, -distance);
    assert.deepEqual(differences(before, state(p.floor())), [], `W3 ${distance}`);
  }
});

// Every wall face of the square example and of both slanted plans, dragged out and back. Left out
// as designed: `widen`'s drag away from a shared wall (the widened wall moves whole when dragged
// back, N3) and `widen` outside an entry (only an entry returns the neighbour it pushed).
// Chunk 6 (a drag's leftover that ends as caps): a cap stays where a wall was. On the plain
// example: with different answers on W3 and W3.1 more of the leftover stays (chunk 6 too).
const LEFTOVER = new Set([
  'square Bedroom W2 0.1',
  'square Bedroom W3 0.1',
  'square Bedroom W3 0.3',
  'square Room 2 W5 0.1',
  'square Room 2 W5 0.3',
  'square Room 2 W8 0.1',
  'c0 Bedroom W2 0.1',
  'c0 Bedroom W3 0.1',
  'c0 Room 2 W8 0.3',
  'c1 Bedroom W2 0.1',
]);
function sweep(name, policy, keep) {
  const failures = [];
  const start = plan(name, policy, policy === 'widen', false);
  const floor = start.floor();
  for (const [roomIndex, room] of floor.rooms.entries())
    for (const face of room.faces) {
      const label = floor.walls.find((wall) => wall.id === face.wallId).autoLabel;
      const shared = floor.rooms.some(
        (other, index) => index !== roomIndex && other.faces.some((x) => x.wallId === face.wallId)
      );
      for (const distance of [0.1, -0.1, 0.3, -0.3]) {
        if (policy === 'widen' && shared && distance < 0) continue;
        const key = `${name} ${['Bedroom', 'Room 2'][roomIndex]} ${label} ${distance}`;
        if (!keep(LEFTOVER.has(key))) continue;
        const p = plan(name, policy, policy === 'widen', false);
        const before = state(p.floor());
        const out = p.drag(face.id, distance);
        const back = out.status === 'applied' ? p.drag(face.id, -distance) : out;
        if (back.status !== 'applied')
          failures.push(
            `${key} ${policy}: ${back.status} ${back.issues.map((issue) => issue.code).join()}`
          );
        else
          for (const found of differences(before, state(p.floor())))
            failures.push(`${key} ${policy}: ${found}`);
      }
    }
  return failures;
}

for (const name of ['square', 'c0', 'c1'])
  for (const policy of ['move_wall', 'widen'])
    test(`every wall of the ${name} plan dragged out and back returns (${policy}${policy === 'widen' ? ', in an entry' : ''})`, () => {
      assert.deepEqual(
        sweep(name, policy, (leftover) => !leftover),
        []
      );
    });

test(
  'a wall dragged out and back leaves no cap where a wall was',
  { todo: 'chunk 6: a drag’s leftover that ends as caps' },
  () => {
    for (const name of ['square', 'c0', 'c1'])
      for (const policy of ['move_wall', 'widen'])
        assert.deepEqual(
          sweep(name, policy, (leftover) => leftover),
          []
        );
  }
);
