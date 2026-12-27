import test from 'node:test';
import assert from 'node:assert/strict';
import { FLOOR_ANSWERS, planByCommands, twoRooms } from './helpers/plan-commands.js';

// Beams by commands (2026-12-26): across a room, or along a wall.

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
  const add = async (start, end, more) =>
    (await plan.run({ command: 'add_beam', room: plan.A, start, end, ...more })).id;
  const ends = async (id) => {
    const { start, end } = await plan.element(id);
    return [start.x, start.y, end.x, end.y];
  };
  return { ...plan, ...wallsOfA, add, ends };
}

test('a beam is added across a room, read, moved whole and by one end, and removed', async () => {
  const { run, editor, element, A } = await drawn();
  const before = editor.getSnapshot();
  const across = { command: 'add_beam', room: A, start: at(1, 1), end: at(4, 1) };
  const added = await run({ ...across, width: '20 cm' });
  assert.equal(added.status, 'applied', JSON.stringify(added.issues));
  const { id } = added;
  assert.deepEqual(added.created, [{ kind: 'beam', id, name: 'B#1', room: A }]);
  const { floor, ...beam } = await element(id);
  assert.deepEqual(beam, {
    kind: 'beam',
    id,
    room: A,
    name: 'B#1',
    start: at(1, 1),
    end: at(4, 1),
    length: 3,
    width: 0.2,
    depth: 0.3,
  });
  const { fields } = await run({ command: 'inspect', what: 'fields', element: id });
  assert.equal(fields.find(({ field }) => field === 'beam_underside').value, 2.7);

  const moved = await run({ command: 'move', element: id, by: at(0, 0.5) });
  assert.deepEqual(moved.changed[0].what, [
    { field: 'start', from: at(1, 1), to: at(1, 1.5) },
    { field: 'end', from: at(4, 1), to: at(4, 1.5) },
  ]);
  const end = { command: 'move_end', element: id };
  const longer = await run({ ...end, end: 'end', by: at(1, 0) });
  assert.deepEqual(longer.changed[0].what, [
    { field: 'end', from: at(4, 1.5), to: at(5, 1.5) },
    { field: 'length', from: 3, to: 4 },
  ]);
  await run({ ...end, end: 'start', to: at(1, 2.5) });
  assert.deepEqual((await element(id)).start, at(1, 2.5));
  assert.ok(/"beam_length_\w+":4.12\d*,/.test(JSON.stringify(editor.getRecord())));
  const gone = await run({ command: 'remove', element: id });
  assert.deepEqual(gone.removed, [{ kind: 'beam', id, name: 'B#1', room: A }]);
  for (let step = 0; step < 5; step += 1) await run({ command: 'undo' });
  assert.deepEqual(editor.getSnapshot(), before);
});

test('a beam’s length: its start stays, or the end that is kept or rests on a wall', async () => {
  const { run, add, ends } = await drawn();
  const length = (element, metres, keep) =>
    run({ command: 'set_length', element, length: metres, keep });
  const free = await add(at(1, 1), at(3, 1));
  await length(free, 2.5);
  assert.deepEqual(await ends(free), [1, 1, 3.5, 1]);
  await length(free, 2, 'end');
  assert.deepEqual(await ends(free), [1.5, 1, 3.5, 1]);
  const onTheRight = await add(at(3, 2), at(5, 2));
  await length(onTheRight, 3);
  assert.deepEqual(await ends(onTheRight), [2, 2, 5, 2]);

  const across = await add(at(0, 2.5), at(5, 2.5));
  assert.deepEqual(codes(await length(across, 3)), ['length_end_fixed']);
  assert.deepEqual(codes(await length(onTheRight, 2, 'start')), ['length_end_fixed']);
  assert.deepEqual(codes(await length(free, 9)), ['beam_outside_room']);
  const wrong = await length(free, 2, 'left');
  assert.deepEqual(
    [codes(wrong), wrong.issues[0].choices],
    [['invalid_argument'], ['start', 'end']]
  );
  const whole = { command: 'set_length', element: free, length: 2, whole_side: true };
  assert.deepEqual(codes(await run(whole)), ['unknown_argument']);
});

test('a beam’s distance from a wall: its side along the wall, or its nearer end', async () => {
  const { run, add, ends, top, bottom, left, right, wallOfB } = await drawn();
  const go = (element, from, length) => run({ command: 'set_distance', element, from, length });
  // From wall to wall: whole, 15 cm wide, from the nearer wall and from the farther one.
  const across = await add(at(0, 1), at(5, 1));
  await go(across, top, 0.5);
  assert.deepEqual(await ends(across), [0, 0.575, 5, 0.575]);
  await go(across, bottom, 0.5);
  assert.deepEqual(await ends(across), [0, 2.425, 5, 2.425]);
  // One end rests on the right wall: the other one moves.
  await go(across, left, 1);
  assert.deepEqual(await ends(across), [1, 2.425, 5, 2.425]);
  // Neither rests on anything: it moves whole.
  const free = await add(at(1, 1), at(3, 1));
  await go(free, right, 0.5);
  assert.deepEqual(await ends(free), [2.5, 1, 4.5, 1]);

  assert.deepEqual(codes(await go(free, 'left', 1)), ['needs_wall']);
  assert.deepEqual(codes(await go(free, wallOfB, 1)), ['wrong_room']);
  assert.deepEqual(codes(await go(free, top, 2.9)), ['beam_outside_room']);
});

test('between walls that slope, a beam moved along slides on them', async () => {
  const { run, element } = planByCommands();
  await run({ command: 'add_floor', values: FLOOR_ANSWERS });
  // Its left wall goes in by 1 m over its 4 m.
  const corners = [at(0, 0), at(6, 0), at(6, 4), at(1, 4)];
  const { id: room } = await run({ command: 'add_room', corners });
  const top = (await element(room)).walls.find(({ start, end }) => start.y + end.y === 0).id;
  const across = { command: 'add_beam', room, start: at(0.5, 2), end: at(6, 2), width: 0.2 };
  const { id } = await run(across);
  assert.equal(
    (await run({ command: 'set_distance', element: id, from: top, length: 0.9 })).status,
    'applied'
  );
  const { start, end } = await element(id);
  assert.deepEqual([start, end], [at(0.25, 1), at(6, 1)]);
});

test('a beam along a wall: all of it, or from its left end as the room sees it', async () => {
  const { run, element, A, B, wallOfA, wallOfB, left } = await drawn();
  const add = async (more) => {
    const answer = await run({ command: 'add_wall_beam', ...more });
    assert.equal(answer.status, 'applied', JSON.stringify(answer.issues));
    return element(answer.id);
  };
  const whole = await add({ wall: left });
  assert.deepEqual(
    [whole.kind, whole.name, whole.length, whole.width, whole.depth, whole.underside],
    ['wall_beam', 'B#1', 3, 0.2, 0.3, 2.7]
  );
  assert.equal(whole.sides[0].offset, 0);
  // On a wall two rooms share, each counts from its own left end.
  const size = { offset: 0.5, length: 1, width: 0.1, depth: 0.2, underside: 2 };
  const offsets = ({ sides }) => [A, B].map((id) => sides.find(({ room }) => room === id).offset);
  const seenFromA = await add({ wall: wallOfA, ...size });
  assert.deepEqual(offsets(seenFromA), [0.5, 1.5]);
  assert.deepEqual([seenFromA.width, seenFromA.depth, seenFromA.underside], [0.1, 0.2, 2]);
  await run({ command: 'undo' });
  assert.deepEqual(offsets(await add({ wall: wallOfB, ...size })), [1.5, 0.5]);
  await run({ command: 'undo' });
  // Up to the right end, its top at the wall's.
  const rest = await add({ wall: wallOfB, offset: 1, depth: 0.5 });
  assert.deepEqual([rest.length, rest.underside, offsets(rest)], [2, 2.5, [0, 1]]);

  const before = await element(left);
  const refusals = [
    [{ wall: left, offset: 1, length: 4 }, 'wall_beam_outside_wall'],
    [{ wall: left, offset: 5 }, 'wall_beam_outside_wall'],
    [{ wall: left, underside: 2.9 }, 'beam_above_wall'],
    [{ wall: A }, 'wrong_element'],
    [{}, 'missing_argument'],
  ];
  for (const [more, code] of refusals)
    assert.deepEqual(codes(await run({ command: 'add_wall_beam', ...more })), [code], code);
  assert.deepEqual(await element(left), before);
});

test('what a beam can’t do is refused, and nothing is done', async () => {
  const { run, editor, add, A, top } = await drawn();
  const element = await add(at(1, 1), at(3, 1));
  const before = editor.getSnapshot();
  const fromHere = { command: 'add_beam', room: A, start: at(1, 2) };
  const refusals = [
    [fromHere, 'missing_argument'],
    [{ ...fromHere, end: at(9, 2) }, 'beam_outside_room'],
    [{ ...fromHere, end: at(1, 2) }, 'invalid_length'],
    [{ ...fromHere, end: at(2, 2), depth: 0 }, 'invalid_argument'],
    [{ command: 'move', element, to: at(1, 0) }, 'unknown_argument'],
    [{ command: 'move', element, by: at(9, 0) }, 'beam_outside_room'],
    [{ command: 'move_end', element, by: at(1, 0) }, 'missing_argument'],
    [{ command: 'move_end', element, end: 'left', by: at(1, 0) }, 'invalid_argument'],
    [{ command: 'move_end', element, end: 'end', by: at(1, 0), to: at(1, 0) }, 'choose_argument'],
    [{ command: 'move_end', element, end: 'end', to: at(1, 1) }, 'invalid_length'],
    [{ command: 'move_end', element: top, end: 'end', to: at(1, 1) }, 'wrong_element'],
    [{ command: 'set_length', element: top, length: 2, keep: 'start' }, 'invalid_argument'],
  ];
  for (const [command, code] of refusals) {
    const answer = await run(command);
    assert.deepEqual([answer.status, codes(answer)], ['refused', [code]], JSON.stringify(command));
  }
  assert.deepEqual(editor.getSnapshot(), before);
});
