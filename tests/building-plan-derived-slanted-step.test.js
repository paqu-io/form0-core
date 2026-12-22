import test from 'node:test';
import assert from 'node:assert/strict';
import { differences, faceOf, lengthOf, near, plan, state } from './helpers/example-rounds.js';

// A room's own wall dragged past the end of the slanted shared wall beside it leaves a step there and
// keeps its length, as on a square plan; it doesn't slide along the shared wall's line (chunk 6,
// unit D; decided 2026-12-22). On c0 Room 2's north-west corner is raised, so the shared W3.1 runs up
// to the left: the Bedroom's W3 (y 3, x 0 to 2.8) stands below the end of it, at x 2.8. The last
// 0.22 m of W3.1 there is a stretch covered by Room 2's left wall, not a contact of the two rooms.

/**
 * Where the Bedroom's side of W3.1 ends, over W3's end. Room 2's side runs from (3, 2.6) to
 * (8, 3.2), 0.12 down per metre; the wall is 0.2 m thick, so the Bedroom's side is
 * 0.2 × √(1 + 0.12²) = 0.201435 above it: at x 2.8, 2.6 − 0.024 − 0.201435.
 */
const END = { x: 2.8, y: 2.374565 };
const has = (room, point) =>
  room.vertices.some((v) => Math.hypot(v.x - point.x, v.y - point.y) < 1e-4);

test('W3 dragged up past the end of the slanted W3.1 keeps its length and leaves a step', () => {
  for (const [policy, scoped] of [
    ['move_wall', false],
    ['widen', true],
  ])
    for (const distance of [-0.65, -0.75, -0.9, -1.5]) {
      const p = plan('c0', policy, scoped, false);
      const shared = lengthOf(p.floor(), 0, 'W3.1');
      p.applied(faceOf(p.floor(), 0, 'W3'), distance);
      const [bedroom] = p.floor().rooms;
      const told = `${policy} ${distance}: ${JSON.stringify(bedroom.vertices.map(({ x, y }) => [x, y]))}`;
      assert.ok(Math.abs(lengthOf(p.floor(), 0, 'W3') - 2.8) < 1e-4, told);
      assert.ok(has(bedroom, { x: 2.8, y: 3 + distance }), `the step, ${told}`);
      assert.ok(has(bedroom, END), `the shared wall's end, ${told}`);
      assert.ok(Math.abs(lengthOf(p.floor(), 0, 'W3.1') - shared) < 1e-4, `W3.1, ${told}`);
    }
});

test('and dragged back, W3 is where it was: the step closes', () => {
  // The step W8.1 to Room 2 ends once W3 is above Room 2's corner, so the wall there is a new one.
  const drawn = (floor) =>
    state(floor).map(({ outline, corners }) => ({ outline, corners, walls: [] }));
  for (const [policy, scoped] of [
    ['move_wall', false],
    ['widen', true],
  ])
    for (const distances of [
      [-0.65, 0.65],
      [-0.9, 0.9],
      [-0.6, -0.3, 0.9],
      [-0.9, 0.3, 0.6],
      [-0.9, 0.4, 0.5],
    ]) {
      const p = plan('c0', policy, scoped, false);
      const before = drawn(p.floor());
      const count = p.floor().walls.length;
      const w3 = faceOf(p.floor(), 0, 'W3');
      for (const distance of distances) p.applied(w3, distance);
      assert.deepEqual(differences(before, drawn(p.floor())), [], `${policy} ${distances}`);
      assert.equal(p.floor().walls.length, count, `${policy} ${distances}`);
    }
});

test('nor does it slide on from within a millimetre of the corner', () => {
  // 0.625435 m up, W3 is level with W3.1's end: a typed 0.625 stops 0.4 mm short of it.
  for (const first of [-0.625, -0.626])
    for (const [then, last] of [
      [-0.1, 0.1],
      [-0.5, 0.5],
      [0.2, -0.2],
    ]) {
      const p = plan('c0', 'widen', true, false);
      const w3 = faceOf(p.floor(), 0, 'W3');
      p.applied(w3, first);
      const told = `${first} then ${then}`;
      assert.ok(Math.abs(lengthOf(p.floor(), 0, 'W3') - 2.8) < 1e-4, `${first}`);
      p.applied(w3, then);
      const [bedroom] = p.floor().rooms;
      assert.ok(Math.abs(lengthOf(p.floor(), 0, 'W3') - 2.8) < 1e-4, `W3 is 2.80 m, ${told}`);
      assert.ok(has(bedroom, { x: 2.8, y: 3 + first + then }), `the step, ${told}`);
      assert.ok(has(bedroom, END), `the shared wall's end, ${told}`);
      p.applied(w3, last);
      assert.ok(Math.abs(lengthOf(p.floor(), 0, 'W3') - 2.8) < 1e-4, `back, ${told}`);
    }
});
