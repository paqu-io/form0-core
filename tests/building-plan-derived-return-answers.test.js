/**
 * G7 (switch triage): a jog's return that disappears when the jog closes keeps what is its own by
 * refusing (I3 b), a height as a note. Its thickness is not its own: contacts and widening write
 * it (F3, F7).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createBuildingPlanExample } from '../examples/building-plan/create-example.js';
import { createBuildingPlanSession } from '../src/index.js';

/**
 * The example with a shared-wall drag mode. Dragging the Bedroom's shared face 0.6 into Room 2
 * opens a jog with two returns: W2.1 between the rooms and W3.2 at the open end.
 */
function example(sharedWallDrag) {
  const f = createBuildingPlanExample();
  let id = 0;
  const session = createBuildingPlanSession({
    snapshot: f.snapshot,
    properties: f.meta.properties,
    editingPolicy: { sharedWallDrag },
    createId: () => `return-${++id}`,
  });
  const wall = (label) =>
    session.getSnapshot().floors[0].walls.find((entry) => entry.autoLabel === label);
  const answer = (label, kind, value) =>
    session.apply(
      kind === 'height'
        ? {
            type: 'set_property',
            floorId: f.floorId,
            wallId: wall(label).id,
            property: 'wall_height',
            value,
          }
        : {
            type: 'set_values',
            floorId: f.floorId,
            wallId: wall(label).id,
            values: { survey_note: value },
          }
    );
  const drag = (distance) =>
    session.apply({ type: 'resize_face', floorId: f.floorId, faceId: f.faceA, distance });
  return { session, wall, answer, drag };
}

const holds = (wall, kind, value) =>
  kind === 'height' ? wall?.overrides?.wall_height === value : wall?.values?.survey_note === value;

const ANSWERS = { height: 2.6, note: 'Its own answer' };

for (const sharedWallDrag of ['widen', 'move_wall'])
  for (const label of ['W2.1', 'W3.2'])
    for (const kind of ['height', 'note'])
      test(`closing the jog keeps a return's own ${kind} (${sharedWallDrag}, ${label})`, () => {
        const t = example(sharedWallDrag);
        assert.equal(t.drag(0.6).status, 'applied');
        const id = t.wall(label).id;
        assert.equal(t.answer(label, kind, ANSWERS[kind]).status, 'applied');
        const before = t.session.getSnapshot();
        const result = t.drag(-0.6);
        if (sharedWallDrag === 'widen' && label === 'W2.1') {
          // Widening keeps Room 2 notched (F7): the return stays, with its answer.
          assert.equal(result.status, 'applied');
          const kept = t.session.getSnapshot().floors[0].walls.find((entry) => entry.id === id);
          assert.ok(holds(kept, kind, ANSWERS[kind]));
          return;
        }
        assert.equal(result.status, 'conflict');
        assert.equal(result.issues[0].code, 'wall_retirement_conflict');
        // G6: the message names the wall and the way out.
        assert.equal(
          result.issues[0].message,
          `${label} has answers or records of its own that this edit would remove. Reset or remove them in its entry first.`
        );
        assert.deepEqual(t.session.getSnapshot(), before);
      });

test('a height copied with the jog (F1) retires with it; changed on its wall, it refuses', () => {
  const copied = example('move_wall');
  assert.equal(copied.answer('W3', 'height', 2.6).status, 'applied');
  assert.equal(copied.drag(0.6).status, 'applied');
  assert.ok(holds(copied.wall('W3.2'), 'height', 2.6));
  assert.equal(copied.drag(-0.6).status, 'applied');
  assert.equal(copied.wall('W3.2'), undefined);
  assert.ok(holds(copied.wall('W3'), 'height', 2.6));

  const changed = example('move_wall');
  changed.answer('W3', 'height', 2.6);
  changed.drag(0.6);
  assert.equal(changed.answer('W3', 'height', 2.8).status, 'applied');
  assert.ok(holds(changed.wall('W3.2'), 'height', 2.6));
  const result = changed.drag(-0.6);
  assert.equal(result.status, 'conflict');
  assert.equal(result.issues[0].code, 'wall_retirement_conflict');
});
