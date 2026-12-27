import assert from 'node:assert/strict';
import test from 'node:test';

import {
  BuildingPlanCanvasController,
  createBuildingPlanEditor,
  createBuildingPlanSession,
  readBuildingPlanRecord,
  writeBuildingPlanRecord,
} from '../src/index.js';
import { createBuildingPlanExample } from '../examples/building-plan/create-example.js';

// An edit works on its own floor (2026-12-26): the other floors of a building are neither read,
// checked, copied nor written again, and what comes out is what doing all of it gives.

const rectangle = { x: 0, y: 0, width: 4, height: 3 };

function building() {
  const { meta, record } = createBuildingPlanExample();
  const editor = createBuildingPlanEditor({ meta, record });
  for (const floor_elevation of [3, 6]) {
    const { created } = editor.apply({ type: 'create_floor', values: { floor_elevation } });
    const room = editor.apply({ type: 'create_room', floorId: created.id, rectangle });
    assert.equal(room.status, 'applied');
  }
  return { meta, editor };
}

const floorRows = (meta, record) =>
  record.repeatable[meta.repeatablesByNodeKey.floors.preferredKey];

/** Moves the second floor's first wall out by 10 cm. */
const wallMove = (plan) => {
  const floor = plan.floors[1];
  const [face] = floor.rooms[0].faces;
  const { edgeId } = face.bindings[0];
  return { type: 'resize_face', floorId: floor.id, faceId: face.id, edgeId, distance: 0.1 };
};

const deepFreeze = (value) => {
  if (value && typeof value === 'object' && !Object.isFrozen(value))
    Object.values(Object.freeze(value)).forEach(deepFreeze);
  return value;
};

test('an edit changes its own floor only, and nothing of the plan it starts from', () => {
  const { meta, editor } = building();
  const plan = editor.getSnapshot();
  const session = createBuildingPlanSession({ snapshot: plan, properties: meta.properties });
  const operation = wallMove(plan);
  const proposal = session.preview(operation);
  assert.equal(proposal.status, 'ready', JSON.stringify(proposal.issues));
  assert.deepEqual(session.getSnapshot(), plan, 'a preview changes nothing');
  const previewed = session.previewedPlan(proposal);
  assert.deepEqual(previewed, proposal.snapshot);
  assert.equal(session.commit(proposal).status, 'applied');
  const after = session.getSnapshot();
  assert.notDeepEqual(after.floors[1], plan.floors[1]);
  for (const index of [0, 2]) assert.deepEqual(after.floors[index], plan.floors[index]);
  session.undo();
  assert.deepEqual(session.getSnapshot(), plan);
});

test('a record read again shares the floors whose rows are the same', () => {
  const { meta, editor } = building();
  const record = editor.getRecord();
  const known = deepFreeze({ record, plan: readBuildingPlanRecord({ meta, record }) });
  editor.apply(wallMove(editor.getSnapshot()));
  const next = editor.getRecord();
  const quick = readBuildingPlanRecord({ meta, record: next, known });
  assert.deepEqual(quick, readBuildingPlanRecord({ meta, record: next }));
  assert.equal(quick.floors[0], known.plan.floors[0]);
  assert.notEqual(quick.floors[1], known.plan.floors[1]);
  // A floor taken away, and one twice, are read as they are.
  const rows = floorRows(meta, next);
  const [gone] = rows.splice(0, 1);
  assert.deepEqual(
    readBuildingPlanRecord({ meta, record: next, known }),
    readBuildingPlanRecord({ meta, record: next })
  );
  rows.push(gone, structuredClone(gone));
  assert.throws(() => readBuildingPlanRecord({ meta, record: next, known }), /unique/);
});

test('a record written again keeps the rows of the floors that are the same', () => {
  const { meta, editor } = building();
  const written = editor.getSnapshot();
  const record = editor.getRecord();
  editor.apply(wallMove(written));
  const plan = editor.getSnapshot();
  const quick = writeBuildingPlanRecord({ meta, record, plan, written });
  assert.deepEqual(quick, writeBuildingPlanRecord({ meta, record, plan }));
  assert.deepEqual(quick, editor.getRecord());
  assert.deepEqual(floorRows(meta, quick)[0], floorRows(meta, record)[0]);
  assert.notDeepEqual(floorRows(meta, quick)[1], floorRows(meta, record)[1]);
  // A floor without a row yet gets one.
  const [ground, ...others] = floorRows(meta, record);
  record.repeatable[meta.repeatablesByNodeKey.floors.preferredKey] = others;
  const filled = writeBuildingPlanRecord({ meta, record, plan, written });
  assert.equal(floorRows(meta, filled).length, 3);
  assert.notEqual(floorRows(meta, filled)[0].id, ground.id);
});

test("a canvas takes over its host's record before an edit when something else changed it", async () => {
  const { meta, editor } = building();
  let read = 0;
  const controller = new BuildingPlanCanvasController({
    meta,
    managedTransactions: true,
    readRecord: () => editor.getRecord(),
    writeRecord: (_next, { operation }) => editor.apply(operation),
  });
  const { synchronize } = controller.session;
  controller.session.synchronize = (...args) => ((read += 1), synchronize(...args));
  const edit = () => controller.apply(wallMove(editor.getSnapshot()));
  assert.equal((await edit()).status, 'applied');
  assert.equal(read, 1, "the host's answer, taken over once");
  assert.equal((await edit()).status, 'applied');
  assert.equal(read, 2, 'nothing changed in between');
  editor.undo();
  const undone = editor.getSnapshot();
  assert.equal((await edit()).status, 'applied');
  assert.equal(read, 4, 'the undo first, then the answer');
  assert.deepEqual(
    controller.semanticSnapshot,
    readBuildingPlanRecord({ meta, record: editor.getRecord() })
  );
  editor.undo();
  assert.deepEqual(editor.getSnapshot(), undone, 'the edit was made on the plan as undone');
});
