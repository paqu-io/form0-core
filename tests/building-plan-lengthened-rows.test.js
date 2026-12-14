import test from 'node:test';
import assert from 'node:assert/strict';
import { derivedSession, plastered, room } from './helpers/derived-session.js';

// A row whose edge an edit lengthens follows its end, but not over another room's existing wall:
// that wall continues over the stretch, and the answers on each stay on the stretch they covered
// (option b, the answer sweep, 2026-12-14). The rejoin rule joins the two again when their
// answers agree.

/**
 * Room A (0, 0, 5 by 3) and room B above, 3 to 8 by 3.2 to 6.2: B's bottom line is the wall it
 * shares with A (3 to 5) and its exterior wall (5 to 8). `answered`: which of the two has B's
 * side plastered (none when null).
 */
function layout(answered) {
  const f = derivedSession();
  const b = f.apply({ type: 'create_room', rectangle: { x: 3, y: 3.2, width: 5, height: 3 } })
    .created.id;
  const bottom = (wall) => {
    const { start, end } = wall.segments[0];
    return Math.abs(start.y - end.y) < 1e-9 && Math.abs(start.y - 3.1) < 0.2;
  };
  const faces = (wall, id) => wall.sides.some((side) => side.roomId === id);
  const target = f
    .floor()
    .walls.find(
      (wall) => bottom(wall) && faces(wall, b) && (answered === 'shared') === faces(wall, f.roomA)
    );
  if (answered) {
    const faceId = room(f.floor(), b).faces.find((face) => face.wallId === target.id).id;
    f.apply({ type: 'set_property', faceId, property: 'wall_plaster', value: plastered });
  }
  const right = room(f.floor(), f.roomA).faces.find((face) => {
    const { start, end } = f.floor().walls.find((wall) => wall.id === face.wallId).segments[0];
    return Math.abs(start.x - end.x) < 1e-9 && start.x > 4;
  }).id;
  // B's bottom-line walls: [from, to, B's side plastered].
  const stretches = () =>
    f
      .floor()
      .walls.filter((wall) => bottom(wall) && faces(wall, b))
      .map((wall) => {
        const { start, end } = wall.segments[0];
        const side = wall.sides.find((entry) => entry.roomId === b);
        return [
          Math.min(start.x, end.x),
          Math.max(start.x, end.x),
          Boolean(side.overrides.wall_plaster),
        ];
      })
      .sort((x, y) => x[0] - y[0]);
  const covered = (plasteredOnly) =>
    stretches()
      .filter(([, , has]) => has === plasteredOnly)
      .reduce((sum, [from, to]) => sum + to - from, 0);
  // B's bottom-line walls that face A too: [from, to].
  const shared = () =>
    f
      .floor()
      .walls.filter((wall) => bottom(wall) && faces(wall, b) && faces(wall, f.roomA))
      .map((wall) => {
        const { start, end } = wall.segments[0];
        return [Math.min(start.x, end.x), Math.max(start.x, end.x)];
      });
  return { f, right, stretches, covered, shared };
}

for (const distance of [1, 4])
  test(`B's exterior wall keeps its answer to itself when A widens ${distance} m under it`, () => {
    const { f, right, stretches, covered } = layout('exterior');
    f.apply({ type: 'resize_face', faceId: right, distance });
    assert.ok(Math.abs(covered(true) - 3) < 1e-6, JSON.stringify(stretches()));
    assert.ok(Math.abs(covered(false) - 2) < 1e-6, JSON.stringify(stretches()));
  });

for (const distance of [1, 4])
  test(`B's shared wall keeps its answer to itself when A widens ${distance} m`, () => {
    const { f, right, stretches, covered } = layout('shared');
    f.apply({ type: 'resize_face', faceId: right, distance });
    assert.ok(Math.abs(covered(true) - 2) < 1e-6, JSON.stringify(stretches()));
    assert.ok(Math.abs(covered(false) - 3) < 1e-6, JSON.stringify(stretches()));
  });

test('a corner drag that lengthens A under B keeps the answers apart too', () => {
  const { f, stretches, covered } = layout('shared');
  const a = room(f.floor(), f.roomA);
  const corner = a.vertices.find((vertex) => vertex.x === 5 && vertex.y === 3);
  f.apply({ type: 'move_corner', roomId: a.id, vertexId: corner.id, point: { x: 5.3, y: 3 } });
  assert.ok(Math.abs(covered(true) - 2) < 1e-6, JSON.stringify(stretches()));
});

test("walls that answer alike keep today's result: the shared wall runs on under B", () => {
  // Nothing can spread, so the row follows A's lengthened edge as before: one shared wall.
  const { f, right, shared } = layout(null);
  f.apply({ type: 'resize_face', faceId: right, distance: 1 });
  assert.deepEqual(shared(), [[3, 6]]);
});
