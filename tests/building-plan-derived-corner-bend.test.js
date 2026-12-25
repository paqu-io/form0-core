import test from 'node:test';
import assert from 'node:assert/strict';
import { differences, faceOf, moveCorner, near, plan, state } from './helpers/example-rounds.js';

// A corner dragged so that the wall beside a shared one turns about the bend between them (note 2,
// decided 2026-12-24). The bend stayed, and the turned wall cut the other room's corner across it by
// a fraction of a millimetre: refused. Now the bend slides along the shared wall's line, a few
// millimetres, until the wall clears that corner; the other room doesn't move.

const TOP_RIGHT = { x: 8, y: 3.2 }; // Room 2's
const BOTTOM_LEFT = { x: 0, y: 3 }; // the Bedroom's
const told = (p, ...rest) =>
  `${rest.join(' ')}: ${JSON.stringify(p.floor().rooms.map((r) => r.vertices.map(({ x, y }) => [x, y])))}`;
const applied = (p, room, at, by, ...rest) => {
  const result = moveCorner(p, room, at, by);
  assert.equal(result.status, 'applied', `${rest.join(' ')}: ${JSON.stringify(result.issues)}`);
  assert.deepEqual(p.session.validate(), []);
};
const bendOf = (p, room) =>
  p.floor().rooms[room].vertices.find((v, i, all) => {
    // The room's own side and the shared wall meet there: a station the line turns at.
    const [a, b] = [all.at(i - 1), all[(i + 1) % all.length]];
    const turn = (v.x - a.x) * (b.y - v.y) - (v.y - a.y) * (b.x - v.x);
    const size = Math.hypot(v.x - a.x, v.y - a.y) * Math.hypot(b.x - v.x, b.y - v.y);
    return v.physicalBoundaryId && Math.abs(turn / size) > 1e-3;
  });
const isShared = (p) =>
  p
    .floor()
    .walls.find((w) => w.autoLabel === 'W3.1')
    ?.sides.filter((s) => s.roomId).length === 2;

/** Room 2's corner clear of W3's outer face: how far beyond it, across W3 (0.2 m thick). */
const clearance = (p, thickness = 0.2) => {
  const [bedroom, room2] = p.floor().rooms;
  const bend = bendOf(p, 0);
  const far = bedroom.vertices.find((v) => v.x === 0 && v.y > 2);
  const corner = room2.vertices.find((v) => !v.physicalBoundaryId && Math.abs(v.x - 3) < 1e-6);
  const [x, y] = [bend.x - far.x, bend.y - far.y];
  return (x * (corner.y - far.y) - y * (corner.x - far.x)) / Math.hypot(x, y) - thickness;
};

test('W3 turned outwards beside a slanted shared wall clears Room 2’s corner', () => {
  for (const slant of [0.05, 0.1, 0.3, 0.6])
    for (const distance of [0.02, 0.1, 0.3, 0.6, 1.5]) {
      const p = plan('square');
      applied(p, 1, TOP_RIGHT, [0, slant], slant);
      const before = state(p.floor())[1];
      const bend = bendOf(p, 0);
      applied(p, 0, BOTTOM_LEFT, [0, distance], slant, distance);
      const text = told(p, slant, distance);
      const now = bendOf(p, 0);
      assert.ok(isShared(p), text);
      const room2 = state(p.floor())[1];
      assert.deepEqual(
        [room2.outline[0], room2.outline.slice(-3)],
        [before.outline[0], before.outline.slice(-3)],
        text
      );
      assert.ok(clearance(p) > -0.00016, `${clearance(p)} ${text}`);
      // Along the shared wall's line, away from its end, by millimetres.
      assert.ok(
        Math.abs(now.y - 3.2 - (bend.y - 3.2) - ((now.x - bend.x) * slant) / 5) < 1e-5,
        text
      );
      assert.ok(now.x < bend.x && bend.x - now.x < (distance <= 0.3 ? 0.013 : 0.06), text);
    }
});

test('dragged back, with a Save between, the bend is where it was', () => {
  for (const [first, second] of [
    [0.1, 0.1],
    [0.1, 0.6],
    [0.4, 0.1],
    [0.4, 0.6],
  ]) {
    const p = plan('square');
    applied(p, 1, TOP_RIGHT, [0, first]);
    const before = state(p.floor());
    applied(p, 0, BOTTOM_LEFT, [0, second]);
    applied(p, 0, { x: 0, y: 3 + second }, [0, -second]);
    assert.deepEqual(differences(before, state(p.floor())), [], told(p, first, second));
  }
});

test('the mirror: W5 turned beside the shared wall clears the Bedroom’s corner', () => {
  for (const [slant, distance] of [
    [0.1, 0.1],
    [0.1, 0.3],
    [0.3, 0.1],
  ]) {
    const p = plan('square');
    applied(p, 0, BOTTOM_LEFT, [0, -slant], slant);
    const [before] = state(p.floor());
    applied(p, 1, TOP_RIGHT, [0, -distance], slant, distance);
    assert.ok(isShared(p), told(p, slant, distance));
    const [bedroom] = state(p.floor());
    assert.deepEqual(bedroom.outline.slice(0, 3), before.outline.slice(0, 3));
  }
});

test('W3 swung through straight, from one side to the other, clears the corner and returns', () => {
  // Beside an upward slant the bend stands short of Room 2's corner, beside a downward one past it.
  for (const slant of [-0.6, -0.3, -0.1, 0.1, 0.3])
    for (const distance of [-1, -0.3, -0.05, 0.05, 0.1, 0.3, 0.6, 1]) {
      const p = plan('square');
      applied(p, 1, TOP_RIGHT, [0, slant], slant);
      const before = state(p.floor());
      applied(p, 0, BOTTOM_LEFT, [0, distance], slant, distance);
      assert.ok(isShared(p), told(p, slant, distance));
      applied(p, 0, { x: 0, y: 3 + distance }, [0, -distance], slant, distance, 'back');
      assert.deepEqual(differences(before, state(p.floor())), [], told(p, slant, distance));
    }
});

test('W3 of another thickness than the shared wall clears the corner too', () => {
  for (const [slant, thicknesses, distances] of [
    [0.3, [0.15, 0.25, 0.4], [0.1, 0.6]],
    [-0.3, [0.1, 0.15, 0.25, 0.4], [0.6, 1]],
  ])
    for (const thickness of thicknesses)
      for (const distance of distances) {
        const p = plan('square');
        applied(p, 1, TOP_RIGHT, [0, slant]);
        const wall = p.floor().walls.find((entry) => entry.autoLabel === 'W3');
        const set = p.session.apply({
          floorId: p.floorId,
          type: 'set_property',
          wallId: wall.id,
          property: 'wall_thickness',
          value: thickness,
        });
        assert.equal(set.status, 'applied', `${slant} ${thickness} ${JSON.stringify(set.issues)}`);
        applied(p, 0, BOTTOM_LEFT, [0, distance], slant, thickness, distance);
        const text = told(p, slant, thickness, distance);
        assert.ok(isShared(p), text);
        // Thicker than the shared wall, W3's end is trimmed along Room 2's side instead (`applied`
        // checks that no wall runs into a room; building-plan-derived-thick-outside-walls).
        if (thickness <= 0.2) assert.ok(clearance(p, thickness) > -0.00016, text);
      }
});

test('a corner dragged along its wall’s own line leaves the bend where it is', () => {
  const p = plan('c1');
  const bend = bendOf(p, 0);
  applied(p, 0, BOTTOM_LEFT, [-0.5, 0]);
  assert.ok(near(bendOf(p, 0), bend), told(p));
});

test('the wall beside a bend is dragged on from there as before', () => {
  const p = plan('square');
  applied(p, 1, TOP_RIGHT, [0, 0.1]);
  applied(p, 0, BOTTOM_LEFT, [0, 0.3]);
  for (const [room, label, distance] of [
    [0, 'W4', 0.1],
    [1, 'W7', 0.1],
    [1, 'W6', 0.1],
  ])
    p.applied(faceOf(p.floor(), room, label), distance);
  assert.ok(isShared(p));
});
