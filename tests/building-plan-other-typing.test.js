// Typing in a choice's Other box waits like typing in a text field (found with the 3b hand test,
// 2026-12-12): every key saved the whole plan, and the entry, taking the plan's values back,
// lost the letters typed meanwhile. A picked option still saves at once; leaving the box
// (`fieldName`) or Save (`finishAll`) saves the typed text.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createBuildingPlanSession,
  createBuildingPlanEditor,
  expandBuildingPlanSchema,
  writeBuildingPlanRecord,
} from '../src/index.js';

function roomEntry() {
  const schema = {
    form: {
      name: 'Other typing',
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
        },
      ],
    },
  };
  const meta = expandBuildingPlanSchema(schema).buildingPlanMeta[0];
  let serial = 0;
  const session = createBuildingPlanSession({
    properties: meta.properties,
    createId: () => `other-${++serial}`,
  });
  const floorId = session.apply({ type: 'create_floor' }).created.id;
  session.apply({ type: 'create_room', floorId, rectangle: { x: 0, y: 0, width: 4, height: 3 } });
  const record = writeBuildingPlanRecord({ meta, plan: session.getSnapshot() });
  const editor = createBuildingPlanEditor({ meta, record });
  const path = [];
  let row = record;
  for (const name of ['floors', 'rooms']) {
    const key = meta.repeatablesByNodeKey[name].preferredKey;
    row = row.repeatable[key][0];
    path.push({ key, id: row.id });
  }
  const open = editor.openRow({ path });
  const name = meta.repeatablesByNodeKey.rooms.fieldsByOriginalDataName.room_name.dataName;
  const answer = (value) => {
    const edited = structuredClone(open.row);
    edited.values[name] = value;
    return edited;
  };
  const roomName = () => {
    const rooms = editor.getRecord().repeatable[path[0].key][0].repeatable[path[1].key];
    return rooms[0].values[name];
  };
  return { editor, open, name, answer, roomName };
}

const other = (label) => ({ choice: [], other: [{ label }] });

test("typing in the room's Other box waits until the box is left", () => {
  const { editor, open, name, answer, roomName } = roomEntry();
  // A new room's automatic name is an Other answer.
  assert.deepEqual(roomName().other, [{ label: 'Room 1' }]);
  const before = editor.getRevision();
  for (const typed of ['', 'L', 'Li', 'Living'])
    assert.equal(editor.completeRow(open.scopeId, answer(other(typed))).status, 'draft');
  assert.equal(editor.getRevision(), before, 'nothing saved while typing');
  const left = editor.completeRow(open.scopeId, answer(other('Living')), { fieldName: name });
  assert.equal(left.status, 'applied');
  assert.deepEqual(roomName().other, [{ label: 'Living' }]);
  // More typing waits again; Save takes it.
  assert.equal(editor.completeRow(open.scopeId, answer(other('Living room'))).status, 'draft');
  const saved = editor.completeRow(open.scopeId, answer(other('Living room')), {
    finishAll: true,
  });
  assert.equal(saved.status, 'applied');
  assert.deepEqual(roomName().other, [{ label: 'Living room' }]);
});

test('a picked option saves at once, also from a typed Other answer', () => {
  const { editor, open, answer, roomName } = roomEntry();
  const kitchen = { choice: [{ value: 'kitchen' }], other: [] };
  assert.equal(editor.completeRow(open.scopeId, answer(kitchen)).status, 'applied');
  assert.deepEqual(
    roomName().choice.map((entry) => entry.value),
    ['kitchen']
  );
  // Picking Other opens an empty box: the name is required, so nothing is saved yet.
  assert.equal(editor.completeRow(open.scopeId, answer(other(''))).status, 'invalid');
  assert.equal(editor.completeRow(open.scopeId, answer(other('Study'))).status, 'draft');
  const bedroom = { choice: [{ value: 'bedroom' }], other: [] };
  assert.equal(editor.completeRow(open.scopeId, answer(bedroom)).status, 'applied');
  assert.deepEqual(
    roomName().choice.map((entry) => entry.value),
    ['bedroom']
  );
});
