import test from 'node:test';
import assert from 'node:assert/strict';
import { FLOOR_ANSWERS, planByCommands, twoRooms } from './helpers/plan-commands.js';
import { planChanges } from '../src/building-plan/commands/plan-changes.js';

// Rooms of any shape by their corners, removing a room or a floor, and what is left to fix before
// the plan is saved (2026-12-26).

const codes = ({ issues }) => issues.map(({ code }) => code);
const count = (list, kind) => list.filter((entry) => entry.kind === kind).length;
const at = (...places) => places.map(([x, y]) => ({ x, y }));
const set = (element, values) => ({ command: 'set', element, values });

/** A record without its rows' ids: a row undo brings back is a new one, with the same answers. */
const answersIn = (record) =>
  JSON.parse(JSON.stringify(record, (key, value) => (key === 'id' ? undefined : value)));

/** An L, 5 × 4 m with 3 × 2 m cut off its lower left; clockwise as drawn, y down. */
const L = at([0, 0], [5, 0], [5, 4], [3, 4], [3, 2], [0, 2]);

async function onAFloor(options) {
  const drawn = planByCommands(options);
  const floor = (await drawn.run({ command: 'add_floor', values: FLOOR_ANSWERS })).id;
  return { ...drawn, floor };
}

test('a room of any shape is added by its corners, given either way round', async () => {
  for (const corners of [L, [...L].reverse(), [...L, L[0]]]) {
    const { run, element } = await onAFloor();
    const values = { room_name: 'kitchen' };
    const added = await run({ command: 'add_room', corners, values });
    assert.equal(added.status, 'applied', JSON.stringify(added.issues));
    assert.deepEqual([count(added.created, 'room'), count(added.created, 'wall')], [1, 6]);
    const room = await element(added.id);
    assert.deepEqual([room.name, room.width, room.height, room.area], ['Kitchen', 5, 4, 14]);
    assert.equal(room.corners.length, 6);
    // Each wall left to right as the room sees it: its top one from x 0, whichever way was given.
    const top = room.walls.find(({ start, end }) => start.y === 0 && end.y === 0);
    assert.deepEqual([top.start.x, top.end.x], [0, 5]);
  }
});

test('walls that slope, and a corner that is none', async () => {
  const { run, element } = await onAFloor();
  const sloped = await run({ command: 'add_room', corners: at([0, 0], [4, 1], [3, 5], [0, 4]) });
  assert.equal((await element(sloped.id)).walls.length, 4);
  // A point along a straight wall makes no corner.
  const corners = at([10, 0], [12, 0], [14, 0], [14, 3], [10, 3]);
  const straight = await run({ command: 'add_room', corners });
  assert.equal((await element(straight.id)).walls.length, 4);
});

test('a room by corners sits against its neighbour when asked, as a rectangle does', async () => {
  const { run, element } = await onAFloor();
  await run({ command: 'add_room', rectangle: { x: 0, y: 0, width: 5, height: 3 } });
  const corners = L.map(({ x, y }) => ({ x: x + 5.3, y }));
  const near = await run({ command: 'add_room', corners, attach: true });
  const room = await element(near.id);
  assert.equal(room.x, 5.2);
  assert.ok(room.walls.some(({ sharedWith }) => sharedWith.length === 1));
});

test('a room that touches its neighbour sits against it when asked: 5 m, and then 5 m on', async () => {
  const { run, element } = await onAFloor();
  const rectangle = { x: 0, y: 0, width: 5, height: 4 };
  const { id } = await run({ command: 'add_room', rectangle });
  const beside = { x: 5, y: 0, width: 4, height: 4 };
  assert.equal((await run({ command: 'add_room', rectangle: beside })).status, 'refused');
  const right = await run({ command: 'add_room', rectangle: beside, attach: true });
  assert.equal(right.status, 'applied', JSON.stringify(right.issues));
  const below = await run({ command: 'add_room', rectangle: { ...rectangle, y: 4 }, attach: true });
  const left = { x: -3, y: 0, width: 3, height: 4 };
  const before = await run({ command: 'add_room', rectangle: left, attach: true });
  const places = await Promise.all([right, below, before].map((added) => element(added.id)));
  assert.deepEqual(
    places.map(({ x, y, width, height }) => [x, y, width, height]),
    [
      [5.2, 0, 4, 4],
      [0, 4.2, 5, 4],
      [-3.2, 0, 3, 4],
    ]
  );
  assert.equal((await element(id)).walls.filter((wall) => wall.sharedWith.length).length, 3);
  // Over its neighbour, however little, is still refused.
  const over = { x: -7.18, y: 0, width: 4, height: 4 };
  const refused = await run({ command: 'add_room', rectangle: over, attach: true });
  assert.equal(refused.status, 'refused');
});

test('a room too near another is refused about the wall that is there, not the room that is not', async () => {
  const { run, element } = await onAFloor();
  const rectangle = { x: 0, y: 0, width: 5, height: 3 };
  const { id } = await run({ command: 'add_room', rectangle });
  const near = await run({ command: 'add_room', rectangle: { ...rectangle, x: 5 } });
  assert.match(near.issues[0].message, /too close to another room/);
  const wall = (await element(id)).walls.find(({ start, end }) => start.x === 5 && end.x === 5);
  assert.deepEqual(near.issues[0].subject, { type: 'wall', id: wall.id });
  await run({ command: 'add_room', rectangle: { ...rectangle, x: 5.2 } });
  assert.equal((await element(wall.id)).sharedWith.length, 1);
});

test('corners that make no room are refused, and so are none, or a rectangle too', async () => {
  const { run, editor } = await onAFloor();
  const before = editor.getSnapshot();
  const rectangle = { x: 0, y: 0, width: 5, height: 3 };
  const refusals = [
    [{ corners: at([0, 0], [4, 0], [1, 3], [3, 3]) }, ['invalid_operation']],
    [{ corners: at([0, 0], [4, 0], [8, 0]) }, ['invalid_operation']],
    [{ corners: at([0, 0], [4, 0]) }, ['invalid_argument']],
    [{ corners: [...L, { x: 1 }] }, ['invalid_argument']],
    [{ corners: '0,0 4,0 4,3' }, ['invalid_argument']],
    [{}, ['choose_argument']],
    [{ corners: L, rectangle }, ['choose_argument']],
  ];
  for (const [given, expected] of refusals) {
    const answer = await run({ command: 'add_room', ...given });
    const which = JSON.stringify(given);
    assert.deepEqual([answer.status, codes(answer)], ['refused', expected], which);
  }
  const { issues } = await run({ command: 'add_room' });
  assert.deepEqual(issues[0].arguments, ['rectangle', 'corners']);
  assert.deepEqual(editor.getSnapshot(), before);
});

test('a room goes with its walls; the shared one and its door stay the neighbour’s', async () => {
  const { run, plan, editor, A, B, wallOfA, wallOfB } = await twoRooms();
  const door = (await run({ command: 'add_door', wall: wallOfA })).id;
  const outer = (await plan()).walls.find((wall) => wall.room === A && !wall.sharedWith.length).id;
  const window = (await run({ command: 'add_window', wall: outer })).id;
  const before = [editor.getSnapshot(), answersIn(editor.getRecord())];

  const { status, removed, changed } = await run({ command: 'remove', element: A });
  assert.equal(status, 'applied');
  assert.deepEqual(removed[0], { kind: 'room', id: A, name: 'Room 1' });
  assert.deepEqual([count(removed, 'wall'), removed.length], [4, 6]);
  assert.ok(removed.some(({ id }) => id === window));
  assert.deepEqual(changed.map(({ id }) => id).sort(), [wallOfB, door].sort());
  const left = await plan();
  assert.deepEqual([left.rooms.map(({ id }) => id), left.walls.length], [[B], 4]);
  assert.deepEqual(
    left.doors[0].sides.map(({ room }) => room),
    [B]
  );
  assert.equal((await run({ command: 'undo' })).status, 'applied');
  assert.deepEqual([editor.getSnapshot(), answersIn(editor.getRecord())], before);
});

test('a floor goes with everything on it, and undo brings all of it back', async () => {
  const { run, editor, floor, A, wallOfA } = await twoRooms();
  await run({ command: 'add_door', wall: wallOfA });
  await run(set(A, { room_name: 'kitchen' }));
  const upper = { ...FLOOR_ANSWERS, floor_name: 'upper_floor', floor_upper_number: 1 };
  const second = (await run({ command: 'add_floor', values: upper })).id;
  const before = [editor.getSnapshot(), answersIn(editor.getRecord())];
  const { removed, changed } = await run({ command: 'remove', element: floor });
  assert.deepEqual(removed[0], { kind: 'floor', id: floor, name: 'Ground floor' });
  assert.deepEqual(
    ['room', 'wall', 'door'].map((kind) => count(removed, kind)),
    [2, 8, 1]
  );
  assert.deepEqual(changed, []);
  const { floors } = await run({ command: 'inspect', what: 'floors' });
  assert.deepEqual(
    floors.map(({ id }) => id),
    [second]
  );
  await run({ command: 'undo' });
  assert.deepEqual([editor.getSnapshot(), answersIn(editor.getRecord())], before);
});

test('what is open in the form is not removed, nor what it is in', async () => {
  let entry = null;
  // The way to a row, as the form opens it: each step a list, and which of its rows.
  const drawn = await twoRooms({ scopeId: (floorId) => floorId && entry });
  const { run, editor, meta, floor, A, B, wallOfA, wallOfB } = drawn;
  const door = (await run({ command: 'add_door', wall: wallOfA })).id;
  const open = (...steps) => {
    let row = editor.getRecord();
    const path = steps.map(([nodeKey, holds = () => true]) => {
      const repeatableKey = meta.repeatablesByNodeKey[nodeKey].preferredKey;
      const index = row.repeatable[repeatableKey].findIndex(holds);
      row = row.repeatable[repeatableKey][index];
      return { repeatableKey, instanceId: row.id, index, identity: 'id' };
    });
    return editor.openRow({ path }).scopeId;
  };
  entry = open(['floors'], ['rooms']);
  for (const element of [floor, A]) {
    const answer = await run({ command: 'remove', element });
    assert.deepEqual([answer.status, codes(answer)], ['refused', ['open_entry']]);
  }
  // Its neighbour, and what is in the room, can go.
  for (const element of [door, B])
    assert.equal((await run({ command: 'remove', element })).status, 'applied');
  await run({ command: 'undo' });
  await run({ command: 'undo' });
  assert.equal(editor.acceptScope(entry).status, 'accepted');

  // A door open in one room, and named by its own id, or as the other room sees it.
  const doors = meta.repeatablesByNodeKey.face_doors.preferredKey;
  const withDoor = (wall) => wall.repeatable[doors].length > 0;
  entry = open(['floors'], ['rooms'], ['walls', withDoor], ['face_doors']);
  assert.deepEqual(codes(await run({ command: 'remove', element: door })), ['open_entry']);
  // The room next to it can go: the door stays.
  assert.equal((await run({ command: 'remove', element: B })).status, 'applied');
  await run({ command: 'undo' });
  assert.ok((await run({ command: 'inspect', element: `${wallOfB}:${door}` })).element);
});

test('inspect problems lists what to fix before saving: of the plan, a floor or an element', async () => {
  const { run, plan, floor, A, B, wallOfA, wallOfB } = await twoRooms({
    measurementSystem: 'imperial',
  });
  const problems = async (more = {}) =>
    (await run({ command: 'inspect', what: 'problems', ...more })).problems;
  assert.deepEqual(await problems(), []);
  const door = (await run({ command: 'add_door', wall: wallOfA })).id;
  const outer = (await plan()).walls.find((wall) => wall.room === A && !wall.sharedWith.length).id;
  const window = (await run({ command: 'add_window', wall: outer })).id;
  const band = {
    floor_lintel_band: 'yes',
    floor_lintel_band_underside: 1.9,
    floor_lintel_band_depth: 0.2,
  };
  const { question } = await run(set(floor, band));
  await run({ command: 'answer', question: question.id, choice: 'keep' });

  const all = await problems();
  const about = (list) => list.map(({ elements }) => elements[0].id).sort();
  assert.deepEqual(about(all), [door, window].sort());
  const { message, elements, ...rest } = all.find((problem) => problem.elements[0].id === door);
  assert.deepEqual(rest, { code: 'opening_into_band', floor, wallName: 'W2' });
  assert.deepEqual(
    elements.map(({ kind, name }) => [kind, name]),
    [
      ['door', 'Door 1'],
      ['wall_beam', 'Lintel band'],
    ]
  );
  // In the form's units, as its rows say it.
  assert.match(message, /^Door 1's head \(6' .*"\) is above Lintel band's underside \(6' .*"\)\.$/);

  assert.deepEqual(about(await problems({ floor })), about(all));
  assert.deepEqual(about(await problems({ element: floor })), about(all));
  assert.deepEqual(about(await problems({ element: A })), about(all));
  for (const element of [B, wallOfB, door, elements[1].id])
    assert.deepEqual(about(await problems({ element })), [door], element);
  assert.deepEqual(about(await problems({ element: outer })), [window]);
  assert.equal((await run({ command: 'inspect' })).outline.problems, 2);

  await run(set(door, { door_height: 1.8 }));
  assert.deepEqual(about(await problems()), [window]);
  const wrong = await run({ command: 'inspect', what: 'problems', floor: A });
  assert.deepEqual([wrong.status, codes(wrong)], ['refused', ['wrong_element']]);
});

test('attachment explains a proven exterior-to-interior floor thickness default switch', async () => {
  const { run, element, floor } = await onAFloor();
  await run(set(floor, { floor_exterior_wall_thickness: 0.3 }));
  const { id: A } = await run({
    command: 'add_room',
    rectangle: { x: 0, y: 0, width: 5, height: 4 },
  });
  const wall = (await element(A)).walls.find(({ start, end }) => start.x === 5 && end.x === 5);
  const added = await run({
    command: 'add_room',
    rectangle: { x: 5, y: 0, width: 3, height: 4 },
    attach: true,
  });
  const change = added.changed
    .find(({ id }) => id === wall.id)
    .what.find(({ field }) => field === 'thickness');
  assert.deepEqual([change.from, change.to], [0.3, 0.2]);
  assert.deepEqual(change.reason, {
    code: 'wall_became_interior',
    source: { scope: 'floor', id: floor, field: 'floor_interior_wall_thickness' },
  });
  assert.deepEqual((await element(wall.id)).sharedWith, [added.id]);
  const undone = await run({ command: 'undo' });
  const restored = undone.changed
    .find(({ id }) => id === wall.id)
    .what.find(({ field }) => field === 'thickness');
  assert.equal(restored.reason.code, 'wall_became_exterior');
  assert.equal(restored.reason.source.field, 'floor_exterior_wall_thickness');
  const redone = await run({ command: 'redo' });
  assert.equal(
    redone.changed.find(({ id }) => id === wall.id).what.find(({ field }) => field === 'thickness')
      .reason.code,
    'wall_became_interior'
  );
});

test('an explicit thickness equal to the exterior default stays explicit when attached', async () => {
  const { run, element, floor } = await onAFloor();
  await run(set(floor, { floor_exterior_wall_thickness: 0.3 }));
  const { id: A } = await run({
    command: 'add_room',
    rectangle: { x: 0, y: 0, width: 5, height: 4 },
  });
  const wall = (await element(A)).walls.find(({ start, end }) => start.x === 5 && end.x === 5);
  assert.equal((await run(set(wall.id, { wall_thickness: 0.35 }))).status, 'applied');
  await run(set(floor, { floor_exterior_wall_thickness: 0.35 }));
  const added = await run({
    command: 'add_room',
    rectangle: { x: 5.35, y: 0, width: 3, height: 4 },
    attach: true,
  });
  assert.equal(added.status, 'applied');
  assert.equal((await element(wall.id)).thickness, 0.35);
  assert.ok(added.changed.every(({ what }) => what.every(({ reason }) => reason === undefined)));
});

test('matching numbers alone never establish which defaults caused a thickness change', async () => {
  const { run, element, editor, floor } = await onAFloor();
  await run(set(floor, { floor_exterior_wall_thickness: 0.3 }));
  const { id } = await run({ command: 'add_room', rectangle: { x: 0, y: 0, width: 5, height: 4 } });
  const face = (await element(id)).walls.find(({ start, end }) => start.x === 5 && end.x === 5);
  const before = structuredClone(editor.getSnapshot());
  await run({ command: 'add_room', rectangle: { x: 5, y: 0, width: 3, height: 4 }, attach: true });
  for (const source of [
    { scope: 'schema', mode: 'inherit' },
    { scope: 'floor', mode: 'inherit', providers: [{ id: floor, field: 'custom_thickness' }] },
    {
      scope: 'floor',
      mode: 'override',
      providers: [{ id: floor, field: 'floor_interior_wall_thickness' }],
    },
  ]) {
    const after = structuredClone(editor.getSnapshot());
    const owner = after.floors[0].rooms
      .flatMap(({ faces }) => faces)
      .find(({ id }) => id === face.id).wallId;
    after.floors[0].walls.find(({ id }) => id === owner).provenance.wall_thickness = source;
    const changes = planChanges(before, after, (text) => text);
    const difference = changes.changed
      .find(({ id }) => id === face.id)
      .what.find(({ field }) => field === 'thickness');
    assert.deepEqual([difference.from, difference.to], [0.3, 0.2]);
    assert.equal(difference.reason, undefined);
  }
});
