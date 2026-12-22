import test from 'node:test';
import assert from 'node:assert/strict';
import { differences, faceOf, lengthOf, near, plan, state } from './helpers/example-rounds.js';

// The slanted round (G4, diagonals; decided 2026-12-20, option B). Room 2's north-east corner moved
// from (8, 3.2) to (8, 2.6) turns the shared wall by about 6.8°, and the Bedroom's north line,
// turned about its station where the shared wall ends, bends there (x 2.988). That bend is where
// the shared wall ends, not a corner of the Bedroom: a stretch moved up to it ends as at a
// straight station (a return along Room 2's west wall, as on a square plan), whichever side of it
// moves. A wall dragged out and back returns: both rooms' outlines, their corners, the walls each
// room lists and their answers.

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

test("the shared wall's other end returns with its answers after a short push", () => {
  // Pushed 0.1 m (or the Bedroom pulled 2 cm), a piece at the east end (the Bedroom's corner with
  // W2) is covered, then a wall again: it is W3.1's, not a new blank wall (chunk 6).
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
});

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
  for (const [room, distance] of [
    [1, -0.02],
    [0, 0.02],
    [0, -0.02],
  ]) {
    const q = plan('c1');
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
