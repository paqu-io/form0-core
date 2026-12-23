import test from 'node:test';
import assert from 'node:assert/strict';
import { createBuildingPlanSession } from '../src/index.js';
import { createBuildingPlanExample } from '../examples/building-plan/create-example.js';
import { derivedSpecifications, writeBack } from './helpers/building-plan-derive.js';
import { differences, faceOf, lengthOf, plan, state } from './helpers/example-rounds.js';

// A room's own wall dragged past the end of the slanted shared wall beside it leaves a step there, as on
// a square plan; it doesn't slide along the shared wall's line (chunk 6, unit D; decided 2026-12-22).
// The step stands in line with the other room's wall (decided the same day, after unit D's hand test).
// On c0 Room 2's north-west corner is raised, so the shared W3.1 runs up to the left: the Bedroom's
// W3 (y 3, x 0 to 2.8) stands below the end of it. Room 2's left wall stands from x 2.8 to 3.0.

/**
 * Where the Bedroom's side of W3.1 meets the two sides of Room 2's left wall. Room 2's side of it runs
 * from (3, 2.6) to (8, 3.2), 0.12 down per metre; the wall is 0.2 m thick, so the Bedroom's side is
 * 0.2 × √(1 + 0.12²) = 0.201435 above it: at x 3, 2.6 − 0.201435; at x 2.8, 0.024 higher.
 */
const INNER = { x: 3, y: 2.398565 };
const OUTER = { x: 2.8, y: 2.374565 };
const has = (room, point) =>
  room.vertices.some((v) => Math.hypot(v.x - point.x, v.y - point.y) < 1e-4);
const near = (value, expected) => Math.abs(value - expected) < 1e-4;
const POLICIES = [
  ['move_wall', false],
  ['widen', true],
];
const outlined = (floor) =>
  state(floor).map(({ outline }) => ({ outline, corners: [], walls: [] }));
const told = (p, ...rest) =>
  `${rest.join(' ')}: ${JSON.stringify(p.floor().rooms[0].vertices.map(({ x, y }) => [x, y]))}`;

/** W3 at height `y`, as it must be wherever it came from: its length, and its step (or none). */
function stands(p, y, ...rest) {
  const [bedroom] = p.floor().rooms;
  const message = told(p, ...rest);
  assert.ok(has(bedroom, { x: 0, y }), message);
  // Above the shared wall's end the step's wall is on W3's side; below it, on the other.
  const foot = y < OUTER.y - 1e-6 ? INNER : y > INNER.y + 1e-6 ? OUTER : null;
  const x = foot ? foot.x : OUTER.x + (y - OUTER.y) / 0.12;
  assert.ok(near(lengthOf(p.floor(), 0, 'W3'), x), `W3 is ${x} m, ${message}`);
  assert.ok(has(bedroom, { x, y }), message);
  if (foot) assert.ok(has(bedroom, foot), `the step's foot, ${message}`);
  const beside = bedroom.vertices.filter((v) => v.x > 2.7 && v.x < 3.01 && v.y < y + 1e-4);
  if (!foot) assert.equal(beside.length, 1, `no step, ${message}`);
}

test('W3 dragged up past the end of the slanted W3.1 leaves a step in line with Room 2’s wall', () => {
  for (const [policy, scoped] of POLICIES)
    for (const distance of [-0.65, -0.75, -0.9, -1.5]) {
      const p = plan('c0', policy, scoped, false);
      const shared = lengthOf(p.floor(), 0, 'W3.1');
      p.applied(faceOf(p.floor(), 0, 'W3'), distance);
      stands(p, 3 + distance, policy, distance);
      assert.ok(near(lengthOf(p.floor(), 0, 'W3.1'), shared), told(p, 'W3.1', policy, distance));
      // W1 to W4, W3.1 and the step: nothing beside W3.1 becomes a wall of its own.
      assert.equal(p.floor().rooms[0].faces.length, 6, told(p, policy, distance));
    }
});

test('and dragged back, W3 is where it was: the step closes', () => {
  // The step W8.1 to Room 2 ends once W3 is above Room 2's corner, so the wall there is a new one.
  const drawn = (floor) =>
    state(floor).map(({ outline, corners }) => ({ outline, corners, walls: [] }));
  for (const [policy, scoped] of POLICIES)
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

test('between the two sides of Room 2’s wall there is no step: W3 ends on W3.1’s line', () => {
  for (const [policy, scoped] of POLICIES)
    for (const y of [2.375, 2.38, 2.39, 2.398]) {
      // From below, and from above.
      for (const first of [[], [-1]]) {
        const p = plan('c0', policy, scoped, false);
        const w3 = faceOf(p.floor(), 0, 'W3');
        for (const distance of first) p.applied(w3, distance);
        p.applied(w3, y - 3 - (first[0] ?? 0));
        stands(p, y, policy, y, first);
      }
    }
});

test('where W3 has been doesn’t matter, only where it is', () => {
  // By the shared wall's end itself (0.625435 up), 0.4 mm short of it or past it, and between.
  for (const [policy, scoped] of POLICIES)
    for (const first of [-0.625435, -0.625, -0.626, -0.61, -0.9])
      for (const then of [-0.9, -0.3, -0.05, 0.05, 0.2, 0.625, 0.9]) {
        const p = plan('c0', policy, scoped, false);
        const w3 = faceOf(p.floor(), 0, 'W3');
        const before = p.floor();
        p.applied(w3, first);
        const there = p.floor();
        stands(p, 3 + first, policy, first);
        p.applied(w3, then);
        stands(p, 3 + first + then, policy, first, 'then', then);
        // And back again, exactly.
        p.applied(w3, -then);
        const at = `${policy} ${first}, ${then}, back`;
        assert.deepEqual(differences(outlined(there), outlined(p.floor())), [], at);
        p.applied(w3, -first);
        assert.deepEqual(differences(outlined(before), outlined(p.floor())), [], `${at}, start`);
      }
});

test('W3 a hair off that corner goes on as from the corner itself', () => {
  // The web page saves lengths to 0.01 mm: a wall pulled to the corner stops up to 5 µm from it.
  const direct = (policy, scoped, y) => {
    const p = plan('c0', policy, scoped, false);
    p.applied(faceOf(p.floor(), 0, 'W3'), y - 3);
    return outlined(p.floor());
  };
  for (const [policy, scoped] of POLICIES)
    for (const corner of [OUTER.y, INNER.y])
      for (const off of [-2e-4, -1.4e-4, -6.5e-5, -5e-6, 5e-6, 6.5e-5, 1.4e-4, 2e-4])
        for (const first of [[], [2.1], [2.8]])
          for (const then of [2.1, 2.386, 2.995, 3.3]) {
            const p = plan('c0', policy, scoped, false);
            const w3 = faceOf(p.floor(), 0, 'W3');
            // From where W3 stands: a wall that close may land on the corner itself.
            const height = () => p.floor().rooms[0].vertices.find((v) => v.x === 0 && v.y > 0).y;
            for (const to of [...first, corner + off, then]) p.applied(w3, to - height());
            const at = `${policy} ${first} to ${corner + off}, then ${then}`;
            assert.deepEqual(
              differences(direct(policy, scoped, then), outlined(p.floor())),
              [],
              at
            );
          }
});

test('the step W3 leaves can be dragged to either side, and back', () => {
  // A step no longer than two walls are wide: Room 2's corner, at its far end, isn't in its way.
  // Where the step's line x meets the shared wall's: y 3 on the square plan, else the slant's.
  const slant = (x) => INNER.y + (x - 3) * 0.12;
  for (const [name, up, foot] of [
    ['square', -0.4, () => 3],
    ['square', -0.3, () => 3],
    ['c0', -0.9, slant],
    ['c0', -0.7, slant],
  ])
    for (const [policy, scoped] of POLICIES)
      for (const right of [0.3, 0.05, -0.01, -0.05, -0.2, -0.3, -0.8]) {
        const p = plan(name, policy, scoped, false);
        p.applied(faceOf(p.floor(), 0, 'W3'), up);
        const before = p.floor();
        const step = faceOf(p.floor(), 0, 'W3.2');
        p.applied(step, -right);
        const x = 3 + right;
        const at = [name, policy, up, right];
        for (const point of [
          { x, y: 3 + up },
          { x, y: foot(x) },
        ])
          assert.ok(has(p.floor().rooms[0], point), told(p, ...at));
        p.applied(step, right);
        assert.deepEqual(differences(outlined(before), outlined(p.floor())), [], `${at}, back`);
      }
});

/** Room 2's north-west corner raised to `y`, and W3 dragged to where Room 2's wall ends W3.1. */
function atCorner(y, answers = false) {
  const p = plan('square', 'move_wall', false, answers);
  const [, room2] = p.floor().rooms;
  const vertex = room2.vertices.find((v) => v.x === 3 && v.y === 3.2);
  const slope = (3.2 - y) / 5;
  const point = { x: 3, y };
  const raise = { type: 'move_corner', roomId: room2.id, vertexId: vertex.id, point };
  assert.equal(p.session.apply({ floorId: p.floorId, ...raise }).status, 'applied');
  const corner = { x: 2.8, y: y - 0.2 * slope - 0.2 * Math.hypot(1, slope) };
  p.applied(faceOf(p.floor(), 0, 'W3'), corner.y - 3);
  return { ...p, corner };
}
const labels = (floor) =>
  floor.rooms[0].faces.map(({ wallId }) => floor.walls.find((w) => w.id === wallId).autoLabel);

test('with W3 on that corner, what is left beside W3.1 is part of W3.1, at any slant', () => {
  // A scrap of its thickness stood between the outer faces of W3 and Room 2's wall, 12 by 1.4 mm at
  // y 2.6, and made a wall of it (W9, 0.22 m).
  for (const y of [3.1, 3, 2.6, 2.2, 1.6, 0.8])
    for (const answers of [false, true]) {
      const p = atCorner(y, answers);
      const told = `Room 2's corner at y ${y}, answers ${answers}`;
      const [bedroom] = p.floor().rooms;
      assert.deepEqual(labels(p.floor()).sort(), ['W1', 'W2', 'W3', 'W3.1', 'W4'], told);
      assert.ok(has(bedroom, p.corner), told);
      const shared = p.floor().walls.find((wall) => wall.autoLabel === 'W3.1');
      const [cap, ...more] = bedroom.edges.filter((edge) => edge.profile);
      assert.equal(more.length, 0, told);
      assert.equal(cap.profile.wallId, shared.id, told);
      const at = (label) => p.floor().walls.find((w) => w.autoLabel === label).values?.material;
      assert.equal(at('W3'), answers ? 'W3 brick' : undefined, told);
      assert.equal(at('W3.1'), answers ? 'W3.1 concrete' : undefined, told);
    }
});

/** The plan with W3 on the corner, as saved before: the stretch beside W3.1 a wall of its own. */
function savedWithStretch(material) {
  const p = atCorner(2.6);
  const { properties } = createBuildingPlanExample().meta;
  const specifications = derivedSpecifications({ properties });
  const edit = (primary) => {
    const [bedroom] = primary.rooms;
    const edge = bedroom.edges.find(({ endId }) => {
      const v = bedroom.vertices.find((entry) => entry.id === endId);
      return Math.hypot(v.x - p.corner.x, v.y - p.corner.y) < 1e-3;
    });
    const w3 = p.floor().walls.find((wall) => wall.autoLabel === 'W3').id;
    const sides = primary.subjects.get(w3).sides.map((side, i) => ({ ...side, id: `side-${i}` }));
    primary.subjects.set('stretch', {
      ...structuredClone(primary.subjects.get(w3)),
      id: 'stretch',
      autoLabel: 'W9',
      values: material ? { material } : {},
      segmentId: 'stretch-segment',
      referenceFaceId: 'stretch-face',
      sides,
    });
    primary.anchors.push({
      ...primary.anchors.find((anchor) => anchor.subjectId === w3),
      subjectId: 'stretch',
      faceId: 'stretch-face',
      edgeId: edge.id,
      sideId: 'side-1',
      from: 0,
      to: null,
      bindingId: null,
      lineage: {},
    });
  };
  let serial = 0;
  const createId = () => `saved-${++serial}`;
  const { floor } = writeBack(p.floor(), specifications, { edit, createId });
  return createBuildingPlanSession({
    snapshot: { ...p.session.getSnapshot(), floors: [floor] },
    properties,
    createId,
    editingPolicy: { inheritedChangePolicy: 'apply', sharedWallDrag: 'move_wall' },
  });
}

test('that stretch stays a wall while it has an answer of its own, and never goes into Room 2’s', () => {
  // An answer on it is nobody else's: it isn't dropped.
  assert.ok(!labels(savedWithStretch(null).getSnapshot().floors[0]).includes('W9'));
  for (const distance of [0.02, 0.05, 0.1, 0.2, 0.3, 0.8]) {
    const session = savedWithStretch('Adobe');
    const floor = () => session.getSnapshot().floors[0];
    assert.ok(labels(floor()).includes('W9'), 'kept');
    const before = outlined(floor());
    const faceId = faceOf(floor(), 0, 'W9');
    session.apply({ floorId: floor().id, type: 'resize_face', faceId, distance });
    assert.deepEqual(differences(before, outlined(floor())), [], `${distance}`);
    const wall = floor().walls.find((entry) => entry.autoLabel === 'W9');
    assert.equal(wall?.values.material, 'Adobe', `${distance}`);
  }
});

test('W3 isn’t stuck once level with the end of a shared wall pushed into Room 2 (c1)', () => {
  // W3.1 pushed 0.3 m down ends at (3, 3.300717); W3 down to it leaves Room 2 a 24 mm wall there.
  const down = 0.300717;
  for (const then of [-0.1, -down, 0.1]) {
    const p = plan('c1', 'widen', true, false);
    p.applied(faceOf(p.floor(), 0, 'W3.1'), 0.3);
    const before = p.floor();
    const w3 = faceOf(before, 0, 'W3');
    p.applied(w3, down);
    p.applied(w3, then);
    const [bedroom] = p.floor().rooms;
    assert.ok(has(bedroom, { x: 3, y: 3 + down }), told(p, "the shared wall's end", then));
    assert.ok(has(bedroom, { x: 0, y: 3 + down + then }), told(p, then));
    if (then !== -down) continue;
    assert.deepEqual(differences(outlined(before), outlined(p.floor())), [], 'back where it was');
  }
});
