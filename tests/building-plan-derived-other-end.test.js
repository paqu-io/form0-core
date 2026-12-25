import test from 'node:test';
import assert from 'node:assert/strict';
import { differences, moveCorner, near, plan, state } from './helpers/example-rounds.js';

// The corner at a slanted shared wall's other end (decided 2026-12-24). The other room's side turns
// with it, and its corner slid to where that side met the room's own wall, up to metres away. Now
// that room makes the step it makes on the square plan, and a plain bend only where the two walls
// meet within the wall across it. A shared wall turned about its bend keeps the other room's corner.

const TOP_RIGHT = { x: 8, y: 3.2 }; // Room 2's
const TOP_LEFT = { x: 3, y: 3.2 }; // Room 2's
const BOTTOM_LEFT = { x: 0, y: 3 }; // the Bedroom's
const DISTANCES = [-0.6, -0.3, -0.1, -0.05, -0.02, 0.02, 0.05, 0.1, 0.3, 0.6];
const SLANTS = [-0.6, -0.3, -0.1, 0.1, 0.3, 0.6];

const told = (p, ...rest) =>
  `${rest.join(' ')}: ${JSON.stringify(p.floor().rooms.map((r) => r.vertices.map(({ x, y }) => [x, y])))}`;
const applied = (p, room, at, by, ...rest) => {
  const result = moveCorner(p, room, at, by);
  assert.equal(result.status, 'applied', `${rest.join(' ')}: ${JSON.stringify(result.issues)}`);
  assert.deepEqual(p.session.validate(), []);
};
const isShared = (p) =>
  p
    .floor()
    .walls.find((w) => w.autoLabel === 'W3.1')
    ?.sides.filter((s) => s.roomId).length === 2;
const corners = (p, room) => p.floor().rooms[room].vertices.filter((v) => !v.physicalBoundaryId);
/** The Bedroom's bottom-right corner, wherever a slant put it. */
const bottomRight = (p) => corners(p, 0).find((v) => v.x === 5 && v.y > 1);
const slanted = (slant) => {
  const p = plan('square');
  if (slant) applied(p, 1, TOP_RIGHT, [0, slant], slant);
  return p;
};
/** Where the Bedroom leaves W3's line (y 3), going right. */
const endOfW3 = (p) =>
  Math.max(
    ...p
      .floor()
      .rooms[0].vertices.filter((v) => Math.abs(v.y - 3) < 1e-6)
      .map((v) => v.x)
  );
const has = (p, room, point) => p.floor().rooms[room].vertices.some((v) => near(v, point));

test('Room 2’s top-left corner beside a slanted shared wall: W3 keeps its place and its length', () => {
  for (const slant of SLANTS)
    for (const distance of DISTANCES) {
      const p = slanted(slant);
      applied(p, 1, TOP_LEFT, [0, distance], slant, distance);
      const text = told(p, slant, distance);
      assert.ok(isShared(p), text);
      assert.ok(has(p, 0, BOTTOM_LEFT), text);
      // Room 2's left wall W8 stands from x 2.8 to 3: the step, or the bend, is there.
      const end = endOfW3(p);
      assert.ok(end > 2.8 - 1e-5 && end < 3.02, `${end} ${text}`);
      if (distance <= -0.1) assert.ok(Math.abs(end - 2.8) < 1e-5, `${end} ${text}`);
      if (distance >= 0.1) assert.ok(Math.abs(end - 3) < 1e-5, `${end} ${text}`);
    }
});

test('the mirror: the Bedroom’s bottom-right corner, W5 keeps its place', () => {
  for (const slant of SLANTS)
    for (const distance of DISTANCES) {
      const p = plan('square');
      applied(p, 0, BOTTOM_LEFT, [0, -slant], slant);
      applied(p, 0, { x: 5, y: 3 }, [0, -distance], slant, distance);
      const text = told(p, slant, distance);
      assert.ok(isShared(p), text);
      assert.ok(has(p, 1, TOP_RIGHT), text);
      const start = Math.min(
        ...p
          .floor()
          .rooms[1].vertices.filter((v) => Math.abs(v.y - 3.2) < 1e-6 && v.x > 4)
          .map((v) => v.x)
      );
      if (distance <= -0.1) assert.ok(Math.abs(start - 5.2) < 1e-5, `${start} ${text}`);
      if (distance >= 0.1) assert.ok(Math.abs(start - 5) < 1e-5, `${start} ${text}`);
    }
});

test('the shared wall turned about its bend leaves the other room’s corner where it is', () => {
  // Through straight as well, where the drag was refused: the two rooms' faces no longer matched.
  for (const slant of SLANTS)
    for (const distance of DISTANCES) {
      const p = slanted(slant);
      applied(p, 0, bottomRight(p), [0, distance], slant, distance);
      const text = told(p, slant, distance);
      assert.ok(isShared(p), text);
      assert.ok(has(p, 1, TOP_LEFT) && has(p, 0, BOTTOM_LEFT), text);
    }
});

test('dragged back, with a Save between, either corner returns the plan', () => {
  for (const slant of [0, ...SLANTS])
    for (const distance of DISTANCES)
      for (const room of [0, 1]) {
        const p = slanted(slant);
        const before = state(p.floor());
        const at = room ? TOP_LEFT : bottomRight(p);
        applied(p, room, at, [0, distance], slant, distance, room);
        applied(p, room, { x: at.x, y: at.y + distance }, [0, -distance], slant, distance, 'back');
        assert.deepEqual(differences(before, state(p.floor())), [], told(p, slant, distance, room));
      }
});

test('the shared wall made level again: W3 stays and the Bedroom steps, as on the square plan', () => {
  for (const distance of [-0.3, -0.1, 0.1, 0.3]) {
    const p = slanted(distance);
    applied(p, 1, TOP_LEFT, [0, distance], distance);
    const direct = plan('square');
    applied(direct, 1, TOP_LEFT, [0, distance]);
    const text = told(p, distance);
    assert.ok(has(p, 0, BOTTOM_LEFT) && isShared(p), text);
    assert.ok(Math.abs(endOfW3(p) - endOfW3(direct)) < 1e-5, text);
  }
});

test('on c0 and c1 as well', () => {
  for (const [name, room, at] of [
    ['c1', 1, TOP_LEFT],
    ['c1', 0, { x: 5, y: 2.758596 }],
    ['c0', 0, { x: 5, y: 2.638596 }],
  ])
    for (const distance of [-0.4, -0.2, -0.1, -0.02, 0.02, 0.1, 0.2, 0.4]) {
      const p = plan(name);
      const start = corners(p, room).find((v) => Math.hypot(v.x - at.x, v.y - at.y) < 1e-3);
      const before = state(p.floor());
      const from = { x: start.x, y: start.y };
      applied(p, room, from, [0, distance], name, room, distance);
      assert.ok(isShared(p), told(p, name, room, distance));
      const now = { x: from.x, y: from.y + distance };
      applied(p, room, now, [0, -distance], name, room, distance, 'back');
      assert.deepEqual(differences(before, state(p.floor())), [], told(p, name, room, distance));
    }
});

test('a typed rise at that corner leaves the plan the drag leaves', () => {
  // Room 2's top side, its top-right corner kept: the rise typed says where the corner goes.
  for (const [slant, distance] of [
    [-0.6, -0.3],
    [-0.6, 0.05],
    [-0.6, 0.3],
    [0.1, -0.3],
    [0.1, 0.05],
    [0.6, -0.3],
    [0.6, 0.3],
  ]) {
    const dragged = slanted(slant);
    applied(dragged, 1, TOP_LEFT, [0, distance], slant, distance);
    const p = slanted(slant);
    const end = (point) => ({
      kind: 'corner',
      vertexId: corners(p, 1).find((v) => near(v, point)).id,
    });
    const typed = p.session.apply({
      floorId: p.floorId,
      type: 'set_length',
      roomId: p.floor().rooms[1].id,
      from: end(TOP_LEFT),
      to: end({ x: 8, y: 3.2 + slant }),
      keep: 'to',
      rise: Math.abs(slant - distance),
    });
    assert.equal(typed.status, 'applied', `${slant} ${distance} ${JSON.stringify(typed.issues)}`);
    const expected = state(dragged.floor());
    state(p.floor()).forEach(({ outline }, i) => {
      const same = outline.length === expected[i].outline.length;
      const every = outline.every((point, k) => near(point, expected[i].outline[k]));
      assert.ok(same && every, told(p, slant, distance));
    });
  }
});

test('a thickness typed after the slant: the corner goes out and comes back', () => {
  for (const [slant, thickness] of [
    [-0.1, 0.3],
    [0.1, 0.3],
    [-0.6, 0.3],
    [0.6, 0.3],
    [-0.1, 0.1],
    [0.1, 0.1],
  ])
    for (const distance of [-0.3, -0.1, 0.1, 0.3]) {
      // Refused ("walls cross"), logged: the shared wall thinner than W5, which it goes on to, and
      // the corner pulled towards the Bedroom (building-plan-ui.md in form0-react, 2026-12-25).
      if (slant === -0.1 && thickness === 0.1 && distance < 0) continue;
      const p = slanted(slant);
      const wall = p.floor().walls.find((entry) => entry.autoLabel === 'W3.1');
      const set = p.session.apply({
        floorId: p.floorId,
        type: 'set_property',
        wallId: wall.id,
        property: 'wall_thickness',
        value: thickness,
      });
      const what = [slant, thickness, distance];
      assert.equal(set.status, 'applied', `${what} ${JSON.stringify(set.issues)}`);
      const { x, y } = corners(p, 1)[0];
      applied(p, 1, { x, y }, [0, distance], ...what);
      applied(p, 1, { x, y: y + distance }, [0, -distance], ...what, 'back');
      assert.ok(isShared(p), told(p, ...what));
    }
});
