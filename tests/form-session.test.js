import test from 'node:test';
import assert from 'node:assert/strict';
import { createRecordEditor, restoreRecord, serializeRecord } from '../src/form-session/index.js';
import { field, repeatable } from './helpers/session-fields.js';

// A record edited, saved and opened again, on core alone: no server, no page.

const schema = {
  form: {
    name: 'Visit',
    elements: [
      field('TextField', 'place', { required: true }),
      repeatable('rows', [
        field('NumericField', 'amount'),
        field('CalculatedField', 'twice', { calculate: '$amount * 2' }),
      ]),
    ],
  },
};
const rowPath = (id) => [{ repeatableKey: 'rows', instanceId: id, index: 0, identity: 'id' }];

async function opened(record = null) {
  const editor = createRecordEditor({
    schema,
    initialState: record ? restoreRecord(schema, record) : {},
    configuration: { lifecycle: true, recordKind: record ? 'existing' : 'new' },
    recordOptions: { mainRecordId: record?.id ?? 'visit-1' },
    serializeRecord: (state, options) => serializeRecord(schema, state, options, true),
  });
  await editor.ready;
  const send = (action, more = {}) => editor.command({ action, instancePath: [], ...more });
  return { editor, send };
}

test('a record is filled with its rows, saved, and opened again as it was', async () => {
  const { editor, send } = await opened();
  const refused = await send('prepare', { intent: 'submit' });
  assert.equal(refused.eligible, false);
  await send('update', { fieldKey: 'place', values: { place: 'Attic' } });
  const instancePath = rowPath('row-1');
  const row = { id: 'row-1', values: { amount: null }, repeatable: {} };
  await send('open-row', { instancePath, recordKind: 'new', row });
  await send('update', { instancePath, fieldKey: 'amount', values: { amount: 4 } });
  // Not in the record before it is accepted.
  const { committedState } = await send('inspect');
  assert.deepEqual(committedState.repeatable.rows ?? [], []);
  const accepted = await send('accept-row', { instancePath, intent: 'submit' });
  assert.equal(accepted.eligible, true, JSON.stringify(accepted.issues));

  const { preparationId } = await send('prepare', { intent: 'submit' });
  let saved;
  await editor.persist(preparationId, async (record) => (saved = record));
  assert.equal(saved.id, 'visit-1');
  assert.equal(saved.form_values.place, 'Attic');
  assert.equal(saved.form_values.rows[0].id, 'row-1');
  editor.dispose();

  const again = await opened(saved);
  const { state } = await again.send('inspect');
  assert.equal(state.values.place, 'Attic');
  assert.deepEqual(
    [state.repeatable.rows[0].id, state.repeatable.rows[0].values.twice],
    ['row-1', 8]
  );
  again.editor.dispose();
});

test('new rows get ids of their own when a record is sent on, and media keep theirs', () => {
  const photo = { ...field('TextField', 'photo'), type: 'PhotoField' };
  const form = { form: { name: 'Photos', elements: [photo, ...schema.form.elements] } };
  const state = {
    values: { photo: [{ media_id: 'm-1', caption: 'North side' }] },
    repeatable: { rows: [{ id: 'row-1', values: { amount: 1 }, repeatable: {} }] },
  };
  const kept = serializeRecord(form, state, {}, true);
  const sent = serializeRecord(form, state);
  assert.equal(kept.form_values.rows[0].id, 'row-1');
  assert.notEqual(sent.form_values.rows[0].id, 'row-1');
  for (const record of [kept, sent]) {
    const [{ media_id, photo_id, caption }] = record.form_values.photo;
    assert.deepEqual([media_id, photo_id, caption], ['m-1', 'm-1', 'North side']);
  }
  // What was given isn't written on.
  assert.deepEqual(Object.keys(state.values.photo[0]), ['media_id', 'caption']);
});
