import test from 'node:test';
import assert from 'node:assert/strict';
import { FLOOR_ANSWERS, planByCommands, twoRooms } from './helpers/plan-commands.js';

// Columns by commands (2026-12-26): added by their centre or against a wall, moved, set to a
// distance from a wall, and removed.

const codes = ({ issues }) => issues.map(({ code }) => code);
const at = (x, y) => ({ x, y });

/** Rooms A (5 × 3 m, from 0, 0) and B, with A's walls by where they are. */
async function drawn() {
  const plan = await twoRooms();
  const { walls } = await plan.element(plan.A);
  const along = (axis, value) =>
    walls.find(({ start, end }) => start[axis] === value && end[axis] === value).id;
  const wallsOfA = {
    top: along('y', 0),
    bottom: along('y', 3),
    left: along('x', 0),
    right: along('x', 5),
  };
  const add = async (more) => (await plan.run({ command: 'add_column', ...more })).id;
  const place = async (id) => (await plan.element(id)).position;
  return { ...plan, ...wallsOfA, add, place };
}

test('a column is added by its centre, read, answered, moved and removed', async () => {
  const { run, editor, element, A } = await drawn();
  const before = editor.getSnapshot();
  const added = await run({ command: 'add_column', room: A, at: at(2, 1.5), depth: '40 cm' });
  assert.equal(added.status, 'applied', JSON.stringify(added.issues));
  const { id } = added;
  assert.deepEqual(added.created, [{ kind: 'column', id, name: 'C#1', room: A }]);
  const { floor, ...column } = await element(id);
  assert.deepEqual(column, {
    kind: 'column',
    id,
    room: A,
    name: 'C#1',
    position: at(2, 1.5),
    width: 0.3,
    depth: 0.4,
  });
  assert.deepEqual(
    (await element(A)).columns.map((entry) => entry.id),
    [id]
  );

  // Where it is now is in the answer, and in the record.
  const moved = await run({ command: 'move', element: id, by: at(0.5, -0.25) });
  assert.deepEqual(moved.changed, [
    {
      kind: 'column',
      id,
      name: 'C#1',
      room: A,
      what: [{ field: 'position', from: at(2, 1.5), to: at(2.5, 1.25) }],
    },
  ]);
  await run({ command: 'move', element: id, to: at(1, 1) });
  assert.deepEqual((await element(id)).position, at(1, 1));
  assert.ok(
    /"column_center_x_\w+":1,"column_center_y_\w+":1,/.test(JSON.stringify(editor.getRecord()))
  );
  assert.equal((await run({ command: 'move', element: id, to: at(1, 1) })).status, 'unchanged');

  const { changed } = await run({ command: 'set', element: id, values: { column_width: 0.5 } });
  assert.deepEqual(changed[0].what, [{ field: 'width', from: 0.3, to: 0.5 }]);
  const gone = await run({ command: 'remove', element: id });
  assert.deepEqual(gone.removed, [{ kind: 'column', id, name: 'C#1', room: A }]);
  for (let step = 0; step < 5; step += 1) await run({ command: 'undo' });
  assert.deepEqual(editor.getSnapshot(), before);
});

test('against a wall, a column is placed as a door is: from the left end, seen from the room', async () => {
  const { add, place, top, bottom, left, right } = await drawn();
  const size = { width: 0.4, depth: 0.2 };
  const expected = [
    [top, at(1.2, 0.1)],
    [bottom, at(3.8, 2.9)],
    [left, at(0.2, 1.9)],
    [right, at(4.8, 1.1)],
  ];
  for (const [wall, position] of expected)
    assert.deepEqual(await place(await add({ wall, offset: 1, ...size })), position);
  // In the middle without an offset, and in the corner at 0.
  assert.deepEqual(await place(await add({ wall: top })), at(2.5, 0.15));
  assert.deepEqual(await place(await add({ wall: top, offset: 0 })), at(0.15, 0.15));
});

test('a column against a wall that slopes touches it with a corner', async () => {
  const { run, element } = planByCommands();
  await run({ command: 'add_floor', values: FLOOR_ANSWERS });
  // Its left wall goes down to the right, 3 along and 4 down.
  const corners = [at(0, 0), at(9, 0), at(9, 4), at(3, 4)];
  const { id: room } = await run({ command: 'add_room', corners });
  const wall = (await element(room)).walls.find(({ length }) => length === 5).id;
  const { id } = await run({ command: 'add_column', wall, width: 0.5, depth: 0.5 });
  // Half of it reaches 0.35 m across the wall: (0.8 + 0.6) × 0.25.
  assert.deepEqual((await element(id)).position, at(1.78, 1.79));
  await run({ command: 'set_distance', element: id, from: wall, length: 1 });
  assert.deepEqual((await element(id)).position, at(2.58, 1.19));
});

test('a column goes to a distance from any wall of its room, straight away from it', async () => {
  const { run, add, place, A, wallOfB, top, left, right } = await drawn();
  const element = await add({ room: A, at: at(2, 1.5) });
  const go = (more) => run({ command: 'set_distance', element, ...more });
  // The nearer wall and the farther one.
  assert.equal((await go({ from: left, length: 1 })).status, 'applied');
  assert.deepEqual(await place(element), at(1.15, 1.5));
  await go({ from: right, length: '50 cm' });
  assert.deepEqual(await place(element), at(4.35, 1.5));
  await go({ from: top, length: 0 });
  assert.deepEqual(await place(element), at(4.35, 0.15));

  const refusals = [
    [{ from: 'left', length: 1 }, 'needs_wall'],
    [{ from: wallOfB, length: 1 }, 'wrong_room'],
    [{ from: A, length: 1 }, 'wrong_element'],
    [{ from: left, length: 1, room: A }, 'unknown_argument'],
    [{ from: left, length: 6 }, 'column_outside_room'],
  ];
  for (const [more, code] of refusals)
    assert.deepEqual(codes(await go(more)), [code], JSON.stringify(more));
  assert.deepEqual(await place(element), at(4.35, 0.15));
});

test('what a column can’t do is refused, and nothing is done', async () => {
  const { run, editor, floor, add, A, top } = await drawn();
  const element = await add({ room: A, at: at(1, 1) });
  const door = (await run({ command: 'add_door', wall: top, offset: 2, width: 1 })).id;
  const before = editor.getSnapshot();
  const refusals = [
    [{ command: 'add_column' }, 'choose_argument'],
    [{ command: 'add_column', room: A, at: at(2, 2), wall: top }, 'choose_argument'],
    [{ command: 'add_column', at: at(2, 2) }, 'missing_argument'],
    [{ command: 'add_column', room: A, at: at(2, 2), offset: 1 }, 'unknown_argument'],
    [{ command: 'add_column', room: A, wall: top }, 'unknown_argument'],
    [{ command: 'add_column', room: floor, at: at(2, 2) }, 'wrong_element'],
    [{ command: 'add_column', room: A, at: at(2, 2), width: 0 }, 'invalid_argument'],
    [{ command: 'add_column', room: A, at: at(9, 9) }, 'column_outside_room'],
    [{ command: 'add_column', room: A, at: at(1.1, 1) }, 'column_overlap'],
    [{ command: 'move', element }, 'choose_argument'],
    [{ command: 'move', element, by: at(1, 0), to: at(1, 0) }, 'choose_argument'],
    [{ command: 'move', element, by: at(1, 0), attach: true }, 'unknown_argument'],
    [{ command: 'move', element, to: at(9, 9) }, 'column_outside_room'],
    [{ command: 'move', element: A, to: at(1, 0) }, 'unknown_argument'],
    [{ command: 'move', element: top, by: at(1, 0) }, 'wrong_element'],
    [{ command: 'move', element: door, by: at(1, 0) }, 'wrong_element'],
  ];
  for (const [command, code] of refusals) {
    const answer = await run(command);
    assert.deepEqual([answer.status, codes(answer)], ['refused', [code]], JSON.stringify(command));
  }
  assert.deepEqual(editor.getSnapshot(), before);
});

test('a column against a wall goes with it, and with its room', async () => {
  const { run, add, place, A, B, left } = await drawn();
  const element = await add({ wall: left });
  const { changed } = await run({ command: 'move_wall', wall: left, by: 0.5 });
  assert.deepEqual(changed.find(({ id }) => id === element).what, [
    { field: 'position', from: at(0.15, 1.5), to: at(-0.35, 1.5) },
  ]);
  await run({ command: 'move', element: B, by: at(3, 0) });
  await run({ command: 'move', element: A, by: at(1, 1) });
  assert.deepEqual(await place(element), at(0.65, 2.5));
});

test('a column turned on the canvas moves; a distance from its side can’t be given', async () => {
  const { run, editor, floor, place, A, left } = await drawn();
  const element = { position: at(1, 1), width: 0.3, height: 0.4, rotation: 45 };
  const create = { type: 'create_element', floorId: floor, roomId: A, collection: 'columns' };
  const { id } = editor.apply({ ...create, element }).created;
  assert.equal((await run({ command: 'move', element: id, by: at(1, 0) })).status, 'applied');
  assert.deepEqual(await place(id), at(2, 1));
  assert.equal(
    editor.getSnapshot().floors[0].rooms.find((room) => room.id === A).columns[0].rotation,
    45
  );
  const far = await run({ command: 'set_distance', element: id, from: left, length: 1 });
  assert.deepEqual(codes(far), ['length_end_fixed']);
});
