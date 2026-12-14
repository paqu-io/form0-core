import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FIELD_SPECS,
  createBuildingPlanEditor,
  createBuildingPlanSession,
  expandBuildingPlanSchema,
  writeBuildingPlanRecord,
} from '../src/index.js';

// An entry saves its row as its engine shows it, a calculated field's value and a list's key
// included. The value is the engine's and the list's rows are the row's own children, so the row
// write skips both, as it already skips labels; it refused them instead (2026-12-13, the survey
// template's rooms: Save failed with "Resolve or cancel the pending BuildingPlan edit").

function field(type, name, extra = {}) {
  const required = {};
  for (const [key, attr] of Object.entries(FIELD_SPECS[type].attributes)) {
    if (!attr.required) continue;
    required[key] =
      attr.value ??
      (attr.nullable
        ? null
        : (attr.allowedValues?.[0] ??
          { string: '', boolean: false, array: [], object: {}, number: 0 }[attr.type]));
  }
  return { ...required, type, key: name, data_name: name, label: name, visible: true, ...extra };
}

const schema = {
  form: {
    name: 'Calculated rows',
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
        node_overrides: {
          rooms: {
            extra_elements: [
              field('TextField', 'finish'),
              field('CalculatedField', 'to_order', {
                display: 'numeric',
                calculate: '$room_area == null ? null : ROUND($room_area * 1.1, 2)',
              }),
              field('RepeatableSection', 'checks', {
                elements: [field('TextField', 'check')],
              }),
            ],
          },
        },
      },
    ],
  },
};

test("a room's Save keeps its typed answers; its calculated value and its list key are not written", () => {
  const meta = expandBuildingPlanSchema(schema).buildingPlanMeta[0];
  const nodes = meta.repeatablesByNodeKey;
  const seed = createBuildingPlanSession({ properties: meta.properties });
  const floorId = seed.apply({
    type: 'create_floor',
    values: {
      floor_elevation: 0,
      floor_structural_clear_height: 2.7,
      floor_interior_wall_thickness: 0.12,
      floor_exterior_wall_thickness: 0.3,
    },
  }).created.id;
  seed.apply({ type: 'create_room', floorId, rectangle: { x: 0, y: 0, width: 4, height: 3 } });
  const editor = createBuildingPlanEditor({
    meta,
    record: writeBuildingPlanRecord({ meta, plan: seed.getSnapshot() }),
  });
  const floor = editor.getRecord().repeatable[nodes.floors.preferredKey][0];
  const room = floor.repeatable[nodes.rooms.preferredKey][0];
  const floorPath = [{ key: nodes.floors.preferredKey, id: floor.id }];
  const roomPath = [...floorPath, { key: nodes.rooms.preferredKey, id: room.id }];
  editor.openRow({ path: floorPath, scopeId: 'floor' });
  const opened = editor.openRow({ path: roomPath, scopeId: 'room', parentScopeId: 'floor' });
  const name = (original) => nodes.rooms.fieldsByOriginalDataName[original].dataName;
  const result = editor.updateRow('room', {
    ...opened.row,
    values: {
      ...opened.row.values,
      [name('finish')]: 'Tiles',
      [name('to_order')]: 13.2,
      [name('checks')]: null,
    },
  });
  assert.equal(result.status, 'applied', JSON.stringify(result.issues));
  assert.equal(editor.acceptRow('room').status, 'accepted');
  const saved =
    editor.getRecord().repeatable[nodes.floors.preferredKey][0].repeatable[
      nodes.rooms.preferredKey
    ][0];
  assert.equal(saved.values[name('finish')], 'Tiles');
});
