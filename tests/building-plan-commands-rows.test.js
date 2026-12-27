import test from 'node:test';
import assert from 'node:assert/strict';
import { twoRooms } from './helpers/plan-commands.js';
import { field, repeatable } from './helpers/session-fields.js';

// The lists a form's author adds to what is in the plan, a row at a time.

const choices = ['low', 'high'].map((value) => ({ value, label: `The ${value}` }));
const isHigh = { field_id: 'severity', operator: 'equal_to', value: 'high' };
const list = (name, more = []) => repeatable(name, [field('TextField', `${name}_note`), ...more]);
const overrides = {
  floors: { extra_elements: [list('permits')] },
  rooms: {
    extra_elements: [
      field('TextField', 'room_notes'),
      list('defects', [
        field('NumericField', 'size', { format: 'decimal' }),
        field('SingleChoiceField', 'severity', { choices, allow_other: true }),
        field('CalculatedField', 'doubled', { calculate: '$size * 2' }),
        list('photos_of'),
      ]),
    ],
  },
  // One list for the whole wall: both rooms see it.
  walls: {
    extra_elements: [{ ...list('cracks'), building_plan: { scope: 'physical_wall' } }],
  },
  doors: { extra_elements: [list('locks')] },
  columns: { extra_elements: [list('samples')] },
  wall_beams: { extra_elements: [list('bearings')] },
};
const drawn = () => twoRooms({ overrides });
const ok = (answer, status = 'applied') => {
  assert.equal(answer.status, status, JSON.stringify(answer.issues));
  return answer;
};

test('a row is added to a room’s list, answered, read and removed; undo takes each back', async () => {
  const { run, A, element } = await drawn();
  const add = { command: 'add_row', list: 'defects', element: A };
  const { id, created, changed } = ok(await run({ ...add, values: { defects_note: 'Crack' } }));
  assert.deepEqual(created, [{ kind: 'row', id, list: 'defects' }]);
  assert.deepEqual(changed, []);

  const set = ok(await run({ command: 'set', element: id, values: { size: 4, severity: 'low' } }));
  assert.deepEqual(set.changed, [
    {
      kind: 'row',
      id,
      list: 'defects',
      what: [
        { field: 'size', from: null, to: 4 },
        { field: 'severity', from: null, to: 'low' },
      ],
    },
  ]);
  const answers = { defects_note: 'Crack', size: 4, severity: 'low' };
  const row = await element(id);
  assert.deepEqual([row.kind, row.list, row.within], ['row', 'defects', [A]]);
  assert.deepEqual(row.answers, answers);
  assert.deepEqual((await element(A)).lists, [
    { list: 'defects', label: 'defects', rows: [{ id, answers }] },
  ]);
  const again = { command: 'set', element: id, values: { size: 4 } };
  ok(await run(again), 'unchanged');

  const gone = ok(await run({ command: 'remove', element: id }));
  assert.deepEqual(gone.removed, [{ kind: 'row', id, list: 'defects', answers }]);
  const back = ok(await run({ command: 'undo' }));
  assert.deepEqual(back.created, [{ kind: 'row', id, list: 'defects' }]);
  ok(await run({ command: 'undo' }));
  assert.deepEqual((await element(id)).answers, { defects_note: 'Crack' });
  ok(await run({ command: 'undo' }));
  assert.deepEqual((await element(A)).lists[0].rows, []);
});

test('a row can have rows of its own', async () => {
  const { run, A, element, plan } = await drawn();
  const outer = ok(await run({ command: 'add_row', list: 'defects', element: A })).id;
  const add = { command: 'add_row', list: 'photos_of', element: outer };
  const inner = ok(await run({ ...add, values: { photos_of_note: 'North' } })).id;
  ok(await run({ command: 'set', element: inner, values: { photos_of_note: 'South' } }));
  assert.deepEqual((await element(inner)).within, [A, outer]);
  assert.deepEqual((await element(outer)).lists[0].rows, [
    { id: inner, answers: { photos_of_note: 'South' } },
  ]);
  assert.deepEqual(
    (await plan()).rows.map(({ id }) => id),
    [outer, inner]
  );
  const { removed } = ok(await run({ command: 'remove', element: outer }));
  assert.deepEqual(
    removed.map(({ id }) => id),
    [outer, inner]
  );
});

test('a floor, a wall, what is on it and a column have lists of their own', async () => {
  const { run, floor, A, wallOfA, wallOfB, element } = await drawn();
  const door = ok(await run({ command: 'add_door', wall: wallOfA })).id;
  const column = ok(await run({ command: 'add_column', room: A, at: { x: 2, y: 1.5 } })).id;
  const beam = ok(await run({ command: 'add_wall_beam', wall: wallOfB })).id;
  const places = {
    permits: floor,
    cracks: wallOfB,
    locks: door,
    samples: column,
    bearings: beam,
  };
  for (const [name, on] of Object.entries(places)) {
    const values = { [`${name}_note`]: `On ${name}` };
    const { id } = ok(await run({ command: 'add_row', list: name, element: on, values }));
    assert.deepEqual((await element(on)).lists[0].rows, [{ id, answers: values }]);
    ok(await run({ command: 'set', element: id, values: { [`${name}_note`]: 'Again' } }));
    assert.deepEqual((await element(id)).answers, { [`${name}_note`]: 'Again' });
  }
  // The wall two rooms share has one list, whichever of them it is seen from.
  const seen = [(await element(wallOfA)).lists[0].rows, (await element(wallOfB)).lists[0].rows];
  assert.equal(seen[0].length, 1);
  assert.deepEqual(seen[0], seen[1]);
});

test('what can’t be done in a list is refused, and nothing is kept', async () => {
  const { run, A, wallOfA, editor } = await drawn();
  const { id } = ok(await run({ command: 'add_row', list: 'defects', element: A }));
  const { revision } = editor.getState();
  const refused = async (command, code) => {
    const { status, issues } = await run(command);
    assert.equal(status, 'refused');
    assert.equal(issues[0].code, code, issues[0].message);
    return issues[0];
  };
  const add = { command: 'add_row', element: A };
  assert.deepEqual((await refused({ ...add, list: 'cracks' }, 'unknown_list')).lists, ['defects']);
  await refused({ ...add, list: 'defects', element: wallOfA }, 'unknown_list');
  await refused({ command: 'add_row', list: 'defects' }, 'missing_argument');
  await refused({ ...add, list: 'defects', values: { size: 'big' } }, 'invalid_answer');
  await refused({ ...add, list: 'defects', values: { room_notes: 'x' } }, 'unknown_field');
  await refused({ command: 'set', element: id, values: { doubled: 3 } }, 'unknown_field');
  await refused({ command: 'reset', element: id, field: 'size' }, 'nothing_to_follow');
  await refused({ command: 'move', element: id, by: { x: 1, y: 0 } }, 'wrong_element');
  assert.equal(editor.getState().revision, revision);
});

test('a list’s field that a condition hides isn’t answered until it shows', async () => {
  const { run, A } = await twoRooms({
    overrides: {
      rooms: {
        extra_elements: [
          repeatable('defects', [
            field('SingleChoiceField', 'severity', { choices }),
            field('TextField', 'reason', { visible: false, visible_conditions: isHigh }),
          ]),
        ],
      },
    },
  });
  const add = { command: 'add_row', list: 'defects', element: A };
  const hidden = await run({ ...add, values: { reason: 'Rain', severity: 'low' } });
  assert.equal(hidden.issues[0]?.code, 'hidden_field', JSON.stringify(hidden));
  assert.deepEqual(hidden.issues[0].dependsOn, ['severity']);
  const { id } = ok(await run({ ...add, values: { reason: 'Rain', severity: 'high' } }));
  const read = { command: 'inspect', what: 'fields', element: id };
  const shown = async () => (await run(read)).fields.map((entry) => entry.field);
  assert.deepEqual(await shown(), ['severity', 'reason']);
  ok(await run({ command: 'set', element: id, values: { severity: 'low' } }));
  assert.deepEqual(await shown(), ['severity']);
});

test('rows go with a room that is removed, and are counted when there are many', async () => {
  const { run, A } = await drawn();
  for (let index = 0; index < 10; index += 1)
    ok(await run({ command: 'add_row', list: 'defects', element: A }));
  const outline = (await run({ command: 'inspect' })).outline;
  assert.equal(outline.counts.rows, 10);
  const { removed } = ok(await run({ command: 'remove', element: A }));
  assert.equal(removed.find(({ kind }) => kind === 'row').count, 10);
});

test('a row starts with its fields’ defaults, and an answer taken back stays so', async () => {
  const parts = list('parts', [
    field('NumericField', 'pieces', { format: 'integer', default_value: 0 }),
    field('SingleChoiceField', 'severity', { choices, default_value: 'low' }),
  ]);
  const { run, A, element } = await twoRooms({ overrides: { rooms: { extra_elements: [parts] } } });
  const add = { command: 'add_row', list: 'parts', element: A };
  const { id } = ok(await run(add));
  assert.deepEqual((await element(id)).answers, { pieces: 0, severity: 'low' });
  const { changed } = ok(await run({ command: 'set', element: id, values: { pieces: 3 } }));
  assert.deepEqual(changed[0].what, [{ field: 'pieces', from: 0, to: 3 }]);
  ok(await run({ command: 'set', element: id, values: { pieces: null } }));
  assert.deepEqual((await element(id)).answers, { severity: 'low' });
  assert.deepEqual((await element(A)).lists[0].rows, [{ id, answers: { severity: 'low' } }]);
  // In the order the form asks for them, whichever came first.
  ok(await run({ command: 'set', element: id, values: { pieces: 5 } }));
  const inOrder = ['pieces', 'severity'];
  assert.deepEqual(Object.keys((await element(id)).answers), inOrder);
  const given = ok(await run({ ...add, values: { severity: 'high' } })).id;
  assert.deepEqual((await element(given)).answers, { pieces: 0, severity: 'high' });
});
