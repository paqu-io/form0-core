import test from 'node:test';
import assert from 'node:assert/strict';
import { FLOOR_ANSWERS, planByCommands, twoRooms } from './helpers/plan-commands.js';

// `set_length` and `set_distance` (2026-12-26): "this wall is 4.50 m", "the door is 1.20 m from the
// corner", as typed on the canvas. Which end stays is said as the room sees it: left or right.

const codes = (answer) => answer.issues.map(({ code }) => code);
const length = (wall, metres, more) => ({
  command: 'set_length',
  element: wall,
  length: metres,
  ...more,
});
const apart = (element, from, metres, more) => ({
  command: 'set_distance',
  element,
  from,
  length: metres,
  ...more,
});

/** `twoRooms`, with each room as [left, top, width, height] and a wall by its room and name. */
async function drawn() {
  const plan = await twoRooms();
  const rooms = async () =>
    (await plan.plan()).rooms.map((room) => [
      room.corners[0].x,
      room.corners[0].y,
      room.width,
      room.height,
    ]);
  const wall = async (room, name) =>
    (await plan.plan()).walls.find((entry) => entry.room === room && entry.name === name).id;
  const thickness = async () => (await plan.element(plan.wallOfA)).thickness;
  return { ...plan, rooms, wall, thickness };
}

test('a wall’s length moves the wall at its right end, or the end that is not kept', async () => {
  const { run, rooms, wall, A, B } = await drawn();
  const [top, bottom, far] = [await wall(A, 'W1'), await wall(A, 'W3'), await wall(B, 'W6')];
  const edits = [
    [length(far, 3.5), [0, 0, 5, 3], [5.2, 0, 4, 3.5]],
    [length(far, 3.5, { keep: 'right' }), [0, 0, 5, 3], [5.2, -0.5, 4, 3.5]],
    [length(top, 5.5), [0, 0, 5.5, 3], [5.7, 0, 3.5, 3]],
    [length(top, 5.5, { keep: 'right' }), [-0.5, 0, 5.5, 3], [5.2, 0, 4, 3]],
    // Seen from the room, the bottom wall's left end is at the plan's right.
    [length(bottom, 5.5), [-0.5, 0, 5.5, 3], [5.2, 0, 4, 3]],
  ];
  for (const [command, ...expected] of edits) {
    const answer = await run(command);
    assert.deepEqual([answer.status, answer.issues], ['applied', []], JSON.stringify(command));
    assert.deepEqual(await rooms(), expected, JSON.stringify(command));
    assert.equal(
      (await run({ command: 'inspect', element: command.element })).element.length,
      command.length
    );
    assert.equal((await run(command)).status, 'unchanged');
    await run({ command: 'undo' });
  }
});

test('a shared wall drawn away from its neighbour gets thicker, or moves whole when asked', async () => {
  const { run, rooms, wall, thickness, A, wallOfA } = await drawn();
  const top = await wall(A, 'W1');
  const by = { command: 'move_wall', wall: wallOfA, by: -0.4 };
  for (const command of [length(top, 4.6), by]) {
    await run(command);
    assert.deepEqual(await rooms(), [
      [0, 0, 4.6, 3],
      [5.2, 0, 4, 3],
    ]);
    assert.equal(await thickness(), 0.6);
    await run({ command: 'undo' });
    await run({ ...command, shared_wall: 'move_wall' });
    assert.deepEqual(await rooms(), [
      [0, 0, 4.6, 3],
      [4.8, 0, 4.4, 3],
    ]);
    assert.equal(await thickness(), 0.2);
    await run({ command: 'undo' });
  }
});

test('left and right are the room’s own, whichever way its corners were given', async () => {
  // An L, clockwise and the other way round.
  const corners = [
    { x: 0, y: 0 },
    { x: 6, y: 0 },
    { x: 6, y: 2 },
    { x: 3, y: 2 },
    { x: 3, y: 4 },
    { x: 0, y: 4 },
  ];
  for (const vertices of [corners, [...corners].reverse()]) {
    const { run, editor, plan, element } = planByCommands();
    const floorId = (await run({ command: 'add_floor', values: FLOOR_ANSWERS })).id;
    assert.equal(editor.apply({ type: 'create_room', floorId, vertices }).status, 'applied');
    const { walls } = await plan();
    assert.equal(walls.length, 6);
    for (const { id, start, end, length: before } of walls)
      for (const [keep, stays, moves] of [
        ['left', 'start', 'end'],
        ['right', 'end', 'start'],
      ]) {
        const answer = await run(length(id, before + 0.25, { keep }));
        assert.equal(answer.status, 'applied', JSON.stringify(answer.issues));
        const wall = await element(id);
        assert.deepEqual(wall[stays], { start, end }[stays]);
        assert.notDeepEqual(wall[moves], { start, end }[moves]);
        assert.equal(wall.length, before + 0.25);
        await run({ command: 'undo' });
      }
    // As are a door's offset and where a wall is split.
    const [{ id, start, end }] = walls;
    const toward = Math.sign(end.x - start.x);
    const door = (await run({ command: 'add_door', wall: id, offset: 0.25, width: 0.5 })).id;
    await run(apart(door, 'left', 0.5));
    await run({ command: 'split_wall', wall: id, offset: 1.5 });
    const [{ places }] = (await plan()).cuts;
    assert.deepEqual([places[0].x, places[0].y], [start.x + toward * 1.5, start.y]);
    assert.equal((await element(door)).sides[0].offset, 0.5);
  }
});

test('the left end moves when the right one can’t', async () => {
  // B's top right corner raised: its wall slants, and bends A's bottom side where the two part.
  const { run, editor, plan, element } = planByCommands();
  const floorId = (await run({ command: 'add_floor', values: FLOOR_ANSWERS })).id;
  const add = async (x, y) =>
    (await run({ command: 'add_room', rectangle: { x, y, width: 5, height: 3 } })).id;
  const [A, B] = [await add(0, 0), await add(3, 3.2)];
  const corner = editor.getSnapshot().floors[0].rooms[1].vertices.find(({ x }) => x === 8);
  const point = { x: 8, y: 2.6 };
  const raised = { type: 'move_corner', floorId, roomId: B, vertexId: corner.id, point };
  assert.equal(editor.apply(raised).status, 'applied');

  const slanted = (await plan()).walls.find(
    ({ room, sharedWith }) => room === A && sharedWith.includes(B)
  );
  const target = Number((slanted.length + 0.2).toFixed(6));
  const left = await run(length(slanted.id, target, { keep: 'left' }));
  assert.deepEqual([left.status, codes(left)], ['refused', ['length_end_fixed']]);
  const answer = await run(length(slanted.id, target));
  assert.equal(answer.status, 'applied', JSON.stringify(answer.issues));
  const after = await element(slanted.id);
  assert.ok(Math.abs(after.length - target) < 0.0005, `${after.length} is not ${target}`);
  assert.deepEqual(after.end, slanted.end);
});

test('a wall that is a part of its side takes the whole side’s length, once that is said', async () => {
  const { run, plan, wall, A } = await drawn();
  const bottom = await wall(A, 'W3');
  await run({ command: 'split_wall', wall: bottom, offset: 2 });
  const parts = (await plan()).walls.filter(
    ({ room, start, end }) => room === A && start.y === 3 && end.y === 3
  );
  assert.deepEqual(
    parts.map((part) => part.length),
    [2, 3]
  );
  const refused = await run(length(parts[0].id, 2.5));
  assert.deepEqual([refused.status, codes(refused)], ['refused', ['part_of_side']]);
  assert.deepEqual(refused.issues[0].side, { length: 5, walls: parts.map(({ id }) => id) });
  const whole = await run(length(parts[0].id, 5.5, { whole_side: true }));
  assert.equal(whole.status, 'applied');
  const after = (await plan()).walls.filter(({ id }) => parts.some((part) => part.id === id));
  assert.deepEqual(
    after.map((part) => part.length),
    [2, 3.5]
  );
});

test('a door goes to a distance from either end of its wall, as its room sees it', async () => {
  const { run, plan, A, B, wallOfA, wallOfB } = await drawn();
  const { id: door } = await run({ command: 'add_door', wall: wallOfA, offset: 0.3, width: 0.8 });
  const fromA = { room: A };
  // From A's left end and from B's, along the 3 m wall.
  const offsets = async () => (await plan()).doors[0].sides.map(({ offset }) => offset);
  assert.equal((await run(apart(door, 'left', 0.5, fromA))).status, 'applied');
  assert.deepEqual(await offsets(), [0.5, 1.7]);
  await run(apart(door, 'right', 0.4, fromA));
  assert.deepEqual(await offsets(), [1.8, 0.4]);
  await run(apart(door, 'right', 0.5, { room: B }));
  assert.deepEqual(await offsets(), [0.5, 1.7]);
  await run(apart(`${wallOfB}:${door}`, 'right', 0.6));
  assert.deepEqual(await offsets(), [0.6, 1.6]);
  // Against the end, and away from it again.
  for (const [distance, expected] of [
    [0, [2.2, 0]],
    [0.3, [1.9, 0.3]],
  ]) {
    await run(apart(door, 'right', distance, fromA));
    assert.deepEqual(await offsets(), expected);
  }
  assert.equal((await run(apart(door, 'right', 0.3, fromA))).status, 'unchanged');
  const either = await run(apart(door, 'left', 0.5));
  assert.deepEqual([either.status, codes(either)], ['refused', ['choose_side']]);
  assert.deepEqual(either.issues[0].rooms.toSorted(), [A, B].toSorted());
});

test('on a wall that was split, a door is measured from the ends of its own part', async () => {
  const { run, plan, wall, element, A } = await drawn();
  await run({ command: 'split_wall', wall: await wall(A, 'W3'), offset: 2 });
  const parts = (await plan()).walls.filter(
    ({ room, start, end }) => room === A && start.y === 3 && end.y === 3
  );
  for (const part of parts) {
    const { id } = await run({ command: 'add_door', wall: part.id, offset: 0.1, width: 0.7 });
    await run(apart(id, 'left', 0.4));
    assert.equal((await element(id)).sides[0].offset, 0.4);
    await run(apart(id, 'right', 0.4));
    const expected = Number((part.length - 0.7 - 0.4).toFixed(6));
    assert.equal((await element(id)).sides[0].offset, expected);
  }
});

test('a window goes to a distance from a door, on the side of it where it stands', async () => {
  const { run, plan, wall, A, wallOfA, wallOfB } = await drawn();
  const door = (await run({ command: 'add_door', wall: wallOfA, offset: 1, width: 0.8 })).id;
  const window = (await run({ command: 'add_window', wall: wallOfA, offset: 2.2, width: 0.5 })).id;
  const offsets = async () => {
    const { doors, windows } = await plan();
    const { sides } = doors.find(({ id }) => id === door);
    return [sides[0].offset, windows[0].sides[0].offset];
  };
  await run(apart(window, door, 0.1));
  assert.deepEqual(await offsets(), [1, 1.9]);
  // The one named moves; no room has to be said, since the distance is the same from both.
  await run(apart(door, `${wallOfB}:${window}`, 0.3));
  assert.deepEqual(await offsets(), [0.8, 1.9]);
  await run(apart(door, window, 0));
  assert.deepEqual(await offsets(), [1.1, 1.9]);
  await run(apart(door, window, 0.2));
  assert.deepEqual(await offsets(), [0.9, 1.9]);

  const elsewhere = (await run({ command: 'add_door', wall: await wall(A, 'W1') })).id;
  const refusals = [
    [apart(door, elsewhere, 0.5), 'length_ends_apart'],
    [apart(door, `${wallOfA}:${door}`, 0.5), 'wrong_element'],
    [apart(door, wallOfA, 0.5), 'wrong_element'],
    [apart(wallOfA, 'left', 0.5), 'wrong_element'],
    [apart(door, 'left', 2.8, { room: A }), 'opening_outside_wall'],
    [apart(door, 'left', -1, { room: A }), 'invalid_argument'],
    [length(door, 1), 'wrong_element'],
    [length(wallOfA, 0), 'invalid_argument'],
    [length(wallOfA, 4, { keep: 'middle' }), 'invalid_argument'],
  ];
  for (const [command, code] of refusals) {
    const answer = await run(command);
    assert.deepEqual([answer.status, codes(answer)], ['refused', [code]], JSON.stringify(command));
  }
  assert.deepEqual(await offsets(), [0.9, 1.9]);
});

test('a wall made too short for its door asks before the door goes', async () => {
  const { run, editor, wallOfA } = await drawn();
  await run({ command: 'add_door', wall: wallOfA, offset: 1.5, width: 0.9 });
  const before = editor.getSnapshot();
  const asked = await run(length(wallOfA, 2));
  assert.equal(asked.status, 'needs_answer');
  assert.deepEqual(editor.getSnapshot(), before);
  const { id: question } = asked.question;
  const done = await run({ command: 'answer', question, choice: 'remove-openings' });
  assert.deepEqual([done.status, done.removed[0].kind], ['applied', 'door']);
  await run({ command: 'undo' });
  assert.deepEqual(editor.getSnapshot(), before);
});
