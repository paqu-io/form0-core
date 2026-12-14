import test from 'node:test';
import assert from 'node:assert/strict';
import { createBuildingPlanSession } from '../src/index.js';
import { derivedSession, plastered, room } from './helpers/derived-session.js';

// A wall's copy on a piece at an angle to it (a new jog) keeps each side's answers with the room
// that side faced: its orientation is read from the rooms, not inherited across the angle, where
// rounding decided which side was which (the answer sweep, 2026-12-14, item 3's op 66).

/**
 * Room A (0, 0, 5 by 3) and room B above, 3 to 8 by 3.2 to 6.2: B's bottom line is the wall it
 * shares with A (3 to 5) and its exterior wall (5 to 8), whose side towards B is answered. Turned
 * by `angle` (mirrored when `sign` is -1).
 */
function layout(angle, sign) {
  const f = derivedSession();
  const b = f.apply({ type: 'create_room', rectangle: { x: 3, y: 3.2, width: 5, height: 3 } })
    .created.id;
  const below = (wall) => {
    const { start, end } = wall.segments[0];
    return Math.abs(start.y - end.y) < 1e-9 && start.y < 3.2;
  };
  const exterior = f
    .floor()
    .walls.find(
      (wall) =>
        below(wall) &&
        wall.sides.some((side) => side.roomId === b) &&
        !wall.sides.some((side) => side.roomId === f.roomA)
    );
  const faceOf = (wall) => room(f.floor(), b).faces.find((face) => face.wallId === wall.id).id;
  f.apply({
    type: 'set_property',
    faceId: faceOf(exterior),
    property: 'wall_plaster',
    value: plastered,
  });
  const shared = f
    .floor()
    .walls.find((wall) =>
      [f.roomA, b].every((id) => wall.sides.some((side) => side.roomId === id))
    );
  const faceId = faceOf(shared);
  const snapshot = f.session.getSnapshot();
  const point = ({ x, y, ...rest }) => ({
    ...rest,
    x: sign * x * Math.cos(angle) - y * Math.sin(angle) || 0,
    y: sign * x * Math.sin(angle) + y * Math.cos(angle) || 0,
  });
  for (const floor of snapshot.floors) {
    for (const entry of floor.rooms) {
      entry.vertices = entry.vertices.map(point);
      for (const face of entry.faces) for (const binding of face.bindings) binding.side *= sign;
    }
    for (const wall of floor.walls)
      for (const segment of wall.segments) {
        segment.start = point(segment.start);
        segment.end = point(segment.end);
      }
  }
  let n = 0;
  const session = createBuildingPlanSession({
    snapshot,
    properties: f.meta.properties,
    createId: () => `turned-${++n}`,
    editingPolicy: { inheritedChangePolicy: 'apply', copyCustomAnswersAutomatically: true },
  });
  return { session, floorId: f.floorId, b, faceId, exteriorId: exterior.id };
}

for (const [angle, sign] of [
  [0, 1],
  [0.37, 1],
  [0.37, -1],
  [Math.PI / 2, 1],
])
  test(`a jog copied from a wall keeps the answer on its room's side (${angle}, ${sign})`, () => {
    const { session, floorId, b, faceId, exteriorId } = layout(angle, sign);
    // B's shared stretch moves 0.2 towards A: a jog joins it to B's exterior wall at 5.
    const result = session.apply({ floorId, type: 'resize_face', faceId, distance: 0.2 });
    assert.equal(result.status, 'applied', JSON.stringify(result.issues));
    assert.deepEqual(session.validate(), []);
    const walls = session.getSnapshot().floors[0].walls;
    const copies = walls.filter(
      (wall) => wall.id === exteriorId || wall.lineage?.dividedFromWallId === exteriorId
    );
    assert.equal(copies.length, 2, copies.map((wall) => wall.autoLabel).join());
    for (const wall of copies) {
      const answered = wall.sides.filter((side) => side.overrides.wall_plaster);
      assert.deepEqual(
        answered.map((side) => side.roomId),
        [b],
        `${wall.autoLabel}: ${JSON.stringify(wall.sides.map((side) => [side.roomId, side.overrides]))}`
      );
    }
  });
