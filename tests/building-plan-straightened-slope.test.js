import test from 'node:test';
import assert from 'node:assert/strict';
import { derivedSession, room } from './helpers/derived-session.js';
import { textField } from './helpers/calculation-fixtures.js';

// Straightening a sloped shared wall puts the walls back as they were, each answer on the
// stretch its wall covered, and asks nothing. The bend's end on the room across goes back to the
// point across from the corner the turn was about, where the slope took it from: left where the
// turn carried it, a mitre's length past (the wall's width times the angle), a row ended there
// and made a sliver of shared wall that both walls claimed, so the edit asked which answer
// applied to it, or named a wall the plan no longer had (the answer sweep's finding 3,
// 2026-12-15: an 8 mm piece).

/** The walls' centre lines, rounded to the millimetre. */
const lines = (floor) =>
  floor.walls
    .map((wall) =>
      wall.segments
        .map(({ start, end }) => [start.x, start.y, end.x, end.y].map((v) => v.toFixed(3)).join())
        .join(' ')
    )
    .sort();

/** Every side's answer, with the room the side faces. */
const answers = (floor) =>
  floor.walls.flatMap((wall) =>
    wall.sides
      .filter((side) => side.overrides?.finish)
      .map((side) => ({ value: side.overrides.finish, roomId: side.roomId ?? null }))
  );

/**
 * Room A (0, 0, 5 by 3) and room B above (3 to 8 by 3.2 to 6.2), B's bottom right corner moved
 * down by `drop`: B's bottom line slopes, A's line under it bends next to B's bottom left corner.
 * Every side of both rooms answered, each with its own value (`<room>:<n>`). Also returns the
 * walls' centre lines before the slope.
 */
function sloped(drop) {
  const finish = textField('finish', { building_plan: { on_split: 'copy' } });
  const f = derivedSession({ nodeOverrides: { walls: { extra_elements: [finish] } } });
  const b = f.apply({ type: 'create_room', rectangle: { x: 3, y: 3.2, width: 5, height: 3 } })
    .created.id;
  const flat = lines(f.floor());
  const corner = (y) =>
    room(f.floor(), b).vertices.find((vertex) => vertex.x === 8 && Math.abs(vertex.y - y) < 1e-9);
  f.apply({
    type: 'move_corner',
    roomId: b,
    vertexId: corner(3.2).id,
    point: { x: 8, y: 3.2 - drop },
  });
  for (const id of [f.roomA, b])
    room(f.floor(), id).faces.forEach((face, index) =>
      f.apply({
        type: 'set_property',
        faceId: face.id,
        property: 'finish',
        value: `${id}:${index}`,
      })
    );
  return { f, b, corner, flat };
}

for (const drop of [0.4, 2])
  test(`straightening a shared wall sloped by ${drop} m, every side answered, puts it back`, () => {
    const { f, b, corner, flat } = sloped(drop);
    const before = new Set(answers(f.floor()).map((entry) => entry.value));
    const result = f.session.apply({
      floorId: f.floorId,
      type: 'move_corner',
      roomId: b,
      vertexId: corner(3.2 - drop).id,
      point: { x: 8, y: 3.2 },
    });
    assert.equal(
      result.status,
      'applied',
      JSON.stringify(result.uiOperations?.[0]?.params?.message || result.issues)
    );
    assert.deepEqual(f.session.validate(), []);
    assert.deepEqual(lines(f.floor()), flat);
    // Each answer is still on a side facing its own room, and none is lost.
    const after = answers(f.floor());
    for (const { value, roomId } of after) assert.equal(roomId, value.split(':')[0], value);
    assert.deepEqual(new Set(after.map((entry) => entry.value)), before);
  });
