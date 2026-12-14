import test from 'node:test';
import assert from 'node:assert/strict';
import { createBuildingPlanSession, expandBuildingPlanSchema } from '../src/index.js';
import { createBuildingPlanSnapshot } from '../src/building-plan/model.js';
import { sharedRows } from './helpers/building-plan-derive.js';

const meta = expandBuildingPlanSchema({
  form: { elements: [{ type: 'BuildingPlanSection', key: 'plan', data_name: 'plan' }] },
}).buildingPlanMeta[0];

/** A session on the derived core with one floor (exterior/interior thickness) and room A. */
function fixture(exterior = 0.2, interior = 0.2) {
  let serial = 0;
  const session = createBuildingPlanSession({
    snapshot: createBuildingPlanSnapshot(),
    properties: meta.properties,
    createId: () => `room-${++serial}`,
    editingPolicy: { inheritedChangePolicy: 'apply', copyCustomAnswersAutomatically: true },
  });
  const apply = (operation) => {
    const result = session.apply({ floorId, ...operation });
    assert.equal(result.status, 'applied', JSON.stringify(result.issues));
    assert.deepEqual(session.validate(), []);
    return result;
  };
  const floorId = session.apply({
    type: 'create_floor',
    values: { floor_exterior_wall_thickness: exterior, floor_interior_wall_thickness: interior },
  }).created.id;
  const roomA = apply({ type: 'create_room', rectangle: { x: 0, y: 0, width: 5, height: 3 } })
    .created.id;
  const floor = () => session.getSnapshot().floors[0];
  const labels = () => floor().walls.map((wall) => wall.autoLabel);
  return { session, apply, floorId, roomA, floor, labels };
}

const room = (floor, id) => floor.rooms.find((entry) => entry.id === id);
const plastered = { choice: [{ value: 'plastered', label: 'Plastered' }], other: [] };
/** A room's row on a wall, and the side of the wall it is on. */
const rowAndSide = (floor, roomId, wallId) => {
  const face = room(floor, roomId).faces.find((entry) => entry.wallId === wallId);
  const wall = floor.walls.find((entry) => entry.id === wallId);
  return { face, side: wall?.sides.find((entry) => entry.id === face?.sideId) };
};

test('a room created one thickness from another shares a wall at once; walls keep identity', () => {
  const f = fixture();
  const w3 = f.floor().walls.find((wall) => wall.autoLabel === 'W3');
  const roomB = f.apply({ type: 'create_room', rectangle: { x: 3, y: 3.2, width: 5, height: 3 } })
    .created.id;
  const floor = f.floor();
  const { wallId } = sharedRows(floor, room(floor, f.roomA), room(floor, roomB));
  assert.equal(floor.walls.find((wall) => wall.id === wallId).autoLabel, 'W3.1');
  assert.equal(floor.walls.find((wall) => wall.id === w3.id).exposure, 'exterior', 'W3 keeps A');
  assert.deepEqual(f.labels(), ['W1', 'W2', 'W3', 'W3.1', 'W4', 'W5', 'W6', 'W7', 'W8']);
});

test('a created room seats as a moved one does; attach: false places it as given (G13)', () => {
  // Exterior 0.4, interior 0.2: B drawn 0.4 from A, where A's wall already is. Seated, B lands at
  // the shared width and the two share one 0.2 wall; without seating they kept two 0.4 walls in
  // one band (G13, switch triage).
  for (const attach of [undefined, false]) {
    const f = fixture(0.4, 0.2);
    const roomB = f.apply({
      type: 'create_room',
      rectangle: { x: 2, y: 3.4, width: 2, height: 3 },
      ...(attach === false ? { attach } : {}),
    }).created.id;
    const floor = f.floor();
    const top = Math.min(...room(floor, roomB).vertices.map((vertex) => vertex.y));
    const shared = floor.walls.filter((wall) => wall.exposure === 'interior');
    if (attach === false) {
      assert.equal(top, 3.4, 'placed as given');
      assert.equal(shared.length, 0);
    } else {
      assert.equal(top, 3.2, 'seated at the shared width');
      assert.deepEqual(
        shared.map((wall) => wall.properties.wall_thickness),
        [0.2]
      );
    }
  }
});

test('snapping seats the moved room at the shared thickness; rooms in place do not move', () => {
  const f = fixture(0.5, 0.2);
  const roomB = f.apply({ type: 'create_room', rectangle: { x: 3, y: 4, width: 5, height: 3 } })
    .created.id;
  // Rooms in place keep their corners; an automatic station may mark the new contact's end.
  const corners = (floor) => room(floor, f.roomA).vertices.filter((v) => !v.physicalBoundaryId);
  const before = corners(f.floor());
  f.apply({
    type: 'move_room',
    roomId: roomB,
    delta: { x: 0, y: -0.7 },
    attachmentTolerance: 0.25,
  });
  const floor = f.floor();
  assert.deepEqual(corners(floor), before);
  assert.ok(Math.abs(Math.min(...room(floor, roomB).vertices.map((v) => v.y)) - 3.2) < 1e-9);
  const { wallId } = sharedRows(floor, room(floor, f.roomA), room(floor, roomB));
  assert.equal(floor.walls.find((wall) => wall.id === wallId).properties.wall_thickness, 0.2);
});

test('Keep previous values seats at the existing width and stores it on the shared piece', () => {
  const f = fixture(0.5, 0.2);
  const roomB = f.apply({ type: 'create_room', rectangle: { x: 3, y: 4, width: 5, height: 3 } })
    .created.id;
  f.apply({
    type: 'move_room',
    roomId: roomB,
    delta: { x: 0, y: -0.7 },
    attachmentTolerance: 0.25,
    keepContactThickness: true,
  });
  const floor = f.floor();
  assert.ok(Math.abs(Math.min(...room(floor, roomB).vertices.map((v) => v.y)) - 3.5) < 1e-9);
  const shared = floor.walls.find(
    (wall) => wall.id === sharedRows(floor, room(floor, f.roomA), room(floor, roomB)).wallId
  );
  assert.equal(shared.overrides.wall_thickness, 0.5);
});

test('moving a room away and back keeps every wall; Undo restores the plan', () => {
  const f = fixture();
  const roomB = f.apply({ type: 'create_room', rectangle: { x: 3, y: 3.2, width: 5, height: 3 } })
    .created.id;
  const start = f.session.getSnapshot();
  const walls = (floor) => floor.walls.map((wall) => `${wall.id}:${wall.autoLabel}`).sort();
  f.apply({ type: 'move_room', roomId: roomB, delta: { x: 0.4, y: 0 }, attach: false });
  f.apply({ type: 'move_room', roomId: roomB, delta: { x: -0.4, y: 0 }, attach: false });
  assert.deepEqual(walls(f.floor()), walls(start.floors[0]));
  assert.equal(f.session.undo().status, 'undone');
  assert.equal(f.session.undo().status, 'undone');
  assert.deepEqual(f.session.getSnapshot(), start);
});

test('a door on a shared wall stays with the room that stays; removing a room keeps it too', () => {
  const f = fixture();
  const roomB = f.apply({ type: 'create_room', rectangle: { x: 3, y: 3.2, width: 5, height: 3 } })
    .created.id;
  const { wallId } = sharedRows(f.floor(), room(f.floor(), f.roomA), room(f.floor(), roomB));
  const doorId = f.apply({
    type: 'create_opening',
    wallId,
    kind: 'door',
    offset: 0.5,
    width: 0.9,
    height: 2,
  }).created.id;
  const hostRoom = (floor) => {
    const wall = floor.walls.find((entry) => entry.doors.some((door) => door.id === doorId));
    return wall?.sides.find((side) => side.roomId)?.roomId;
  };
  const moved = createBuildingPlanSession({
    snapshot: f.session.getSnapshot(),
    properties: meta.properties,
  });
  const away = moved.apply({
    floorId: f.floorId,
    type: 'move_room',
    roomId: roomB,
    delta: { x: 0, y: 2 },
    attach: false,
  });
  assert.equal(away.status, 'applied', JSON.stringify(away.issues));
  assert.equal(hostRoom(moved.getSnapshot().floors[0]), f.roomA);

  f.apply({ type: 'remove_room', roomId: roomB });
  const floor = f.floor();
  assert.deepEqual(
    floor.walls.map((wall) => wall.exposure),
    floor.walls.map(() => 'exterior')
  );
  assert.equal(hostRoom(floor), f.roomA);
  assert.ok(floor.walls.every((wall) => wall.sides.every((side) => side.roomId !== roomB)));
});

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
