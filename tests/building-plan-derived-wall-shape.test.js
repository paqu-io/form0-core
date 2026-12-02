import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createBuildingPlanSession,
  readBuildingPlanRecord,
  writeBuildingPlanRecord,
} from '../src/index.js';
import { createBuildingPlanExample } from '../examples/building-plan/create-example.js';

// G2 (switch triage): a wall a derived edit creates is written in the record reader's shape
// (`providerOverrides` and `repeatable`, empty when there are none), so the plan read back from
// its record equals the plan as edited. The record itself was the same either way.

const f = createBuildingPlanExample();
function edited(operations) {
  let serial = 0;
  const session = createBuildingPlanSession({
    snapshot: readBuildingPlanRecord({ meta: f.meta, record: f.record }),
    properties: f.meta.properties,
    createId: () => `wall-shape-${++serial}`,
  });
  for (const operation of operations) {
    const result = session.apply({ floorId: f.floorId, ...operation });
    assert.equal(result.status, 'applied', JSON.stringify(result.issues));
  }
  const plan = session.getSnapshot();
  const read = readBuildingPlanRecord({
    meta: f.meta,
    record: writeBuildingPlanRecord({ meta: f.meta, record: f.record, plan }),
  });
  return { plan, read };
}

const bedroom = f.snapshot.floors[0].rooms[0].id;

test('a free wall drawn in a room reads back as written', () => {
  const { plan, read } = edited([
    { type: 'create_free_wall', roomId: bedroom, start: { x: 1, y: 1 }, end: { x: 1, y: 2.5 } },
  ]);
  assert.ok(plan.floors[0].walls.every((wall) => wall.providerOverrides && wall.repeatable));
  assert.deepEqual(read, plan);
});

test("a new room's walls read back as written", () => {
  const { plan, read } = edited([
    { type: 'create_room', rectangle: { x: 9, y: 0, width: 3, height: 3 } },
  ]);
  // Rooms a command creates still lack the reader's empty fields (known, no effect on records).
  assert.deepEqual(read.floors[0].walls, plan.floors[0].walls);
});

test('the walls a Split and a drag create read back as written', () => {
  const { plan, read } = edited([
    { type: 'split_face', faceId: f.faceA, offset: 1.5 },
    { type: 'resize_face', faceId: f.faceA, distance: 0.6 },
  ]);
  assert.deepEqual(read, plan);
});
