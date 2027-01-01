import test from 'node:test';
import assert from 'node:assert/strict';
import { far, layout, twoRooms } from './helpers/room-layouts.js';

// A wall beside another room's, a few degrees off parallel: where a slanted shared wall goes on past its
// bend (chunk 15, decided 2027-01-01). The two aren't one shared wall, so pushed out it ran into the
// other room and was refused at every distance. Now the other room gives way, with a step at each end a
// wall's thickness clear of it, as on the square plan with a Split there. Only when refused otherwise.

/** The two rooms, a door in the wall they share, its right end dragged `by`, then `first`. */
function slanted({ by, first, gap = 0.2, turn }) {
  const y = 3 + gap;
  const plan = layout({
    rooms: twoRooms(gap),
    doors: [[4.05, 3 + gap / 2, 0.9]],
    exterior: 0.2,
    interior: gap,
    moved: [[1, [8, y], [0, by]]],
    width: 8,
    height: y + 3,
    turn,
  });
  if (first) assert.equal(first(plan).status, 'applied');
  return plan;
}
const vertices = (plan) =>
  plan.floor().rooms.map((room) => room.vertices.map((vertex) => plan.turned.back(vertex)));
const told = (plan) => JSON.stringify([0, 1].map((room) => plan.outline(room)));
const has = (plan, room, [x, y], off = 4e-4) =>
  assert.ok(
    vertices(plan)[room].some((vertex) => far(vertex, { x, y }) < off),
    `a corner at ${x}, ${y} in room ${room}: ${told(plan)}`
  );
/** Every vertex of one list lies on one of the other, both ways. */
const same = (a, b, message) =>
  a.forEach((list, room) => {
    const near = (p, others) => others.some((q) => far(p, q) < 2e-4);
    const all = list.every((p) => near(p, b[room])) && b[room].every((p) => near(p, list));
    assert.ok(all, `${message}: ${JSON.stringify([list, b[room]])}`);
  });
const applied = (plan, ...drag) => {
  const result = plan.wall(...drag);
  assert.equal(result.status, 'applied', `${drag.join(' ')} ${JSON.stringify(result.issues)}`);
  assert.deepEqual(plan.validate(), []);
};
const DISTANCES = [0.02, 0.05, 0.1, 0.15, 0.2, 0.3, 0.5];

// The wall that gets stuck, by what was dragged before it, each with a place on it.
const wider = (by) => (plan) => plan.wall(1, [3, 5], by);
const CASES = [
  ['Room 2 made 0.1 wider', { by: -0.1, first: wider(0.1) }, [1, [2.95, 3.201]]],
  ['Room 2 made 0.3 wider', { by: -0.1, first: wider(0.3) }, [1, [2.85, 3.203]]],
  ['Room 2 made 1 wider', { by: -0.1, first: wider(1) }, [1, [2.5, 3.21]]],
  ['the same, more slanted', { by: -0.6, first: wider(0.1) }, [1, [2.95, 3.206]]],
  [
    'the Bedroom’s side bent 0.1 farther on',
    { by: -0.1, first: (plan) => plan.corner(0, [2.998, 3], [0.1, 0]) },
    [1, [3.05, 3.201]],
  ],
];

test('the wall goes out at every distance, and back', () => {
  for (const turn of ['asDrawn', 'mirrored', 'quarter'])
    for (const [name, options, wall] of CASES)
      for (const distance of DISTANCES) {
        const plan = slanted({ ...options, turn });
        const before = vertices(plan);
        const face = plan.faceAt(...wall).id;
        const doors = plan.doors();
        applied(plan, ...wall, distance);
        assert.deepEqual(plan.doors(), doors, `${name} ${distance}, the door`);
        const back = plan.apply({ type: 'resize_face', faceId: face, distance: -distance });
        assert.equal(back.status, 'applied', `${name} ${distance}, back`);
        same(before, vertices(plan), `${turn}, ${name} ${distance}, back`);
      }
});

test('the other room steps back a wall’s thickness clear of it, and nothing else moves', () => {
  const plan = slanted(CASES[0][1]);
  const [bedroom, room2] = vertices(plan);
  applied(plan, 1, [2.95, 3.201], 0.3);
  // Room 2's top side there, x 2.9 to 3, goes from y 3.2 to 2.9; the Bedroom's bottom side, y 3, goes
  // to 2.7 from x 2.7 to 3.2.
  has(plan, 1, [2.9, 2.902]);
  has(plan, 1, [2.996, 2.9]);
  has(plan, 1, [3.002, 3.2]);
  has(plan, 0, [2.7, 3]);
  has(plan, 0, [2.7, 2.7]);
  has(plan, 0, [3.198, 2.7]);
  has(plan, 0, [3.198, 2.996]);
  for (const { x, y } of bedroom.filter((vertex) => vertex.x < 2.5 || vertex.x > 3.5))
    has(plan, 0, [x, y]);
  for (const { x, y } of room2.filter((vertex) => vertex.x > 3.01 || vertex.y > 4))
    has(plan, 1, [x, y]);
  // They still share the wall with the door.
  const shared = plan.floor().walls.filter((wall) => wall.doors?.length);
  assert.equal(shared[0].sides.filter((side) => side.roomId).length, 2);
});

test('a push in several goes ends as one', () => {
  for (const goes of [
    [0.1, 0.2],
    [0.05, 0.05, 0.2],
    [0.5, -0.2],
  ]) {
    const [once, more] = [0, 1].map(() => slanted(CASES[0][1]));
    applied(once, 1, [2.95, 3.201], 0.3);
    const faceId = more.faceAt(1, [2.95, 3.201]).id;
    for (const distance of goes)
      assert.equal(more.apply({ type: 'resize_face', faceId, distance }).status, 'applied');
    same(vertices(once), vertices(more), goes.join(', '));
  }
});

test('a push that has room for it leaves the other room as it is', () => {
  // The shared wall is 0.4 m thick and the walls beside it 0.2: they stand 0.2 apart.
  const plan = slanted({ by: -0.1, gap: 0.4, first: wider(0.5) });
  const [bedroom] = vertices(plan);
  applied(plan, 1, [2.75, 3.405], 0.1);
  same([bedroom], [vertices(plan)[0]], 'the Bedroom');
});

test('so does a wall parallel to it, an outside wall’s thickness away', () => {
  // Outside walls 0.3 thick, the shared one 0.1. Room 2's top left corner up 0.5: its left side, x 3,
  // stands beside a side of the Bedroom's, x 2.7, too far apart to be one shared wall.
  for (const turn of ['asDrawn', 'mirrored', 'quarter'])
    for (const distance of [0.05, 0.1, 0.3, 0.5]) {
      const options = { exterior: 0.3, interior: 0.1, turn, width: 8, height: 6.1 };
      const plan = layout({ rooms: twoRooms(0.1), moved: [[1, [3, 3.1], [0, -0.5]]], ...options });
      const faceId = plan.faceAt(0, [2.7, 2.75]).id;
      const before = vertices(plan);
      applied(plan, 0, [2.7, 2.75], distance);
      has(plan, 0, [2.7 + distance, 3]);
      // Room 2's step stands 0.3 from the Bedroom's bottom side, or shares its wall once they meet.
      const step = distance > 0.3 ? 3.1 : 3.3;
      has(plan, 1, [3 + distance, step]);
      has(plan, 1, [3, step]);
      const back = plan.apply({ type: 'resize_face', faceId, distance: -distance });
      assert.equal(back.status, 'applied', `${turn} ${distance}, back`);
      same(before, vertices(plan), `${turn} ${distance}, back`);
    }
});

test('a wall farther off isn’t pushed along: refused, as on a square plan', () => {
  // The rooms 0.5 apart, no wall shared; the walls 0.2 thick, 0.3 between them.
  for (const by of [0, -0.1]) {
    const plan = layout({ rooms: twoRooms(0.5), moved: by ? [[1, [8, 3.5], [0, by]]] : [] });
    const before = vertices(plan);
    const at = [3.5, 3.5 + by / 10];
    const result = plan.wall(1, at, 0.4);
    assert.equal(result.status, 'conflict');
    assert.match(result.issues[0].message, /^The wall would run into /);
    same(before, vertices(plan), 'nothing changed');
  }
});

test('where the other room has no place for a step, it is refused as before', () => {
  // The Bedroom's bottom-right corner 0.3 to the right, on the thick wall: Room 2's side across starts
  // at a step of 34 mm. Pushed past it, its whole top side moved, and the door with it.
  const plan = slanted({ by: -0.6, gap: 0.4, first: (p) => p.corner(0, [5, 2.757], [0.3, 0]) });
  const before = vertices(plan);
  const doors = plan.doors();
  const result = plan.wall(0, [5.229, 2.764], 0.2);
  assert.equal(result.status, 'conflict');
  assert.equal(result.issues[0].code, 'wall_clearance_conflict');
  same(before, vertices(plan), 'nothing changed');
  assert.deepEqual(plan.doors(), doors);
});
