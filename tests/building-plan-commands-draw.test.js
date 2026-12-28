import test from 'node:test';
import assert from 'node:assert/strict';
import { planByCommands, twoRooms } from './helpers/plan-commands.js';
import { drawnForm } from './helpers/form-by-commands.js';

// The plan drawn in characters: a floor or a room from above, a wall from inside its room.

const ok = (answer, status = 'applied') => {
  assert.equal(answer.status, status, JSON.stringify(answer.issues));
  return answer;
};
/** What is drawn, with the kind each mark is of. */
async function drawn(run, element, host) {
  const { drawing } = ok(await run({ command: 'draw', element }, host), 'unchanged');
  const { marks, unmarked = [] } = drawing;
  return {
    ...drawing,
    lines: drawing.text.split('\n'),
    markOf: (id) => marks.find((entry) => entry.id === id)?.mark,
    kinds: marks.map(({ kind }) => kind),
    unmarked,
  };
}

/** Rooms A and B with a door between them, and a window, a column, a beam and a free wall. */
async function furnished() {
  const plan = await twoRooms();
  const { run, A, B, element } = plan;
  const { walls } = await element(A);
  const top = walls.find(({ start, end }) => start.y === 0 && end.y === 0).id;
  const shared = walls.find(({ start, end }) => start.x === 5 && end.x === 5).id;
  const add = async (command) => ok(await run(command)).id;
  return {
    ...plan,
    top,
    shared,
    door: await add({ command: 'add_door', wall: shared, offset: 1, width: 0.9 }),
    window: await add({ command: 'add_window', wall: top, offset: 1.5, width: 1.6 }),
    column: await add({ command: 'add_column', room: B, at: { x: 7.2, y: 1.5 } }),
    beam: await add({ command: 'add_beam', room: A, start: { x: 0, y: 2 }, end: { x: 5, y: 2 } }),
    freeWall: await add({
      command: 'add_free_wall',
      room: B,
      start: { x: 8, y: 3 },
      end: { x: 8, y: 1.6 },
    }),
  };
}

test('a floor is drawn from above, with each element’s mark', async () => {
  const { run, A, B, floor, door, window, column, beam, freeWall, editor } = await furnished();
  const { revision } = editor.getState();
  const plan = await drawn(run);
  assert.deepEqual(plan.of, { kind: 'floor', id: floor, name: 'Ground floor' });
  assert.equal(plan.scale.down, 2 * plan.scale.across);
  assert.deepEqual(plan.symbols, {
    door: 'D',
    window: '=',
    free_wall: '%',
    column: '@',
    beam: '~',
  });
  // Rooms first; every element once, though two rooms see the door.
  assert.deepEqual(plan.kinds.slice(0, 3), ['room', 'room', 'wall']);
  assert.deepEqual(
    plan.marks.map(({ mark }) => mark),
    plan.marks.map((_, index) => String(index + 1))
  );
  for (const id of [A, B, door, window, column, beam, freeWall]) assert.ok(plan.markOf(id), id);
  assert.deepEqual(plan.unmarked, []);
  assert.ok(plan.text.includes('Room 1 (1)') && plan.text.includes('Room 2 (2)'));
  // The door is an opening in both faces of the wall the two rooms share.
  assert.ok(plan.lines.some((line) => /D D/.test(line)));
  assert.match(plan.lines[0], /^\+-+=+.*-\+ \+-+.*-\+$/);
  assert.ok(plan.lines.every((line) => line.length <= 100 && line === line.trimEnd()));
  // Reading leaves the plan, and what there is to undo, as they were.
  assert.equal(editor.getState().revision, revision);
  assert.equal((await run({ command: 'inspect', what: 'last' })).last.command, 'add_free_wall');
});

test('a room is drawn by itself, larger', async () => {
  const { run, B, door, window } = await furnished();
  const floor = await drawn(run, undefined, { columns: 60 });
  const room = await drawn(run, B, { columns: 60 });
  assert.equal(room.of.kind, 'room');
  assert.ok(room.scale.across < floor.scale.across);
  assert.equal(room.kinds.filter((kind) => kind === 'room').length, 1);
  assert.ok(room.markOf(door));
  assert.equal(room.markOf(window), undefined);
  for (const { lines } of [floor, room]) assert.ok(lines.every((line) => line.length <= 60));
});

test('a wall is drawn from inside its room, its doors and windows as boxes', async () => {
  const { run, top, shared, window, door } = await furnished();
  ok(await run({ command: 'add_door', wall: top, offset: 0.3, width: 0.8 }));
  const front = await drawn(run, top);
  assert.deepEqual([front.of.kind, front.of.name], ['wall', 'W1']);
  assert.deepEqual(front.kinds.sort(), ['door', 'wall', 'window']);
  // The floor is the last line: the door stands on it, the window doesn't.
  assert.match(front.lines.at(-1), /^\+--\+-+\+-+\+$/);
  assert.ok(front.text.includes(`Window 1 (${front.markOf(window)})`));

  const { symbols, text } = await drawn(run, shared);
  // The beam meets this wall.
  assert.deepEqual(symbols, { beam: '~' });
  assert.ok(text.includes('~'));
  ok(await run({ command: 'add_wall_beam', wall: top }));
  assert.equal((await drawn(run, top)).symbols.wall_beam, '~');
  const refused = ok(await run({ command: 'draw', element: door }), 'refused');
  assert.equal(refused.issues[0].code, 'wrong_element');
});

test('a slanted wall and a crowded floor', async () => {
  const { run, floor } = await furnished();
  const corners = [
    { x: 0, y: 3.2 },
    { x: 6, y: 3.2 },
    { x: 6, y: 5 },
    { x: 4, y: 7 },
    { x: 0, y: 7 },
  ];
  ok(await run({ command: 'add_room', corners }));
  assert.match((await drawn(run)).text, /\n *\|? *\//);
  // With no room for a mark, it is said which elements have none.
  const tiny = await drawn(run, floor, { columns: 12 });
  assert.ok(tiny.unmarked.length > 0);
  assert.ok(tiny.lines.every((line) => line.length <= 12));
});

test('a host has names of its own for the marks', async () => {
  const { run, A, shared, door } = await furnished();
  const names = new Map([[A, '#A']]);
  const markOf = ({ kind, id }) => names.get(id) ?? `#${kind[0]}`;
  const plan = await drawn(run, undefined, { markOf });
  assert.ok(plan.text.includes('Room 1 #A'));
  assert.deepEqual([plan.markOf(shared), plan.markOf(door)], ['#w', '#d']);
});

test('a floor without rooms has nothing to draw, in the plan’s language', async () => {
  const { run } = planByCommands({ locale: 'it' });
  assert.equal(ok(await run({ command: 'draw' }), 'refused').issues[0].code, 'no_floor');
  ok(await run({ command: 'add_floor', values: { floor_name: 'ground_floor' } }));
  const [issue] = ok(await run({ command: 'draw' }), 'refused').issues;
  assert.deepEqual([issue.code, issue.message.slice(0, 15)], ['nothing_drawn', 'Su questo piano']);
});

test('the form’s commands draw the plan too, whatever is open', async () => {
  const { run, room, session, hasUnsavedChanges } = await drawnForm();
  ok(await run({ command: 'save' }));
  ok(await run({ command: 'add_row', list: 'rooms' }));
  const { drawing, row } = ok(await run({ command: 'draw', element: room }), 'unchanged');
  assert.deepEqual([drawing.of.id, row.list], [room, 'rooms']);
  assert.ok(drawing.text.includes('Room 1 (1)'));
  ok(await run({ command: 'cancel_row' }));
  assert.equal(hasUnsavedChanges(), false);
  assert.equal((await run({ command: 'inspect', what: 'last' })).last.command, 'cancel_row');
  session.dispose();
});

test('draw identifies each physical shared wall once, with both room-facing sides, without edits', async () => {
  const { run, editor, A, B, wallOfA, wallOfB, element } = await twoRooms();
  // A repeated label is not evidence of sharing: physical ownership is.
  const outer = (await element(A)).walls.find(({ sharedWith }) => !sharedWith.length).id;
  ok(await run({ command: 'set', element: outer, values: { wall_label: 'W2' } }));
  const before = structuredClone(editor.getRecord());
  const revision = editor.getState().revision;
  const drawing = await drawn(run);
  assert.equal(drawing.sharedWalls.length, 1);
  const [shared] = drawing.sharedWalls;
  assert.equal(shared.name, 'W2');
  assert.equal(shared.thickness, 0.2);
  assert.deepEqual(
    shared.rooms.map(({ id }) => id),
    [A, B]
  );
  assert.deepEqual(shared.sides, [
    { id: wallOfA, room: A },
    { id: wallOfB, room: B },
  ]);
  assert.equal((await drawn(run, A)).sharedWalls.length, 1);
  assert.equal((await drawn(run, wallOfA)).sharedWalls.length, 1);
  assert.equal((await drawn(run, outer)).sharedWalls.length, 0);
  assert.deepEqual(editor.getRecord(), before);
  assert.equal(editor.getState().revision, revision);
});
