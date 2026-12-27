import test from 'node:test';
import assert from 'node:assert/strict';
import { BUILDING_PLAN_COMMANDS, buildingPlanCanvasSnapshot } from '../src/index.js';
import { FLOOR_ANSWERS, planByCommands, twoRooms } from './helpers/plan-commands.js';

// The plan's commands (2026-12-26), as a person types them in the CLI or an AI calls them: plain
// data in, one shape of answer out. What each leaves of the plan is compared with the prototype's
// in `building-plan-commands-prototype.test.js`.

const codes = (answer) => answer.issues.map(({ code }) => code);
const kinds = (list) => list.map(({ kind }) => kind).sort();
const names = (what) => what.map(({ field }) => field);
const box = (x, y, width, height) => ({ x, y, width, height });

test('every answer has the same shape, and says what the edit made', async () => {
  const { run } = planByCommands();
  const floor = await run({ command: 'add_floor', values: FLOOR_ANSWERS });
  assert.deepEqual(floor, {
    command: 'add_floor',
    status: 'applied',
    id: floor.id,
    created: [{ kind: 'floor', id: floor.id, name: 'Ground floor' }],
    changed: [],
    removed: [],
    issues: [],
    question: null,
    revision: 1,
  });
  const room = await run({
    command: 'add_room',
    rectangle: box(0, 0, 5, 3),
    values: { room_name: 'bedroom' },
  });
  assert.deepEqual(kinds(room.created), ['room', 'wall', 'wall', 'wall', 'wall']);
  assert.deepEqual(room.created[0], { kind: 'room', id: room.id, name: 'Bedroom' });
  const read = await run({ command: 'inspect' });
  assert.equal(read.status, 'unchanged');
  assert.equal(read.revision, room.revision);
  assert.deepEqual(
    ['created', 'changed', 'removed', 'issues', 'question'].map((key) => read[key]),
    [[], [], [], [], null]
  );
});

test('ids and places are the canvas’s, and a door’s offset is its row’s in each room', async () => {
  const { run, editor, meta, plan, wallOfA, wallOfB } = await twoRooms();
  const door = await run({ command: 'add_door', wall: wallOfA, offset: 0.3, width: 0.8 });
  const window = await run({ command: 'add_window', wall: wallOfB, offset: 0.4, width: 0.7 });
  const shown = await plan();
  const canvas = buildingPlanCanvasSnapshot({
    meta,
    record: editor.getRecord(),
    plan: editor.getSnapshot(),
    gridSize: 1,
  });
  const ids = (list) => list.map(({ id }) => id).sort();
  assert.deepEqual(ids(shown.rooms), ids(canvas.rooms));
  assert.deepEqual(ids(shown.walls), ids(canvas.walls));
  for (const wall of canvas.walls) {
    const { start, end } = shown.walls.find(({ id }) => id === wall.id);
    assert.deepEqual([start, end], wall.points);
  }
  assert.deepEqual(ids(shown.doors[0].sides), ids(canvas.doors));
  assert.deepEqual(ids(shown.windows[0].sides), ids(canvas.windows));
  // The answer's id is the door's own, which the canvas has after the wall's.
  assert.deepEqual([door.id, window.id], [shown.doors[0].id, shown.windows[0].id]);
  assert.equal(`${wallOfA}:${door.id}`, canvas.doors.find(({ wallId }) => wallId === wallOfA).id);

  // The offset is the one the form shows on that room's row; each room counts from its own left.
  const field = meta.repeatablesByNodeKey.face_doors.fieldsByOriginalDataName.door_offset.dataName;
  const rowOf = (path) =>
    path.reduce((row, { key, index }) => row.repeatable[key][index], editor.getRecord());
  for (const entry of canvas.doors) {
    const side = shown.doors[0].sides.find(({ id }) => id === entry.id);
    assert.equal(side.offset, rowOf(entry.path).values[field]);
  }
  assert.deepEqual(
    shown.doors[0].sides.map(({ offset }) => offset),
    [0.3, 1.9]
  );
  assert.equal(shown.windows[0].sides.find(({ wall }) => wall === wallOfB).offset, 0.4);
});

test('a door or window opens into the room it was added from, in the middle when no offset', async () => {
  const { run, editor, element, wallOfA, wallOfB } = await twoRooms();
  const fromA = await run({ command: 'add_door', wall: wallOfA });
  const swing = () => {
    const [floor] = editor.getSnapshot().floors;
    return floor.walls.flatMap(({ doors }) => doors).at(-1).values.door_swing;
  };
  const intoA = swing();
  assert.deepEqual(
    (await element(fromA.id)).sides.map(({ offset }) => offset),
    [1.05, 1.05]
  );
  await run({ command: 'undo' });
  await run({ command: 'add_door', wall: wallOfB });
  assert.notDeepEqual(swing(), intoA);
});

test('inspect reads the floors, one floor, and one element with what is on it', async () => {
  const { run, floor, A, B, wallOfA } = await twoRooms();
  const door = (await run({ command: 'add_door', wall: wallOfA })).id;
  const { floors } = await run({ command: 'inspect', what: 'floors' });
  assert.deepEqual(floors, [
    { id: floor, name: 'Ground floor', elevation: 0, clearHeight: 3, roomCount: 2 },
  ]);
  const { element: room } = await run({ command: 'inspect', element: A });
  assert.deepEqual(
    [room.kind, room.floor, room.width, room.height, room.area, room.walls.length],
    ['room', floor, 5, 3, 15, 4]
  );
  assert.equal(room.doors.length, 1);
  const { element: wall } = await run({ command: 'inspect', element: wallOfA });
  assert.deepEqual(
    [wall.kind, wall.room, wall.sharedWith, wall.length, wall.thickness, wall.height],
    ['wall', A, [B], 3, 0.2, 3]
  );
  assert.equal(wall.doors[0].id, door);
  // By the id a room sees it by too.
  const [{ id: seen }] = wall.doors[0].sides;
  for (const element of [door, seen])
    assert.equal((await run({ command: 'inspect', element })).element.id, door);

  await run({ command: 'add_floor', values: { floor_name: { other: 'Cellar' } } });
  const which = await run({ command: 'inspect' });
  assert.deepEqual([which.status, codes(which)], ['refused', ['choose_floor']]);
  assert.equal(which.issues[0].floors.length, 2);
  assert.equal((await run({ command: 'inspect', floor })).outline.rooms.length, 2);
});

test('an edit’s answer names everything it touched, once each', async () => {
  const { run, A, B, wallOfA } = await twoRooms();
  const moved = await run({ command: 'move_wall', wall: wallOfA, by: 0.3 });
  const rooms = moved.changed.filter(({ kind }) => kind === 'room');
  assert.deepEqual(rooms.map(({ id }) => id).sort(), [A, B].sort());
  assert.deepEqual(names(rooms[0].what), ['width', 'area', 'corners']);
  assert.equal(new Set(moved.changed.map(({ id }) => id)).size, moved.changed.length);
  assert.deepEqual([moved.created, moved.removed], [[], []]);

  // A wall that gets a neighbour has no outside any more: said once, as `sharedWith`.
  const joined = await run({ command: 'add_room', rectangle: box(0, 3.2, 5.3, 2) });
  assert.deepEqual(
    joined.changed.map(({ kind, what }) => [kind, names(what)]),
    [['wall', ['sharedWith']]]
  );
  await run({ command: 'undo' });

  // Pulled in, the shared wall becomes two: the answer says so, not only "applied".
  await run({ command: 'undo' });
  const pulled = await run({ command: 'move_wall', wall: wallOfA, by: -0.5 });
  assert.equal(pulled.status, 'applied');
  assert.ok(
    pulled.changed.some(({ kind, what }) => kind === 'wall' && names(what).includes('sharedWith')),
    JSON.stringify(pulled.changed)
  );
});

test('an edit that would cut a door asks first; until then nothing is done', async () => {
  const { run, editor, B, wallOfA } = await twoRooms();
  const door = (await run({ command: 'add_door', wall: wallOfA, offset: 0.3, width: 0.8 })).id;
  const before = editor.getSnapshot();
  const move = { command: 'move_room', room: B, by: { x: 0, y: 1 } };
  const asked = await run(move);
  assert.equal(asked.status, 'needs_answer');
  assert.deepEqual(
    asked.question.choices.map(({ id }) => id),
    ['remove-openings', 'cancel']
  );
  assert.match(asked.question.message, /Door 1/);
  assert.deepEqual(editor.getSnapshot(), before);

  // Another edit waits; reading doesn't.
  const waiting = await run({ command: 'undo' });
  assert.deepEqual([waiting.status, codes(waiting)], ['needs_answer', ['answer_first']]);
  assert.equal(waiting.question.id, asked.question.id);
  assert.equal((await run({ command: 'inspect' })).status, 'unchanged');
  const question = asked.question.id;
  assert.deepEqual(codes(await run({ command: 'answer', question, choice: 'perhaps' })), [
    'unknown_choice',
  ]);
  assert.deepEqual(codes(await run({ command: 'answer', question: 'x', choice: 'cancel' })), [
    'no_question',
  ]);

  const kept = await run({ command: 'answer', question, choice: 'cancel' });
  assert.equal(kept.status, 'unchanged');
  assert.deepEqual(editor.getSnapshot(), before);

  const again = (await run(move)).question.id;
  const done = await run({ command: 'answer', question: again, choice: 'remove-openings' });
  assert.equal(done.status, 'applied');
  assert.deepEqual(done.removed, [{ kind: 'door', id: door, name: 'Door 1' }]);
  // One edit, undone as one.
  const undone = await run({ command: 'undo' });
  assert.deepEqual(kinds(undone.created), ['door']);
  assert.deepEqual(editor.getSnapshot(), before);
});

test('an edit to where things are is unchanged; one the answer can’t itemize is still applied', async () => {
  const { run, editor, floor, A } = await twoRooms();
  const still = await run({ command: 'move_room', room: A, by: { x: 0, y: 0 } });
  assert.deepEqual([still.status, still.changed], ['unchanged', []]);
  // A column turned on the canvas: `inspect` doesn't show which way a column is turned.
  const element = { position: { x: 1, y: 1 }, width: 0.3, height: 0.4, rotation: 0 };
  const column = { floorId: floor, roomId: A, collection: 'columns' };
  const made = editor.apply({ type: 'create_element', ...column, element }).created.id;
  const turned = { ...element, rotation: 45 };
  const turn = { type: 'update_element', ...column, elementId: made, element: turned };
  assert.equal(editor.apply(turn).status, 'applied');
  const undone = await run({ command: 'undo' });
  assert.deepEqual([undone.status, undone.changed], ['applied', []]);
});

test('a question ends when the plan is edited elsewhere', async () => {
  const { run, editor, floor, A, B, wallOfA } = await twoRooms();
  await run({ command: 'add_door', wall: wallOfA, offset: 0.3, width: 0.8 });
  const { question } = await run({ command: 'move_room', room: B, by: { x: 0, y: 1 } });
  const values = { room_name: { choice: [], other: [{ label: 'Studio' }] } };
  editor.apply({ type: 'set_values', floorId: floor, nodeKey: 'rooms', elementId: A, values });
  const late = await run({ command: 'answer', question: question.id, choice: 'remove-openings' });
  assert.deepEqual([late.status, codes(late)], ['refused', ['no_question']]);
  assert.equal((await run({ command: 'undo' })).status, 'applied');
});

test('a mistake in a command is refused with every reason, and nothing is done', async () => {
  const { run, editor, A, wallOfA } = await twoRooms();
  const before = editor.getSnapshot();
  const refusals = [
    [{ command: 'move_walls' }, ['unknown_command']],
    [undefined, ['unknown_command']],
    [
      { command: 'add_room', rectangle: box(0, 0, -5, 3), colour: 'red' },
      ['invalid_argument', 'unknown_argument'],
    ],
    [{ command: 'move_wall', by: '0.3' }, ['invalid_argument', 'missing_argument']],
    [{ command: 'move_wall', wall: 'w1', by: 0.3 }, ['unknown_element']],
    [{ command: 'move_wall', wall: A, by: 0.3 }, ['wrong_element']],
    [{ command: 'move_room', room: A, by: { x: 1 } }, ['invalid_argument']],
    [{ command: 'remove', element: wallOfA }, ['wrong_element']],
    [{ command: 'inspect', what: 'roof' }, ['invalid_argument']],
    [
      { command: 'add_floor', values: { floor_name: 'cellar', nonsense: 1, floor_elevation: '0' } },
      ['invalid_answer', 'unknown_field', 'invalid_answer'],
    ],
    // Core's own refusal, as it words it.
    [{ command: 'add_room', rectangle: box(1, 1, 2, 1) }, ['overlapping_rooms']],
  ];
  for (const [command, expected] of refusals) {
    const answer = await run(command);
    assert.deepEqual(
      [answer.status, codes(answer)],
      ['refused', expected],
      JSON.stringify(command)
    );
    assert.ok(answer.issues.every(({ message }) => message.endsWith('.')));
  }
  assert.deepEqual(editor.getSnapshot(), before);
  // What the field takes instead.
  const { issues } = await run({ command: 'add_floor', values: { floor_name: 'cellar' } });
  assert.ok(issues[0].expected.choices.some(({ value }) => value === 'basement'));
  assert.equal(issues[0].expected.other, true);
});

test('undo and redo follow the last edit, whichever floor it was on', async () => {
  const { run, plan, floor, A } = await twoRooms();
  const upper = { ...FLOOR_ANSWERS, floor_name: 'upper_floor', floor_upper_number: 1 };
  const second = (await run({ command: 'add_floor', values: upper })).id;
  await run({ command: 'move_room', room: A, by: { x: -1, y: 0 } });
  await run({ command: 'add_room', floor: second, rectangle: box(0, 0, 3, 3) });
  assert.equal((await run({ command: 'undo' })).removed[0].kind, 'room');
  const back = await run({ command: 'undo' });
  assert.ok(back.changed.some(({ id }) => id === A));
  assert.equal((await plan(floor)).rooms.find(({ id }) => id === A).corners[0].x, 0);
  assert.equal((await run({ command: 'redo' })).status, 'applied');
  await run({ command: 'redo' });
  assert.equal((await run({ command: 'redo' })).status, 'unchanged');
});

test('edits go to the open entry of their floor, and undo stays in it', async () => {
  let entry = null;
  const { run, editor, meta } = planByCommands({ scopeId: (floorId) => floorId && entry });
  await run({ command: 'add_floor', values: FLOOR_ANSWERS });
  const repeatableKey = meta.repeatablesByNodeKey.floors.preferredKey;
  const [{ id: instanceId }] = editor.getRecord().repeatable[repeatableKey];
  const path = [{ repeatableKey, instanceId, index: 0, identity: 'id' }];
  entry = editor.openRow({ path }).scopeId;
  await run({ command: 'add_room', rectangle: box(0, 0, 5, 3) });
  assert.equal(editor.getState().undoScopeId, entry);
  assert.equal((await run({ command: 'undo' })).removed[0].kind, 'room');
  // The floor was added before its entry was opened: undone from inside, it would leave the entry
  // with nothing to be about.
  const outside = await run({ command: 'undo' });
  assert.deepEqual([outside.status, codes(outside)], ['refused', ['different_editor_scope']]);
  assert.equal(editor.getSnapshot().floors.length, 1);
});

test('a plan that can’t be edited refuses an edit, and is still read', async () => {
  const drawn = await twoRooms();
  const { run } = planByCommands({ record: drawn.editor.getRecord(), readOnly: true });
  assert.equal((await run({ command: 'inspect' })).outline.rooms.length, 2);
  const answer = await run({ command: 'add_floor' });
  assert.deepEqual([answer.status, codes(answer)], ['refused', ['readonly']]);
});

test('commands given together run in turn', async () => {
  const { run, plan } = await twoRooms();
  const [door, window] = await Promise.all(
    ['add_door', 'add_window'].map(async (command, index) => {
      const { walls } = await plan();
      return run({ command, wall: walls[index].id });
    })
  );
  assert.ok(window.revision > door.revision);
});

test('refusals and questions are in the plan’s language', async () => {
  const { run } = planByCommands({ locale: 'it' });
  const [{ message }] = (await run({ command: 'move_wall', by: 1 })).issues;
  assert.equal(message, 'A questo comando serve wall.');
});

test('each definition says enough for a help text or a tool', () => {
  const types = [
    'id',
    'length',
    'point',
    'rectangle',
    'corners',
    'yesNo',
    'text',
    'oneOf',
    'values',
  ];
  assert.equal(new Set(BUILDING_PLAN_COMMANDS.map(({ name }) => name)).size, 18);
  for (const command of BUILDING_PLAN_COMMANDS) {
    assert.match(command.name, /^[a-z]+(_[a-z]+)?$/);
    assert.ok(command.description.endsWith('.'), command.name);
    for (const argument of command.arguments) {
      assert.ok(types.includes(argument.type), `${command.name} ${argument.name}`);
      assert.ok(argument.description.endsWith('.'), `${command.name} ${argument.name}`);
    }
    const names = command.arguments.map(({ name }) => name);
    assert.ok(
      (command.either || []).every((name) => names.includes(name)),
      command.name
    );
  }
});
