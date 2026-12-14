import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FIELD_SPECS,
  createBuildingPlanEditor,
  createBuildingPlanSession,
  expandBuildingPlanSchema,
  writeBuildingPlanRecord,
} from '../src/index.js';

// A floor field an author hands down to walls (`inherit_to`) is set on the floor: like core's own
// floor defaults (wall thickness), its state names no source there, so the floor shows no
// inheritance pill and no side tag; the walls that follow it name the floor (2026-12-13, the
// survey's "Typical wall material" showed "Room side" and "Inherited from floors").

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
    name: 'Custom provider',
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
          floors: {
            extra_elements: [
              field('TextField', 'material_default', {
                building_plan: {
                  property: 'material',
                  scope: 'physical_wall',
                  inherit_to: 'walls',
                },
              }),
            ],
          },
          walls: {
            extra_elements: [
              field('TextField', 'material', {
                building_plan: { property: 'material', scope: 'physical_wall' },
              }),
            ],
          },
        },
      },
    ],
  },
};

test("a floor's custom default names no source on the floor; its walls name the floor", () => {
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
      material_default: 'Brick',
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
  const wallPath = [
    ...floorPath,
    { key: nodes.rooms.preferredKey, id: room.id },
    { key: nodes.walls.preferredKey, id: room.repeatable[nodes.walls.preferredKey][0].id },
  ];
  const name = (node, original) => nodes[node].fieldsByOriginalDataName[original].dataName;
  const onFloor = editor.fieldState(floorPath, name('floors', 'material_default'));
  const builtIn = editor.fieldState(floorPath, name('floors', 'floor_exterior_wall_thickness'));
  assert.equal(onFloor.value, 'Brick');
  assert.equal(onFloor.source, builtIn.source);
  assert.equal(onFloor.source, null);
  assert.equal(onFloor.inheritable, false);
  const onWall = editor.fieldState(wallPath, name('walls', 'material'));
  assert.equal(onWall.value, 'Brick');
  assert.equal(onWall.scope, 'physical_wall');
  assert.equal(onWall.source.scope, 'floor');
  assert.equal(onWall.source.mode, 'inherit');
});
