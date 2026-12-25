import test from 'node:test';
import assert from 'node:assert/strict';
import { buildingPlanFootprints } from '../src/building-plan/footprints.js';
import { convexPolygonOps as ops } from '../src/building-plan/derive/polygon-ops.js';
import { applied, layout, twoRooms } from './helpers/room-layouts.js';

// Outside walls thicker than the shared one (the wider check, 2026-12-24, number 1): beside a slant
// their extra depth went a few millimetres into the other room at its corner, and every drag that
// slants the shared wall was refused. That end is now trimmed along the other room's side.

const USUAL = { rooms: twoRooms(0.2), exterior: 0.3, interior: 0.2 };
const THIN = { rooms: twoRooms(0.1), exterior: 0.3, interior: 0.1 };
const isShared = (plan) =>
  plan.floor().walls.some((wall) => wall.sides.filter((side) => side.roomId).length === 2);
/** What the walls cover of a room, in square millimetres. */
const inside = (plan, index) => {
  const floor = plan.floor();
  const { wallFootprints } = buildingPlanFootprints(floor, 1);
  const { vertices } = floor.rooms[index];
  return wallFootprints
    .flatMap(({ polygons }) => polygons)
    .reduce((sum, points) => {
      const rest = ops.difference(points, [vertices]);
      return sum + (ops.area([points]) - ops.area(rest)) * 1e6;
    }, 0);
};

test('the shared wall slants, up and down, and back, with thicker outside walls', () => {
  for (const [name, options, y] of [
    ['usual', USUAL, 3.2],
    ['thin', THIN, 3.1],
  ])
    for (const slant of [-0.6, -0.3, -0.1, -0.02, 0.02, 0.1, 0.3, 0.6]) {
      const plan = layout(options);
      const before = [plan.outline(0), plan.outline(1)];
      applied(plan, plan.corner(1, [8, y], [0, slant]), name, slant);
      assert.ok(inside(plan, 0) < 1 && inside(plan, 1) < 1, `${name} ${slant}`);
      applied(plan, plan.corner(1, [8, y + slant], [0, -slant]), name, slant, 'back');
      assert.deepEqual([plan.outline(0), plan.outline(1)], before, `${name} ${slant}`);
    }
});

test('mirrored, the shared wall slants as well', () => {
  for (const slant of [-0.3, -0.1, 0.1, 0.3]) {
    const plan = layout({ ...USUAL, mirror: 8 });
    applied(plan, plan.corner(1, [8, 3.2], [0, slant]), slant);
  }
});

test('a saved slanted plan with thicker outside walls takes other edits', () => {
  for (const slant of [-0.6, -0.1, 0.1, 0.6])
    for (const [room, at, distance] of [
      [0, [2.5, 0], 0.1], // W1
      [0, [5, 1.5], 0.1], // W2
      [0, [5, 1.5], -0.1],
      [0, [0, 1.5], 0.1], // W4
      [1, [8, 5], 0.1], // W6
      [1, [5.5, 6.2], 0.1], // W7
      [1, [3, 5], -0.1], // W8
    ]) {
      const plan = layout(USUAL);
      applied(plan, plan.corner(1, [8, 3.2], [0, slant]), slant);
      plan.save();
      applied(plan, plan.wall(room, at, distance), slant, room, at, distance);
      assert.ok(isShared(plan), `${slant} ${room} ${at} ${distance}`);
    }
});

test('W3 alone takes a thickness of its own beside a slant', () => {
  for (const slant of [-0.3, -0.1, 0.1, 0.3])
    for (const thickness of [0.1, 0.25, 0.3, 0.4]) {
      const plan = layout({ rooms: twoRooms(0.2) });
      applied(plan, plan.corner(1, [8, 3.2], [0, slant]), slant);
      applied(plan, plan.thickness(0, [1.5, 3], thickness), slant, thickness);
      applied(plan, plan.corner(0, [0, 3], [0, 0.1]), slant, thickness, 'then W3 turned');
    }
});

test('where nothing goes into the other room a wall stays in one piece, its end square', () => {
  const plan = layout(USUAL);
  const { wallFootprints } = buildingPlanFootprints(plan.floor(), 1);
  const w3 = wallFootprints.find((entry) => entry.id === plan.wallAt(0, [1.5, 3]).id);
  const xs = w3.polygons.map((points) => Math.max(...points.map(({ x }) => x)));
  assert.ok(Math.abs(Math.max(...xs) - 3) < 1e-6);
  assert.equal(w3.polygons.length, 2); // its band and the corner with W4
});
