import test from 'node:test';
import assert from 'node:assert/strict';
import { FLOOR, formByCommands, surveyWithDefects } from './helpers/form-by-commands.js';
import { field } from './helpers/session-fields.js';

// A form being filled in goes on after its schema was changed (2026-12-27): a new session starts with
// the answers of the one before (`state`), and the form's own save doesn't run.

const EVENTS = ['load', 'new', 'edit', 'save'].map(
  (name) => `\nON('${name}-record', function () { ALERT('Event', '${name}-record'); });`
);
const surveyed = () => {
  const schema = surveyWithDefects();
  schema.form.events.code += EVENTS.join('');
  return schema;
};
/** Without `checked` and what is worked out from it, and with a field more. */
const changed = () => {
  const schema = surveyed();
  const { form } = schema;
  form.elements = form.elements.filter(({ data_name: name }) => !/^(checked|doubled)$/.test(name));
  form.elements.push(field('TextField', 'phone', { default_value: 'none given' }));
  return schema;
};
const answerOf = async ({ run }, name) =>
  (await run({ command: 'inspect', name })).field?.value ?? null;

test('answers, rows and the plan go on in the changed form, and nothing is saved', async () => {
  const one = await formByCommands(surveyed());
  await one.open();
  await one.run({ command: 'set', values: { reference: 'A1', checked: 2 } });
  await one.run({ command: 'add_floor', values: FLOOR });
  const rectangle = { x: 0, y: 0, width: 5, height: 4 };
  const { id: element } = await one.run({ command: 'add_room', rectangle });
  await one.run({ command: 'add_row', list: 'defects', element, values: { defect_note: 'damp' } });
  await one.run({ command: 'add_row', list: 'rooms', values: { room: 'Hall' } });
  await one.run({ command: 'save_row' });
  const plan = async ({ run }) => (await run({ command: 'inspect', what: 'plan' })).plan;
  const rows = async ({ run }, name) => (await run({ command: 'inspect', name })).rows.rows;
  const before = one.session.state();
  const asItWas = structuredClone(before);

  const two = await formByCommands(changed(), { state: before });
  const { notices, issues } = await two.open();
  assert.deepEqual(issues, []);
  // Opened as a record that is there.
  assert.deepEqual(
    notices.map(({ message }) => message),
    ['load-record', 'edit-record']
  );
  assert.equal(await answerOf(two, 'reference'), 'A1');
  assert.equal(await answerOf(two, 'phone'), 'none given');
  assert.ok(!('checked' in two.session.state().values));
  assert.deepEqual(await plan(two), await plan(one));
  for (const list of ['rooms', 'defects'])
    assert.deepEqual(await rows(two, list), await rows(one, list));

  await two.run({ command: 'set', values: { reference: 'B2' } });
  assert.deepEqual(before, asItWas, 'the first session is left as it was');
  assert.equal((await two.run({ command: 'save' })).status, 'applied');
  assert.equal(one.written.size, 0);
});

test('what the saved record and its rows say of themselves stays, with the newer answers', async () => {
  const one = await formByCommands(surveyed());
  await one.open();
  await one.run({ command: 'set', values: { reference: 'A1' } });
  await one.run({ command: 'add_row', list: 'rooms', values: { room: 'Hall' } });
  await one.run({ command: 'save_row' });
  await one.run({ command: 'save' });
  const record = one.written.get('record.json');
  const rowOf = ({ form_values: values }) => (values.survey_rooms ?? values.rooms)[0];
  record.created_by = 'Ann';
  rowOf(record).created_by = 'Bob';

  const two = await formByCommands(surveyed(), { record });
  await two.open();
  await two.run({ command: 'set', values: { reference: 'B2' } });
  const three = await formByCommands(changed(), { record, state: two.session.state() });
  await three.open();
  await three.run({ command: 'save' });
  const saved = three.written.get('record.json');
  assert.equal(saved.id, record.id);
  assert.equal(saved.form_values.reference, 'B2');
  assert.deepEqual([saved.created_by, rowOf(saved).created_by], ['Ann', 'Bob']);
});

test('answers that were never saved are still to save, until they are', async () => {
  const one = await formByCommands(surveyed());
  await one.open();
  await one.run({ command: 'set', values: { reference: 'A1' } });
  const state = one.session.state();
  const asSaved = await formByCommands(changed(), { state });
  await asSaved.open();
  assert.equal(asSaved.hasUnsavedChanges(), false);

  const two = await formByCommands(changed(), { state, hasUnsaved: true });
  await two.open();
  assert.equal(two.hasUnsavedChanges(), true);
  await two.run({ command: 'save' });
  assert.equal(two.hasUnsavedChanges(), false);
  await two.run({ command: 'set', values: { reference: 'B2' } });
  assert.equal(two.hasUnsavedChanges(), true);
});
