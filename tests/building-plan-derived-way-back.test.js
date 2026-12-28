import test from 'node:test';
import assert from 'node:assert/strict';
import { applied, far } from './helpers/room-layouts.js';
import { openPlan } from './geometry/plans.js';
import { readState } from './geometry/plan-state.js';
import { differences } from './geometry/differences.js';

// A corner dragged, saved and dragged back (the wider check, numbers 4 and 6): where a shared wall
// ends, or three rooms meet, the way back was refused, or it left a step or a wall of a few
// millimetres. Places are as drawn: the Bedroom is top left, Room 2 bottom right.

const TURNS = ['asDrawn', 'mirrored', 'quarter'];
const minus = (by) => by.map((value) => -value);
const plus = ([x, y], [dx, dy]) => [x + dx, y + dy];
const labels = (plan) => [...new Set(plan.floor().walls.map((wall) => wall.autoLabel))].sort();

/** The automatic point of a room's outline nearest to a place: where a shared wall ends. */
const endPoint = (plan, room, [x, y]) => {
  const [nearest] = readState(plan)
    .rooms[room].sides.map(({ a }) => a)
    .filter(({ kind }) => kind === 's')
    .sort((a, b) => far(a, { x, y }) - far(b, { x, y }));
  return [nearest.x, nearest.y];
};

/** The rooms' outlines are as before, and no wall was added; a door may stand a little aside. */
const isBack = (before, plan, told) => {
  const names = before.rooms.map((_, i) => `room ${i}`);
  const found = differences(before, readState(plan), { names });
  const off = found.filter(
    ({ kind, text }) => kind !== 'door' && !/walls [\d.]+ mm off/.test(text)
  );
  assert.deepEqual(off, [], told);
};

/** Dragged, saved, dragged back. `place`: the corner's, to the millimetre. */
const thereAndBack = ([name, slant, room, place, by], turn) => {
  const told = `${name}-${slant} ${turn}: room ${room}, ${place} by ${by}`;
  const plan = openPlan(name, slant, turn);
  const before = readState(plan);
  const [x, y] = place;
  const { a } = before.rooms[room].sides.find((side) => far(side.a, { x, y }) < 1e-3);
  const at = [a.x, a.y];
  applied(plan, plan.corner(room, at, by), told);
  plan.save();
  applied(plan, plan.corner(room, plus(at, by), minus(by)), `${told}, back`);
  isBack(before, plan, told);
};

test('a shared wall’s end point dragged off its line and saved goes back', () => {
  for (const turn of TURNS)
    for (const distance of [-0.3, -0.1, 0.1, 0.3])
      for (const [room, at] of [
        [0, [3, 3]],
        [1, [5, 3.2]],
      ])
        thereAndBack(['two', 'square', room, at, [0, distance]], turn);
});

// Walls of different thicknesses: a drag back may drop the point on the one beside it, or leave a wall
// of a few millimetres at the shared wall's far end.
test('the same where the walls have a thickness of their own', () => {
  for (const turn of TURNS)
    for (const drag of [
      ['own', 'square', 0, [3, 3], [-0.1, 0]],
      ['own', 'square', 1, [5, 3.2], [0.3, 0]],
      ['own', 'c2', 0, [3.012, 3], [0, 0.1]],
      ['thick', 'c2', 0, [3.024, 3], [0, 0.3]],
    ])
      thereAndBack(drag, turn);
});

test('a room’s corner that passed the point where another room’s wall ends goes back', () => {
  for (const turn of TURNS)
    for (const drag of [
      ['two', 'c0', 0, [2.8, 3], [0.3, 0]],
      ['stagger', 'square', 1, [8.2, 3.4], [0.3, 0]],
      ['stagger', 'square', 2, [8.4, 1.2], [-0.3, 0]],
      ['corner', 'square', 1, [3, 3.2], [0, -0.3]],
      ['ell', 'square', 1, [3.2, 3.2], [-0.3, 0]],
      ['corridor', 'square', 2, [4.6, 3], [0, 0.3]],
    ])
      thereAndBack(drag, turn);
});

test('where three rooms meet, a corner dragged a wall’s half width goes back', () => {
  for (const turn of TURNS)
    for (const drag of [
      ['corner', 'square', 2, [3.2, 3.2], [0, -0.1]],
      ['corridor', 'square', 1, [4.4, 3], [0, 0.1]],
      ['corridor', 'square', 4, [3.2, 4.6], [0, -0.1]],
    ])
      thereAndBack(drag, turn);
});

test('a shared wall’s end point on a slant dragged past the other room’s corner goes back', () => {
  for (const turn of TURNS)
    for (const drag of [
      ['two', 'c0', 1, [3, 3], [0.3, 0]],
      ['stagger', 'out', 1, [4, 3.4], [0, -0.3]],
    ])
      thereAndBack(drag, turn);
});

// One end of the shared wall dragged and saved, then the other as far, a little less or a little
// more: level again, or nearly.
test('a slanted shared wall made level again leaves no small walls', () => {
  const ends = [
    [0, [3, 3]],
    [1, [5, 3.2]],
  ];
  for (const turn of TURNS)
    for (const [first, second] of [ends, [...ends].reverse()])
      for (const distance of [-0.3, -0.2, -0.1, -0.05, 0.05, 0.1, 0.2, 0.3])
        for (const more of [-0.02, 0, 0.02]) {
          const told = `${turn}: room ${first[0]} first, ${distance}, then ${more} more`;
          const plan = openPlan('two', 'square', turn);
          const before = labels(plan);
          applied(plan, plan.corner(...first, [0, distance]), told);
          plan.save();
          const [room, at] = second;
          const by = [0, distance + Math.sign(distance) * more];
          applied(plan, plan.corner(room, endPoint(plan, room, at), by), told);
          assert.deepEqual(labels(plan), before, told);
        }
});

// The same point on a plan drawn slanted: only the wall's own end piece of a few millimetres turned,
// and a step was left beside it.
test('a slanted shared wall’s end point dragged: the whole wall turns, and back', () => {
  for (const turn of TURNS)
    for (const [slant, distance] of [
      ['c2', 0.1],
      ['c2', 0.3],
      ['down0.1', 0.1],
      ['down0.1', 0.3],
    ]) {
      const plan = openPlan('two', slant, turn);
      const [before, walls] = [readState(plan), labels(plan)];
      const at = endPoint(plan, 0, [3, 3]);
      const told = `${slant} ${turn} ${distance}`;
      applied(plan, plan.corner(0, at, [0, distance]), told);
      assert.deepEqual(labels(plan), walls, told);
      plan.save();
      applied(plan, plan.corner(0, plus(at, [0, distance]), [0, -distance]), `${told}, back`);
      isBack(before, plan, told);
    }
});

test('where three rooms meet on a slant, no wall is left across the third wall’s end', () => {
  for (const turn of TURNS)
    for (const distance of [0.1, 0.3]) {
      const plan = openPlan('corner', 'down0.1', turn);
      const [before, walls] = [readState(plan), labels(plan)];
      const at = endPoint(plan, 0, [3.2, 3]);
      applied(plan, plan.corner(0, at, [0, -distance]), `${turn} ${distance}`);
      assert.deepEqual(labels(plan), walls, `${turn} ${distance}`);
      plan.save();
      applied(plan, plan.corner(0, plus(at, [0, -distance]), [0, distance]), `${turn} back`);
      isBack(before, plan, `${turn} ${distance}`);
    }
});

test('an end point dragged along the wall beside it: the shared wall stays as it was', () => {
  for (const turn of TURNS) {
    const plan = openPlan('two', 'c2', turn);
    const at = endPoint(plan, 0, [3, 3]);
    const shared = () => {
      const { end } = plan.wallAt(1, [4, 3.32]).segments[0];
      return plan.turned.back(end);
    };
    const before = shared();
    applied(plan, plan.corner(0, at, [0.1, 0]), turn);
    assert.ok(far(shared(), before) < 0.02, turn);
  }
});

// Turned whole, the shared wall would come within a fraction of a millimetre of the other room's
// corner: refused, though the point itself can go.
test('where the shared wall can’t turn whole, its end point goes without it', () => {
  for (const turn of TURNS)
    for (const [name, slant, first, [room, near, by], wall] of [
      ['two', 'c2', [1, [3, 6.2], [0.1, 0]], [0, [3, 3], [0, -0.1]], [1, [4, 3.32]]],
      ['two', 'down0.1', [1, [3, 6.2], [0.1, 0]], [0, [3, 3], [0, -0.1]], [1, [4, 3.22]]],
      ['two', 'c0', [1, [3, 3], [0.1, 0]], [1, [3.1, 3], [0, -0.1]], [1, [3.05, 2.8]]],
      ['stagger', 'square', [1, [4.2, 0], [0.1, 0]], [0, [4, 3.4], [-0.1, 0]], [1, [4.23, 2.2]]],
      ['ell', 'square', [0, [3, 3], [0, -0.1]], [1, [6, 3.2], [0, 0.1]], [0, [4.6, 2.96]]],
    ]) {
      const told = `${name}-${slant} ${turn}: ${near} by ${by}`;
      const plan = openPlan(name, slant, turn);
      applied(plan, plan.corner(...first), `${told}, first`);
      plan.save();
      const shared = () => {
        const { start, end } = plan.wallAt(...wall).segments[0];
        return [start, end];
      };
      const before = shared();
      const at = endPoint(plan, room, near);
      applied(plan, plan.corner(room, at, by), told);
      const moved = shared().map((point, i) => far(point, before[i]));
      assert.ok(Math.max(...moved) < 0.02, `${told}: the shared wall moved ${moved}`);
      const there = endPoint(plan, room, plus(at, by));
      assert.ok(Math.hypot(there[0] - at[0] - by[0], there[1] - at[1] - by[1]) < 1e-6, told);
    }
});
