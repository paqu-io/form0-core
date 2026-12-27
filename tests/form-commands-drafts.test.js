import test from 'node:test';
import assert from 'node:assert/strict';
import {
  drawnForm,
  formByCommands,
  surveySchema,
  surveyWithPlan,
  surveyWithRooms,
} from './helpers/form-by-commands.js';

// Unfinished work: saved as a draft, gone on with, and known to be unsaved.

const codes = ({ issues }) => issues.map(({ code }) => code);
const copy = (record) => JSON.parse(JSON.stringify(record));

test('a draft is saved with what is left to fix, and finished later as the same record', async () => {
  const first = await formByCommands();
  await first.run({ command: 'set', values: { checked: 99, areas: ['hall'] } });
  assert.equal((await first.run({ command: 'save' })).status, 'refused');
  const kept = await first.run({ command: 'save', draft: true });
  assert.deepEqual([kept.status, kept.draft, kept.problems], ['applied', true, 2]);
  const draft = copy(first.written.get('record.json'));
  assert.deepEqual([draft.draft, draft.form_id], [true, 'survey-1']);
  assert.equal(draft.form_values.checked, 99);
  await first.run({ command: 'save', draft: true });
  assert.equal(first.written.get('record.json').id, draft.id);
  first.session.dispose();

  const again = await formByCommands(surveySchema(), { record: draft });
  assert.equal((await again.open()).problems, 2);
  assert.deepEqual((await again.run({ command: 'inspect', name: 'areas' })).field.value, ['hall']);
  await again.run({ command: 'set', values: { checked: 9, reference: 'A' } });
  const saved = await again.run({ command: 'save' });
  assert.deepEqual([saved.status, saved.draft], ['applied', undefined]);
  const record = again.written.get('record.json');
  assert.deepEqual([record.draft, record.id], [false, draft.id]);
  assert.equal(record.created_at_client, draft.created_at_client);
  again.session.dispose();
});

test("the form's own code is told that a draft is being saved", async () => {
  const schema = surveySchema();
  schema.form.events.code = `ON('save-record', function (event) {
    SETVALUE('notes', event.isDraft ? 'draft' : 'finished');
  });`;
  const { run, session, written } = await formByCommands(schema);
  await run({ command: 'save', draft: true });
  assert.equal(written.get('record.json').form_values.notes, 'draft');
  await run({ command: 'set', values: { reference: 'A' } });
  await run({ command: 'save' });
  assert.equal(written.get('record.json').form_values.notes, 'finished');
  session.dispose();
});

test('a draft keeps rows and an unfinished plan; an open row is saved or cancelled first', async () => {
  const { run, floor, walls, session, written } = await drawnForm();
  await run({ command: 'add_door', wall: walls[0].id });
  const band = {
    floor_lintel_band: 'yes',
    floor_lintel_band_underside: 1.5,
    floor_lintel_band_depth: 0.3,
  };
  await run({ command: 'set', element: floor, values: band });
  await run({ command: 'answer', choice: 'keep' });
  await run({ command: 'add_row', list: 'rooms', values: { room: 'Hall' } });
  assert.deepEqual(codes(await run({ command: 'save', draft: true })), ['row_open']);
  await run({ command: 'save_row' });
  assert.equal((await run({ command: 'save' })).status, 'refused');
  assert.equal((await run({ command: 'save', draft: true })).status, 'applied');
  session.dispose();

  const record = copy(written.get('record.json'));
  const again = await formByCommands(surveyWithPlan(), { record });
  const opened = await again.open();
  assert.deepEqual([codes(opened), opened.problems], [[], 1]);
  const { listed } = await again.run({ command: 'inspect', what: 'doors' });
  assert.equal(listed.groups[0].elements.length, 1);
  assert.equal(again.now().rows.filter(({ list }) => list === 'rooms').length, 1);
  await again.run({ command: 'set', element: floor, values: { floor_lintel_band: 'no' } });
  assert.equal((await again.run({ command: 'save' })).status, 'applied');
  again.session.dispose();
});

test('what is unsaved: answers, rows and the plan, until saved, undone or answered back', async () => {
  const { run, hasUnsavedChanges, room, session } = await drawnForm();
  assert.equal(hasUnsavedChanges(), true);
  await run({ command: 'save', draft: true });
  assert.equal(hasUnsavedChanges(), false);
  await run({ command: 'inspect' });
  for (const [change, back] of [
    [
      { command: 'set', values: { checked: 3 } },
      { command: 'clear', field: 'checked' },
    ],
    [{ command: 'add_row', list: 'rooms' }, { command: 'cancel_row' }],
    [{ command: 'move', element: room, by: { x: 1, y: 0 } }, { command: 'undo' }],
    [{ command: 'set', element: room, values: { room_name: 'kitchen' } }, { command: 'undo' }],
  ]) {
    await run(change);
    assert.equal(hasUnsavedChanges(), true, change.command);
    await run(back);
    assert.equal(hasUnsavedChanges(), false, back.command);
  }
  session.dispose();

  const refused = await formByCommands(surveyWithRooms());
  await refused.open();
  assert.equal(refused.hasUnsavedChanges(), false);
  await refused.run({ command: 'set', values: { checked: 1 } });
  await refused.run({ command: 'save' });
  assert.equal(refused.hasUnsavedChanges(), true);
  refused.session.dispose();
});
