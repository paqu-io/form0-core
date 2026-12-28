import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FLOOR,
  drawnForm,
  formByCommands,
  surveyWithDefects,
  surveyWithPlan,
} from './helpers/form-by-commands.js';
import { field, repeatable } from './helpers/session-fields.js';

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
  assert.deepEqual((await again.run({ command: 'inspect', name: 'shots' })).rows.rows, []);
  again.session.dispose();
});

test('a list for each side of a wall is filled, checked, saved and there again', async () => {
  const stains = repeatable('stains', [field('TextField', 'stain_note', { required: true })]);
  const survey = () => surveyWithPlan({ node_overrides: { walls: { extra_elements: [stains] } } });
  const { run, walls, written, session } = await drawnForm(survey());
  const wall = walls[0].id;
  const add = (list, more = {}) => run({ command: 'add_row', list, element: wall, ...more });
  const inside = ok(await add('stains', { values: { stain_note: 'In' } })).id;
  const { id, problems } = ok(await add('stains_outside'));
  assert.equal(problems, 1);
  const { toFix } = await run({ command: 'inspect', what: 'problems' });
  assert.deepEqual(
    toFix.map(({ code, field: name, elements }) => [code, name, elements]),
    [['required', 'stain_note', [{ kind: 'row', id, list: 'stains_outside' }]]]
  );
  assert.deepEqual(codes(ok(await run({ command: 'save' }), 'refused')), ['required']);
  ok(await run({ command: 'set', element: id, values: { stain_note: 'Out' } }));
  ok(await run({ command: 'save' }));
  session.dispose();

  const again = await formByCommands(survey(), { record: written.get('record.json') });
  assert.equal((await again.open()).problems, 0);
  for (const [name, row, stain_note] of [
    ['stains', inside, 'In'],
    ['stains_outside', id, 'Out'],
  ])
    assert.deepEqual((await again.run({ command: 'inspect', name })).rows.rows, [
      { id: row, within: [wall], answers: { stain_note } },
    ]);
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
  await refused({ ...add, list: 'rooms', element: room }, 'list_of_form');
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

test('an answer is known from where it is stored, apart from what core writes beside it', async () => {
  const note = (label) => field('TextField', 'note', { label });
  const nodes = {
    floors: [note('Of a floor')],
    rooms: [note('Of a room')],
    walls: [note('Of a wall')],
  };
  const overrides = Object.entries(nodes).map(([node, extra]) => [node, { extra_elements: extra }]);
  const plan = { node_overrides: Object.fromEntries(overrides) };
  const form = await formByCommands(surveyWithPlan(plan));
  await form.open();
  const { id: floor } = await form.run({ command: 'add_floor', values: FLOOR });
  const rectangle = { x: 0, y: 0, width: 5, height: 4 };
  const { id: room, created } = await form.run({ command: 'add_room', rectangle });
  const wall = created.find(({ kind }) => kind === 'wall').id;
  for (const element of [floor, room, wall])
    await form.run({ command: 'set', element, values: { note: 'seen' } });
  const stored = [];
  const visit = ({ values, repeatable }) => {
    stored.push(...Object.entries(values).filter(([, value]) => value === 'seen'));
    Object.values(repeatable ?? {}).forEach((rows) => rows.forEach(visit));
  };
  visit(form.now().state);
  // The canvas keeps copies of its own.
  assert.ok(stored.length > 3);
  const answers = stored.map(([name]) => name).filter((name) => form.plan.answerNameOf(name));
  assert.equal(new Set(answers).size, 3);
  assert.deepEqual(answers.map(form.plan.answerNameOf), ['note', 'note', 'note']);
});

test("a list or a field of the form, asked for as if it were the plan's, says what to do", async () => {
  const { run, room } = await drawnForm(surveyWithDefects());
  const added = await run({ command: 'add_row', list: 'rooms', values: { room: 'Hall' } });
  const hall = added.row.id;
  const said = async (command) => {
    const { status, issues } = await run(command);
    return [status, issues[0].code, issues[0].message];
  };
  assert.deepEqual(await said({ command: 'add_row', list: 'cracks', element: hall }), [
    'refused',
    'list_in_row',
    `cracks is a list in a row of rooms: open that row, then add this one without ${hall}.`,
  ]);
  assert.equal(
    (await said({ command: 'add_row', list: 'rooms', element: room }))[1],
    'list_of_form'
  );
  for (const name of ['rooms', 'reference', hall])
    assert.deepEqual(await said({ command: 'inspect', what: 'fields', name }), [
      'refused',
      'fields_of_form',
      `${name} is of the form, not of the building plan: inspect it without fields.`,
    ]);
  assert.equal((await run({ command: 'inspect', what: 'fields', name: room })).status, 'unchanged');
});

test("a calculation of the plan sums a list its author added there, and that list's own", async () => {
  const number = (name) => field('NumericField', name);
  const sum = (name, list, of) =>
    field('CalculatedField', name, { calculate: `REPEATABLESUM($${list}, '${of}')` });
  const shots = repeatable('shots', [number('count')]);
  const defects = repeatable('defects', [
    number('size'),
    shots,
    sum('shots_taken', 'shots', 'count'),
  ]);
  // The same name in the other list is that list's.
  const cracks = repeatable('cracks_seen', [number('size')]);
  const { run, room, now } = await drawnForm(
    surveyWithPlan({
      node_overrides: {
        rooms: { extra_elements: [defects, sum('all_sizes', 'defects', 'size')] },
        walls: { extra_elements: [cracks, sum('all_cracks', 'cracks_seen', 'size')] },
      },
    })
  );
  const add = async (list, element, values) =>
    ok(await run({ command: 'add_row', list, element, values })).id;
  const [{ id: wall }] = (await run({ command: 'inspect', name: room })).element.walls;
  const first = await add('defects', room, { size: 2 });
  await add('defects', room, { size: 3 });
  await add('shots', first, { count: 4 });
  await add('cracks_seen', wall, { size: 6 });
  const plan = Object.values(now().state.repeatable).flat();
  const worked = (name, records = plan) =>
    records.flatMap(({ values, repeatable: lists }) => [
      ...Object.keys(values)
        .filter((stored) => stored.startsWith(`${name}_`) && values[stored] !== null)
        .map((stored) => values[stored]),
      ...worked(name, Object.values(lists ?? {}).flat()),
    ]);
  assert.deepEqual(new Set(worked('all_sizes')), new Set([5]));
  assert.deepEqual(new Set(worked('shots_taken')), new Set([4, 0]));
  assert.ok(worked('all_cracks').includes(6), JSON.stringify(worked('all_cracks')));
});
