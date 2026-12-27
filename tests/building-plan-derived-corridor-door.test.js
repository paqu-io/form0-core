import test from 'node:test';
import assert from 'node:assert/strict';
import { applied, box, far, layout, twoRooms } from './helpers/room-layouts.js';

// A corridor with two rooms above and two below, a door to each (the wider check, number 3). Two
// shared walls end a wall's width apart there: a corner dragged at the corridor's far end moved the
// end of one onto the other's, and its door 0.2 m along, at every drag.

const corridor = (mirror) =>
  layout({
    rooms: [
      box(0, 3.2, 9, 1.2), // the corridor
      box(0, 0, 4.4, 3),
      box(4.6, 0, 4.4, 3),
      box(0, 4.6, 3, 3),
      box(3.2, 4.6, 5.8, 3),
    ],
    doors: [
      [2.2, 3.1, 0.8],
      [6.8, 3.1, 0.8],
      [1.5, 4.5, 0.8],
      [6, 4.5, 0.8],
    ],
    mirror,
  });
const others = (plan) =>
  plan
    .doors()
    .filter(([x]) => x > 5)
    .sort();

test('the corridor’s top-left corner dragged: the doors at the other end stay', () => {
  for (const mirror of [undefined, 9])
    for (const distance of [-0.3, -0.1, 0.1, 0.3]) {
      const plan = corridor(mirror);
      const before = others(plan);
      assert.equal(before.length, 2);
      applied(plan, plan.corner(0, [0, 3.2], [distance, 0]), mirror, distance);
      assert.deepEqual(others(plan), before, `${mirror} ${distance}`);
      plan.save();
      applied(plan, plan.corner(0, [distance, 3.2], [-distance, 0]), mirror, distance, 'back');
      assert.deepEqual(others(plan), before, `${mirror} ${distance} back`);
    }
});

// The example's two rooms with an answer where they meet: pushed wider, the Bedroom shares two walls
// with Room 2, W3.1 with the door and then W5.1, on one line. A corner at their end was refused with
// an internal error, and where it did go, the point between the two walls was taken for the shared
// wall's end: the door went along with it, and W5.1 was gone.

const PLASTER = [[1, [6.5, 3.2], { finish: 'plaster' }]];
const CONCRETE = [[0, [4, 3], { material: 'concrete' }]];
const TURNS = ['asDrawn', 'mirrored', 'quarter'];
const SLANTS = [[[1, [3, 3.2], [0, -0.6]]], [[1, [8, 3.2], [0, -0.6]]]];

/** The Bedroom's right wall pushed out by `out`, saved or not. */
const pushed = ({ answers, out, saved = true, slant = [], turn = 'asDrawn' }) => {
  const plan = layout({
    rooms: twoRooms(0.2),
    doors: [[4.05, 3.1, 0.9]],
    answers,
    turn,
    width: 8,
    height: 6.2,
  });
  for (const [room, at, by] of slant) {
    applied(plan, plan.corner(room, at, by), 'slant');
    plan.save();
  }
  applied(plan, plan.wall(0, [5, 1.5], out), 'pushed', out);
  if (saved) plan.save();
  const right = plan.outline(0).filter(([x]) => Math.abs(x - 5 - out) < 2e-3);
  return { plan, corner: right.sort(([, a], [, b]) => b - a)[0] };
};
const isNear = ([x, y], [u, v]) => far({ x, y }, { x: u, y: v }) < 2e-3;
const names = (plan) => plan.floor().walls.map((wall) => wall.autoLabel);
/** Every wall there was is still there; a drag may add some. */
const allStay = (plan, before, told) =>
  assert.deepEqual(
    before.filter((name) => !names(plan).includes(name)),
    [],
    told
  );

/** The plan without answers has the same corners, and the door there; only W5.1 isn't a wall apart. */
const sameButForOneWall = (plan, plain, told) => {
  for (const room of [0, 1])
    for (const corner of plain.outline(room))
      assert.ok(
        plan.outline(room).some((other) => isNear(other, corner)),
        `${told}: room ${room}, a corner at ${corner}`
      );
  assert.ok(isNear(plan.doors()[0], plain.doors()[0]), `${told}: ${plan.doors()}`);
  assert.equal(names(plan).length, names(plain).length + 1, told);
};

test('two walls shared on one line: a corner at their end goes as with one', () => {
  const cases = [
    ...TURNS.map((turn) => ({ turn, out: 0.1 })),
    ...SLANTS.flatMap((slant) => [0.1, 0.3].map((out) => ({ slant, out }))),
  ];
  for (const drawn of cases) {
    const drawings = [[], PLASTER, CONCRETE].map((answers) => pushed({ ...drawn, answers }));
    for (const by of [-0.1, 0.1, -0.3]) {
      const told = JSON.stringify({ ...drawn, by });
      const [plain, ...plans] = drawings.map(({ plan, corner }) => {
        const copy = plan.copy();
        applied(copy, copy.corner(0, corner, [0, by]), told);
        allStay(copy, names(plan), told);
        return copy;
      });
      for (const plan of plans) sameButForOneWall(plan, plain, told);
    }
  }
});

test('the same before the push is saved', () => {
  const [plain, own] = [[], PLASTER].map((answers) => {
    const { plan, corner } = pushed({ answers, out: 0.3, saved: false });
    applied(plan, plan.corner(0, corner, [0, 0.1]), 'not saved');
    return plan;
  });
  sameButForOneWall(own, plain, 'not saved');
});

test('the same from the other room, its left wall pushed out', () => {
  for (const by of [-0.1, 0.1, 0.3]) {
    const plan = layout({
      rooms: twoRooms(0.2),
      doors: [[4.05, 3.1, 0.9]],
      answers: [[0, [1.5, 3], { finish: 'plaster' }]],
    });
    applied(plan, plan.wall(1, [3, 4.5], 0.3), 'pushed');
    plan.save();
    const before = names(plan);
    applied(plan, plan.corner(1, [2.7, 3.2], [0, by]), by);
    allStay(plan, before, `${by}`);
  }
});

test('a corner dragged along two shared walls: the door and both walls stay', () => {
  for (const turn of TURNS)
    for (const [out, by] of [
      [0.05, 0.05],
      [0.1, 0.05],
      [0.1, -0.03],
      [0.3, -0.18],
    ]) {
      const { plan, corner } = pushed({ answers: PLASTER, out, turn });
      const before = [plan.doors(), names(plan)];
      applied(plan, plan.corner(0, corner, [by, 0]), turn, out, by);
      assert.deepEqual([plan.doors(), names(plan)], before, `${turn} ${out} ${by}`);
    }
});

test('a corner dragged at the other end: the short shared wall keeps its material', () => {
  const material = (plan) => plan.wallAt(0, [2.95, 3]).properties.material;
  const plan = layout({
    rooms: twoRooms(0.2),
    answers: [[0, [1.5, 3], { material: 'brick' }], ...CONCRETE],
  });
  applied(plan, plan.corner(1, [3, 3.2], [-0.1, 0]), 'left');
  plan.save();
  assert.equal(material(plan), 'brick');
  applied(plan, plan.corner(1, [8, 3.2], [0, 0.1]), 'down');
  assert.equal(material(plan), 'brick');
});
