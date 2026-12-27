import test from 'node:test';
import assert from 'node:assert/strict';
import { FLOOR_ANSWERS, planByCommands, twoRooms } from './helpers/plan-commands.js';

// `set` and `reset` (2026-12-26): any answer of any element, by the name of its field in the form,
// as if typed in its row. A new field in the form needs no new command.

const codes = (answer) => answer.issues.map(({ code }) => code);
const set = (element, values, more) => ({ command: 'set', element, values, ...more });
const reset = (element, field, more) => ({ command: 'reset', element, field, ...more });
const what = (answer, id) =>
  answer.changed.find((entry) => entry.id === id)?.what.map(({ field }) => field);

/** `twoRooms` with an element's fields by name. */
async function drawn() {
  const plan = await twoRooms();
  const fields = async (element) => {
    const answer = await plan.run({ command: 'inspect', what: 'fields', element });
    return Object.fromEntries(answer.fields.map((entry) => [entry.field, entry]));
  };
  const wall = async (id) => (await plan.plan()).walls.find((entry) => entry.id === id);
  return { ...plan, fields, wall };
}

test('one set answers a floor, a room, a wall, a door and a window', async () => {
  const { run, floor, A, wallOfA, element } = await drawn();
  const door = (await run({ command: 'add_door', wall: wallOfA, offset: 0.2 })).id;
  const window = (await run({ command: 'add_window', wall: wallOfA, offset: 1.4 })).id;
  const edits = [
    [floor, { floor_structural_clear_height: 2.8 }, 'clearHeight', 2.8],
    [A, { room_name: 'kitchen' }, 'name', 'Kitchen'],
    [A, { room_name: { other: 'Cellar' } }, 'name', 'Cellar'],
    [wallOfA, { wall_label: 'Party wall' }, 'name', 'Party wall'],
    [door, { door_height: 2.05 }, 'height', 2.05],
    [window, { window_sill_height: 0.8 }, 'sill', 0.8],
  ];
  for (const [id, values, shown, expected] of edits) {
    const line = JSON.stringify(values);
    const answer = await run(set(id, values));
    assert.deepEqual([answer.status, answer.issues], ['applied', []], line);
    assert.ok(what(answer, id).includes(shown), `${line} ${JSON.stringify(answer.changed)}`);
    if (id !== floor) assert.equal((await element(id))[shown], expected, line);
    assert.equal((await run(set(id, values))).status, 'unchanged', line);
  }
  const { floors } = await run({ command: 'inspect', what: 'floors' });
  assert.equal(floors[0].clearHeight, 2.8);
  // Emptied, a room goes by its number again.
  await run(set(A, { room_name: null }));
  assert.equal((await element(A)).name, 'Room 1');
});

test('answers given together are one edit, and one may show the field of the next', async () => {
  const { run, editor, floor, plan } = await drawn();
  const before = editor.getSnapshot();
  const underside = { floor_lintel_band_underside: 2.2 };
  const alone = await run(set(floor, underside));
  assert.deepEqual([alone.status, codes(alone)], ['refused', ['hidden_field']]);
  assert.deepEqual(alone.issues[0].dependsOn, ['floor_lintel_band']);
  assert.deepEqual(editor.getSnapshot(), before);

  const band = { ...underside, floor_lintel_band: 'yes', floor_lintel_band_depth: 0.25 };
  const answer = await run(set(floor, band));
  assert.equal(answer.status, 'applied');
  assert.deepEqual([...new Set(answer.created.map(({ kind }) => kind))], ['wall_beam']);
  const { walls, wallBeams } = await plan();
  // One on each wall, a shared one once.
  assert.equal(wallBeams.length, new Set(walls.map(({ name }) => name)).size);
  assert.ok(wallBeams.every((beam) => beam.band === 'lintel' && beam.underside === 2.2));
  await run({ command: 'undo' });
  assert.deepEqual(editor.getSnapshot(), before);
});

test('a wall’s thickness is set from the side that stays, and reset follows the floor again', async () => {
  const { run, wall, fields, wallOfA, wallOfB } = await drawn();
  const faces = async () => [(await wall(wallOfA)).start.x, (await wall(wallOfB)).start.x];
  assert.deepEqual(await faces(), [5, 5.2]);
  assert.equal((await fields(wallOfA)).wall_thickness.inherited, true);

  await run(set(wallOfA, { wall_thickness: 0.3 }));
  assert.deepEqual(await faces(), [5, 5.3]);
  assert.equal((await fields(wallOfA)).wall_thickness.inherited, false);
  await run({ command: 'undo' });
  await run(set(wallOfB, { wall_thickness: 0.3 }));
  assert.deepEqual(await faces(), [4.9, 5.2]);
  await run({ command: 'undo' });
  await run(set(wallOfA, { wall_thickness: 0.3 }, { anchor: 'midline' }));
  assert.deepEqual(await faces(), [4.95, 5.25]);

  const back = await run(reset(wallOfA, 'wall_thickness', { anchor: 'midline' }));
  assert.equal(back.status, 'applied');
  assert.deepEqual(await faces(), [5, 5.2]);
  assert.equal((await run(reset(wallOfA, 'wall_thickness'))).status, 'unchanged');
});

test('a door’s offset and swing are those of the room it is named from', async () => {
  const { run, editor, plan, A, B, wallOfA, wallOfB } = await drawn();
  const { id: door } = await run({ command: 'add_door', wall: wallOfA, offset: 0.3, width: 0.8 });
  const offsets = async () => (await plan()).doors[0].sides.map(({ offset }) => offset);
  assert.deepEqual(await offsets(), [0.3, 1.9]);
  await run(set(door, { door_offset: 0.4 }, { room: B }));
  assert.deepEqual(await offsets(), [1.8, 0.4]);

  // It opens into A, which is away from B.
  const swingFrom = async (element, room) => {
    const read = await run({ command: 'inspect', what: 'fields', element, room });
    return read.fields.find(({ field }) => field === 'door_swing')?.value;
  };
  assert.deepEqual([await swingFrom(door, A), await swingFrom(door, B)], ['inward', 'outward']);
  await run(set(door, { door_swing: 'inward' }, { room: B }));
  assert.equal(await swingFrom(door, A), 'outward');
  // The canvas's id for it says the room too.
  assert.equal(await swingFrom(`${wallOfB}:${door}`), 'inward');
  await run(set(`${wallOfB}:${door}`, { door_offset: 0.5 }));
  assert.deepEqual(await offsets(), [1.7, 0.5]);

  // Without the room, what is the same from both; for the rest it has to be said.
  assert.equal((await run(set(door, { door_width: 0.9 }))).status, 'applied');
  const before = editor.getSnapshot();
  const asked = await run(set(door, { door_offset: 0.5 }));
  assert.deepEqual([asked.status, codes(asked)], ['refused', ['choose_side']]);
  assert.deepEqual(asked.issues[0].rooms.toSorted(), [A, B].toSorted());
  assert.deepEqual(editor.getSnapshot(), before);
  const { fields } = await run({ command: 'inspect', what: 'fields', element: door });
  assert.deepEqual(
    fields.map(({ field }) => field),
    ['door_label', 'door_width', 'door_height']
  );
});

test('the room a door is seen from is one of those on its wall', async () => {
  const { run, plan, floor, A, B, wallOfA } = await drawn();
  const { id: door } = await run({ command: 'add_door', wall: wallOfA, offset: 0.3 });
  const rectangle = { x: 0, y: 6, width: 3, height: 3 };
  const { id: far } = await run({ command: 'add_room', rectangle });
  const offset = { door_offset: 0.5 };
  const refusals = [
    [set(door, offset, { room: far }), 'wrong_room'],
    [set(`${wallOfA}:${door}`, offset, { room: B }), 'wrong_room'],
    [set(A, { room_name: 'kitchen' }, { room: A }), 'wrong_room'],
    [set(door, offset, { room: floor }), 'wrong_element'],
    [set(door, offset, { room: 'nothing' }), 'unknown_element'],
    [{ command: 'inspect', element: door, room: A }, 'unknown_argument'],
  ];
  for (const [command, code] of refusals) {
    const answer = await run(command);
    assert.deepEqual([answer.status, codes(answer)], ['refused', [code]], JSON.stringify(command));
  }
  const [{ rooms }] = (await run(refusals[0][0])).issues;
  assert.deepEqual(rooms.toSorted(), [A, B].toSorted());
  assert.equal((await plan()).doors[0].sides[0].offset, 0.3);

  // Its id and the room's stay when the wall between the rooms changes.
  await run({ command: 'move_room', room: B, by: { x: 1, y: 0 } });
  assert.equal((await run(set(door, offset, { room: A }))).status, 'applied');
  assert.equal((await plan()).doors[0].sides[0].offset, 0.5);
  // Nothing an offset could follow, from either room.
  const reset = await run({ command: 'reset', element: door, field: 'door_offset' });
  assert.deepEqual(codes(reset), ['nothing_to_follow']);
});

test('inspect fields lists what set takes, with a value that sets the same answer', async () => {
  const { run, fields, floor, A, wallOfA } = await drawn();
  await run(set(floor, { floor_lintel_band: 'yes' }));
  await run(set(A, { room_name: { other: 'Cellar' } }));
  const door = (await run({ command: 'add_door', wall: wallOfA })).id;
  const { wallBeams } = (await run({ command: 'inspect', element: wallOfA })).element;
  const band = wallBeams[0].sides.find(({ wall }) => wall === wallOfA).id;
  for (const id of [floor, A, wallOfA, door, band]) {
    const listed = Object.values(await fields(id));
    assert.ok(listed.length >= 3, JSON.stringify(listed));
    const same = Object.fromEntries(listed.map(({ field, value }) => [field, value]));
    const answer = await run(set(id, same));
    assert.deepEqual([answer.status, answer.issues], ['unchanged', []], JSON.stringify(same));
  }
  const { room_name: name, room_elevation: elevation } = await fields(A);
  assert.deepEqual(name.value, { other: 'Cellar' });
  assert.equal(name.other, true);
  assert.ok(name.choices.some(({ value, label }) => value === 'kitchen' && label === 'Kitchen'));
  assert.deepEqual(elevation, {
    field: 'room_elevation',
    label: 'Story elevation',
    value: 0,
    inherited: true,
    type: 'NumericField',
    unit: 'm',
  });
  // Not what core writes, nor what the form hides here.
  const wall = await fields(wallOfA);
  assert.ok(!('wall_length' in wall) && !('wall_plaster_outside' in wall));
  const missing = await run({ command: 'inspect', what: 'fields' });
  assert.deepEqual([missing.status, codes(missing)], ['refused', ['missing_argument']]);
});

test('the outside of a wall is answered only where there is an outside', async () => {
  const { run, plan, A, wallOfA } = await drawn();
  const outside = { wall_plaster_outside: 'plastered' };
  const shared = await run(set(wallOfA, outside));
  assert.deepEqual([shared.status, codes(shared)], ['refused', ['hidden_field']]);
  const { walls } = await plan();
  const outer = walls.find((entry) => entry.room === A && !entry.sharedWith.length).id;
  const answer = await run(set(outer, outside));
  assert.deepEqual(
    answer.changed.map(({ id }) => [id, what(answer, id)]),
    [[outer, ['wall_plaster_outside']]]
  );
});

test('an answer that runs a band into a door asks, and the choice settles it', async () => {
  const { run, editor, element, floor, wallOfA } = await drawn();
  const door = (await run({ command: 'add_door', wall: wallOfA, height: 2 })).id;
  const before = editor.getSnapshot();
  const band = {
    floor_lintel_band: 'yes',
    floor_lintel_band_underside: 1.9,
    floor_lintel_band_depth: 0.25,
  };
  const asked = await run(set(floor, band));
  assert.equal(asked.status, 'needs_answer');
  assert.deepEqual(
    asked.question.choices.map(({ id }) => id),
    ['fit', 'keep', 'cancel']
  );
  assert.deepEqual(editor.getSnapshot(), before);
  const fitted = await run({ command: 'answer', question: asked.question.id, choice: 'fit' });
  assert.equal(fitted.status, 'applied');
  assert.equal((await element(door)).height, 1.9);
});

test('beams on a wall, columns and beams in a room are set by their ids too', async () => {
  const { run, editor, plan, element, floor, A, wallOfA, wallOfB } = await drawn();
  const { wallId } = editor.getSnapshot().floors[0].rooms[0].faces.find(({ id }) => id === wallOfA);
  // Drawn on the canvas: the commands that add them come later.
  const beam = { kind: 'beam', offset: 0.5, length: 1, width: 0.2, depth: 0.2, underside: 2.5 };
  const column = { position: { x: 1.2, y: 0.8 }, width: 0.3, height: 0.4, rotation: 0 };
  const across = { start: { x: 0, y: 1.5 }, end: { x: 5, y: 1.5 }, width: 0.15, height: 0.3 };
  for (const operation of [
    { type: 'create_opening', wallId, ...beam },
    { type: 'create_element', roomId: A, collection: 'columns', element: column },
    { type: 'create_element', roomId: A, collection: 'beams', element: across },
  ])
    assert.equal(editor.apply({ floorId: floor, ...operation }).status, 'applied');
  const room = await element(A);
  assert.deepEqual([room.wallBeams.length, room.columns.length, room.beams.length], [1, 1, 1]);

  const own = room.wallBeams[0].id;
  await run(set(`${wallOfB}:${own}`, { wall_beam_offset: 0.2 }));
  assert.deepEqual(
    (await plan()).wallBeams[0].sides.map(({ offset }) => offset),
    [1.8, 0.2]
  );
  await run(set(room.columns[0].id, { column_width: 0.35 }));
  const deeper = await run(set(room.beams[0].id, { beam_depth: 0.4 }));
  assert.ok(what(deeper, room.beams[0].id).includes('depth'));
  const after = await element(A);
  assert.deepEqual([after.columns[0].width, after.beams[0].depth], [0.35, 0.4]);
  assert.equal((await run({ command: 'remove', element: own })).removed[0].kind, 'wall_beam');
});

test('a band row’s own size is reset to the floor’s; removed, its wall answers No', async () => {
  const { run, fields, plan, floor, wallOfA } = await drawn();
  await run(set(floor, { floor_lintel_band: 'yes', floor_lintel_band_depth: 0.25 }));
  const band = async () =>
    (await plan()).wallBeams
      .flatMap((beam) => beam.sides.map((side) => ({ ...beam, ...side })))
      .find(({ wall }) => wall === wallOfA);
  const { id } = await band();
  await run(set(id, { wall_beam_depth: 0.3 }));
  assert.equal((await band()).depth, 0.3);
  await run(reset(id, 'wall_beam_depth'));
  assert.equal((await band()).depth, 0.25);
  assert.equal((await run(reset(id, 'wall_beam_depth'))).status, 'unchanged');
  // It runs the length of its wall, which the form shows and doesn't let be typed.
  const length = await run(set(id, { wall_beam_length: 1 }));
  assert.deepEqual([length.status, codes(length)], ['refused', ['readonly_field']]);
  assert.equal((await run({ command: 'remove', element: id })).status, 'applied');
  assert.equal((await fields(wallOfA)).wall_lintel_band.value, 'no');
});

test('a wrong answer is refused with every reason, and none of the others is kept', async () => {
  const { run, editor, floor, A, wallOfA } = await drawn();
  const before = editor.getSnapshot();
  const refusals = [
    [
      set(floor, { floor_elevation: 1, floor_name: 'cellar', nonsense: 1 }),
      ['invalid_answer', 'unknown_field'],
    ],
    [set(wallOfA, { wall_length: 4 }), ['unknown_field']],
    [set(A, { floor_elevation: 1 }), ['unknown_field']],
    [set(A), ['missing_argument']],
    [set('w1', { wall_label: 'x' }), ['unknown_element']],
    [set(wallOfA, { wall_thickness: 0.3 }, { anchor: 'left' }), ['invalid_argument']],
    [set(wallOfA, { wall_thickness: 0 }), ['invalid_dimension']],
    [reset(wallOfA, 'wall_label'), ['nothing_to_follow']],
    [reset(wallOfA, 'nonsense'), ['unknown_field']],
    [reset(wallOfA), ['missing_argument']],
  ];
  for (const [command, expected] of refusals) {
    const answer = await run(command);
    const line = JSON.stringify(command);
    assert.deepEqual([answer.status, codes(answer)], ['refused', expected], line);
  }
  assert.deepEqual(editor.getSnapshot(), before);
  const [{ expected }] = (await run(set(floor, { floor_elevation: 'high' }))).issues;
  assert.deepEqual(expected, { type: 'NumericField', unit: 'm' });
});

test('each floor’s elements are set on that floor, without saying which', async () => {
  const { run, plan, fields, floor, A } = await drawn();
  const upper = { ...FLOOR_ANSWERS, floor_name: 'upper_floor', floor_upper_number: 1 };
  const second = (await run({ command: 'add_floor', values: upper })).id;
  const rectangle = { x: 0, y: 0, width: 3, height: 3 };
  const room = (await run({ command: 'add_room', floor: second, rectangle })).id;
  await run(set(room, { room_name: 'bedroom' }));
  await run(set(second, { floor_structural_clear_height: 2.6 }));
  assert.equal((await fields(room)).room_structural_clear_height.value, 2.6);
  assert.equal((await fields(A)).room_structural_clear_height.value, 3);
  assert.equal((await plan(floor)).rooms[0].name, 'Room 1');
});

test('a question the form’s author added is answered as the plan’s own are', async () => {
  const question = (data_name, more) => ({
    type: 'TextField',
    key: data_name,
    data_name,
    label: data_name,
    description: null,
    description_mode: null,
    visible: true,
    visible_conditions: null,
    required: false,
    required_conditions: null,
    read_only: false,
    read_only_conditions: null,
    default_value: null,
    ...more,
  });
  const onlyWith = { field_id: 'use', operator: 'equal_to', value: 'shop' };
  const extra_elements = [
    question('use'),
    question('trade', { visible: false, visible_conditions: onlyWith }),
    question('checked_by', { read_only: true }),
  ];
  const { run, A } = await twoRooms({ overrides: { rooms: { extra_elements } } });
  const names = async () =>
    (await run({ command: 'inspect', what: 'fields', element: A })).fields.map((f) => f.field);
  assert.ok((await names()).includes('use') && !(await names()).includes('trade'));
  const early = await run(set(A, { trade: 'bakery' }));
  assert.deepEqual([codes(early), early.issues[0].dependsOn], [['hidden_field'], ['use']]);
  assert.deepEqual(codes(await run(set(A, { checked_by: 'me' }))), ['unknown_field']);
  const answer = await run(set(A, { trade: 'bakery', use: 'shop' }));
  assert.deepEqual([answer.status, what(answer, A)], ['applied', ['use', 'trade']]);
  assert.ok((await names()).includes('trade'));
});

test('labels of fields and choices are in the plan’s language', async () => {
  const { run } = planByCommands({ locale: 'es' });
  const floor = (await run({ command: 'add_floor', values: FLOOR_ANSWERS })).id;
  const { fields } = await run({ command: 'inspect', what: 'fields', element: floor });
  const name = fields.find(({ field }) => field === 'floor_name');
  assert.equal(name.label, 'Nombre');
  assert.equal(name.choices.find(({ value }) => value === 'ground_floor').label, 'Planta baja');
});

test('a label emptied is said, though the wall goes by the same name', async () => {
  const { run, wallOfA } = await twoRooms();
  const set = (wall_label) => run({ command: 'set', element: wallOfA, values: { wall_label } });
  const what = ({ changed }) => changed.find(({ id }) => id === wallOfA).what;
  // Core's own label, in its row though nobody typed it.
  assert.deepEqual(what(await set(null)), [{ field: 'wall_label', from: 'W2', to: null }]);
  const [{ to: label }] = what(await set('Party wall'));
  assert.equal(label, 'Party wall');
  assert.deepEqual(
    what(await set('W2')).map(({ field }) => field),
    ['name']
  );
  assert.deepEqual(what(await set(null)), [{ field: 'wall_label', from: 'W2', to: null }]);
});
