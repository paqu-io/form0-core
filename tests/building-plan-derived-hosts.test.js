import test from 'node:test';
import assert from 'node:assert/strict';
import { BuildingPlanCanvasController, createBuildingPlanRecordSession } from '../src/index.js';
import { createBuildingPlanExample } from '../examples/building-plan/create-example.js';

/** A thickness change: only the derived core lists the rooms it carved (`carvedRoomIds`). */
const thicker = (f, apply) =>
  apply({
    floorId: f.floorId,
    type: 'set_property',
    wallId: f.wallId,
    property: 'wall_thickness',
    value: 0.25,
    activeRoomId: f.snapshot.floors[0].rooms[0].id,
  });

test('the record session runs geometry commands on the derived core (the only one, S1)', () => {
  const f = createBuildingPlanExample();
  const session = createBuildingPlanRecordSession({ record: f.record, meta: f.meta });
  const result = thicker(f, (operation) => session.apply(operation));
  assert.equal(result.status, 'applied', JSON.stringify(result.issues));
  assert.ok(Array.isArray(result.carvedRoomIds));
});

test('the canvas controller runs geometry commands on the derived core (the only one, S1)', () => {
  const f = createBuildingPlanExample();
  let record = f.record;
  const controller = new BuildingPlanCanvasController({
    meta: f.meta,
    readRecord: () => record,
    writeRecord: (next) => {
      record = next;
      return true;
    },
  });
  const result = thicker(f, (operation) => controller.session.apply(operation));
  assert.equal(result.status, 'applied', JSON.stringify(result.issues));
  assert.ok(Array.isArray(result.carvedRoomIds));
});

test('a batch mixing data and geometry refuses; retired operations are unknown (S1)', () => {
  const f = createBuildingPlanExample();
  const session = createBuildingPlanRecordSession({ record: f.record, meta: f.meta });
  const before = session.getSnapshot();
  const mixed = session.apply({
    type: 'batch',
    floorId: f.floorId,
    operations: [
      { type: 'set_values', floorId: f.floorId, values: { floor_note: 'x' } },
      { type: 'resize_face', floorId: f.floorId, faceId: f.faceA, distance: 0.1 },
    ],
  });
  assert.equal(mixed.status, 'conflict');
  assert.equal(mixed.issues[0].code, 'invalid_batch');
  for (const type of ['split_wall', 'separate_wall', 'join_walls', 'bind_faces']) {
    const result = session.apply({ type, floorId: f.floorId });
    assert.equal(result.issues[0].code, 'unknown_operation', type);
  }
  assert.deepEqual(session.getSnapshot(), before);
});

test('a floor created and removed, and an empty batch, are plain data edits (S1)', () => {
  const f = createBuildingPlanExample();
  const session = createBuildingPlanRecordSession({ record: f.record, meta: f.meta });
  const before = session.getSnapshot();
  const empty = session.apply({ type: 'batch', operations: [], floorId: f.floorId });
  assert.equal(empty.status, 'applied', JSON.stringify(empty.issues));
  assert.deepEqual(session.getSnapshot(), before);
  const created = session.apply({ type: 'create_floor', values: { floor_elevation: 3 } });
  assert.equal(created.status, 'applied', JSON.stringify(created.issues));
  const plan = session.getSnapshot();
  assert.equal(plan.floors.length, 2);
  assert.deepEqual(plan.floors[0], before.floors[0]);
  assert.deepEqual(plan.floors[1].rooms, []);
  const removed = session.apply({ type: 'remove_floor', floorId: created.created.id });
  assert.equal(removed.status, 'applied', JSON.stringify(removed.issues));
  assert.deepEqual(session.getSnapshot(), before);
});

test('a room drag that keeps the size within 1 mm moves and attaches the room', async () => {
  // Manual round, session 4007c4b7: a drawn room's size is not rounded, the host rounds the
  // dragged rectangle; the first drag must still be a move (with attach), not a resize.
  const f = createBuildingPlanExample();
  let record = f.record;
  const controller = new BuildingPlanCanvasController({
    meta: f.meta,
    readRecord: () => record,
    writeRecord: (next) => {
      record = next;
      return true;
    },
  });
  const g = controller.gridSize;
  await controller.createRoom({
    x: 12.3456789 * g,
    y: 9.87654321 * g,
    width: 3.0000013 * g,
    height: 2.0000017 * g,
  });
  const created = controller.getSnapshot().rooms[2];
  const round = (value) => Math.round(value * 1000) / 1000;
  // Under Room 2 (x 3..8, bottom at 6.2), 0.3 m away: attach seats it one interior wall away.
  await controller.updateRoom(created.id, {
    x: 3 * g,
    y: 6.5 * g,
    width: round(created.rect.width),
    height: round(created.rect.height),
  });
  const floor = controller.session.getSnapshot().floors[0];
  const room = floor.rooms[2];
  assert.equal(Math.round(Math.min(...room.vertices.map((v) => v.y)) * 1000) / 1000, 6.4);
  const shared = floor.walls.filter(
    (wall) => wall.exposure === 'interior' && wall.sides.some((side) => side.roomId === room.id)
  );
  assert.equal(shared.length, 1);
  controller.dispose();
});
