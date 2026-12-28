import test from 'node:test';
import assert from 'node:assert/strict';
import { buildRepeatableMetadata } from '../src/index.js';
import { createCanvasFloorStager } from '../src/form-session/index.js';
import { planSchema, twoRooms } from './helpers/plan-commands.js';

// A room's calculated field (the survey's "Finish to order", from the room's area) takes a value
// when the canvas adds a room. The canvas sends it back with the row; it is the engine's, not an
// answer, so staging leaves it out instead of writing it, which core refuses (2026-12-15: adding a
// room on the CLI preview failed with "the target must be an input field").
test('a canvas edit carrying a calculated value stages without writing it', async () => {
  const calculated = {
    type: 'CalculatedField',
    key: 'finish_to_order_m2',
    data_name: 'finish_to_order_m2',
    label: 'Finish to order (m²)',
    display: { style: 'numeric' },
    description: null,
    description_mode: null,
    required: false,
    visible: true,
    read_only: true,
    calculate: '$room_area == null ? null : ROUND($room_area * 1.1, 2)',
  };
  const overrides = { rooms: { extra_elements: [calculated] } };
  const { schema, buildingPlanMeta } = planSchema(overrides);
  const { editor } = await twoRooms({ overrides });
  const nodes = buildingPlanMeta[0].repeatablesByNodeKey;
  const [floors, rooms] = [nodes.floors.preferredKey, nodes.rooms.preferredKey];
  const [floor] = editor.getRecord().repeatable[floors];
  const name = nodes.rooms.fieldsByOriginalDataName.finish_to_order_m2.dataName;
  const edited = structuredClone(floor);
  edited.repeatable[rooms][0].values[name] = 16.5;
  edited.repeatable[rooms][1].values[name] = 16.5;

  const stage = createCanvasFloorStager(schema, buildRepeatableMetadata(schema.form.elements));
  const path = [{ repeatableKey: floors, instanceId: floor.id, index: 0, identity: 'id' }];
  const staged = stage(path, floor, edited);
  assert.deepEqual(staged.nodes, []);
  const room = staged.editors[0].row.repeatable[rooms][0];
  assert.equal(room.values[name] ?? null, floor.repeatable[rooms][0].values[name] ?? null);
});
