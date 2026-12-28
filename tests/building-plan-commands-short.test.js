import test from 'node:test';
import assert from 'node:assert/strict';
import { FLOOR_ANSWERS, planByCommands, twoRooms } from './helpers/plan-commands.js';

// Answers stay short however large the plan is (2026-12-26), for a person reading them and for an AI
// that pays for every word: what changed, before and after, with many alike counted. Whatever is
// left out can be read: `inspect last`, or the element itself.

const set = (element, values) => ({ command: 'set', element, values });
const size = (value) => JSON.stringify(value).length;
const of = (list, kind) => list.filter((entry) => entry.kind === kind);

/** `count` rooms in rows of four, wall to wall, with a door on every wall when asked. */
async function rooms(count, { doors = false } = {}) {
  const plan = planByCommands();
  const { run } = plan;
  const floor = (await run({ command: 'add_floor', values: FLOOR_ANSWERS })).id;
  const ids = [];
  for (let index = 0; index < count; index += 1) {
    const [x, y] = [(index % 4) * 4.2, Math.floor(index / 4) * 3.2];
    const rectangle = { x, y, width: 4, height: 3 };
    ids.push((await run({ command: 'add_room', rectangle })).id);
  }
  const { walls } = await plan.plan();
  const names = new Set();
  if (doors)
    for (const { id, name } of walls)
      if (!names.has(name) && names.add(name)) await run({ command: 'add_door', wall: id });
  const last = async () => (await run({ command: 'inspect', what: 'last' })).last;
  return { ...plan, floor, ids, walls, last };
}

test('a change gives its values, before and after; a shape is only named', async () => {
  const { run, A, wallOfA, wallOfB } = await twoRooms();
  const [named] = (await run(set(A, { room_name: 'kitchen' }))).changed;
  assert.deepEqual(named, {
    kind: 'room',
    id: A,
    name: 'Kitchen',
    what: [{ field: 'name', from: 'Room 1', to: 'Kitchen' }],
  });
  const answers = { wall_thickness: 0.3, wall_plaster: 'plastered' };
  const { changed } = await run(set(wallOfA, answers));
  assert.deepEqual(changed.find(({ id }) => id === wallOfA).what, [
    { field: 'thickness', from: 0.2, to: 0.3 },
    { field: 'wall_plaster', from: null, to: 'plastered' },
  ]);
  const [neighbour] = of(changed, 'room');
  assert.deepEqual(neighbour.what, [
    { field: 'x', from: 5.2, to: 5.3 },
    { field: 'width', from: 4, to: 3.9 },
    { field: 'area', from: 12, to: 11.7 },
    { field: 'corners' },
  ]);
  const note = 'Cracked along the lintel. '.repeat(8);
  const long = await run(set(wallOfA, { wall_label: note }));
  assert.deepEqual(long.changed.find(({ id }) => id === wallOfA).what, [{ field: 'name' }]);
  await run({ command: 'undo' });
  // A door's place is a distance in each room.
  const door = (await run({ command: 'add_door', wall: wallOfA, offset: 0.3, width: 0.8 })).id;
  const moved = await run(set(`${wallOfA}:${door}`, { door_offset: 0.5 }));
  assert.deepEqual(moved.changed[0].what, [
    { field: 'offset', wall: wallOfA, from: 0.3, to: 0.5 },
    { field: 'offset', wall: wallOfB, from: 1.9, to: 1.7 },
  ]);
});

test('an edit of the whole floor is counted, and as short on twelve rooms as on six', async () => {
  const sizes = [];
  for (const count of [6, 12]) {
    const { run, floor, walls, last } = await rooms(count);
    const higher = await run(set(floor, { floor_structural_clear_height: 2.7 }));
    const [group, ...others] = of(higher.changed, 'wall');
    assert.deepEqual(others, []);
    assert.deepEqual(group, {
      kind: 'wall',
      count: walls.length,
      what: [{ field: 'height', from: 3, to: 2.7 }],
    });
    // One by one, with the ids, once asked for.
    const full = of((await last()).changed, 'wall');
    assert.deepEqual(full.map(({ id }) => id).sort(), walls.map(({ id }) => id).sort());
    assert.deepEqual(full[0].what, group.what);

    const band = await run(set(floor, { floor_lintel_band: 'yes' }));
    const pieces = new Set(walls.map(({ name }) => name)).size;
    assert.deepEqual(band.created, [{ kind: 'wall_beam', count: pieces }]);
    assert.equal((await last()).created.length, pieces);
    const undone = await run({ command: 'undo' });
    assert.deepEqual(undone.removed, band.created);
    sizes.push(size(band), size(higher));
  }
  assert.ok(Math.max(...sizes) < 1000, `${sizes}`);
});

test('a few alike keep their ids, and the walls of a new room are listed', async () => {
  const { run, floor, walls, last } = await rooms(1);
  const added = await last();
  assert.deepEqual([added.command, added.status], ['add_room', 'applied']);
  const again = (await run({ command: 'undo' })).removed;
  assert.equal(of(again, 'wall').length, 4);
  await run({ command: 'redo' });
  const { changed } = await run(set(floor, { floor_structural_clear_height: 2.7 }));
  const [group] = of(changed, 'wall');
  assert.deepEqual([group.count, group.ids], [4, walls.map(({ id }) => id)]);
});

test('past eight of a kind, one entry says how many changed in what', async () => {
  const { run, floor, walls, last } = await rooms(12);
  // Thicker walls inside: some get thicker, some shorter, some move, and most rooms get smaller.
  const thicker = await run(set(floor, { floor_interior_wall_thickness: 0.3 }));
  const [group, ...others] = of(thicker.changed, 'wall');
  assert.deepEqual(others, []);
  const full = of((await last()).changed, 'wall');
  assert.equal(group.count, full.length);
  const changedIn = (field) =>
    full.filter(({ what }) => what.some((entry) => entry.field === field)).length;
  const inner = changedIn('thickness');
  assert.ok(inner > 8 && inner < group.count);
  assert.deepEqual(
    group.what.find(({ field }) => field === 'thickness'),
    { field: 'thickness', count: inner, from: 0.2, to: 0.3 }
  );
  // Their lengths differ, so only how many.
  assert.deepEqual(
    group.what.find(({ field }) => field === 'length'),
    { field: 'length', count: changedIn('length') }
  );
  assert.ok(size(thicker) < 1500, `${size(thicker)}`);

  // What the command named is still listed by itself.
  await run({ command: 'undo' });
  const inside = walls.find(({ sharedWith }) => sharedWith.length).id;
  const height = await run(set(floor, { floor_structural_clear_height: 2.6 }));
  assert.equal(height.changed[0].id, floor);
  await run({ command: 'undo' });
  const own = await run(set(inside, { wall_thickness: 0.3 }));
  assert.equal(own.changed[0].id, inside);
  assert.deepEqual(own.changed[0].what[0], { field: 'thickness', from: 0.2, to: 0.3 });
});

test('a reason many elements share is said once, by ids a command takes', async () => {
  const { run, floor, element, last } = await rooms(2);
  const few = await run(set(floor, { floor_structural_clear_height: -1 }));
  assert.equal(few.status, 'refused');
  const [issue, ...others] = few.issues;
  assert.deepEqual([others, issue.count, issue.subjects.length], [[], 7, 7]);
  for (const { type, id } of issue.subjects) assert.equal((await element(id)).kind, type);
  assert.equal((await last()).issues.length, 7);

  const large = await rooms(6, { doors: true });
  const many = await large.run(set(large.floor, { floor_structural_clear_height: 1.5 }));
  assert.equal(many.issues.length, 1);
  assert.ok(many.issues[0].count > 8 && !('subjects' in many.issues[0]));
  assert.ok(size(many) < 500, JSON.stringify(many));
});

test('inspect gives an outline unless asked for more', async () => {
  const { run, floor, ids, walls } = await rooms(6, { doors: true });
  const { outline } = await run({ command: 'inspect' });
  assert.deepEqual([outline.id, outline.name, outline.roomCount], [floor, 'Ground floor', 6]);
  assert.deepEqual(outline.rooms[5], {
    id: ids[5],
    name: 'Room 6',
    x: 4.2,
    y: 3.2,
    width: 4,
    height: 3,
    area: 12,
  });
  assert.deepEqual(outline.counts, {
    walls: walls.length,
    doors: new Set(walls.map(({ name }) => name)).size,
    windows: 0,
    wallBeams: 0,
    columns: 0,
    beams: 0,
    cuts: 0,
  });
  const { plan } = await run({ command: 'inspect', what: 'plan' });
  assert.ok(size(outline) * 5 < size(plan));
  assert.equal(plan.rooms[5].corners.length, 4);
});

test('inspect last is the last command’s, whatever was read since', async () => {
  const { run } = planByCommands();
  const last = async () => (await run({ command: 'inspect', what: 'last' })).last;
  assert.equal(await last(), null);
  const { id } = await run({ command: 'add_floor', values: FLOOR_ANSWERS });
  await run({ command: 'inspect' });
  assert.deepEqual(await last(), {
    command: 'add_floor',
    status: 'applied',
    id,
    created: [{ kind: 'floor', id, name: 'Ground floor' }],
    changed: [],
    removed: [],
    issues: [],
  });
  await run({ command: 'inspect', element: 'nothing' });
  assert.equal((await last()).status, 'applied');
  await run(set(id, { nothing: 1 }));
  assert.deepEqual(
    [(await last()).status, (await last()).issues[0].code],
    ['refused', 'unknown_field']
  );
  // A shape's values too.
  await run({ command: 'add_room', rectangle: { x: 0, y: 0, width: 4, height: 3 } });
  const { created } = await last();
  const room = created.find(({ kind }) => kind === 'room').id;
  await run({ command: 'move', element: room, by: { x: 1, y: 0 } });
  const { what } = (await last()).changed.find((entry) => entry.id === room);
  assert.deepEqual(what.find(({ field }) => field === 'corners').to[0], { x: 1, y: 0 });
});
