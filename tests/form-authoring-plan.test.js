import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applySchemaCommandBatch,
  createFormSession,
  getFormSchemaRevision,
  validateFormAuthoringSchema,
} from '../src/index.js';
import { surveyWithPlan } from './helpers/form-by-commands.js';
import { field, repeatable } from './helpers/session-fields.js';

// The operations on a form with a building plan (2026-12-27): what they call valid opens, and the
// questions inside the plan are looked at as the form's own are.

const text = (name, more) => field('TextField', name, more);
const number = (name, more) => field('NumericField', name, more);
const calculated = (name, calculate) => field('CalculatedField', name, { calculate });
const readsWhenFilled = (name) => ({
  visible: false,
  visible_conditions: { field_id: name, operator: 'is_not_empty' },
});

const withQuestions = (elements) =>
  surveyWithPlan({
    node_overrides: Object.fromEntries(
      Object.entries(elements).map(([element, questions]) => [
        element,
        { extra_elements: questions },
      ])
    ),
  });
const apply = (schema, ...operations) =>
  applySchemaCommandBatch({ schema, baseRevision: getFormSchemaRevision(schema), operations });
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
const questionsIn = (form, element) =>
  form.elements.find(({ type }) => type === 'BuildingPlanSection').node_overrides[element]
    .extra_elements;

test('a field is not put in the plan itself, which would no longer open', () => {
  const schema = surveyWithPlan();
  for (const operation of [
    { command: 'add_field', field: text('fresh'), parent_key: 'drawing' },
    { command: 'move_field', field_key: 'checked', parent_key: 'drawing' },
  ])
    assert.match(
      refused(schema, operation),
      /'drawing' is a building plan.*give plan_node \{ "plan_key": "drawing", "node": "rooms" \}/
    );
});

test('a form is valid only if its plan opens, and what stops it is said by its own names', async () => {
  const { required, ...incomplete } = text('note');
  const twice = [text('note'), text('note')];
  for (const [questions, said] of [
    [[incomplete], /"note".*required/],
    [twice, /two fields with the key "note"/],
  ]) {
    const schema = withQuestions({ rooms: questions });
    const { valid, diagnostics } = validateFormAuthoringSchema({ schema });
    assert.equal(valid, false);
    assert.match(diagnostics[0].message, said);
    assert.doesNotMatch(diagnostics[0].message, /note_[0-9a-f]{4,}/);
    await assert.rejects(createFormSession({ schema }));
  }
});

test('the calculations of the plan are checked, by the names their author wrote', () => {
  const right = withQuestions({
    floors: [number('load')],
    rooms: [
      repeatable('defects', [number('size'), calculated('double', '$size * 2 + $load')]),
      calculated('all', "REPEATABLESUM($defects, 'size') + $room_area + $checked"),
    ],
    walls: [number('damp'), calculated('wet', '$damp + $wall_thickness + $load')],
    doors: [calculated('gap', '$door_width + $wall_thickness')],
  });
  const { diagnostics } = validateFormAuthoringSchema({ schema: right });
  assert.deepEqual(diagnostics, []);

  const issuesOf = (element, ...questions) =>
    validateFormAuthoringSchema({
      schema: withQuestions({ [element]: questions }),
    }).diagnostics.map(({ code, message, source }) => [code, message, source]);
  assert.deepEqual(issuesOf('walls', calculated('wet', '$nowhere')), [
    [
      'unknown_field_reference',
      "Field 'nowhere' does not exist in the form schema.",
      'calculation:drawing.walls.wet',
    ],
  ]);
  const [[code, , source], ...more] = issuesOf('rooms', text('note'), calculated('bad', '$note +'));
  assert.deepEqual([code, source, more], ['invalid_syntax', 'calculation:drawing.rooms.bad', []]);
  const round = issuesOf('rooms', calculated('one', '$two'), calculated('two', '$one'));
  assert.equal(round.length, 2);
  assert.match(round[0][1], /cycle detected: one -> two\./);
  const inList = issuesOf('rooms', repeatable('defects', [calculated('bad', '$nowhere')]));
  assert.equal(inList[0][2], 'calculation:drawing.rooms.bad');
});

test('a renamed field is renamed where the plan reads it, and not where the plan has its own', () => {
  const schema = withQuestions({
    rooms: [
      text('why', readsWhenFilled('reference')),
      calculated('label', '$reference'),
      repeatable('defects', [
        calculated('coded', "$reference + '!'"),
        repeatable('shots', [text('reference'), calculated('shot', '$reference')]),
      ]),
    ],
    walls: [
      text('reference'),
      calculated('own', '$reference'),
      text('own_why', readsWhenFilled('reference')),
    ],
    doors: [calculated('door', '$reference')],
    floors: [calculated('floor', '$reference')],
  });
  const form = applied(schema, {
    command: 'update_field',
    field_key: 'reference',
    changes: { data_name: 'code' },
  });
  const { key } = form.elements[0];
  assert.equal(key, 'reference');
  const [why, label, defects] = questionsIn(form, 'rooms');
  assert.equal(why.visible_conditions.field_id, key);
  assert.equal(label.calculate, '$code');
  const [coded, shots] = defects.elements;
  assert.equal(coded.calculate, "$code + '!'");
  assert.equal(shots.elements[1].calculate, '$reference');
  const [, own, ownWhy] = questionsIn(form, 'walls');
  assert.equal(own.calculate, '$reference');
  assert.equal(ownWhy.visible_conditions.field_id, 'reference');
  // A door is on a wall, whose question it reads.
  assert.equal(questionsIn(form, 'doors')[0].calculate, '$reference');
  assert.equal(questionsIn(form, 'floors')[0].calculate, '$code');
});

test("a field doesn't take a name that means another one where the plan reads it", () => {
  const rename = {
    command: 'update_field',
    field_key: 'reference',
    changes: { data_name: 'note' },
  };
  const read = withQuestions({ rooms: [text('note'), calculated('label', '$reference')] });
  assert.match(
    refused(read, rename),
    /'reference' can't be named 'note': the calculation of drawing\.rooms\.label reads it/
  );
  // Where nothing reads it, the same name in the plan is no trouble.
  applied(withQuestions({ rooms: [text('note')] }), rename);
});

test('with allowKnownErrors a form with two errors is put right one at a time', () => {
  const incomplete = (name) => {
    const { required: _required, ...rest } = text(name);
    return rest;
  };
  for (const questions of [
    [calculated('one', '$nowhere'), calculated('two', '$gone')],
    [incomplete('one'), incomplete('two')],
  ]) {
    const schema = withQuestions({ rooms: questions });
    const batch = (operation) => ({
      schema,
      baseRevision: getFormSchemaRevision(schema),
      operations: [operation],
    });
    const plan_node = { plan_key: 'drawing', node: 'rooms' };
    const remove = { command: 'remove_field', field_key: 'one', plan_node };
    assert.equal(applySchemaCommandBatch(batch(remove)).valid, false);
    const better = applySchemaCommandBatch({ ...batch(remove), allowKnownErrors: true });
    assert.equal(better.valid, true, JSON.stringify(better.diagnostics));
    assert.equal(questionsIn(better.schema.form, 'rooms').length, 1);
    const errors = better.diagnostics.filter(({ severity }) => severity === 'error');
    assert.deepEqual(
      errors.map(({ known }) => known),
      [true]
    );
    // An error that wasn't there still stops it, and is told apart from the others.
    const worse = applySchemaCommandBatch({
      ...batch({ command: 'add_field', field: calculated('three', '$never'), plan_node }),
      allowKnownErrors: true,
    });
    assert.equal(worse.valid, false);
    const said = worse.diagnostics.filter(({ severity }) => severity === 'error');
    assert.deepEqual(
      said.filter(({ known }) => !known).map(({ source }) => source),
      ['calculation:drawing.rooms.three']
    );
    assert.equal(said.length, 3);
  }
});

test('a plan that no longer opens can be removed', () => {
  const schema = withQuestions({ rooms: [text('note'), text('note')] });
  schema.form.elements = schema.form.elements.filter(({ type }) => type !== 'CalculatedField');
  const form = applied(schema, { command: 'remove_field', field_key: 'drawing' });
  assert.ok(!form.elements.some(({ type }) => type === 'BuildingPlanSection'));
});

test('a field the plan reads is not removed; one that only shares a name there is', () => {
  const remove = { command: 'remove_field', field_key: 'checked' };
  const without = (schema) => {
    // The form's own calculation reads it too.
    schema.form.elements = schema.form.elements.filter(({ data_name: name }) => name !== 'doubled');
    return schema;
  };
  const read = without(
    withQuestions({ rooms: [repeatable('defects', [calculated('more', '$checked + 1')])] })
  );
  assert.equal(
    refused(read, remove),
    "Field 'checked' is still referenced by: CalculatedField:drawing.rooms.defects.more"
  );
  const own = without(
    withQuestions({ rooms: [number('checked'), calculated('m', '$checked + 1')] })
  );
  assert.ok(!applied(own, remove).elements.some(({ data_name: name }) => name === 'checked'));
});

test('the field a list is summed by is renamed there too, and not removed', () => {
  const schema = surveyWithPlan({
    node_overrides: {
      rooms: {
        extra_elements: [
          repeatable('defects', [number('beds')]),
          calculated('own', "REPEATABLESUM($defects, 'beds')"),
          calculated('all', "REPEATABLESUM($rooms, 'beds')"),
        ],
      },
    },
  });
  const form = applied(schema, {
    command: 'update_field',
    field_key: 'beds',
    changes: { data_name: 'places' },
  });
  const allBeds = form.elements.find(({ data_name: name }) => name === 'all_beds');
  assert.equal(allBeds.calculate, "REPEATABLESUM($rooms, 'places')");
  const [, own, all] = questionsIn(form, 'rooms');
  assert.equal(own.calculate, "REPEATABLESUM($defects, 'beds')");
  assert.equal(all.calculate, "REPEATABLESUM($rooms, 'places')");
  assert.match(
    refused(schema, { command: 'remove_field', field_key: 'beds' }),
    /CalculatedField:all_beds/
  );
});

test('a section goes with what is read only inside it, and not with what is read elsewhere', () => {
  const section = (...elements) => field('Section', 'part', { elements, default_value: undefined });
  const remove = { command: 'remove_field', field_key: 'part' };
  const inner = [text('first'), text('second', readsWhenFilled('first'))];
  const schema = surveyWithPlan();
  const { key: _key, ...later } = schema.form.elements.find(({ type }) => type === 'Section');
  const part = { ...later, ...section(...inner), ...{ key: 'part' } };
  for (const name of Object.keys(part)) if (!(name in later) && name !== 'key') delete part[name];
  schema.form.elements.push({ ...part, visible: true, visible_conditions: null });
  assert.ok(!applied(schema, remove).elements.some(({ data_name: name }) => name === 'part'));
  schema.form.elements.push(calculated('out', '$first'));
  assert.equal(
    refused(schema, remove),
    "Field 'part' can't be removed: 'first' in it is still referenced by: CalculatedField:out"
  );
});
