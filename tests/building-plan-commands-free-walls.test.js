import test from 'node:test';
import assert from 'node:assert/strict';
import { twoRooms } from './helpers/plan-commands.js';

// Free walls by commands (2026-12-26): walls inside a room, by their middle line.

const codes = ({ issues }) => issues.map(({ code }) => code);
const at = (x, y) => ({ x, y });

/** Rooms A (5 × 3 m, from 0, 0) and B, with A's walls by where they are. */
async function drawn() {
  const plan = await twoRooms();
  const { walls } = await plan.element(plan.A);
  const along = (axis, value) =>
    walls.find(({ start, end }) => start[axis] === value && end[axis] === value).id;
  const wallsOfA = { top: along('y', 0), left: along('x', 0), right: along('x', 5) };
  const add = async (start, end) =>
    (await plan.run({ command: 'add_free_wall', room: plan.A, start, end })).id;
  const ends = async (id) => {
    const { start, end } = await plan.element(id);
    return [start.x, start.y, end.x, end.y];
  };
  /** Its two parts and the split. */
  const split = async (id, offset) => {
    await plan.run({ command: 'split_wall', wall: id, offset });
    const { cuts, walls: all } = await plan.plan();
    const free = all.filter((wall) => wall.free).map((wall) => wall.id);
    return [id, free.find((other) => other !== id), cuts[0]];
  };
  return { ...plan, ...wallsOfA, add, ends, split };
}

test('a free wall is added, read, moved whole and by one end, and removed', async () => {
  const { run, editor, element, plan, A } = await drawn();
  const before = editor.getSnapshot();
  const added = await run({ command: 'add_free_wall', room: A, start: at(3, 1), end: at(3, 2.5) });
  assert.equal(added.status, 'applied', JSON.stringify(added.issues));
  const { id } = added;
  const { name } = added.created[0];
  assert.deepEqual(added.created, [{ kind: 'free_wall', id, name, room: A }]);
  const { floor, ...wall } = await element(id);
  assert.deepEqual(wall, {
    kind: 'free_wall',
    id,
    room: A,
    name,
    start: at(3, 1),
    end: at(3, 2.5),
    length: 1.5,
    thickness: 0.2,
    height: 3,
    sharedWith: [],
    free: true,
    doors: [],
    windows: [],
    wallBeams: [],
  });
  assert.ok((await plan()).walls.some((one) => one.id === id));

  const moved = await run({ command: 'move', element: id, by: at(-0.5, 0) });
  assert.deepEqual(moved.changed[0].what, [
    { field: 'start', from: at(3, 1), to: at(2.5, 1) },
    { field: 'end', from: at(3, 2.5), to: at(2.5, 2.5) },
  ]);
  const longer = await run({ command: 'move_end', element: id, end: 'end', by: at(0, 0.5) });
  assert.deepEqual(longer.changed[0].what, [
    { field: 'end', from: at(2.5, 2.5), to: at(2.5, 3) },
    { field: 'length', from: 1.5, to: 2 },
  ]);
  const set = await run({ command: 'set', element: id, values: { wall_thickness: 0.1 } });
  assert.equal(set.status, 'applied', JSON.stringify(set.issues));
  const gone = await run({ command: 'remove', element: id });
  assert.deepEqual(gone.removed, [{ kind: 'free_wall', id, name, room: A }]);
  for (let step = 0; step < 5; step += 1) await run({ command: 'undo' });
  assert.deepEqual(editor.getSnapshot(), before);
});

test('a free wall takes a length, and a distance from a wall of its room', async () => {
  const { run, add, ends, top, left, right } = await drawn();
  const id = await add(at(3, 1), at(3, 2));
  const length = (metres, keep) =>
    run({ command: 'set_length', element: id, length: metres, keep });
  await length(1.5);
  assert.deepEqual(await ends(id), [3, 1, 3, 2.5]);
  await length(1, 'end');
  assert.deepEqual(await ends(id), [3, 1.5, 3, 2.5]);
  const wrong = await length(1, 'left');
  assert.deepEqual(
    [codes(wrong), wrong.issues[0].choices],
    [['invalid_argument'], ['start', 'end']]
  );

  // To its side, 10 cm from its middle line.
  const go = (from, metres) => run({ command: 'set_distance', element: id, from, length: metres });
  await go(left, 1);
  assert.deepEqual(await ends(id), [1.1, 1.5, 1.1, 2.5]);
  await go(right, 1);
  assert.deepEqual(await ends(id), [3.9, 1.5, 3.9, 2.5]);
  await go(top, 0.5);
  assert.deepEqual(await ends(id), [3.9, 0.5, 3.9, 1.5]);
  assert.deepEqual(codes(await go('start', 1)), ['needs_wall']);
  assert.deepEqual(codes(await go(id, 1)), ['needs_wall']);

  const across = await add(at(2, 0), at(2, 3));
  assert.deepEqual(codes(await run({ command: 'set_length', element: across, length: 1 })), [
    'length_end_fixed',
  ]);
});

test('a door on a free wall goes by its start and end, and to a distance from another', async () => {
  const { run, add, element } = await drawn();
  const wall = await add(at(3, 0.2), at(3, 2.8));
  const { id: door } = await run({ command: 'add_door', wall, width: 0.8, offset: 0.4 });
  const { id: window } = await run({ command: 'add_window', wall, width: 0.5, offset: 1.6 });
  const offset = async (id) => (await element(id)).sides[0].offset;
  assert.equal((await element(door)).sides[0].free, true);
  const go = async (id, from, length) => {
    const answer = await run({ command: 'set_distance', element: id, from, length });
    assert.equal(answer.status, 'applied', JSON.stringify(answer.issues));
    return offset(id);
  };
  assert.equal(await go(door, 'start', 0.2), 0.2);
  assert.equal(await go(window, 'end', 0.3), 1.8);
  assert.equal(await go(door, window, 0.5), 0.5);
  assert.equal(await go(window, door, 0.4), 1.7);

  const refused = [
    [{ element: door, from: 'left', length: 1 }, 'invalid_argument'],
    [{ element: door, from: door, length: 1 }, 'wrong_element'],
    [{ element: door, from: 'start', length: 2.4 }, 'opening_outside_wall'],
    [{ element: door, from: window, length: 1.2 }, 'opening_outside_wall'],
  ];
  for (const [command, code] of refused)
    assert.deepEqual(codes(await run({ command: 'set_distance', ...command })), [code], code);
  assert.equal(await offset(door), 0.5);
});

test('from a wall of the room, a door goes by left and right, not start and end', async () => {
  const { run, add, top } = await drawn();
  const { id: door } = await run({ command: 'add_door', wall: top, width: 0.8 });
  const wall = await add(at(3, 1), at(3, 2.8));
  const { id: inside } = await run({ command: 'add_door', wall, width: 0.8 });
  const from = async (name) =>
    run({ command: 'set_distance', element: door, from: name, length: 1 });
  const wrong = await from('start');
  assert.deepEqual(
    [codes(wrong), wrong.issues[0].choices],
    [['invalid_argument'], ['left', 'right']]
  );
  assert.deepEqual(codes(await from(inside)), ['length_ends_apart']);
  const other = { command: 'set_distance', element: inside, from: door, length: 1 };
  assert.deepEqual(codes(await run(other)), ['length_ends_apart']);
});

test('at a split, moving an end bends the wall to the point asked, for both parts', async () => {
  const { run, add, ends, split, plan, element, A } = await drawn();
  const wall = await add(at(3, 0.5), at(3, 2.5));
  const [first, second, cut] = await split(wall, 1);
  assert.deepEqual(cut.places, [{ room: A, ...at(3, 1.5) }]);
  const { id: door } = await run({ command: 'add_door', wall: second, width: 0.6, offset: 0.2 });

  const bent = await run({ command: 'move_end', element: first, end: 'end', to: at(3.6, 1.5) });
  assert.equal(bent.status, 'applied', JSON.stringify(bent.issues));
  assert.deepEqual(await ends(first), [3, 0.5, 3.6, 1.5]);
  assert.deepEqual(await ends(second), [3.6, 1.5, 3, 2.5]);
  assert.deepEqual((await plan()).cuts[0].places, [{ room: A, ...at(3.6, 1.5) }]);
  // From where it is shown, and from the other part.
  await run({ command: 'move_end', element: second, end: 'start', by: at(-0.2, 0.1) });
  assert.deepEqual(await ends(first), [3, 0.5, 3.4, 1.6]);
  // A door there still goes by the wall's start.
  const near = { command: 'set_distance', element: door, from: 'start', length: 0.1 };
  assert.equal((await run(near)).status, 'applied');
  assert.equal((await element(door)).sides[0].offset, 0.1);

  // What core doesn't do to a bent wall.
  const refused = [
    [{ command: 'set_length', element: first, length: 1 }, 'length_end_fixed'],
    [{ command: 'move', element: first, by: at(0.5, 0) }, 'partition_alignment'],
    [{ command: 'rejoin_wall', cut: cut.id }, 'cut_not_aligned'],
  ];
  for (const [command, code] of refused) assert.deepEqual(codes(await run(command)), [code]);
  // Back in line, its parts are one again.
  await run({ command: 'move_end', element: first, end: 'end', to: at(3, 1.5) });
  assert.equal((await run({ command: 'rejoin_wall', cut: cut.id })).status, 'applied');
  assert.deepEqual(await ends(wall), [3, 0.5, 3, 2.5]);
});

test('a free wall goes with what is on it, and one part of it alone', async () => {
  const { run, add, split, editor, element, A } = await drawn();
  const wall = await add(at(3, 0.5), at(3, 2.5));
  const { id: door } = await run({ command: 'add_door', wall, width: 0.6, offset: 1.2 });
  const { id: beam } = await run({ command: 'add_wall_beam', wall });
  assert.deepEqual(
    (await element(wall)).doors.map(({ id }) => id),
    [door]
  );
  assert.deepEqual(
    (await element(A)).doors.map(({ id }) => id),
    [door]
  );
  const before = editor.getSnapshot();
  const gone = await run({ command: 'remove', element: wall });
  assert.equal(gone.status, 'applied', JSON.stringify(gone.issues));
  assert.deepEqual(gone.removed.map(({ id }) => id).sort(), [wall, door, beam].sort());
  await run({ command: 'undo' });
  assert.deepEqual(editor.getSnapshot(), before);
  await run({ command: 'remove', element: beam });
  const [first, second] = await split(wall, 1);
  const part = await run({ command: 'remove', element: first });
  assert.equal(part.status, 'applied', JSON.stringify(part.issues));
  assert.deepEqual(
    (await element(second)).doors.map(({ id }) => id),
    [door]
  );
});

test('what a free wall can’t do is refused, and nothing is done', async () => {
  const { run, editor, add, A, top } = await drawn();
  const element = await add(at(3, 1), at(3, 2));
  const before = editor.getSnapshot();
  const from = { command: 'add_free_wall', room: A, start: at(1, 1) };
  const refusals = [
    [from, 'missing_argument'],
    [{ ...from, end: at(1, 1) }, 'invalid_length'],
    [{ ...from, end: at(9, 1) }, 'free_wall_outside_room'],
    [{ command: 'move_wall', wall: element, by: 1 }, 'free_wall', 'move'],
    [{ command: 'move', element: top, by: at(1, 0) }, 'room_wall', 'move_wall'],
    [{ command: 'move', element, by: at(9, 0) }, 'free_wall_outside_room'],
    [{ command: 'move_end', element, end: 'end', to: at(3, 1) }, 'invalid_length'],
    [{ command: 'move_end', element: top, end: 'end', to: at(3, 1) }, 'room_wall', 'move_corner'],
    [{ command: 'move_corner', wall: element, end: 'left', to: at(3, 1) }, 'free_wall', 'move_end'],
    [{ command: 'add_column', wall: element }, 'wrong_element'],
    [{ command: 'remove', element: top }, 'boundary_row_required'],
  ];
  for (const [command, code, use] of refusals) {
    const answer = await run(command);
    assert.deepEqual([answer.status, codes(answer)], ['refused', [code]], JSON.stringify(command));
    if (use) assert.equal(answer.issues[0].use, use);
  }
  assert.deepEqual(editor.getSnapshot(), before);
});
