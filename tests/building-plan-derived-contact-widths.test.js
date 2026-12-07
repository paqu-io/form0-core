import test from 'node:test';
import assert from 'node:assert/strict';
import { createBuildingPlanSession } from '../src/index.js';
import { createBuildingPlanExample } from '../examples/building-plan/create-example.js';

// G24 (switch triage): a stretch an edit lengthens along another room's wall, at that wall's
// current width (F3), joins it. Whether the contact forms without an explicit width must be read
// as the derivation reads it: from the wall of the room whose id sorts first, not from the facing
// wall alone. Room 2's wall with a thickness of its own equal to the gap (left by an earlier join,
// or typed) made the commands skip the width, and the two walls stayed in one band.

const length = (segment) =>
  Math.hypot(segment.end.x - segment.start.x, segment.end.y - segment.start.y);

/**
 * The example with interior walls 0.5 (Room 2's top steps from y 3.5 to 3.2 at x 5.2, where its
 * exterior 0.2 wall begins); `swap`: the two rooms' ids exchanged; `scoped`: in an unsaved entry;
 * `answer`: the answer to "Keep previous values?" (asked when set).
 */
function example({ swap = false, scoped = false, answer = null } = {}) {
  const f = createBuildingPlanExample();
  const policy = { inheritedChangePolicy: 'apply', copyCustomAnswersAutomatically: true };
  let session = createBuildingPlanSession({
    snapshot: f.snapshot,
    properties: f.meta.properties,
    editingPolicy: policy,
  });
  session.apply({
    type: 'set_provider',
    floorId: f.floorId,
    nodeKey: 'floors',
    fieldName: 'floor_interior_wall_thickness',
    property: 'wall_thickness',
    value: 0.5,
  });
  if (swap) {
    const [a, b] = session.getSnapshot().floors[0].rooms.map((room) => room.id);
    const text = JSON.stringify(session.getSnapshot());
    const swapped = text.split(a).join('\u0000').split(b).join(a).split('\u0000').join(b);
    session = createBuildingPlanSession({
      snapshot: JSON.parse(swapped),
      properties: f.meta.properties,
      editingPolicy: policy,
    });
  }
  if (scoped) session.beginScope({ id: 'entry' });
  if (answer) session.setEditingPolicy({ inheritedChangePolicy: 'ask' });
  const floor = () => session.getSnapshot().floors[0];
  // Told apart where they start: the Bedroom has the corner (0, 0), Room 2 the rest.
  const bedroomId = floor().rooms.find((room) =>
    room.vertices.some((v) => v.x === 0 && v.y === 0)
  ).id;
  const room2Id = floor().rooms.find((room) => room.id !== bedroomId).id;
  const bedroom = () => floor().rooms.find((room) => room.id === bedroomId);
  const room2 = () => floor().rooms.find((room) => room.id === room2Id);
  const wall = (label) => floor().walls.find((entry) => entry.autoLabel === label);
  const applied = (operation) => {
    let result = session.apply(
      { floorId: f.floorId, ...operation },
      scoped ? { scopeId: 'entry' } : undefined
    );
    if (result.status === 'pending' && answer)
      result = session.resolveUIRequest(result.uiOperations[0].params.requestId, {
        value: answer,
      });
    assert.equal(result.status, 'applied', JSON.stringify(result.issues));
    assert.deepEqual(session.validate(), []);
  };
  /** The Bedroom's east wall W2 dragged `distance` along Room 2's top. */
  const dragW2 = (distance) =>
    applied({
      type: 'resize_face',
      faceId: bedroom().faces.find((face) => face.wallId === wall('W2').id).id,
      distance,
    });
  /** Length of the walls the Bedroom and Room 2 share at 0.2 (Room 2's top beyond x 5.2). */
  const sharedAt02 = () =>
    floor()
      .walls.filter(
        (entry) =>
          entry.properties.wall_thickness === 0.2 &&
          entry.sides.some((side) => side.roomId === bedroom().id) &&
          entry.sides.some((side) => side.roomId === room2().id)
      )
      .flatMap((entry) => entry.segments)
      .reduce((sum, segment) => sum + length(segment), 0);
  return { session, floor, bedroom, room2, wall, applied, dragW2, sharedAt02 };
}

const close = (actual, expected, message) =>
  assert.ok(Math.abs(actual - expected) < 1e-6, `${message}: ${actual}, expected ${expected}`);

test("a stretch dragged out, back and out again along a neighbour's wall joins it each time (G24)", () => {
  for (const scoped of [false, true])
    for (const answer of ['apply', 'preserve'])
      for (const sequence of [
        [2, -2, 5],
        [4, -4, 5],
        [4, -2, -2, 5],
      ]) {
        const t = example({ scoped, answer });
        assert.ok(t.bedroom().id < t.room2().id, 'the Bedroom is the pair a (G24 needs it)');
        const label = `${sequence.join(', ')}; ${answer}${scoped ? '; in an entry' : ''}`;
        for (const distance of sequence) t.dragW2(distance);
        // The first join leaves its 0.2 on the stretch that returns to Room 2's wall; the last
        // drag joins Room 2's whole top beyond x 5.2 again, instead of two walls in one band.
        close(t.sharedAt02(), 2.8, label);
      }
});

test('a stretch dragged along a wall whose own thickness equals the gap joins it (G24)', () => {
  // Room 2's W5 typed 0.2, its exterior width already: the Bedroom's bottom run on past x 5 lies
  // 0.2 from it.
  for (const scoped of [false, true])
    for (const distance of [5, 3]) {
      const t = example({ scoped });
      t.applied({
        type: 'set_property',
        wallId: t.wall('W5').id,
        property: 'wall_thickness',
        value: 0.2,
      });
      t.dragW2(distance);
      close(t.sharedAt02(), 2.8, `W2 +${distance}${scoped ? '; in an entry' : ''}`);
    }
});

test("the rooms' ids play no part in whether a lengthened stretch joins (G24)", () => {
  for (const swap of [false, true]) {
    const typed = example({ swap });
    assert.equal(typed.bedroom().id < typed.room2().id, !swap);
    typed.applied({
      type: 'set_property',
      wallId: typed.wall('W5').id,
      property: 'wall_thickness',
      value: 0.2,
    });
    typed.dragW2(5);
    close(typed.sharedAt02(), 2.8, `typed W5${swap ? '; ids swapped' : ''}`);
    const returned = example({ swap });
    for (const distance of [2, -2, 5]) returned.dragW2(distance);
    close(returned.sharedAt02(), 2.8, `2, -2, 5${swap ? '; ids swapped' : ''}`);
  }
});
