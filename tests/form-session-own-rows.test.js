import test from 'node:test';
import assert from 'node:assert/strict';
import { createRecordEditor, serializeRecord } from '../src/form-session/index.js';
import { expandBuildingPlanSchema } from '../src/index.js';
import { FLOOR, formByCommands, surveyWithPlan } from './helpers/form-by-commands.js';
import { field, repeatable } from './helpers/session-fields.js';

// A list that a form's author added to the plan's rooms, walls and doors, filled on the screen: its rows
// are opened, saved and removed as any row, and are in the plan with what they are of.

const list = (name) => repeatable(name, [field('TextField', `${name}_note`, { required: true })]);
const authored = () =>
  surveyWithPlan({
    node_overrides: {
      rooms: { extra_elements: [list('defects')] },
      walls: { extra_elements: [list('stains')] },
      doors: { extra_elements: [list('locks')] },
    },
  });

async function opened() {
  const form = await formByCommands(authored());
  await form.open();
  await form.run({ command: 'add_floor', values: FLOOR });
  const rectangle = { x: 0, y: 0, width: 5, height: 4 };
  const { created } = await form.run({ command: 'add_room', rectangle });
  await form.run({ command: 'add_door', wall: created.find(({ kind }) => kind === 'wall').id });
  const state = structuredClone(form.session.state());
  form.session.dispose();
  const { schema, buildingPlanMeta } = expandBuildingPlanSchema(authored());
  const { repeatablesByNodeKey: nodes } = buildingPlanMeta[0];
  const editor = createRecordEditor({
    schema,
    initialState: state,
    configuration: { lifecycle: true, recordKind: 'existing' },
    recordOptions: { mainRecordId: 'survey' },
    serializeRecord: (record, options) => serializeRecord(schema, record, options, true),
  });
  await editor.ready;
  const send = async (action, instancePath, more = {}) => {
    const answer = await editor.command({ action, instancePath, ...more });
    assert.deepEqual(answer.issues ?? [], [], `${action}: ${JSON.stringify(answer.issues)}`);
    return answer;
  };
  // The first row of each, that has one of the next.
  function wayTo(...steps) {
    let above = state;
    return steps.map((node, index) => {
      const { preferredKey: repeatableKey } = nodes[node];
      const next = nodes[steps[index + 1]]?.preferredKey;
      const rows = above.repeatable[repeatableKey];
      above = rows.find((row) => !next || row.repeatable[next]?.length);
      return { repeatableKey, instanceId: above.id, index: rows.indexOf(above), identity: 'id' };
    });
  }
  const listOf = (node, isOutside = false) =>
    nodes[node].fields.find(
      ({ type, binding }) =>
        type === 'RepeatableSection' && (binding?.outside === true) === isOutside
    );
  return {
    send,
    onFloor: wayTo('floors'),
    onRoom: wayTo('floors', 'rooms'),
    onWall: wayTo('floors', 'rooms', 'walls'),
    onDoor: wayTo('floors', 'rooms', 'walls', 'face_doors'),
    listOf,
  };
}

const rowOf = ({ children }, id, text) => {
  const { dataName } = children.find(({ type }) => type === 'TextField');
  return { id, values: { [dataName]: text }, repeatable: {} };
};
const inList = (path, { preferredKey }, instanceId) => [
  ...path,
  { repeatableKey: preferredKey, instanceId, index: 0, identity: 'id' },
];
const count = (answer, text) => JSON.stringify(answer.state).split(text).length - 1;

for (const [name, node, isOutside] of [
  ['room', 'rooms'],
  ['wall', 'walls'],
  ['wall’s outside', 'walls', true],
  ['door', 'face_doors'],
])
  test(`a row in a ${name}’s own list is added, changed and removed on the screen`, async () => {
    const { send, onFloor, onRoom, onWall, onDoor, listOf } = await opened();
    const owner = { rooms: onRoom, walls: onWall, face_doors: onDoor }[node];
    for (let depth = 1; depth <= owner.length; depth += 1)
      await send('open-row', owner.slice(0, depth));
    const own = listOf(node, isOutside);
    const path = inList(owner, own, 'defect-1');
    await send('open-row', path, { recordKind: 'new', row: rowOf(own, 'defect-1', 'Crack') });
    await send('accept-row', path, { intent: 'submit' });
    assert.ok(count(await send('inspect', owner), 'Crack') > 0);

    await send('open-row', path);
    const { values } = rowOf(own, 'defect-1', 'Damp');
    await send('update', path, { fieldKey: Object.keys(values)[0], values });
    await send('accept-row', path, { intent: 'submit' });
    for (let depth = owner.length; depth > 1; depth -= 1)
      await send('accept-row', owner.slice(0, depth), { intent: 'submit' });
    // It is one of the plan's edits, which its Undo takes back.
    assert.ok(count(await send('inspect', onFloor), 'Damp') > 0);
    await send('building-plan-history', onFloor, { direction: 'undo' });
    assert.equal(count(await send('inspect', onFloor), 'Damp'), 0);
    await send('building-plan-history', onFloor, { direction: 'redo' });

    for (let depth = 2; depth <= owner.length; depth += 1)
      await send('open-row', owner.slice(0, depth));
    await send('remove-row', owner, { affectedPath: path });
    for (let depth = owner.length; depth > 1; depth -= 1)
      await send('accept-row', owner.slice(0, depth), { intent: 'submit' });
    assert.equal(count(await send('inspect', onFloor), 'Damp'), 0);
    await send('accept-row', onFloor, { intent: 'submit' });
  });
