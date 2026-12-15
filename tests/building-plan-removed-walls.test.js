import test from 'node:test';
import assert from 'node:assert/strict';
import { createBuildingPlanSession } from '../src/index.js';
import { derivedSession, room } from './helpers/derived-session.js';

// Queue item 1 (decided 2026-12-15): an edit that leaves a wall on no room's edge, while the wall
// has answers or records of its own, asks first as a buried wall does (point 2) instead of
// refusing: the wall removed with them, or the previous layout. The canvas shows the edit done.

const POLICY = { inheritedChangePolicy: 'apply', copyCustomAnswersAutomatically: true };

/**
 * Room A (Room 1) at (0, 0), 5 by 3, with a room under its left 3 m (and one above it with
 * `above`): A's bottom line past it is W3, exterior (its top line past the one above, W1).
 * Narrowed 2 m from the right, A reaches neither any more.
 */
function layout({ above = false } = {}) {
  const f = derivedSession();
  const add = (rectangle) => f.apply({ type: 'create_room', rectangle }).created.id;
  add({ x: 0, y: 3.2, width: 3, height: 3 });
  if (above) add({ x: 0, y: -3.2, width: 3, height: 3 });
  const wall = (label) => f.floor().walls.find((entry) => entry.autoLabel === label);
  const faceOn = (label) =>
    room(f.floor(), f.roomA).faces.find((face) => face.wallId === wall(label).id).id;
  const answer = (label, value) =>
    f.apply({
      type: 'set_property',
      faceId: faceOn(label),
      property: 'wall_plaster_thickness',
      value,
    });
  const right = room(f.floor(), f.roomA).faces.find((face) => {
    const { start, end } = f.floor().walls.find((entry) => entry.id === face.wallId).segments[0];
    return Math.abs(start.x - end.x) < 1e-9 && start.x > 4;
  });
  const narrow = (session = f.session) =>
    session.apply({ floorId: f.floorId, type: 'resize_face', faceId: right.id, distance: -2 });
  for (const label of above ? ['W1', 'W3'] : ['W3']) {
    const sides = wall(label).sides.map((side) => side.roomId);
    assert.equal(wall(label).exposure, 'exterior', `${label} is A's own`);
    assert.ok(sides.includes(f.roomA) && sides.includes(null), `${label} faces A and the outside`);
  }
  return { ...f, wall, answer, narrow };
}

const buttons = (question) => question.buttons.map(({ id, label }) => [id, label]);
const keep = ['cancel', 'Keep the previous layout'];
const rightEdge = (f) => Math.max(...room(f.floor(), f.roomA).vertices.map((vertex) => vertex.x));

test('a room narrowed off a wall with an answer of its own asks first, the canvas showing it gone', () => {
  const f = layout();
  f.answer('W3', 0.015);
  const w3 = f.wall('W3');
  const asked = f.narrow();
  assert.equal(asked.status, 'pending', JSON.stringify(asked.issues));
  const question = asked.uiOperations[0].params;
  assert.equal(question.title, 'W3 no longer in the plan');
  assert.equal(
    question.message,
    "After this edit, W3 is no longer part of the plan. Its own answers go with it: Plaster thickness on Room 1's side: 15 mm."
  );
  assert.deepEqual(buttons(question), [['remove-walls', 'W3 removed, with its 15 mm'], keep]);
  // The plan behind the question is the one before the edit.
  assert.ok(f.floor().walls.some((wall) => wall.id === w3.id));

  const removed = f.session.resolveUIRequest(question.requestId, { value: 'remove-walls' });
  assert.equal(removed.status, 'applied', JSON.stringify(removed.issues));
  assert.deepEqual(f.session.validate(), []);
  assert.equal(
    f.floor().walls.find((wall) => wall.id === w3.id),
    undefined
  );
  assert.ok(Math.abs(rightEdge(f) - 3) < 1e-9);
});

test('a removed wall question kept: the previous layout, its answer on it', () => {
  const f = layout();
  f.answer('W3', 0.015);
  const before = f.session.getSnapshot();
  const asked = f.narrow();
  const kept = f.session.resolveUIRequest(asked.uiOperations[0].params.requestId, {
    value: 'cancel',
  });
  assert.equal(kept.status, 'unchanged');
  assert.deepEqual(f.session.getSnapshot(), before);
  const side = f.wall('W3').sides.find((entry) => entry.roomId === f.roomA);
  assert.equal(side.overrides.wall_plaster_thickness, 0.015);
});

test("a removed wall lists all it holds: the whole wall's answers, each side's, its records", () => {
  const f = layout();
  f.apply({ type: 'set_property', wallId: f.wall('W3').id, property: 'wall_height', value: 2.6 });
  // An answer on the outside side and records on the room side are stored data here.
  const snapshot = f.session.getSnapshot();
  const stored = snapshot.floors[0].walls.find((wall) => wall.autoLabel === 'W3');
  stored.sides.find((side) => !side.roomId).overrides = { wall_plaster_thickness: 0.02 };
  stored.sides.find((side) => side.roomId).repeatable = {
    observations: ['o1', 'o2'].map((id) => ({ id, values: {}, repeatable: {} })),
  };
  const session = createBuildingPlanSession({
    snapshot,
    properties: f.meta.properties,
    editingPolicy: POLICY,
  });
  const asked = f.narrow(session);
  assert.equal(asked.status, 'pending', JSON.stringify(asked.issues));
  const question = asked.uiOperations[0].params;
  assert.equal(
    question.message,
    "After this edit, W3 is no longer part of the plan. Its own answers go with it: Height: 2.6 m; Plaster thickness on the outside: 20 mm; 2 records in observations on Room 1's side."
  );
  assert.deepEqual(buttons(question), [['remove-walls', 'W3 removed, with its answers'], keep]);
  const removed = session.resolveUIRequest(question.requestId, { value: 'remove-walls' });
  assert.equal(removed.status, 'applied', JSON.stringify(removed.issues));
  assert.deepEqual(session.validate(), []);
});

test('an edit that removes several walls with answers asks once about all of them', () => {
  const f = layout({ above: true });
  f.answer('W1', 0.015);
  f.answer('W3', 0.02);
  const ids = ['W1', 'W3'].map((label) => f.wall(label).id);
  const asked = f.narrow();
  assert.equal(asked.status, 'pending', JSON.stringify(asked.issues));
  const question = asked.uiOperations[0].params;
  assert.equal(question.title, 'Walls no longer in the plan');
  assert.equal(
    question.message,
    "After this edit, these walls are no longer part of the plan. Their own answers go with them: W1, Plaster thickness on Room 1's side: 15 mm; W3, Plaster thickness on Room 1's side: 20 mm."
  );
  assert.deepEqual(buttons(question), [
    ['remove-walls', 'W1 and W3 removed, with their answers'],
    keep,
  ]);
  const removed = f.session.resolveUIRequest(question.requestId, { value: 'remove-walls' });
  assert.equal(removed.status, 'applied', JSON.stringify(removed.issues));
  assert.deepEqual(f.session.validate(), []);
  assert.deepEqual(
    f.floor().walls.filter((wall) => ids.includes(wall.id)),
    []
  );
});
