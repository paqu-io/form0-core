import assert from 'node:assert/strict';
import test from 'node:test';
import { createBuildingPlanPresentation, expandBuildingPlanSchema } from '../src/index.js';
import { createBuildingPlanExample } from '../examples/building-plan/create-example.js';

// Step 6, 2, unit 3 (2026-12-10): the plan's system fields as a person sees them. Labels drop the
// element's name ("Label", not "Door label"); `name` says what an element is (floor, room,
// object), `label` which one it is; a door's or window's place on its wall comes before its size,
// a beam's size before its underside. The catalog: form0-react's
// analyses/building-plan-system-fields.md.

const meta = expandBuildingPlanSchema(createBuildingPlanExample().schema).buildingPlanMeta[0];
const node = (nodeKey) => meta.repeatables.find((entry) => entry.nodeKey === nodeKey);
// System fields, in the form's order: data name and English label without its unit. `shown`:
// those shown from the start (not hidden, nor waiting on an answer such as "plastered").
const labels = (nodeKey, filter = () => true) =>
  node(nodeKey)
    .fields.filter((entry) => entry.binding?.system && filter(entry.field))
    .map((entry) => [
      entry.originalDataName,
      entry.field.label.replace(/\s*[[(](?:m|mm)[\])]$/, ''),
    ]);
const shown = (nodeKey) => labels(nodeKey, (field) => field?.visible !== false);

test('each element shows its system fields in the catalog order, with the catalog labels', () => {
  assert.deepEqual(shown('doors'), [
    ['door_label', 'Label'],
    ['door_offset', 'Distance from wall start'],
    ['door_width', 'Width'],
    ['door_height', 'Height'],
    // Door swing (2026-12-17): seen from the row's room.
    ['door_hinge_side', 'Hinge side'],
    ['door_swing', 'Opens'],
  ]);
  assert.deepEqual(shown('windows'), [
    ['window_label', 'Label'],
    ['window_offset', 'Distance from wall start'],
    ['window_width', 'Width'],
    ['window_height', 'Height'],
    ['window_sill_height', 'Sill height'],
    // Windows (2026-12-17): Hinge side waits on the answer Single casement (it is between these).
    ['window_type', 'Type'],
    ['window_swing', 'Opens'],
  ]);
  const windowFields = labels('windows');
  const sill = windowFields.findIndex(([name]) => name === 'window_sill_height');
  assert.deepEqual(windowFields.slice(sill + 1, sill + 4), [
    ['window_type', 'Type'],
    ['window_hinge_side', 'Hinge side'],
    ['window_swing', 'Opens'],
  ]);
  assert.deepEqual(shown('wall_beams'), [
    ['wall_beam_label', 'Label'],
    ['wall_beam_offset', 'Distance from wall start'],
    ['wall_beam_length', 'Length'],
    ['wall_beam_width', 'Width'],
    ['wall_beam_depth', 'Depth'],
    ['wall_beam_underside', 'Underside from floor'],
  ]);
  assert.deepEqual(shown('beams'), [
    ['beam_label', 'Label'],
    ['beam_length', 'Length'],
    ['beam_width', 'Width'],
    ['beam_depth', 'Depth'],
    ['beam_underside', 'Underside from floor'],
  ]);
  assert.deepEqual(shown('columns'), [
    ['column_label', 'Label'],
    ['column_width', 'Width'],
    ['column_depth', 'Depth'],
    ['column_height', 'Height'],
  ]);
  assert.deepEqual(shown('objects'), [['object_name', 'Name']]);
  assert.deepEqual(
    shown('physical_walls').filter(([name]) => name === 'wall_label'),
    [['wall_label', 'Label']]
  );
});

test('the floor: structural clear height, plaster by surface, band undersides', () => {
  const floor = Object.fromEntries(labels('floors'));
  assert.equal(floor.floor_structural_clear_height, 'Structural clear height');
  assert.equal(floor.floor_interior_plaster, 'Default status of interior plaster');
  assert.equal(floor.floor_interior_plaster_thickness, 'Interior plaster thickness');
  assert.equal(floor.floor_exterior_plaster, 'Default status of exterior plaster');
  assert.equal(floor.floor_exterior_plaster_thickness, 'Exterior plaster thickness');
  assert.equal(floor.floor_lintel_band_underside, 'Lintel band underside');
  assert.equal(floor.floor_sill_band_underside, 'Sill band underside');
});

test("every system field's key is bp_ and its data name", () => {
  const other = [];
  for (const entry of meta.repeatables)
    for (const field of entry.fields)
      if (field.binding?.system && field.originalKey !== `bp_${field.originalDataName}`)
        other.push(`${entry.nodeKey}: ${field.originalKey} (${field.originalDataName})`);
  assert.deepEqual(other, []);
});

test('the new labels in Italian, French and Spanish', () => {
  const words = {
    it: ['Etichetta', 'Altezza davanzale', 'Stato predefinito dell’intonaco interno'],
    fr: ['Repère', 'Hauteur d’allège', 'État par défaut de l’enduit intérieur'],
    es: ['Etiqueta', 'Altura del antepecho', 'Estado predeterminado del enlucido interior'],
  };
  for (const [locale, [label, sill, plaster]] of Object.entries(words)) {
    const { t } = createBuildingPlanPresentation({ metadata: [meta], locale });
    assert.equal(t('Label'), label);
    assert.equal(t('Sill height'), sill);
    assert.equal(t('Default status of interior plaster'), plaster);
  }
});
