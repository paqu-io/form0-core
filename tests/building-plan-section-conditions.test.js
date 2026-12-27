import test from 'node:test';
import assert from 'node:assert/strict';
import { formByCommands, surveyWithPlan, FLOOR } from './helpers/form-by-commands.js';
import { planSchema } from './helpers/plan-commands.js';
import { field, repeatable } from './helpers/session-fields.js';

// A Section an author adds to a plan's element can be shown by an answer in the plan, as a field can.
// Its condition kept the name the author wrote, which no field had any more, and the form didn't open
// (2026-12-27).

const section = (name, on, elements) => ({
  type: 'Section',
  key: name,
  data_name: name,
  label: name,
  display: 'inline',
  description: null,
  description_mode: null,
  visible: false,
  visible_conditions: { field_id: on, operator: 'equal_to', value: 'yes' },
  elements,
});
const text = (name, extra) => field('TextField', name, extra);
const asked = (name) => text(name, { required: true });

async function drawn(node_overrides) {
  const form = await formByCommands(surveyWithPlan({ node_overrides }));
  await form.open();
  await form.run({ command: 'set', values: { reference: '1' } });
  await form.run({ command: 'add_floor', values: FLOOR });
  const rectangle = { x: 0, y: 0, width: 5, height: 4 };
  const { id: room, created } = await form.run({ command: 'add_room', rectangle });
  const applied = async (command) => {
    const answer = await form.run(command);
    assert.equal(answer.status, 'applied', JSON.stringify(answer.issues));
    return answer;
  };
  return {
    room,
    wall: created.find(({ kind }) => kind === 'wall').id,
    applied,
    set: (element, values) => applied({ command: 'set', element, values }),
    toFix: async () =>
      (await form.run({ command: 'inspect', what: 'problems' })).toFix.map((entry) => entry.field),
    close: () => form.session.dispose(),
  };
}

test('a Section in a room shows by an answer of the room, and one inside it by its own', async () => {
  const inner = section('cause_known', 'cause', [asked('since')]);
  const { room, set, toFix, close } = await drawn({
    rooms: {
      extra_elements: [text('damp'), section('damp_details', 'damp', [text('cause'), inner])],
    },
  });
  assert.deepEqual(await toFix(), []);
  await set(room, { damp: 'yes' });
  assert.deepEqual(await toFix(), []);
  await set(room, { cause: 'yes' });
  assert.deepEqual(await toFix(), ['since']);
  await set(room, { damp: 'no' });
  assert.deepEqual(await toFix(), []);
  close();
});

test('a Section in the rows of a list shows by an answer of the row', async () => {
  const { room, applied, set, toFix, close } = await drawn({
    rooms: {
      extra_elements: [
        repeatable('defects', [text('urgent'), section('urgency', 'urgent', [asked('by_when')])]),
      ],
    },
  });
  const { id } = await applied({ command: 'add_row', list: 'defects', element: room });
  assert.deepEqual(await toFix(), []);
  await set(id, { urgent: 'yes' });
  assert.deepEqual(await toFix(), ['by_when']);
  close();
});

test('a Section on a wall shows on each side by that side’s answer', async () => {
  const walls = {
    extra_elements: [text('damp'), section('damp_details', 'damp', [asked('cause')])],
  };
  const { wall, set, toFix, close } = await drawn({ walls });
  await set(wall, { damp: 'yes' });
  assert.deepEqual(await toFix(), ['cause']);
  await set(wall, { damp: 'no', damp_outside: 'yes' });
  assert.deepEqual(await toFix(), ['cause_outside']);
  close();

  const { schema, buildingPlanMeta } = planSchema({ walls });
  const { damp, damp_outside } =
    buildingPlanMeta[0].repeatablesByNodeKey.walls.fieldsByOriginalDataName;
  const sections = (elements) =>
    elements.flatMap((entry) => [
      ...(entry.type === 'Section' && entry.visible_conditions ? [entry] : []),
      ...sections(entry.elements || []),
    ]);
  const reads = sections(schema.form.elements).map((entry) => entry.visible_conditions.field_id);
  for (const { key } of [damp, damp_outside]) assert.ok(reads.includes(key), key);
});
