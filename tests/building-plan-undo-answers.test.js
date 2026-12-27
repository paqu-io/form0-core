import test from 'node:test';
import assert from 'node:assert/strict';
import { twoRooms } from './helpers/plan-commands.js';
import { field, repeatable } from './helpers/session-fields.js';

// Undo is for what the canvas shows (the user's rule, 2026-12-27): what is drawn, the plan's own
// fields, and an author's field that moves walls. The answers to an author's other questions, and the
// rows of an author's lists, stay as they are, as everywhere else in a form.

const text = (name, extra) => field('TextField', name, extra);
const number = (name, extra) => field('NumericField', name, { format: 'float', ...extra });
const thickness = (extra) => ({
  building_plan: {
    property: 'wall_thickness',
    scope: 'physical_wall',
    inherit_to: 'walls',
    ...extra,
  },
});
const isWet = { conditions: { field_id: 'wet', operator: 'equal_to', value: 'yes' } };
const overrides = {
  floors: { extra_elements: [text('floor_note'), number('usual_thickness', thickness())] },
  rooms: {
    extra_elements: [
      text('room_note'),
      number('radiators'),
      text('wet'),
      number('wet_thickness', thickness({ applies_to: isWet })),
      repeatable('defects', [text('defect_note')]),
    ],
  },
  walls: { extra_elements: [text('finish')] },
  doors: { extra_elements: [text('door_note')] },
  windows: { extra_elements: [text('window_note')] },
  wall_beams: { extra_elements: [text('wall_beam_note')] },
  columns: { extra_elements: [text('column_note')] },
  beams: { extra_elements: [text('beam_note')] },
};

async function drawn() {
  const plan = await twoRooms({ overrides });
  // A question the plan asks, for each wall it is about, is answered with its last choice: the
  // value given now.
  const applied = async (command) => {
    let answer = await plan.run(command);
    while (answer.status === 'needs_answer') {
      const { id, choices } = answer.question;
      const choice = choices.filter((entry) => entry.id !== 'cancel').at(-1).id;
      answer = await plan.run({ command: 'answer', question: id, choice });
    }
    assert.equal(answer.status, 'applied', `${command.command}: ${JSON.stringify(answer.issues)}`);
    return answer;
  };
  const values = async (element) =>
    Object.fromEntries(
      (await plan.run({ command: 'inspect', what: 'fields', element })).fields.map((entry) => [
        entry.field,
        entry.value,
      ])
    );
  const [outer, other] = (await plan.plan()).walls
    .filter(({ room, sharedWith }) => room === plan.A && !sharedWith.length)
    .map(({ id }) => id);
  return {
    ...plan,
    outer,
    other,
    applied,
    values,
    set: (element, given) => applied({ command: 'set', element, values: given }),
    undo: () => applied({ command: 'undo' }),
    redo: () => applied({ command: 'redo' }),
    windows: async () => (await plan.plan()).windows.length,
    snapshot: () => plan.editor.getSnapshot(),
  };
}

test('undo passes over the answers to an author’s questions, on every element', async () => {
  const { A, floor, outer, other, applied, set, undo, redo, values, windows, editor } =
    await drawn();
  const door = (await applied({ command: 'add_door', wall: outer })).id;
  await applied({ command: 'add_window', wall: other });
  const answers = [
    [floor, { floor_note: 'a' }],
    [A, { room_note: 'b', radiators: 2 }],
    [outer, { finish: 'c', finish_outside: 'd' }],
    [door, { door_note: 'e' }],
  ];
  for (const [element, given] of answers) await set(element, given);
  const row = (await applied({ command: 'add_row', list: 'defects', element: A })).id;
  await set(row, { defect_note: 'f' });
  const areThere = async () => {
    for (const [element, given] of [...answers, [row, { defect_note: 'f' }]]) {
      const now = await values(element);
      for (const [name, value] of Object.entries(given)) assert.equal(now[name], value, name);
    }
  };

  const { removed } = await undo();
  assert.deepEqual(
    removed.map(({ kind }) => kind),
    ['window']
  );
  await areThere();
  await redo();
  assert.equal(await windows(), 1);
  await areThere();
  assert.deepEqual(editor.getState().canRedo, false);
});

test('answers alone leave nothing to undo, and what there is to redo', async () => {
  const { A, outer, applied, set, undo, redo, windows, editor, run } = await drawn();
  while (editor.getState().canUndo) await undo();
  assert.equal((await run({ command: 'undo' })).status, 'unchanged');
  while (editor.getState().canRedo) await redo();
  await applied({ command: 'add_window', wall: outer });
  await undo();
  await set(A, { room_note: 'Dry' });
  assert.equal(editor.getState().canRedo, true);
  await redo();
  assert.equal(await windows(), 1);
  // What is drawn takes its place, as ever.
  await undo();
  await applied({ command: 'add_door', wall: outer });
  assert.equal(editor.getState().canRedo, false);
});

test('undo and redo say which command’s edit they take, also one that asked a question', async () => {
  const { A, floor, outer, applied, set, undo, redo, editor } = await drawn();
  await applied({ command: 'add_window', wall: outer });
  await set(floor, { usual_thickness: 0.4 });
  await set(A, { room_note: 'Dry' });
  assert.equal((await undo()).edit, 'set');
  assert.equal((await undo()).edit, 'add_window');
  assert.equal((await redo()).edit, 'add_window');
  assert.equal((await redo()).edit, 'set');
  assert.equal((await undo()).edit, 'set');
  // One made elsewhere has no command.
  const [{ wallId }] = editor.getSnapshot().floors[0].rooms[0].faces;
  const thicker = { type: 'set_property', wallId, property: 'wall_thickness', value: 0.3 };
  assert.equal(editor.apply({ ...thicker, floorId: floor }).status, 'applied');
  assert.equal('edit' in (await undo()), false);
});

test('an element comes back with its answers and its rows', async () => {
  const { applied, set, undo, redo, values, element, snapshot } = await drawn();
  const rectangle = { x: 0, y: 5, width: 3, height: 3 };
  const room = (await applied({ command: 'add_room', rectangle })).id;
  await set(room, { room_note: 'Damp', radiators: 1 });
  const row = (await applied({ command: 'add_row', list: 'defects', element: room })).id;
  await set(row, { defect_note: 'Crack' });
  const answered = snapshot();
  await undo();
  assert.ok(!snapshot().floors[0].rooms.some(({ id }) => id === room));
  await redo();
  assert.deepEqual(snapshot(), answered);
  assert.equal((await values(room)).room_note, 'Damp');

  await applied({ command: 'remove', element: room });
  await undo();
  assert.deepEqual(snapshot(), answered);
  assert.deepEqual((await element(row)).answers, { defect_note: 'Crack' });
});

test('an author’s field that moves walls is undone, and one that decides whether it does', async () => {
  const { A, floor, outer, plan, set, undo, snapshot } = await drawn();
  const thick = async () => (await plan()).walls.find(({ id }) => id === outer).thickness;
  const before = snapshot();
  await set(floor, { usual_thickness: 0.4 });
  assert.equal(await thick(), 0.4);
  await undo();
  assert.deepEqual(snapshot(), before);

  await set(A, { wet_thickness: 0.2 });
  const dry = snapshot();
  await set(A, { wet: 'yes' });
  await undo();
  assert.deepEqual(snapshot(), dry);
});

test('an edit that does both gives back only what is the plan’s', async () => {
  const { A, set, undo, redo, values } = await drawn();
  const before = (await values(A)).room_name;
  await set(A, { room_name: 'kitchen', room_note: 'Damp', radiators: 3 });
  await undo();
  const now = await values(A);
  assert.deepEqual(now.room_name, before);
  assert.deepEqual([now.room_note, now.radiators], ['Damp', 3]);
  await set(A, { radiators: 4 });
  await redo();
  const again = await values(A);
  assert.deepEqual([again.room_name, again.room_note, again.radiators], ['kitchen', 'Damp', 4]);
});

test('answers that drawing moved go back with it', async () => {
  const { outer, applied, set, undo, redo, values, snapshot } = await drawn();
  await set(outer, { finish: 'Paint' });
  const before = snapshot();
  await applied({ command: 'split_wall', wall: outer, offset: 1 });
  await undo();
  assert.deepEqual(snapshot(), before);
  await redo();
  // An answer to a part goes with it, and is there again when it is.
  await set(outer, { finish: 'Tiles' });
  const answered = snapshot();
  await undo();
  assert.equal((await values(outer)).finish, 'Paint');
  await redo();
  assert.deepEqual(snapshot(), answered);
});

test('a note on what a room or a wall holds is no step, and stays when that changes back', async () => {
  const { A, outer, other, plan, applied, set, undo, values, snapshot } = await drawn();
  const [, , third] = (await plan()).walls.filter(
    ({ room, sharedWith }) => room === A && !sharedWith.length
  );
  const at = (x, y) => ({ x, y });
  for (const [kind, command] of Object.entries({
    door: { command: 'add_door', wall: outer },
    window: { command: 'add_window', wall: other },
    wall_beam: { command: 'add_wall_beam', wall: third.id },
    column: { command: 'add_column', room: A, at: at(1.2, 1.2) },
    beam: { command: 'add_beam', room: A, start: at(0.5, 2), end: at(3, 2) },
  })) {
    const { id } = await applied(command);
    const [width, note] = [`${kind}_width`, `${kind}_note`];
    const element = () =>
      snapshot()
        .floors[0].walls.flatMap(({ doors, windows, beams }) => [doors, windows, beams])
        .concat(snapshot().floors[0].rooms.flatMap(({ columns, beams }) => [columns, beams]))
        .flatMap((list) => list ?? [])
        .find((entry) => entry.id === id);
    const before = element().width;
    await set(id, { [width]: 0.33, [note]: 'Old' });
    assert.equal(element().width, 0.33, kind);
    await set(id, { [note]: 'New' });
    await undo();
    assert.equal(element().width, before, kind);
    const now = await values(id);
    assert.deepEqual([now[width], now[note]], [before, 'New'], kind);
  }
});

/** The same plan with an entry open on room A: its commands are that entry's. */
async function opened() {
  const plan = await drawn();
  const { editor, A } = plan;
  assert.equal(editor.beginScope({ id: 'floor' }).status, 'opened');
  assert.equal(editor.beginScope({ id: 'room', parentScopeId: 'floor' }).status, 'opened');
  const operation = (type, more) => ({ type, floorId: plan.floor, ...more });
  const edit = (scopeId, type, more) => {
    const result = editor.apply(operation(type, more), { scopeId });
    assert.equal(result.status, 'applied', JSON.stringify(result.issues));
  };
  const face = plan
    .snapshot()
    .floors[0].rooms.find(({ id }) => id === A)
    .faces.find(({ id }) => id === plan.outer);
  return {
    ...plan,
    note: (scopeId, room_note) =>
      edit(scopeId, 'set_values', { nodeKey: 'rooms', elementId: A, values: { room_note } }),
    thicken: (scopeId, value) =>
      edit(scopeId, 'set_property', { wallId: face.wallId, property: 'wall_thickness', value }),
  };
}

test('cancel gives back all that was done in the entry, answers and undone edits included', async () => {
  const { editor, note, thicken, snapshot } = await opened();
  const before = snapshot();
  note('room', 'One');
  thicken('room', 0.4);
  note('room', 'Two');
  assert.equal(editor.undo({ scopeId: 'room' }).status, 'undone');
  note('room', 'Three');
  assert.equal(editor.redo({ scopeId: 'room' }).status, 'redone');
  assert.equal(editor.undo({ scopeId: 'room' }).status, 'undone');
  // The answers are the entry's, and the floor's own edits aren't its to undo.
  assert.equal(editor.getState().undoScopeId, null);
  assert.equal(editor.cancelScope('room').status, 'cancelled');
  assert.deepEqual(snapshot(), before);
});

test('an undone edit is not in the way when its entry is cancelled later', async () => {
  const { editor, note, thicken, snapshot } = await opened();
  thicken('room', 0.4);
  note('room', 'Damp');
  assert.equal(editor.undo({ scopeId: 'room' }).status, 'undone');
  thicken('floor', 0.5);
  const { status, issues } = editor.cancelScope('room');
  assert.equal(status, 'cancelled', JSON.stringify(issues));
  const [room] = snapshot().floors[0].rooms;
  assert.equal(room.values.room_note, undefined);
});
