import assert from 'node:assert/strict';
import test from 'node:test';
import { expandBuildingPlanSchema } from '../src/index.js';
import { BUILDING_PLAN_BLUEPRINT } from '../src/schema/building-plan-blueprint.js';
import { validateBuildingPlanBindings } from '../src/schema/building-plan-contract.js';
import { createBuildingPlanExample } from '../examples/building-plan/create-example.js';

// Step 6, 2 (2026-12-11): which of core's plan fields an author may route (`system_bindings`).
// Core's validator decides; each field's binding says the same (`routable: true`), and the CLI's
// authoring tree reads it ("system routing" or "protected").

const meta = expandBuildingPlanSchema(createBuildingPlanExample().schema).buildingPlanMeta[0];
const routable = (nodeKey, dataName) =>
  meta.repeatables
    .find((entry) => entry.nodeKey === nodeKey)
    .fields.find((entry) => entry.originalDataName === dataName).binding.routable === true;

test("a system field's binding says routable exactly when core accepts routing it", () => {
  const disagree = [];
  for (const entry of meta.repeatables.filter(
    (entry) => BUILDING_PLAN_BLUEPRINT.nodes[entry.nodeKey]
  ))
    for (const field of entry.fields.filter((field) => field.binding?.system)) {
      const name = field.originalDataName;
      const accepted = !validateBuildingPlanBindings({
        [entry.nodeKey]: { system_bindings: { [name]: {} } },
      }).length;
      if ((field.binding.routable === true) !== accepted)
        disagree.push(`${entry.nodeKey}.${name}: ${accepted ? 'accepted' : 'refused'}`);
    }
  assert.deepEqual(disagree, []);
});

test("a floor's, room's or wall's own fields are routable; core's receivers and the rest aren't", () => {
  for (const [nodeKey, dataName] of [
    ['floors', 'floor_structural_clear_height'],
    ['floors', 'floor_interior_wall_thickness'],
    ['rooms', 'room_name'],
    ['walls', 'wall_label'],
    ['walls', 'wall_height'],
  ])
    assert.equal(routable(nodeKey, dataName), true, `${nodeKey}.${dataName}`);
  // The fields core makes to receive a floor's or room's value, and every field of an element
  // without children (a door's offset as its width), where a route has nowhere to go.
  for (const [nodeKey, dataName] of [
    ['rooms', 'room_elevation'],
    ['walls', 'wall_plaster'],
    ['walls', 'wall_ring_beam'],
    ['doors', 'door_offset'],
    ['doors', 'door_width'],
    ['windows', 'window_offset'],
    ['wall_beams', 'wall_beam_offset'],
    ['columns', 'column_height'],
    ['objects', 'object_name'],
  ])
    assert.equal(routable(nodeKey, dataName), false, `${nodeKey}.${dataName}`);
});

test('routing a field of an element without children is refused by name', () => {
  assert.deepEqual(
    validateBuildingPlanBindings({ doors: { system_bindings: { door_width: {} } } }),
    ['Only the system fields of floors, rooms and walls can be routed.']
  );
});
