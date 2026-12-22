import test from 'node:test';
import assert from 'node:assert/strict';
import { faceOf, lengthOf, plan, returns, splitPlan } from './helpers/example-rounds.js';

// A wall keeps its name while it is dragged and when it comes back (chunk 6; decided 2026-12-22):
// the wall a piece was divided from takes it back whichever is longer, and a new step beside a
// dragged wall never takes that wall's name, however far the drag goes.

const wallAt = (floor, faceId) => {
  const row = floor.rooms.flatMap((room) => room.faces).find((face) => face.id === faceId);
  return floor.walls.find((wall) => wall.id === row?.wallId);
};
const near = (a, b) => Math.abs(a - b) < 5e-6;

/** Drags a wall out: its row stays on it, `made` (label, length) are the steps, then back. */
function keepsItsName(p, room, label, distance, made, told) {
  const before = p.floor();
  const face = faceOf(before, room, label);
  const { id } = wallAt(before, face);
  const length = lengthOf(before, room, label);
  p.applied(face, distance);
  const out = p.floor();
  assert.deepEqual([wallAt(out, face)?.id, wallAt(out, face)?.autoLabel], [id, label], told);
  assert.ok(near(lengthOf(out, room, label), length), `${told}: length`);
  const added = out.walls.filter((wall) => !before.walls.some((old) => old.id === wall.id));
  assert.deepEqual(
    added.map((wall) => [wall.autoLabel, near(lengthOf(out, room, wall.autoLabel), made[1])]),
    [[made[0], true]],
    `${told}: the step`
  );
  p.applied(face, -distance);
  assert.equal(wallAt(p.floor(), face)?.id, id, `${told}: back`);
}

test('a shared wall keeps its name when more than half of it leaves and comes back', () => {
  // Room 2's left wall W8 pulled in: that much of W3.1 is the Bedroom's alone, then shared again.
  for (const [name, answers, distance] of [
    ['square', true, -1.5],
    ['square', true, -1.9],
    ['c1', false, -1.9],
    ['c1', true, -1.9],
  ])
    for (const drag of ['move_wall', 'widen'])
      returns(
        plan(name, drag, drag === 'widen', answers),
        1,
        'W8',
        distance,
        `${name} ${drag} W8 ${distance}`
      );
});

test('so does a portion of it beside a Split', () => {
  // W3.1 split 0.5 m from W8: 0.3 m of that portion leaves and comes back.
  for (const [name, answers, offset] of [
    ['square', true, 1.5],
    ['c1', false, 1.526],
    ['c1', true, 1.526],
  ])
    returns(splitPlan(name, answers, [0, 'W3.1', offset]), 1, 'W8', -0.3, `${name} portion`);
});

test('a portion dragged further than it is wide keeps its name; its step gets a new one', () => {
  for (const [split, portion, distance, step] of [
    [[0, 'W1', 0.5], 'W1.1', 0.4, 'W1.2'],
    [[0, 'W1', 0.5], 'W1.1', 0.7, 'W1.2'],
    [[0, 'W1', 0.5], 'W1.1', -0.7, 'W1.2'],
    [[0, 'W1', 4.5], 'W1.1', 0.7, 'W1.2'],
    [[0, 'W4', 0.5], 'W4.1', 0.7, 'W4.2'],
    [[1, 'W7', 0.8], 'W7.1', 1.1, 'W7.2'],
    [[1, 'W7', 0.8], 'W7.1', -1.1, 'W7.2'],
  ])
    for (const scoped of [false, true]) {
      const told = `${split[1]} split at ${split[2]}, ${portion} ${distance}${scoped ? ', widen' : ''}`;
      const make = () => splitPlan('square', false, split, scoped);
      keepsItsName(make(), split[0], portion, distance, [step, Math.abs(distance)], told);
      returns(make(), split[0], portion, distance, told);
    }
});

test('so does a whole wall dragged further than it is long', () => {
  // Room 2's top wall W5, 3 m beside the shared W3.1, 3.3 m out.
  const p = plan('c0', 'move_wall', false, false);
  const face = faceOf(p.floor(), 1, 'W5');
  const { id } = wallAt(p.floor(), face);
  p.applied(face, 3.3);
  assert.equal(wallAt(p.floor(), face).id, id);
  returns(plan('c0', 'move_wall', false, false), 1, 'W5', 3.3, 'c0 W5 3.3');
});
