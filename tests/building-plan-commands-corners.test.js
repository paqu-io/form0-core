import test from 'node:test';
import assert from 'node:assert/strict';
import { FLOOR_ANSWERS, planByCommands, twoRooms } from './helpers/plan-commands.js';

// A room's corner by commands (2026-12-27): named by a wall and the end of it that is there.

const codes = ({ issues }) => issues.map(({ code }) => code);
const at = (x, y) => ({ x, y });

/** Rooms A (5 × 3 m, from 0, 0) and B, with A's walls by where they are. */
async function drawn() {
  const plan = await twoRooms();
  const { walls } = await plan.element(plan.A);
  const along = (axis, value) =>
    walls.find(({ start, end }) => start[axis] === value && end[axis] === value).id;
  const corners = async (id) =>
    (await plan.plan()).rooms.find((room) => room.id === id).corners.map(({ x, y }) => [x, y]);
  const move = (wall, end, more) => plan.run({ command: 'move_corner', wall, end, ...more });
  return { ...plan, top: along('y', 0), bottom: along('y', 3), left: along('x', 0), corners, move };
}

test('a corner moves with its two walls, by either of them, and back', async () => {
  const { run, editor, move, corners, top, bottom, left, A } = await drawn();
  const before = editor.getSnapshot();
  // Seen from the room, the top wall's left end and the left wall's right end are one corner.
  const moved = await move(top, 'left', { by: at(-0.5, -0.4) });
  assert.equal(moved.status, 'applied', JSON.stringify(moved.issues));
  assert.deepEqual(await corners(A), [
    [-0.5, -0.4],
    [5, 0],
    [5, 3],
    [0, 3],
  ]);
  // Where it was and is now, on both walls.
  const told = (id) => moved.changed.find((entry) => entry.id === id).what[0];
  assert.deepEqual(told(top), { field: 'start', from: at(0, 0), to: at(-0.5, -0.4) });
  assert.deepEqual(told(left), { field: 'end', from: at(0, 0), to: at(-0.5, -0.4) });
  // Their other ends, a rounding away from where they were, aren't told.
  const places = ({ what }) =>
    what.map(({ field }) => field).filter((f) => /^(start|end)$/.test(f));
  assert.deepEqual(moved.changed.filter(({ kind }) => kind === 'wall').map(places), [
    ['start'],
    ['end'],
  ]);
  await move(left, 'right', { to: at(0, 0) });
  assert.deepEqual(await corners(A), [
    [0, 0],
    [5, 0],
    [5, 3],
    [0, 3],
  ]);
  // The bottom wall's left end is at the plan's right, its right end at the plan's left.
  await move(bottom, 'right', { by: at(0, 0.5) });
  assert.deepEqual((await corners(A)).at(-1), [0, 3.5]);
  for (let step = 0; step < 3; step += 1) await run({ command: 'undo' });
  assert.deepEqual(editor.getSnapshot(), before);
});

test('in a room drawn anticlockwise, left and right are as the room sees them too', async () => {
  const { run, plan, element } = planByCommands();
  await run({ command: 'add_floor', values: FLOOR_ANSWERS });
  const corners = [at(0, 0), at(0, 3), at(4, 3), at(4, 0)];
  const { id: room } = await run({ command: 'add_room', corners });
  const top = (await element(room)).walls.find(({ start, end }) => start.y + end.y === 0);
  assert.deepEqual([top.start, top.end], [at(0, 0), at(4, 0)]);
  await run({ command: 'move_corner', wall: top.id, end: 'right', to: at(5, 0) });
  const [{ corners: now }] = (await plan()).rooms;
  assert.ok(now.some(({ x, y }) => x === 5 && y === 0));
  assert.ok(!now.some(({ x, y }) => x === 4 && y === 0));
});

test('at a split, a room’s wall bends', async () => {
  const { run, move, corners, top, A, plan } = await drawn();
  await run({ command: 'split_wall', wall: top, offset: 2 });
  const parts = (await plan()).walls.filter(
    ({ room, start, end }) => room === A && !(start.y + end.y)
  );
  const right = parts.find(({ start }) => start.x === 2).id;
  await move(right, 'left', { by: at(0, -0.5) });
  assert.deepEqual((await corners(A)).slice(0, 3), [
    [0, 0],
    [2, -0.5],
    [5, 0],
  ]);
});

test('where a neighbour’s wall only touches this one, there is no corner to move', async () => {
  const { move, corners, plan, bottom, A } = await drawn();
  // Room A goes down past B: its right wall is in two, the lower part A's alone.
  await move(bottom, 'left', { to: at(5, 4) });
  assert.equal((await corners(A)).length, 5);
  const alone = (await plan()).walls.find(
    ({ room, start }) => room === A && start.x === 5 && start.y === 3
  );
  const refused = await move(alone.id, 'left', { by: at(0, 0.2) });
  assert.deepEqual([refused.status, codes(refused)], ['refused', ['no_corner']]);
  assert.equal((await move(alone.id, 'right', { by: at(0, -0.2) })).status, 'applied');
  assert.deepEqual((await corners(A))[3], [5, 3.8]);
});

test('a corner that would cut a door asks first, and what can’t be done is refused', async () => {
  const { run, editor, move, element, top, left, A } = await drawn();
  const { id: door } = await run({ command: 'add_door', wall: left, offset: 0.05, width: 0.9 });
  const before = editor.getSnapshot();
  const asked = await move(left, 'left', { by: at(0, -0.5) });
  assert.equal(asked.status, 'needs_answer');
  const answer = { command: 'answer', question: asked.question.id };
  await run({ ...answer, choice: 'cancel' });
  assert.deepEqual(editor.getSnapshot(), before);

  const refusals = [
    [{ wall: top, end: 'left' }, 'choose_argument'],
    [{ wall: top, end: 'start', by: at(1, 0) }, 'invalid_argument'],
    [{ wall: top, end: 'left', to: at(6, 5) }, 'invalid_room_geometry'],
    [{ wall: A, end: 'left', by: at(1, 0) }, 'wrong_element'],
    [{ wall: door, end: 'left', by: at(1, 0) }, 'wrong_element'],
    [{ end: 'left', by: at(1, 0) }, 'missing_argument'],
  ];
  for (const [more, code] of refusals)
    assert.deepEqual(codes(await run({ command: 'move_corner', ...more })), [code], code);
  assert.equal((await move(top, 'left', { by: at(0, 0) })).status, 'unchanged');
  assert.deepEqual(editor.getSnapshot(), before);
  assert.equal((await element(door)).sides[0].offset, 0.05);
});
