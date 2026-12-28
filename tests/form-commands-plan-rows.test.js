import test from 'node:test';
import assert from 'node:assert/strict';
import { drawnForm, formByCommands, surveyWithDefects } from './helpers/form-by-commands.js';

// Lists that a form's author added to what is in the plan, by the form's commands: the same
// `add_row`, `set` and `remove_row` as for its own lists, with nothing to open or save.

const ok = (answer, status = 'applied') => {
  assert.equal(answer.status, status, JSON.stringify(answer.issues));
  return answer;
};
const codes = ({ issues }) => issues.map(({ code }) => code);

test('a row of a room is added, answered, listed, saved and there again', async () => {
  const { run, room, written, session, hasUnsavedChanges } = await drawnForm(surveyWithDefects());
  ok(await run({ command: 'save' }));
  const add = { command: 'add_row', list: 'defects', element: room };
  const { id, row, created } = ok(await run({ ...add, values: { defect_note: 'Crack' } }));
  assert.deepEqual(created, [{ kind: 'row', id, list: 'defects' }]);
  // Nothing is left open.
  assert.equal(row, null);
  assert.equal(hasUnsavedChanges(), true);

  const { changed } = ok(await run({ command: 'set', element: id, values: { defect_size: 4 } }));
  assert.deepEqual(changed[0].what, [{ field: 'defect_size', from: null, to: 4 }]);
  const inner = ok(
    await run({ command: 'add_row', list: 'shots', element: id, values: { shot_note: 'North' } })
  ).id;
  const answers = { defect_note: 'Crack', defect_size: 4 };
  assert.deepEqual((await run({ command: 'inspect', name: 'defects' })).rows, {
    list: 'defects',
    label: 'Defects',
    rows: [{ id, within: [room], answers }],
  });
  assert.deepEqual((await run({ command: 'inspect', name: 'shots' })).rows.rows, [
    { id: inner, within: [room, id], answers: { shot_note: 'North' } },
  ]);
  assert.equal((await run({ command: 'inspect', name: id })).element.kind, 'row');
  ok(await run({ command: 'save' }));
  session.dispose();

  const record = written.get('record.json');
  const again = await formByCommands(surveyWithDefects(), { record });
  assert.equal((await again.open()).problems, 0);
  assert.deepEqual((await again.run({ command: 'inspect', name: 'defects' })).rows.rows, [
    { id, within: [room], answers },
  ]);
  const { removed } = ok(await again.run({ command: 'remove_row', row: id }));
  assert.deepEqual(
    removed.map((entry) => [entry.id, entry.answers]),
    [
      [id, answers],
      [inner, { shot_note: 'North' }],
    ]
  );
  ok(await again.run({ command: 'undo' }));
  assert.equal((await again.run({ command: 'inspect', name: 'shots' })).rows.rows.length, 1);
  again.session.dispose();
});

test('what a row still needs stops the save, and says which row', async () => {
  const { run, room, session } = await drawnForm(surveyWithDefects());
  const { id, problems } = ok(await run({ command: 'add_row', list: 'defects', element: room }));
  assert.equal(problems, 1);
  const { toFix } = await run({ command: 'inspect', what: 'problems' });
  assert.deepEqual(toFix, [
    {
      code: 'required',
      message: 'defect_note is required.',
      field: 'defect_note',
      label: 'What is wrong',
      elements: [{ kind: 'row', id, list: 'defects' }],
    },
  ]);
  for (const name of [id, room])
    assert.equal((await run({ command: 'inspect', what: 'problems', name })).toFix.length, 1);
  const refused = ok(await run({ command: 'save' }), 'refused');
  assert.deepEqual(codes(refused), ['required']);
  ok(await run({ command: 'set', element: id, values: { defect_note: 'Damp' } }));
  assert.equal(ok(await run({ command: 'save' })).problems, 0);
  ok(await run({ command: 'clear', element: id, field: 'defect_note' }));
  ok(await run({ command: 'remove_row', row: id }));
  assert.equal(ok(await run({ command: 'save' })).problems, 0);
  session.dispose();
});

test('each list has its rows added its own way', async () => {
  const { run, room, walls, session } = await drawnForm(surveyWithDefects());
  const add = { command: 'add_row', list: 'defects' };
  // Which room is asked for; one of the form's own lists is on no element.
  const refused = async (command, code) => {
    const answer = ok(await run(command), 'refused');
    assert.deepEqual(codes(answer), [code], answer.issues[0].message);
  };
  await refused(add, 'missing_argument');
  await refused({ ...add, list: 'rooms', element: room }, 'unknown_argument');
  await refused({ ...add, list: 'nothing', element: room }, 'unknown_list');
  await refused({ ...add, element: walls[0].id }, 'unknown_list');
  const { id } = ok(await run({ ...add, element: room }));
  await refused({ command: 'open_row', row: id }, 'row_of_plan');
  // `remove_row` is for rows only: a room isn't lost by it.
  await refused({ command: 'remove_row', row: room }, 'unknown_row');
  // A row of the form can be open meanwhile.
  const own = ok(await run({ command: 'add_row', list: 'rooms', values: { room: 'Hall' } }));
  assert.equal(own.row.list, 'rooms');
  const drawn = ok(await run({ ...add, element: room, values: { defect_note: 'Rust' } }));
  assert.equal(drawn.row.list, 'rooms');
  session.dispose();
});
