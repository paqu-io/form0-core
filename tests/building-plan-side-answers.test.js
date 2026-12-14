import test from 'node:test';
import assert from 'node:assert/strict';
import { sharedRows } from './helpers/building-plan-derive.js';
import { textField } from './helpers/calculation-fixtures.js';
import { derivedSession, plastered, room, rowAndSide } from './helpers/derived-session.js';

// A wall side's own answers (`wall_face`) follow its room, not the wall piece (the user,
// 2026-12-14): a side that comes to face another room (rule 1) or the outside (rule 3) starts
// from its defaults; a side that comes to face a room from the outside keeps them (rule 2,
// `building-plan-v2.test.js`). The whole wall's answers stay.

const fixture = () => derivedSession();

test('a room removed from a shared wall leaves the other room its own side and answers', () => {
  // The survey's W7 (2026-12-14): a wall's side signs are read from one room's row, its
  // reference. With that room removed, the other room's row took the removed room's side: the
  // Bathroom showed the Kitchen's Paint and its own Tiles went to the outside.
  for (const removed of ['reference', 'other']) {
    const f = fixture();
    const roomB = f.apply({ type: 'create_room', rectangle: { x: 0, y: 3.2, width: 5, height: 3 } })
      .created.id;
    const { wallId } = sharedRows(f.floor(), room(f.floor(), f.roomA), room(f.floor(), roomB));
    // Each room's side gets a plaster thickness of its own.
    for (const [roomId, thickness] of [
      [f.roomA, 0.015],
      [roomB, 0.035],
    ]) {
      const faceId = rowAndSide(f.floor(), roomId, wallId).face.id;
      f.apply({ type: 'set_property', faceId, property: 'wall_plaster', value: plastered });
      f.apply({
        type: 'set_property',
        faceId,
        property: 'wall_plaster_thickness',
        value: thickness,
      });
    }
    const before = f.floor();
    const reference = before.walls.find((wall) => wall.id === wallId).referenceFaceId;
    const referenceRoom = [f.roomA, roomB].find((id) =>
      room(before, id).faces.some((face) => face.id === reference)
    );
    const gone =
      removed === 'reference' ? referenceRoom : [f.roomA, roomB].find((id) => id !== referenceRoom);
    const kept = gone === f.roomA ? roomB : f.roomA;
    const own = rowAndSide(before, kept, wallId).side;

    f.apply({ type: 'remove_room', roomId: gone });
    const { side } = rowAndSide(f.floor(), kept, wallId);
    assert.equal(side?.id, own.id, `${removed} removed: the kept room's row stays on its side`);
    assert.equal(side.roomId, kept);
    assert.equal(side.overrides.wall_plaster_thickness, kept === f.roomA ? 0.015 : 0.035);
    // Rule 3: the removed room's side, now outside, starts from its defaults.
    const outside = f
      .floor()
      .walls.find((wall) => wall.id === wallId)
      .sides.find((entry) => entry.id !== side.id);
    assert.equal(outside.roomId, null);
    assert.deepEqual(outside.overrides, {}, `${removed} removed: the outside side's answers`);
  }
});

test("a room narrowed off a wall piece leaves the other room's side and answers on it", () => {
  // The survey's W7.1 (2026-12-14): the Living room narrowed back, its row left the strip it was
  // the reference of, and the Bathroom's row took the Living room's side. Here: the shared wall
  // Split 1 m from an end, then the reference room narrowed off that piece.
  const f = fixture();
  const roomB = f.apply({ type: 'create_room', rectangle: { x: 0, y: 3.2, width: 5, height: 3 } })
    .created.id;
  const { wallId } = sharedRows(f.floor(), room(f.floor(), f.roomA), room(f.floor(), roomB));
  const reference = f.floor().walls.find((wall) => wall.id === wallId).referenceFaceId;
  const referenceRoom = [f.roomA, roomB].find((id) =>
    room(f.floor(), id).faces.some((face) => face.id === reference)
  );
  const kept = referenceRoom === f.roomA ? roomB : f.roomA;
  f.apply({ type: 'split_face', faceId: reference, offset: 4 });
  // The 1 m piece, and the reference room's side at its end.
  const piece = f
    .floor()
    .walls.find(
      (wall) =>
        wall.id !== wallId &&
        [referenceRoom, kept].every((id) => wall.sides.some((side) => side.roomId === id))
    );
  const xs = [piece.segments[0].start.x, piece.segments[0].end.x];
  const right = Math.min(...xs) > 2.5;
  const own = rowAndSide(f.floor(), kept, piece.id);
  f.apply({
    type: 'set_property',
    faceId: own.face.id,
    property: 'wall_plaster',
    value: plastered,
  });
  const end = room(f.floor(), referenceRoom).faces.find((face) => {
    const segment = f.floor().walls.find((wall) => wall.id === face.wallId).segments[0];
    const x = right ? Math.max(...xs) : Math.min(...xs);
    return Math.abs(segment.start.x - segment.end.x) < 1e-9 && Math.abs(segment.start.x - x) < 0.2;
  });

  f.apply({ type: 'resize_face', faceId: end.id, distance: -1 });
  const after = rowAndSide(f.floor(), kept, piece.id);
  assert.equal(after.side?.id, own.side.id, "the kept room's row stays on its side");
  assert.equal(after.side.roomId, kept);
  assert.deepEqual(after.side.overrides.wall_plaster, plastered);
});

/**
 * Room A on top, B and C under it; the A|C wall's sides answered: A 0.015 and "A paint" (unless
 * `onlyC`), C 0.035 and "C tiles". `onSplit`: the finish field's; `copying`: false to be asked.
 */
function threeRooms({ onSplit = 'copy', copying = true, onlyC = false } = {}) {
  const f = derivedSession({
    nodeOverrides: {
      walls: {
        extra_elements: [
          textField('finish', { building_plan: { scope: 'wall_face', on_split: onSplit } }),
        ],
      },
    },
    editingPolicy: { copyCustomAnswersAutomatically: copying },
  });
  const created = (rectangle) => f.apply({ type: 'create_room', rectangle }).created.id;
  const roomB = created({ x: 0, y: 3.2, width: 2.4, height: 3 });
  const roomC = created({ x: 2.6, y: 3.2, width: 2.4, height: 3 });
  const faces = (roomId) => room(f.floor(), roomId).faces;
  const between = (one, two) =>
    f
      .floor()
      .walls.find((wall) =>
        [one, two].every((id) => wall.sides.some((side) => side.roomId === id))
      );
  const ac = between(f.roomA, roomC).id;
  const answers = [
    [f.roomA, 0.015, 'A paint'],
    [roomC, 0.035, 'C tiles'],
  ];
  for (const [roomId, thickness, finish] of onlyC ? answers.slice(1) : answers) {
    const faceId = faces(roomId).find((face) => face.wallId === ac).id;
    f.apply({ type: 'set_property', faceId, property: 'wall_plaster', value: plastered });
    f.apply({ type: 'set_property', faceId, property: 'wall_plaster_thickness', value: thickness });
    f.apply({
      type: 'set_property',
      faceId,
      scope: 'wall_face',
      property: 'finish',
      value: finish,
    });
  }
  // B's right row: on the B|C wall.
  const bRight = () => faces(roomB).find((face) => face.wallId === between(roomB, roomC)?.id);
  return { ...f, roomB, roomC, ac, between, bRight };
}

test('a wall piece that comes to face another room starts that side from its defaults', () => {
  // The survey's W7.1 (2026-12-14): the Living room widened over the Kitchen's wall with the
  // Bathroom, and the new piece's side towards the Living room carried the Kitchen's Paint.
  const f = threeRooms();
  f.apply({ type: 'resize_face', faceId: f.bRight().id, distance: 0.5 });
  const floor = f.floor();
  const pieces = floor.walls.filter((wall) =>
    [f.roomA, f.roomB].every((id) => wall.sides.some((side) => side.roomId === id))
  );
  // The piece B now faces where C did: A's side keeps A's answers, B's starts from its defaults.
  const moved = pieces.find((wall) => wall.sides.some((side) => side.overrides.finish));
  assert.ok(moved, 'a piece of the A|C wall now faces A and B');
  const sideOf = (wall, roomId) => wall.sides.find((side) => side.roomId === roomId);
  assert.equal(sideOf(moved, f.roomA).overrides.finish, 'A paint');
  assert.equal(sideOf(moved, f.roomA).overrides.wall_plaster_thickness, 0.015);
  for (const wall of pieces) assert.deepEqual(sideOf(wall, f.roomB).overrides, {}, wall.autoLabel);
  // C keeps its answers on what is left of its wall.
  const ac = floor.walls.find((wall) => wall.id === f.ac);
  assert.equal(sideOf(ac, f.roomC).overrides.finish, 'C tiles');
  assert.equal(sideOf(ac, f.roomC).overrides.wall_plaster_thickness, 0.035);
});

test('widened and narrowed back inside an entry, the wall joins again with its answers', () => {
  // Inside the room's entry the neighbour follows back (the entry return): the piece faces C
  // again and joins its wall, which keeps both rooms' answers, with no question.
  const f = threeRooms();
  const before = f.floor().walls.map((wall) => wall.id);
  f.session.beginScope({ id: 'floor' });
  f.session.beginScope({ id: 'room', parentScopeId: 'floor' });
  f.apply({ type: 'resize_face', faceId: f.bRight().id, distance: 0.5 }, { scopeId: 'room' });
  f.apply({ type: 'resize_face', faceId: f.bRight().id, distance: -0.5 }, { scopeId: 'room' });
  const floor = f.floor();
  assert.deepEqual(
    floor.walls.map((wall) => wall.id),
    before
  );
  const ac = floor.walls.find((wall) => wall.id === f.ac);
  const sideOf = (roomId) => ac.sides.find((side) => side.roomId === roomId).overrides;
  assert.equal(sideOf(f.roomA).finish, 'A paint');
  assert.equal(sideOf(f.roomC).finish, 'C tiles');
  assert.equal(sideOf(f.roomC).wall_plaster_thickness, 0.035);
});

test('a split asks about copying only the answers a copy keeps', () => {
  // Copying off and a field to confirm: the split asks before copying it to the new piece. The
  // piece B now faces clears C's side, so only C's answer copies nothing: no question.
  const f = threeRooms({ onSplit: 'confirm', copying: false, onlyC: true });
  f.apply({ type: 'resize_face', faceId: f.bRight().id, distance: 0.5 });
  const pieces = f
    .floor()
    .walls.filter((wall) =>
      [f.roomA, f.roomB].every((id) => wall.sides.some((side) => side.roomId === id))
    );
  for (const wall of pieces)
    for (const side of wall.sides) assert.equal(side.overrides.finish, undefined, wall.autoLabel);
  // With A's answer too, A's side of the copy keeps it: the question is asked.
  const asked = threeRooms({ onSplit: 'confirm', copying: false });
  const result = asked.session.apply({
    floorId: asked.floorId,
    type: 'resize_face',
    faceId: asked.bRight().id,
    distance: 0.5,
  });
  assert.equal(result.status, 'pending');
  assert.equal(result.uiOperations[0].params.title, 'Review wall changes');
});
