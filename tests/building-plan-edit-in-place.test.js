import assert from 'node:assert/strict';
import test from 'node:test';

import {
  BuildingPlanCanvasController,
  createBuildingPlanEditor,
  createRecordEvaluator,
  writeBuildingPlanRecord,
} from '../src/index.js';
import { createBuildingPlanExample } from '../examples/building-plan/create-example.js';

// A value typed in an entry (2026-12-28, a phone with 5 floors of 12 rooms): the floors it isn't on
// are neither copied, read, written nor drawn in 3D again, and what comes out is the same.

const rectangle = { x: 0, y: 0, width: 4, height: 3 };

function building() {
  const { schema, meta, record } = createBuildingPlanExample();
  const editor = createBuildingPlanEditor({ meta, record });
  for (const floor_elevation of [3, 6]) {
    const { created } = editor.apply({ type: 'create_floor', values: { floor_elevation } });
    const room = editor.apply({ type: 'create_room', floorId: created.id, rectangle });
    assert.equal(room.status, 'applied');
  }
  // Another each time: an editor doesn't ask one twice about the same plan.
  const evaluator = () => createRecordEvaluator({ schema, diagnostics: { console: false } });
  const key = meta.repeatablesByNodeKey.floors.preferredKey;
  const rows = () => editor.currentRecord().repeatable[key];
  const height = meta.repeatablesByNodeKey.floors.fields.find(
    ({ originalDataName }) => originalDataName === 'floor_structural_clear_height'
  ).dataName;
  /** Types the second floor's height in its entry. */
  const type = (value) => {
    const path = [{ key, id: rows()[1].id }];
    if (!editor.hasEditor('entry')) editor.openRow({ path, scopeId: 'entry' });
    const row = editor.getRow(path);
    row.values[height] = value;
    row.updated_at = `typed ${value}`;
    return editor.completeRow('entry', row, { fieldName: height });
  };
  return { meta, editor, evaluator, rows, height, type };
}

const deepFreeze = (value) => {
  if (value && typeof value === 'object' && !Object.isFrozen(value))
    Object.values(Object.freeze(value)).forEach(deepFreeze);
  return value;
};

test('a value typed on a floor writes that floor only, as writing them all does', () => {
  const { meta, editor, rows, height, type } = building();
  const before = [...rows()];
  assert.equal(type(2.75).status, 'applied');
  assert.equal(rows()[1].values[height], 2.75);
  assert.equal(rows()[1].updated_at, 'typed 2.75');
  assert.equal(rows()[0], before[0]);
  assert.equal(rows()[2], before[2]);
  const record = editor.getRecord();
  const plan = editor.getSnapshot();
  assert.deepEqual(record, writeBuildingPlanRecord({ meta, record, plan }));
});

test('an evaluation makes other rows only where it works something out', async () => {
  const { editor, evaluator, rows, type } = building();
  let told = 0;
  editor.subscribe(() => (told += 1));
  const before = structuredClone(editor.currentRecord());
  const held = editor.currentRecord();
  const first = await editor.evaluate(evaluator());
  assert.equal(first.status, 'evaluated');
  assert.deepEqual(held, before, 'the record it started from stays as it was');
  assert.deepEqual(first.record, editor.getRecord());
  type(2.75);
  await editor.evaluate(evaluator());
  const [ground, , top] = rows();
  type(2.8);
  const typed = told;
  const { changed } = await editor.evaluate(evaluator());
  assert.equal(rows()[0], ground);
  assert.equal(rows()[2], top);
  assert.equal(told, typed + (changed ? 1 : 0), 'told only when something is new');
  const record = editor.currentRecord();
  const again = await editor.evaluate(evaluator());
  assert.equal(again.changed, false);
  assert.equal(editor.currentRecord(), record);
});

test("a result's record is the one of its moment, and its reader's own", () => {
  const { editor, height, rows, type } = building();
  const first = type(2.75);
  type(2.8);
  const key = Object.keys(first.record.repeatable)[0];
  assert.equal(first.record.repeatable[key][1].values[height], 2.75);
  first.record.repeatable[key][1].values[height] = 9;
  assert.equal(rows()[1].values[height], 2.8);
  assert.notEqual(editor.getRecord(), editor.getRecord());
});

test('what a field shows is read from the plan and changes nothing in it', () => {
  const { meta, editor, rows, height } = building();
  const [key] = Object.keys(editor.currentRecord().repeatable);
  const path = [{ key, id: rows()[1].id }];
  const before = editor.getSnapshot();
  for (const { dataName } of meta.repeatablesByNodeKey.floors.fields.filter((f) => f.dataName)) {
    const state = editor.fieldState(path, dataName);
    if (state?.value && typeof state.value === 'object') state.value.changed = true;
  }
  assert.ok(editor.fieldState(path, height));
  assert.deepEqual(editor.getSnapshot(), before);
});

test("a canvas on its editor's own record shows what one on copies of it shows", async () => {
  const { meta, editor, evaluator, type } = building();
  const canvas = (extra) => {
    const controller = new BuildingPlanCanvasController({
      meta,
      managedTransactions: true,
      readRecord: () => editor.getRecord(),
      writeRecord: (_next, { operation }) => editor.apply(operation),
      ...extra,
    });
    return controller;
  };
  const reads = canvas();
  const held = canvas({
    readRecord: () => assert.fail('no copy is read'),
    currentRecord: () => deepFreeze(editor.currentRecord()),
  });
  const same = (step) => {
    reads.followRecord();
    held.followRecord();
    assert.equal(held.followRecord(), false, `${step}: taken over once`);
    assert.deepEqual(held.semanticSnapshot, reads.semanticSnapshot, step);
    assert.deepEqual(held.getSnapshot(), reads.getSnapshot(), step);
  };
  same('opened');
  type(2.75);
  same('a value typed');
  await editor.evaluate(evaluator());
  same('evaluated');
  const [, floor] = held.semanticSnapshot.floors;
  const [face] = floor.rooms[0].faces;
  const { edgeId } = face.bindings[0];
  const move = { type: 'resize_face', floorId: floor.id, faceId: face.id, edgeId, distance: 0.1 };
  assert.equal((await held.apply(move)).status, 'applied');
  assert.equal(held.followRecord(), false, 'its own edit is taken over with it');
  same('a wall moved on it');
  editor.undo();
  same('undone');
});

test('in 3D, a floor is worked out again only when it changes', () => {
  const { meta, editor, type } = building();
  const controller = new BuildingPlanCanvasController({
    meta,
    managedTransactions: true,
    readRecord: () => editor.getRecord(),
    currentRecord: editor.currentRecord,
    writeRecord: () => false,
  });
  controller.setActiveFloor(2);
  const view = () => controller.view3d({ floorsBelow: true });
  const partsOf = ({ parts }, floor) => parts.filter(({ floorId }) => floorId === floor.id);
  const before = view();
  assert.equal(view(), before);
  type(2.75);
  controller.followRecord();
  const after = view();
  const [ground, second, top] = controller.semanticSnapshot.floors;
  assert.notEqual(after, before);
  for (const floor of [ground, top]) {
    assert.ok(partsOf(after, floor).length);
    partsOf(after, floor).forEach((part, i) => assert.equal(part, partsOf(before, floor)[i]));
  }
  assert.notDeepEqual(partsOf(after, second), partsOf(before, second));
  // On its own, below others, and in one of its rooms: views of their own.
  const alone = controller.view3d({ floorsBelow: false });
  assert.deepEqual(alone.floorsBelow, []);
  controller.setActiveFloor(0);
  const [one, other] = ground.rooms.map(({ id }) => controller.view3d({ roomId: id }));
  assert.notDeepEqual(one, other);
  assert.notDeepEqual(one, controller.view3d());
  assert.equal(controller.view3d({ roomId: ground.rooms[0].id }), one);
});
