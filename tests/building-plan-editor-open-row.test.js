// Mobile round 2026-11-13, issue 2: a host listener threw while a room opened; the room's scope
// stayed open, so its floor could neither be saved nor cancelled. 2026-12-27: a row that was there
// opens without telling the listeners, a new one tells them.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createBuildingPlanEditor,
  createBuildingPlanSession,
  createRecordEvaluator,
  expandBuildingPlanSchema,
  writeBuildingPlanRecord,
} from '../src/index.js';

function floorEditor() {
  const schema = {
    form: {
      name: 'Building',
      elements: [
        {
          type: 'BuildingPlanSection',
          key: 'plan',
          data_name: 'plan',
          label: 'Plan',
          description: null,
          description_mode: null,
          visible: true,
          visible_conditions: null,
          read_only: false,
          read_only_conditions: null,
          node_overrides: null,
        },
      ],
    },
  };
  const meta = expandBuildingPlanSchema(schema).buildingPlanMeta[0];
  const plan = createBuildingPlanSession();
  const floorId = plan.apply({
    type: 'create_floor',
    values: { floor_elevation: 0, floor_structural_clear_height: 3 },
    defaults: { wall_height: 3 },
  }).created.id;
  plan.apply({ type: 'create_room', floorId, rectangle: { x: 0, y: 0, width: 4, height: 3 } });
  const record = writeBuildingPlanRecord({ meta, plan: plan.getSnapshot() });
  const floorsKey = meta.repeatablesByNodeKey.floors.preferredKey;
  const editor = createBuildingPlanEditor({ meta, record });
  return {
    editor,
    meta,
    schema,
    floorPath: [{ key: floorsKey, id: record.repeatable[floorsKey][0].id }],
  };
}

const failing = () => {
  throw new TypeError('listener failed');
};
const openScopes = (editor) => editor.getState().scopes.map((scope) => scope.id);

test('a row that was there opens without telling the others: the plan is as it was', () => {
  const { editor, floorPath } = floorEditor();
  const stop = editor.subscribe(failing);
  const revision = editor.getRevision();
  const opened = editor.openRow({ path: floorPath, scopeId: 'floor' });
  assert.equal(opened.status, 'opened');
  assert.deepEqual(opened.row, editor.getRow(floorPath));
  assert.equal(editor.getRevision(), revision);
  assert.deepEqual(openScopes(editor), ['floor']);
  stop();
});

test('getRow gives a copy of one row, null where there is none', () => {
  const { editor, meta, floorPath } = floorEditor();
  const key = meta.repeatablesByNodeKey.floors.preferredKey;
  const row = editor.getRow(floorPath);
  assert.deepEqual(row, editor.getRecord().repeatable[key][0]);
  row.values = {};
  assert.deepEqual(editor.getRow(floorPath), editor.getRecord().repeatable[key][0]);
  assert.equal(editor.getRow([{ key, id: 'none' }]), null);
});

test('a new row whose opening throws is removed, and its floor still saves', () => {
  const { editor, meta, floorPath } = floorEditor();
  assert.equal(editor.openRow({ path: floorPath, scopeId: 'floor' }).status, 'opened');
  const rooms = () => editor.getSnapshot().floors[0].rooms.length;
  const before = rooms();
  const roomPath = [...floorPath, { key: meta.repeatablesByNodeKey.rooms.preferredKey, id: 'new' }];
  const stop = editor.subscribe(failing);
  assert.throws(
    () =>
      editor.openRow({
        path: roomPath,
        scopeId: 'room',
        parentScopeId: 'floor',
        row: { id: 'new', values: {} },
      }),
    /listener failed/
  );
  stop();
  assert.equal(editor.hasEditor('room'), false);
  assert.deepEqual(openScopes(editor), ['floor']);
  assert.equal(rooms(), before);
  assert.equal(editor.acceptRow('floor').status, 'accepted');
});

// Web round 2026-11-21: Undo in a new floor's entry removed the floor, and the open entry's row
// no longer existed (the form broke). Cancel removes the new row; Undo leaves it.
test("a new row's creation is cancelled with its editor, not undone inside it", () => {
  const { editor, meta, floorPath } = floorEditor();
  assert.equal(editor.openRow({ path: floorPath, scopeId: 'floor' }).status, 'opened');
  const rooms = () => editor.getSnapshot().floors[0].rooms.length;
  const before = rooms();
  const roomPath = [...floorPath, { key: meta.repeatablesByNodeKey.rooms.preferredKey, id: 'new' }];
  const open = () =>
    editor.openRow({
      path: roomPath,
      scopeId: 'room',
      parentScopeId: 'floor',
      row: { id: 'new', values: {} },
    });
  assert.equal(open().status, 'opened');
  assert.equal(rooms(), before + 1);
  assert.equal(editor.getState().canUndo, false);
  assert.equal(editor.getState().undoScopeId, null);
  assert.equal(editor.undo({ scopeId: 'room' }).status, 'unchanged');
  assert.equal(rooms(), before + 1);
  assert.equal(editor.cancelRow('room').status, 'cancelled');
  assert.equal(rooms(), before);
  // Saved, the creation is the floor's to undo.
  assert.equal(open().status, 'opened');
  assert.equal(editor.acceptRow('room').status, 'accepted');
  assert.equal(editor.getState().undoScopeId, 'floor');
  assert.equal(editor.undo({ scopeId: 'floor' }).status, 'undone');
  assert.equal(rooms(), before);
});

// 2026-12-27: opening a floor, and each edit on its canvas, wrote the whole plan again from the
// entry's form, for nothing.
async function evaluatedFloor() {
  const { editor, meta, floorPath, schema } = floorEditor();
  editor.openRow({ path: floorPath, scopeId: 'floor' });
  const evaluator = createRecordEvaluator({ schema, diagnostics: { console: false } });
  assert.equal((await editor.evaluate(evaluator)).status, 'evaluated');
  return { editor, meta, floorPath };
}

test('what an evaluation works out is no edit of the rows open', async () => {
  const { editor, floorPath } = await evaluatedFloor();
  const revision = editor.getRevision();
  const result = editor.completeRow('floor', editor.getRow(floorPath));
  assert.equal(result.status, 'unchanged');
  assert.deepEqual(result.record, editor.getRecord());
  assert.equal(editor.getRevision(), revision);
});

test('a row taken from the plan after an edit elsewhere is not written again', async () => {
  const { editor, meta, floorPath } = await evaluatedFloor();
  const [floor] = editor.getSnapshot().floors;
  const [room] = floor.rooms;
  const name = (value) => ({
    type: 'set_values',
    floorId: floor.id,
    nodeKey: 'rooms',
    roomId: room.id,
    elementId: room.id,
    values: { room_name: value },
  });
  editor.apply(name('Kitchen'), { scopeId: 'floor' });
  const revision = editor.getRevision();
  const adopted = editor.getRow(floorPath);
  assert.equal(editor.completeRow('floor', adopted).status, 'unchanged');
  assert.equal(editor.getRevision(), revision);
  // It starts from there: a value typed next is an edit, and the only one.
  const { dataName } = meta.repeatablesByNodeKey.floors.fieldsByOriginalDataName.floor_elevation;
  const typed = { ...adopted, values: { ...adopted.values, [dataName]: 0.5 } };
  assert.equal(editor.completeRow('floor', typed, { finishAll: true }).status, 'applied');
  assert.equal(editor.getRow(floorPath).values[dataName], 0.5);
  assert.equal(editor.getSnapshot().floors[0].rooms[0].values.room_name, 'Kitchen');
});
