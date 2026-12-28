import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applySchemaCommandBatch,
  createFormSession,
  createStructuredRecord,
  generateFreeKey,
  generateKey,
  getFormSchemaRevision,
} from '../src/index.js';
import { surveyWithPlan } from './helpers/form-by-commands.js';
import { field, repeatable } from './helpers/session-fields.js';

// A field's key is for life (2026-12-28): records are stored by it. A new data name changes what reads
// the field by name, and the answer to the batch says where.

const text = (name, more) => field('TextField', name, more);
const calculated = (name, calculate) => field('CalculatedField', name, { calculate });
const shownWith = (reference) => ({
  visible: false,
  visible_conditions: { field_id: reference, operator: 'is_not_empty' },
});
const formOf = (elements, code) => ({
  form: { name: 'Rooms', description: null, elements, ...(code ? { events: { code } } : {}) },
});
const apply = (schema, ...operations) =>
  applySchemaCommandBatch({ schema, baseRevision: getFormSchemaRevision(schema), operations });
const rename = (field_key, name, more) => ({
  command: 'update_field',
  field_key,
  changes: { data_name: name },
  ...more,
});
const withoutKey = ({ key: _key, ...rest }) => rest;

test('a renamed field keeps its key, and says what was changed with it', () => {
  const schema = formOf(
    [
      text('rooms'),
      calculated('double', '$rooms + $rooms'),
      text('by_key', shownWith('k_rooms')),
      text('by_name', shownWith('rooms')),
      text('apart'),
    ],
    "ON('change', 'rooms', function () { SETVALUE('apart', $rooms); });"
  );
  schema.form.elements[0].key = 'k_rooms';
  const {
    valid,
    schema: next,
    semanticDiff,
    diagnostics,
  } = apply(schema, rename('k_rooms', 'spaces'));
  assert.equal(valid, true, JSON.stringify(diagnostics));
  const [spaces, double, byKey, byName] = next.form.elements;
  assert.deepEqual([spaces.key, spaces.data_name], ['k_rooms', 'spaces']);
  assert.equal(double.calculate, '$spaces + $spaces');
  assert.equal(byKey.visible_conditions.field_id, 'k_rooms');
  assert.equal(byName.visible_conditions.field_id, 'k_rooms');
  assert.equal(
    next.form.events.code,
    "ON('change', 'spaces', function () { SETVALUE('apart', $spaces); });"
  );
  // What goes by the key has nothing to change.
  assert.deepEqual(semanticDiff, [
    {
      index: 0,
      command: 'update_field',
      summary: "Updated field 'rooms'",
      renamed: { from: 'rooms', to: 'spaces' },
      references: [
        'form.elements[3].visible_conditions.field_id',
        'CalculatedField:double',
        'form.events.code',
      ],
    },
  ]);
  assert.deepEqual(
    diagnostics.filter(({ code }) => code === 'old_name_in_events'),
    []
  );
});

test('a key that is given is not taken for another', () => {
  const schema = formOf([text('rooms')]);
  const { schema: next } = apply(schema, {
    command: 'update_field',
    field_key: 'rooms',
    changes: { key: 'other', data_name: 'spaces' },
  });
  assert.equal(next.form.elements[0].key, 'rooms');
});

test('an answer saved before a field was renamed is still its answer', async () => {
  const schema = formOf([text('rooms')]);
  schema.form.elements[0].key = generateKey('rooms');
  const { key } = schema.form.elements[0];
  const record = createStructuredRecord({ values: { rooms: 'four' } }, schema.form.elements);
  assert.deepEqual(record.form_values, { [key]: 'four' });
  const { schema: next } = apply(schema, rename(key, 'spaces'));
  const session = await createFormSession({ schema: next, record });
  assert.equal(session.state().values.spaces, 'four');
});

test('an old name left as a text in the events is said, since it can be the field', () => {
  const events = (code) => {
    const schema = formOf([text('rooms'), text('apart')], code);
    const { valid, diagnostics } = apply(schema, rename('rooms', 'spaces'));
    assert.equal(valid, true);
    return diagnostics.filter(({ code: about }) => about === 'old_name_in_events');
  };
  const [said, ...others] = events(
    "ON('change', 'apart', function () { const to = 'rooms'; SETVALUE(to, 'x'); });"
  );
  assert.deepEqual(others, []);
  assert.equal(said.severity, 'warning');
  assert.equal(said.source, 'form-events');
  assert.match(said.message, /still have 'rooms' as a text.*'spaces' now/);
  assert.equal(events("ON('change', function () { ALERT('A', 'all rooms seen'); });").length, 0);
  assert.equal(events("ON('change', 'rooms', function () { ALERT('A', 'b'); });").length, 0);
});

test('an old name is not said when the events were changed too, or when it is a field again', () => {
  const schema = formOf(
    [text('rooms'), text('apart')],
    "ON('change', 'apart', function () { const to = 'rooms'; SETVALUE(to, 'x'); });"
  );
  const about = (...operations) =>
    apply(schema, rename('rooms', 'spaces'), ...operations).diagnostics.filter(
      ({ code }) => code === 'old_name_in_events'
    ).length;
  assert.equal(about(), 1);
  assert.equal(about({ command: 'set_form_event_code', code: null }), 0);
  assert.equal(about({ command: 'add_field', field: withoutKey(text('rooms')) }), 0);
});

test('a new field with the first name of a renamed one gets a key of its own', () => {
  const schema = formOf([text('rooms')]);
  schema.form.elements[0].key = generateKey('rooms');
  const { schema: next, valid } = apply(
    schema,
    rename(generateKey('rooms'), 'spaces'),
    { command: 'add_field', field: withoutKey(text('rooms')) },
    { command: 'add_field', field: withoutKey(repeatable('list', [withoutKey(text('rooms_2'))])) }
  );
  assert.equal(valid, true);
  const [spaces, rooms, list] = next.form.elements;
  assert.equal(spaces.key, generateKey('rooms'));
  assert.equal(rooms.key, generateKey('rooms_2'));
  assert.equal(list.elements[0].key, generateKey('rooms_2_2'));
  assert.equal(generateFreeKey('rooms', new Set()), generateKey('rooms'));
});

test('two fields with the same name are refused by the name', () => {
  const schema = formOf([{ ...text('new_text'), key: generateKey('new_text') }]);
  const { valid, diagnostics } = apply(schema, {
    command: 'add_field',
    field: withoutKey(text('new_text')),
  });
  assert.equal(valid, false);
  assert.equal(diagnostics[0].message, "Field data_name 'new_text' already exists");
});

test("a plan's question keeps its key too, and a new one never has another's", () => {
  const schema = surveyWithPlan({
    node_overrides: {
      rooms: { extra_elements: [text('note'), calculated('longer', '$note')] },
    },
  });
  const at = (node) => ({ plan_node: { plan_key: 'drawing', node } });
  const {
    schema: next,
    valid,
    diagnostics,
    semanticDiff,
  } = apply(
    schema,
    rename('note', 'remark', at('rooms')),
    { command: 'add_field', field: withoutKey(text('note')), ...at('walls') },
    { command: 'add_field', field: withoutKey(text('second')), ...at('walls') },
    rename(generateKey('second'), 'other', at('walls')),
    { command: 'add_field', field: withoutKey(text('second')) }
  );
  assert.equal(valid, true, JSON.stringify(diagnostics));
  assert.deepEqual(semanticDiff[0].references, ['CalculatedField:drawing.rooms.longer']);
  const plan = next.form.elements.find(({ type }) => type === 'BuildingPlanSection');
  const [remark, longer] = plan.node_overrides.rooms.extra_elements;
  assert.deepEqual([remark.key, remark.data_name, longer.calculate], ['note', 'remark', '$remark']);
  assert.equal(plan.node_overrides.walls.extra_elements[1].key, generateKey('second'));
  assert.equal(next.form.elements.at(-1).key, generateKey('second_2'));
});
