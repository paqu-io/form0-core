import test from 'node:test';
import assert from 'node:assert/strict';
import { createFormEngine, createFormSession } from '../src/index.js';
import { field, repeatable } from './helpers/session-fields.js';

// A number field whose default is 0 starts with it, as with any other number (2026-12-27). It
// started empty: 0 was taken for no default.

const isNone = { field_id: 'pets', operator: 'equal_to', value: 0 };
const schema = () => ({
  form: {
    name: 'Household',
    elements: [
      field('NumericField', 'pets', { default_value: 0, required: true }),
      field('NumericField', 'rooms', { default_value: null }),
      field('NumericField', 'floors', { default_value: 2 }),
      field('TextField', 'why_none', { visible: false, visible_conditions: isNone }),
      repeatable('people', [field('NumericField', 'jobs', { default_value: 0 })]),
    ],
  },
});
const numbers = ({ pets, rooms, floors }) => ({ pets, rooms, floors });

test('a new form starts with a default of 0: conditions read it, and nothing is missing', async () => {
  const engine = createFormEngine({ schema: schema() });
  engine.eval();
  const { values, visible, errors } = engine.getState();
  assert.deepEqual(numbers(values), { pets: 0, rooms: null, floors: 2 });
  assert.equal(visible.why_none, true);
  assert.ok(!errors.pets, JSON.stringify(errors.pets));

  const session = await createFormSession({ schema: schema() });
  assert.deepEqual(numbers(session.state().values), { pets: 0, rooms: null, floors: 2 });
  session.dispose();
});

test('an answer that was emptied stays empty when the form is opened again', () => {
  const engine = createFormEngine({ schema: schema(), initialValues: { pets: null } });
  engine.eval();
  assert.equal(engine.getState().values.pets, null);
});
