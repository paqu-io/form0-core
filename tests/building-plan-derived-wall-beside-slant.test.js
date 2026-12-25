import test from 'node:test';
import assert from 'node:assert/strict';
import {
  differences,
  faceOf,
  lengthOf,
  moveCorner,
  near,
  plan,
  state,
} from './helpers/example-rounds.js';

// A room's wall pushed out beside a slanted shared wall (W8, decided 2026-12-24). On the example with
// Room 2's top-right corner dragged down, its top side slants; W8 (its left wall) pushed left ran that
// side on along the slant, into the Bedroom's W3: refused at every distance. Now the side turns at the
// bend and follows W3's outer face (y 3.2), as on the square plan. The mirror: the Bedroom's
// bottom-left corner up, its W2 pushed right, along Room 2's W5.

const CASES = {
  W8: { room: 1, at: { x: 8, y: 3.2 }, sign: 1, corner: (d) => ({ x: 3 - d, y: 3.2 }) },
  W2: { room: 0, at: { x: 0, y: 3 }, sign: -1, corner: (d) => ({ x: 5 + d, y: 3 }) },
};
const slanted = (label, slant, answers = false, policy = 'widen', scoped = false) => {
  const { room, at, sign } = CASES[label];
  const p = plan('square', policy, scoped, answers);
  const options = scoped ? { scopeId: 'entry' } : undefined;
  const result = moveCorner(p, room, at, [0, sign * slant], options);
  assert.equal(result.status, 'applied', JSON.stringify(result.issues));
  return p;
};
const push = (p, label, distance) =>
  p.applied(faceOf(p.floor(), CASES[label].room, label), distance);
const cornersOf = (p, room) =>
  p.floor().rooms[room].vertices.flatMap((v) => (v.physicalBoundaryId ? [] : [[v.x, v.y]]));
const outlines = (p) =>
  JSON.stringify(p.floor().rooms.map((r) => r.vertices.map(({ x, y }) => [x, y])));
/** The same vertices, but for rounding: `a` and `b` hold each room's. */
const sameVertices = (a, b, told) =>
  a.forEach((vertices, i) => {
    assert.equal(vertices.length, b[i].length, told);
    vertices.forEach((v, k) => assert.ok(near(v, b[i][k]), told));
  });
const has = (p, room, point) => p.floor().rooms[room].vertices.some((v) => near(v, point));
const sharedWalls = (p) =>
  p.floor().walls.filter((wall) => wall.sides.filter((side) => side.roomId).length > 1);

test('the wall is pushed out at every slant and distance, along the other room’s wall', () => {
  for (const [label, { room, corner }] of Object.entries(CASES))
    for (const slant of [0.1, 0.3, 0.6, 1])
      for (const distance of [0.05, 0.1, 0.5, 2]) {
        const p = slanted(label, slant);
        const other = cornersOf(p, 1 - room);
        push(p, label, distance);
        const told = `${label} ${slant} ${distance}: ${outlines(p)}`;
        assert.ok(has(p, room, corner(distance)), told);
        assert.ok(has(p, room, corner(0)), `the bend, ${told}`);
        assert.deepEqual(cornersOf(p, 1 - room), other, told);
        const along = sharedWalls(p).map((wall) => {
          const face = p.floor().rooms[room].faces.find((entry) => entry.wallId === wall.id);
          return [wall.autoLabel, face && lengthOf(p.floor(), room, wall.autoLabel)];
        });
        assert.equal(along.length, 2, `${JSON.stringify(along)} ${told}`);
        assert.ok(
          along.some(([, length]) => Math.abs(length - distance) < 1e-4),
          JSON.stringify(along)
        );
      }
});

test('short of the bend, or almost along the slant, a wall moves as it does elsewhere', () => {
  // The joint dragged by hand first: the bend is then not where W8 stands.
  const joined = (slant, room, at, by) => {
    const p = slanted('W8', slant);
    assert.equal(moveCorner(p, room, at, by).status, 'applied');
    return p;
  };
  // The joint 0.1 m farther left than W8: it was refused.
  const farther = joined(0.6, 0, { x: 3.0238, y: 3.0014 }, [-0.1, 0]);
  push(farther, 'W8', 0.1);
  assert.ok(has(farther, 1, { x: 2.9, y: 3.2 }), outlines(farther));
  // The slant up, its bend far to the left: the side goes on along the slant.
  const up = joined(-0.3, 1, { x: 3, y: 3.2 }, [0, -0.1]);
  const count = up.floor().rooms[1].vertices.length;
  push(up, 'W8', 0.1);
  const corner = up.floor().rooms[1].vertices.find((v) => Math.abs(v.x - 2.9) < 1e-6 && v.y < 4);
  assert.ok(corner.y < 3.11, outlines(up));
  assert.equal(up.floor().rooms[1].vertices.length, count, outlines(up));
  // The Bedroom's W3 runs almost along the slant: a step beside W8, no slide of 1.7 m.
  const beside = joined(-0.3, 1, { x: 5.012, y: 3.0793 }, [0, -0.1]);
  beside.applied(faceOf(beside.floor(), 0, 'W3'), 0.1);
  assert.ok(has(beside, 0, { x: 2.8, y: 3.1 }), outlines(beside));
});

test('pushed out and back the plan is as it was, in one entry and with a Save between', () => {
  for (const label of Object.keys(CASES))
    for (const slant of [0.1, 0.3, 0.6])
      for (const distance of [0.1, 0.5, 1])
        for (const scoped of [true, false]) {
          const p = slanted(label, slant, false, 'widen', scoped);
          const before = state(p.floor());
          const vertices = p.floor().rooms.map((r) => r.vertices.length);
          push(p, label, distance);
          push(p, label, -distance);
          const told = `${label} ${slant} ${distance} ${scoped}`;
          assert.deepEqual(
            p.floor().rooms.map((r) => r.vertices.length),
            vertices,
            `${told}: ${outlines(p)}`
          );
          assert.deepEqual(differences(before, state(p.floor())), [], told);
        }
});

test('pushed out, then in past the bend, ends as pushed in at once', () => {
  for (const label of Object.keys(CASES))
    for (const slant of [0.1, 0.3]) {
      const [p, once] = [slanted(label, slant), slanted(label, slant)];
      push(p, label, 0.5);
      push(p, label, -0.8);
      push(once, label, -0.3);
      assert.equal(outlines(p), outlines(once), `${label} ${slant}`);
    }
});

test('pushed in, then out past the bend, ends as pushed out at once', () => {
  for (const label of Object.keys(CASES))
    for (const slant of [0.1, 0.3]) {
      const [p, once] = [slanted(label, slant), slanted(label, slant)];
      push(p, label, -0.3);
      push(p, label, 0.8);
      push(once, label, 0.5);
      assert.equal(outlines(p), outlines(once), `${label} ${slant}`);
    }
});

test('the stretch along W3 takes W3’s answers, as on the square plan', () => {
  const answers = { W3: 'brick', 'W3.1': 'concrete', W8: 'stone' };
  const materials = (p) =>
    p
      .floor()
      .walls.filter((wall) => wall.values?.material)
      .map((wall) => `${wall.autoLabel} ${wall.values.material}`)
      .sort();
  const square = plan('square', 'widen', false, answers);
  push(square, 'W8', 0.5);
  const p = slanted('W8', 0.3, answers);
  push(p, 'W8', 0.5);
  assert.deepEqual(materials(p), materials(square));
  assert.ok(materials(p).includes('W3.2 brick'), materials(p).join());
});

test('where the shared wall ends at a corner, the wall is pushed past it as before', () => {
  // Both rooms' right sides in line: Room 2's W6 at x 5, across from the Bedroom's corner (5, 3).
  const p = plan('square', 'widen', false, false);
  p.applied(faceOf(p.floor(), 1, 'W6'), -3);
  p.applied(faceOf(p.floor(), 1, 'W6'), 0.1);
  assert.ok(has(p, 1, { x: 5.1, y: 3.2 }), outlines(p));
  assert.equal(p.floor().rooms[1].vertices.filter((v) => !v.physicalBoundaryId).length, 4);
});

// W3.1 and W3.2, both shared, then meet at a shallow bend. Dragging one slid the bend along the other
// (W3.1 down 0.1 took 1.2 m of W3). It makes a step there, as on the square plan.
const ANSWERS = { W3: 'brick', 'W3.1': 'concrete' };
const bent = (slant, policy, scoped = false) => {
  const p = slanted('W8', slant, ANSWERS, policy, scoped);
  push(p, 'W8', 0.5);
  return p;
};
const eachWall = (visit) => {
  for (const label of ['W3.1', 'W3.2']) for (const room of [0, 1]) visit(label, room);
};

test('either shared wall is dragged from the bend: a step there, the other wall stands', () => {
  const lengths = (p) => ['W3.1', 'W3.2'].map((label) => lengthOf(p.floor(), 1, label));
  for (const [policy, slant, distances] of [
    ['widen', 0.3, [-0.1, 0.1]],
    // At 0.6 a wall widened to 0.3 m beside one of 0.2 m made a corner that crossed itself.
    ['widen', 0.6, [-0.1]],
    ['move_wall', 0.1, [-0.3, 0.3]],
  ])
    for (const distance of distances)
      eachWall((label, room) => {
        const p = bent(slant, policy);
        const w3 = lengthOf(p.floor(), 0, 'W3');
        const before = lengths(p);
        p.applied(faceOf(p.floor(), room, label), distance);
        const told = `${policy} ${slant} ${label} room ${room} ${distance}: ${outlines(p)}`;
        // The wall that stands gives at most the step's thickness (0.2 m).
        const after = lengths(p);
        before.forEach((length, i) =>
          assert.ok(Math.abs(after[i] - length) < 0.25, `${before} ${after} ${told}`)
        );
        if (label === 'W3.1') assert.ok(Math.abs(lengthOf(p.floor(), 0, 'W3') - w3) < 0.01, told);
      });
});

test('dragged from the bend and back, in one entry or with a Save, the plan is as it was', () => {
  for (const [policy, slant, scoped] of [
    ['widen', 0.3, true],
    ['move_wall', 0.3, false],
  ])
    for (const distance of [-0.1, 0.1])
      eachWall((label, room) => {
        const p = bent(slant, policy, scoped);
        const before = state(p.floor());
        const face = faceOf(p.floor(), room, label);
        p.applied(face, distance);
        p.applied(face, -distance);
        const told = `${policy} ${slant} ${label} room ${room} ${distance}`;
        assert.deepEqual(differences(before, state(p.floor())), [], told);
      });
});

test('pushed out by less than a wall is thick, the shared wall still comes back after a Save', () => {
  // The short side goes with the step, and Room 2's side runs to its corner past the bend.
  for (const [slant, distance] of [
    [0.1, 0.05],
    [0.3, 0.15],
  ])
    for (const room of [0, 1])
      for (const by of [-0.1, 0.1, 0.3]) {
        const p = slanted('W8', slant, ANSWERS, 'move_wall');
        push(p, 'W8', distance);
        const before = p.floor().rooms.map((r) => r.vertices);
        const labels = sharedWalls(p).map((wall) => wall.autoLabel);
        p.applied(faceOf(p.floor(), room, 'W3.1'), by);
        p.applied(faceOf(p.floor(), room, 'W3.1'), -by);
        const told = `${slant} ${distance} room ${room} ${by}: ${outlines(p)}`;
        sameVertices(
          p.floor().rooms.map((r) => r.vertices),
          before,
          told
        );
        assert.deepEqual(
          sharedWalls(p)
            .map((wall) => wall.autoLabel)
            .sort(),
          labels.sort(),
          told
        );
      }
});

test('back past the bend after a Save, the step changes sides', () => {
  for (const [room, distance] of [
    [0, -0.1],
    [1, 0.1],
  ]) {
    const p = bent(0.3, 'move_wall');
    p.applied(faceOf(p.floor(), room, 'W3.1'), distance);
    p.applied(faceOf(p.floor(), room, 'W3.1'), -2 * distance);
    const once = bent(0.3, 'move_wall');
    once.applied(faceOf(once.floor(), room, 'W3.1'), -distance);
    // Up to the wall's other end, where the two rooms' corners go their own ways.
    const step = (q) => q.floor().rooms.map((r) => r.vertices.filter((v) => v.x < 4));
    sameVertices(step(p), step(once), `room ${room}: ${outlines(p)}`);
  }
});

test('both shared walls change thickness together: the bend stays between them', () => {
  for (const slant of [0.1, 0.6])
    for (const value of [0.1, 0.3]) {
      const p = bent(slant, 'widen');
      const operation = { type: 'set_property', property: 'wall_thickness', value };
      const result = p.session.apply({ floorId: p.floorId, ...operation });
      const told = `${slant} ${value} ${JSON.stringify(result.issues)}`;
      assert.equal(result.status, 'applied', told);
      assert.deepEqual(p.session.validate(), [], told);
      const joint = p.floor().rooms[1].vertices.find((v) => Math.abs(v.x - 3) < 0.02);
      assert.ok(Math.abs(joint?.y - (3 + value)) < 1e-4, `${told} ${outlines(p)}`);
    }
});
