import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyFormMutationBatch,
  createFormSession,
  getFormAuthoringContext,
  getFormSchemaRevision,
} from '../src/index.js';
import { surveyWithPlan } from './helpers/form-by-commands.js';
import { field, repeatable } from './helpers/session-fields.js';

// `planNode` (2026-12-27): the operations on the questions an author added to an element of a building
// plan, one at a time. They work as on the form's own fields: what reads a question follows its new
// name, and stops it from being removed.

const text = (name, more) => field('TextField', name, more);
const number = (name, more) => field('NumericField', name, more);
const calculated = (name, calculate) => field('CalculatedField', name, { calculate });
const shownWith = (key) => ({
  visible: false,
  visible_conditions: { field_id: key, operator: 'is_not_empty' },
});
const at = (node) => ({ planKey: 'drawing', node });

const withQuestions = (elements, events) => {
  const schema = surveyWithPlan({
    node_overrides: Object.fromEntries(
      Object.entries(elements).map(([element, questions]) => [
        element,
        Array.isArray(questions) ? { extra_elements: questions } : questions,
      ])
    ),
  });
  if (events) schema.form.events = { code: events };
  return schema;
};
const apply = (schema, ...operations) =>
  applyFormMutationBatch({ schema, baseRevision: getFormSchemaRevision(schema), operations });
const applied = (schema, ...operations) => {
  const result = apply(schema, ...operations);
  assert.equal(result.valid, true, JSON.stringify(result.diagnostics));
  return result.schema.form;
};
const refused = (schema, ...operations) => {
  const { valid, diagnostics } = apply(schema, ...operations);
  assert.equal(valid, false);
  return diagnostics[0].message;
};
const planOf = (form) => form.elements.find(({ type }) => type === 'BuildingPlanSection');
const questionsIn = (form, node) => planOf(form).node_overrides?.[node]?.extra_elements;
const namesIn = (form, node) => questionsIn(form, node)?.map(({ data_name: name }) => name);

test('a question is added to an element of the plan, moved, changed and removed, and the form opens', async () => {
  const schema = surveyWithPlan();
  const planNode = at('rooms');
  const { key: _key, ...fresh } = text('note');
  const form = applied(
    schema,
    { op: 'addField', field: fresh, planNode },
    { op: 'addField', field: repeatable('defects', [number('size')]), planNode },
    {
      op: 'addField',
      field: text('what'),
      planNode,
      parentKey: 'defects',
      position: { beforeKey: 'size' },
    },
    { op: 'addField', field: calculated('total', '1'), planNode },
    {
      op: 'setCalculation',
      fieldKey: 'total',
      expression: "REPEATABLESUM($defects, 'size')",
      planNode,
    },
    { op: 'moveField', fieldKey: 'total', planNode, position: { beforeKey: 'defects' } },
    { op: 'updateField', fieldKey: 'what', changes: { label: 'What is wrong' }, planNode }
  );
  assert.deepEqual(namesIn(form, 'rooms'), ['note', 'total', 'defects']);
  const [note, total, defects] = questionsIn(form, 'rooms');
  assert.ok(note.key);
  assert.equal(total.calculate, "REPEATABLESUM($defects, 'size')");
  assert.deepEqual(
    defects.elements.map(({ label }) => label),
    ['What is wrong', 'size']
  );
  (await createFormSession({ schema: { form } })).dispose();

  // With the last question goes all that was made for it.
  const emptied = applied(
    { form },
    ...[total.key, 'defects', note.key].map((fieldKey) => ({
      op: 'removeField',
      fieldKey,
      planNode,
    }))
  );
  assert.deepEqual(planOf(emptied), { ...planOf(schema.form), node_overrides: null });
});

test('the same name can be on two elements, and only the one named is changed', () => {
  const schema = withQuestions({ floors: [text('note')], doors: [text('note')] });
  const form = applied(schema, {
    op: 'updateField',
    fieldKey: 'note',
    changes: { label: 'Of the door' },
    planNode: at('doors'),
  });
  assert.equal(questionsIn(form, 'floors')[0].label, 'note');
  assert.equal(questionsIn(form, 'doors')[0].label, 'Of the door');
});

test('what reads a question of the plan follows its new name, and nothing else does', () => {
  const schema = withQuestions(
    {
      floors: [number('load')],
      rooms: [
        number('load_here'),
        text('why', shownWith('load')),
        calculated('double', '$load * 2 + $load_here'),
        repeatable('defects', [number('size'), calculated('share', '$size / $load')]),
      ],
      walls: [number('load'), calculated('own', '$load + 1')],
      doors: [calculated('on_it', '$load')],
    },
    "ON('change', 'checked', function () { SETVALUE('reference', 'load'); });"
  );
  const form = applied(schema, {
    op: 'updateField',
    fieldKey: 'load',
    changes: { data_name: 'weight' },
    planNode: at('floors'),
  });
  const [{ key }] = questionsIn(form, 'floors');
  const [, why, double, defects] = questionsIn(form, 'rooms');
  assert.equal(why.visible_conditions.field_id, key);
  assert.equal(double.calculate, '$weight * 2 + $load_here');
  assert.equal(defects.elements[1].calculate, '$size / $weight');
  assert.equal(questionsIn(form, 'walls')[1].calculate, '$load + 1');
  // A door is on a wall, whose load it reads.
  assert.equal(questionsIn(form, 'doors')[0].calculate, '$load');
  assert.equal(form.events.code, schema.form.events.code);
});

test("a wall's question is renamed for its outside too, and in the form's events", () => {
  const schema = withQuestions(
    {
      walls: [
        number('damp'),
        number('age', { building_plan: { scope: 'physical_wall' } }),
        repeatable('cracks', [number('size')]),
        calculated('both', '$damp + $damp_outside'),
        calculated(
          'all',
          "REPEATABLESUM($cracks, 'size') + REPEATABLESUM($cracks_outside, 'size')"
        ),
      ],
      doors: [text('why', shownWith('age'))],
    },
    "ON('change', 'damp_outside', function () { ALERT('Damp', $damp); });"
  );
  const planNode = at('walls');
  const form = applied(
    schema,
    { op: 'updateField', fieldKey: 'damp', changes: { data_name: 'wet' }, planNode },
    { op: 'updateField', fieldKey: 'age', changes: { data_name: 'years' }, planNode },
    { op: 'updateField', fieldKey: 'cracks', changes: { data_name: 'gaps' }, planNode },
    { op: 'updateField', fieldKey: 'size', changes: { data_name: 'width' }, planNode }
  );
  const [, age, , both, all] = questionsIn(form, 'walls');
  assert.equal(both.calculate, '$wet + $wet_outside');
  assert.equal(
    all.calculate,
    "REPEATABLESUM($gaps, 'width') + REPEATABLESUM($gaps_outside, 'width')"
  );
  assert.equal(questionsIn(form, 'doors')[0].visible_conditions.field_id, age.key);
  assert.notEqual(age.key, 'age');
  assert.equal(
    form.events.code,
    "ON('change', 'wet_outside', function () { ALERT('Damp', $wet); });"
  );
});

test('a question of the plan that something reads is not removed', () => {
  const schema = withQuestions(
    {
      floors: [number('load'), text('told')],
      rooms: [
        calculated('double', '$load * 2'),
        repeatable('defects', [number('size')]),
        calculated('sizes', "REPEATABLESUM($defects, 'size')"),
      ],
    },
    "ON('change', 'told', function () { ALERT('Told', $told); });"
  );
  const remove = (fieldKey, node) =>
    refused(schema, { op: 'removeField', fieldKey, planNode: at(node) });
  assert.equal(
    remove('load', 'floors'),
    "Field 'load' is still referenced by: CalculatedField:drawing.rooms.double"
  );
  assert.equal(
    remove('size', 'rooms'),
    "Field 'size' is still referenced by: CalculatedField:drawing.rooms.sizes"
  );
  assert.match(remove('defects', 'rooms'), /^Field 'defects' is still referenced by/);
  assert.equal(remove('told', 'floors'), "Field 'told' is still referenced by: form.events.code");
  const form = applied(schema, { op: 'removeField', fieldKey: 'double', planNode: at('rooms') });
  assert.deepEqual(namesIn(form, 'rooms'), ['defects', 'sizes']);
});

test('a question that goes down to the elements inside is still known there when it is renamed', () => {
  const schema = withQuestions({
    floors: [text('finish', { building_plan: { inherit_to: 'rooms' } })],
    rooms: {
      extra_elements: [calculated('shown', '$finish'), text('why', shownWith('bp_finish'))],
      property_overrides: { finish: { label: 'Finish here' } },
    },
  });
  const form = applied(schema, {
    op: 'updateField',
    fieldKey: 'finish',
    changes: { data_name: 'usual_finish' },
    planNode: at('floors'),
  });
  assert.deepEqual(questionsIn(form, 'floors')[0].building_plan, {
    inherit_to: 'rooms',
    property: 'finish',
  });
  assert.deepEqual(
    planOf(form).node_overrides.rooms,
    schema.form.elements.find(({ type }) => type === 'BuildingPlanSection').node_overrides.rooms
  );
  // Without it the rooms have nothing to read.
  assert.match(
    refused(schema, { op: 'removeField', fieldKey: 'finish', planNode: at('floors') }),
    /finish/
  );
});

test('a Section that a question from above is placed in is renamed there too, and not removed', () => {
  const survey = surveyWithPlan().form.elements.find(({ type }) => type === 'Section');
  const section = {
    ...survey,
    key: 'state',
    data_name: 'state',
    visible: true,
    visible_conditions: null,
    elements: [text('seen')],
  };
  const schema = withQuestions({
    floors: [text('finish', { building_plan: { inherit_to: 'rooms' } })],
    rooms: {
      extra_elements: [section],
      property_overrides: { finish: { section_key: 'state' } },
    },
  });
  const planNode = at('rooms');
  const form = applied(schema, {
    op: 'updateField',
    fieldKey: 'state',
    changes: { data_name: 'condition' },
    planNode,
  });
  const { extra_elements: elements, property_overrides: overrides } =
    planOf(form).node_overrides.rooms;
  assert.equal(overrides.finish.section_key, elements[0].key);
  assert.notEqual(elements[0].key, 'state');
  assert.match(
    refused(schema, { op: 'removeField', fieldKey: 'state', planNode }),
    /still referenced by: .*property_overrides\.finish\.section_key/
  );
});

test('a question that is named, or found, elsewhere is refused with what to give', () => {
  const schema = withQuestions({
    rooms: [text('note'), number('size'), calculated('shown', '$note')],
    walls: [number('height_here')],
  });
  const update = (fieldKey, changes, planNode = null) => ({
    op: 'updateField',
    fieldKey,
    changes,
    planNode,
  });
  assert.equal(
    refused(schema, update('note', { label: 'x' })),
    'Field \'note\' was not found. It is a question inside a building plan: give planNode {"planKey":"drawing","node":"rooms"}'
  );
  assert.equal(
    refused(schema, update('note', { label: 'x' }, at('walls'))),
    "Field 'note' was not found among those of drawing.walls"
  );
  assert.match(
    refused(schema, update('note', { data_name: 'size' }, at('rooms'))),
    /'size' already exists/
  );
  assert.match(
    refused(schema, {
      op: 'addField',
      field: text('size', { key: 'other' }),
      planNode: at('rooms'),
    }),
    /'size' already exists/
  );
  assert.match(
    refused(schema, update('note', { label: 'x' }, { planKey: 'nowhere', node: 'rooms' })),
    /'nowhere' is not the key of a building plan/
  );
  for (const planNode of [at('kitchens'), { planKey: 'drawing' }, 'rooms'])
    assert.match(refused(schema, update('note', { label: 'x' }, planNode)), /planNode/);
  // A move stays on its element.
  assert.match(
    refused(schema, {
      op: 'moveField',
      fieldKey: 'note',
      planNode: at('rooms'),
      parentKey: 'height_here',
    }),
    /'height_here' is not a container/
  );
});

test('the settings of an element are changed one entry at a time', async () => {
  const schema = withQuestions({
    floors: {
      extra_elements: [text('finish', { building_plan: { inherit_to: 'rooms' } })],
      system_bindings: { floor_elevation: { inherit_to: 'rooms' } },
    },
  });
  const update = (node, changes) => ({
    op: 'updatePlanNode',
    planKey: 'drawing',
    node,
    changes,
  });
  const form = applied(
    schema,
    update('rooms', {
      canvas: { allow_drawing: false },
      property_overrides: { finish: { label: 'Finish here' } },
    }),
    update('rooms', { canvas: { allow_selection: true } })
  );
  const { rooms, floors } = planOf(form).node_overrides;
  assert.deepEqual(rooms, {
    canvas: { allow_drawing: false, allow_selection: true },
    property_overrides: { finish: { label: 'Finish here' } },
  });
  assert.deepEqual(floors, planOf(schema.form).node_overrides.floors);
  (await createFormSession({ schema: { form } })).dispose();

  // Without its entries, nothing is left of the element.
  const back = applied(
    { form },
    update('rooms', {
      canvas: { allow_drawing: null, allow_selection: null },
      property_overrides: { finish: null },
    })
  );
  assert.deepEqual(Object.keys(planOf(back).node_overrides), ['floors']);

  for (const [node, changes, said] of [
    [
      'rooms',
      { extra_elements: [] },
      /addField, updateField, moveField and removeField with planNode/,
    ],
    ['rooms', { mandatory_elements: {} }, /'mandatory_elements' is not one of/],
    ['rooms', { canvas: null }, /'canvas' must be an object/],
    ['rooms', { property_overrides: { finish: null } }, /drawing\.rooms has no 'finish'/],
    ['kitchens', { canvas: { mode: 'polygon' } }, /updatePlanNode\.node must be one of/],
    ['rooms', { system_bindings: { nothing: { inherit_to: 'walls' } } }, /existing system field/],
  ])
    assert.match(refused(schema, update(node, changes)), said);
});

test('the operations that take a planNode say so, with the elements there are', () => {
  const { mutationOperationCatalog: catalog } = getFormAuthoringContext({
    schema: surveyWithPlan(),
  });
  const taking = catalog.filter(({ parameters }) => parameters.planNode).map(({ op }) => op);
  assert.deepEqual(taking, [
    'addField',
    'updateField',
    'moveField',
    'removeField',
    'setCalculation',
  ]);
  const { node } = catalog.find(({ op }) => op === 'addField').parameters.planNode.properties;
  assert.deepEqual(node.enum.toSorted(), [
    'beams',
    'columns',
    'doors',
    'floors',
    'objects',
    'rooms',
    'wall_beams',
    'walls',
    'windows',
  ]);
});
