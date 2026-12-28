// A floor and each room of it open a canvas of their own on the same record: what one read, the
// next takes over, and only what changed is read again (2026-12-27: a room was slow to open on a
// phone).
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BuildingPlanCanvasController,
  createBuildingPlanEditor,
  createBuildingPlanSession,
  expandBuildingPlanSchema,
} from '../src/index.js';
import { lastReadPlan } from '../src/building-plan/read-plans.js';
import { createBuildingPlanExample } from '../examples/building-plan/create-example.js';

const SECTION = {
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
};
const meta = () =>
  expandBuildingPlanSchema({ form: { name: 'Building', elements: [SECTION] } }).buildingPlanMeta[0];
const canvasOn = (editor, from, scope = {}) =>
  new BuildingPlanCanvasController({
    meta: from,
    managedTransactions: true,
    scope,
    readRecord: () => editor.getRecord(),
    writeRecord: () => false,
  });
/** An editor on two floors, with a room each. */
function building(from = meta()) {
  const editor = createBuildingPlanEditor({ meta: from, record: { values: {}, repeatable: {} } });
  const floors = [0, 3].map((elevation) => {
    const { id } = editor.apply({
      type: 'create_floor',
      values: { floor_elevation: elevation, floor_structural_clear_height: 3 },
      defaults: { wall_height: 3 },
    }).created;
    editor.apply({
      type: 'create_room',
      floorId: id,
      rectangle: { x: 0, y: 0, width: 4, height: 3 },
    });
    return id;
  });
  return { editor, from, floors };
}
const drawn = (controller) => JSON.parse(JSON.stringify(controller.getSnapshot()));

test('a canvas opened after another shows what it would have read by itself', () => {
  const { editor, from, floors } = building();
  const first = canvasOn(editor, from, { floorId: floors[0] });
  const read = lastReadPlan(from).plan;
  const [room] = first.getSnapshot().rooms;
  const scope = { floorId: floors[0], roomId: room.id };
  const second = canvasOn(editor, from, scope);
  // Nothing changed: the floors are the ones read before.
  assert.deepEqual(
    lastReadPlan(from).plan.floors.map((floor) => read.floors.includes(floor)),
    [true, true]
  );
  assert.deepEqual(drawn(second), drawn(canvasOn(editor, structuredClone(from), scope)));
});

test('a floor changed since the last reading is read again', () => {
  const { editor, from, floors } = building();
  canvasOn(editor, from);
  const read = lastReadPlan(from).plan;
  editor.apply({
    type: 'create_room',
    floorId: floors[1],
    rectangle: { x: 6, y: 0, width: 4, height: 3 },
  });
  const later = canvasOn(editor, from, { floorId: floors[1] });
  assert.equal(later.getSnapshot().rooms.length, 2);
  assert.deepEqual(
    lastReadPlan(from).plan.floors.map((floor) => read.floors.includes(floor)),
    [true, false]
  );
});

test('another record of the same form takes nothing over', () => {
  const from = meta();
  const one = building(from);
  canvasOn(one.editor, from);
  const other = building(from);
  assert.deepEqual(
    canvasOn(other.editor, from).floors.map((floor) => floor.id),
    other.floors
  );
});

test('what a host does to its record after a reading changes nothing kept', () => {
  const { editor, from } = building();
  const record = editor.getRecord();
  const before = structuredClone(record);
  const canvas = new BuildingPlanCanvasController({
    meta: from,
    readRecord: () => record,
    writeRecord: () => false,
  });
  record.repeatable = {};
  assert.deepEqual(lastReadPlan(from).record, before);
  assert.equal(canvas.floors.length, 2);
  assert.equal(canvas.followRecord(), true);
  assert.equal(canvas.floors.length, 0);
});

test('followRecord takes a changed record over, and leaves one that is the same', () => {
  const { editor, from, floors } = building();
  const canvas = canvasOn(editor, from, { floorId: floors[0] });
  const { snapshot } = canvas;
  assert.equal(canvas.followRecord(), false);
  assert.equal(canvas.snapshot, snapshot);
  editor.apply({
    type: 'create_room',
    floorId: floors[0],
    rectangle: { x: 6, y: 0, width: 4, height: 3 },
  });
  assert.equal(canvas.followRecord(), true);
  assert.equal(canvas.getSnapshot().rooms.length, 2);
  assert.equal(canvas.followRecord(), false);
});

test('a canvas in other units shows the same plan', () => {
  const { editor, from } = building();
  const canvas = canvasOn(editor, from);
  canvas.setGridSize(100);
  const { snapshot } = canvas;
  const width = (vertices) => Math.max(...vertices.map(({ x }) => x));
  assert.equal(width(snapshot.rooms[0].vertices), 400);
  canvas.setGridSize(100);
  assert.equal(canvas.snapshot, snapshot);
  assert.deepEqual(
    drawn(new BuildingPlanCanvasController({ ...canvas, gridSize: 100, measurementSystem: 'si' })),
    drawn(canvas)
  );
  canvas.setGridSize(20);
  assert.equal(width(canvas.snapshot.rooms[0].vertices), 80);
});

test('a session started on a plan read just now holds the plan it would have worked out', () => {
  const { schema, record } = createBuildingPlanExample();
  const from = expandBuildingPlanSchema(schema).buildingPlanMeta[0];
  createBuildingPlanEditor({ meta: from, record });
  const { plan } = lastReadPlan(from);
  const [again, taken] = [false, true].map((checked) =>
    createBuildingPlanSession({ snapshot: plan, checked, properties: from.properties })
  );
  assert.ok(plan.floors.length > 0);
  assert.deepEqual(taken.getSnapshot(), again.getSnapshot());
});
