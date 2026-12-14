import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDatasetDescriptors,
  expandBuildingPlanSchema,
  resolveDatasetRowTitle,
  validateSchema,
} from '../src/index.js';

const choice = (value, label = value) => ({ choice: [{ value, label }], other: [] });

/** The expanded schema and its plan metadata. */
function expanded() {
  const result = expandBuildingPlanSchema({
    form: {
      name: 'Titles',
      measurement_system: 'si',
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
          node_overrides: {},
        },
      ],
    },
  });
  return { schema: result.schema, meta: result.buildingPlanMeta[0] };
}

function findRepeatable(elements, key) {
  for (const element of elements || []) {
    if (element.type === 'RepeatableSection' && element.key === key) return element;
    const found = findRepeatable(element.elements, key);
    if (found) return found;
  }
  return null;
}

test('every plan section titles its rows by its name field, the generic way', () => {
  const { schema, meta } = expanded();
  for (const [nodeKey, name] of [
    ['floors', 'floor_name'],
    ['rooms', 'room_name'],
    ['physical_walls', 'wall_label'],
    ['walls', 'wall_label'],
    ['doors', 'door_label'],
    ['windows', 'window_label'],
    ['columns', 'column_label'],
    ['beams', 'beam_label'],
  ]) {
    const node = meta.repeatablesByNodeKey[nodeKey];
    const section = findRepeatable(schema.form.elements, node.key);
    assert.ok(section, `${nodeKey} is expanded`);
    assert.equal(section.title_field?.type, 'TitleField', `${nodeKey} has a title field`);
    assert.deepEqual(section.title_field.elements, [node.fieldsByOriginalDataName[name].key]);
  }
  // The expanded schema validates: each title field is in scope and title-eligible.
  assert.doesNotThrow(() => validateSchema(schema.form));
});

test('a floor and a room are titled by their names in dataset titles', () => {
  const { schema, meta } = expanded();
  const descriptors = buildDatasetDescriptors(schema);
  const descriptorOf = (nodeKey) =>
    descriptors.find(
      (descriptor) => descriptor.repeatable_field_id === meta.repeatablesByNodeKey[nodeKey].key
    );
  const field = (nodeKey, name) =>
    meta.repeatablesByNodeKey[nodeKey].fieldsByOriginalDataName[name].dataName;

  assert.equal(
    resolveDatasetRowTitle(descriptorOf('floors'), {
      [field('floors', 'floor_name')]: choice('ground_floor', 'Ground floor'),
    }),
    'Ground floor'
  );
  assert.equal(
    resolveDatasetRowTitle(descriptorOf('rooms'), { [field('rooms', 'room_name')]: 'Kitchen' }),
    'Kitchen'
  );
  // A wall face is titled by its label, projected from its physical wall.
  assert.equal(
    resolveDatasetRowTitle(descriptorOf('walls'), { [field('walls', 'wall_label')]: 'W4' }),
    'W4'
  );
  // A row without a name has no title, so hosts keep their "Floors 1" fallback.
  assert.equal(resolveDatasetRowTitle(descriptorOf('floors'), {}), null);
});

test('plan rows are titled for display only: stored records keep no row titles', async () => {
  const { createBuildingPlanExample } = await import('../examples/building-plan/create-example.js');
  const { normalizeStructuredRecord } = await import('../src/index.js');
  const example = createBuildingPlanExample();
  const titles = [];
  const visit = (value, root = false) => {
    if (Array.isArray(value)) return value.forEach((item) => visit(item));
    if (!value || typeof value !== 'object') return;
    if (!root && '@title' in value && value['@title'] !== null) titles.push(value['@title']);
    Object.entries(value).forEach(([key, item]) => key !== '@title' && visit(item));
  };
  visit(example.stored, true);
  visit(normalizeStructuredRecord(example.schema, example.stored, { mode: 'derived' }), true);
  assert.deepEqual(titles, []);
});

test('a floor named Upper or Basement floor carries its number in the plan titles', async () => {
  const { buildingPlanFloorTitle } = await import('../src/index.js');
  const named =
    (value, label, numbers = {}) =>
    (name) =>
      name === 'floor_name' ? { choice: [{ value, label }] } : numbers[name];
  assert.equal(
    buildingPlanFloorTitle(named('upper_floor', 'Upper floor', { floor_upper_number: 2 })),
    'Upper floor 2'
  );
  assert.equal(
    buildingPlanFloorTitle(named('basement', 'Basement floor', { floor_basement_number: -1 })),
    'Basement floor -1'
  );
  // No number yet, another name, or a number left over from another name: the name alone.
  assert.equal(buildingPlanFloorTitle(named('upper_floor', 'Upper floor')), 'Upper floor');
  assert.equal(
    buildingPlanFloorTitle(named('ground_floor', 'Ground floor', { floor_upper_number: 2 })),
    'Ground floor'
  );
  assert.equal(
    buildingPlanFloorTitle(() => undefined),
    null
  );
});

test("an author's list inside a plan element keeps its title, mapped to the expanded keys", () => {
  // The survey template's room observations (2026-12-13): a RepeatableSection the author adds to
  // rooms names its title fields by the names written in the schema, as anywhere else.
  const text = (name) => ({
    type: 'TextField',
    key: name,
    data_name: name,
    label: name,
    display: 'default',
    description: null,
    description_mode: null,
    required: false,
    required_conditions: null,
    visible: true,
    visible_conditions: null,
    read_only: false,
    read_only_conditions: null,
    default_value: null,
    pattern: null,
    pattern_description: null,
    supporting_image: false,
    supporting_image_path: null,
    supporting_image_display: null,
  });
  const checks = {
    type: 'RepeatableSection',
    key: 'checks',
    data_name: 'checks',
    label: 'Checks',
    display: 'drilldown',
    description: null,
    description_mode: null,
    visible: true,
    visible_conditions: null,
    location_enabled: false,
    location_required: false,
    title_field: {
      type: 'TitleField',
      key: '@title',
      data_name: 'title',
      label: 'Record title',
      display: 'default',
      enabled: true,
      visible: true,
      visible_conditions: null,
      read_only: true,
      read_only_conditions: null,
      elements: ['check_text'],
    },
    elements: [text('check_text')],
  };
  const schema = {
    form: {
      name: 'Titles',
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
          node_overrides: { rooms: { extra_elements: [checks] } },
        },
      ],
    },
  };
  const result = expandBuildingPlanSchema(schema);
  const rooms = result.buildingPlanMeta[0].repeatablesByNodeKey.rooms;
  const list = rooms.fieldsByOriginalDataName.checks;
  const child = list.children.find((entry) => entry.originalDataName === 'check_text');
  assert.deepEqual(list.field.title_field.elements, [child.key]);
  assert.doesNotThrow(() => validateSchema(result.schema.form));
  assert.doesNotThrow(() => validateSchema(schema.form));
});
