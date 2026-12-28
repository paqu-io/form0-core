import test from 'node:test';
import assert from 'node:assert/strict';
import { BUILDING_PLAN_COMMANDS, buildingPlanShownUnit } from '../src/index.js';
import { readLength } from '../src/building-plan/commands/lengths.js';
import { FLOOR_ANSWERS, planByCommands } from './helpers/plan-commands.js';

// The unit a form shows each number in (2026-12-26), for a host that is typed on: a bare 300 for a
// thickness is 300 mm. Commands themselves stay in metres.

const unit = (name, options) => buildingPlanShownUnit(name, options)?.unit ?? null;

test('a field, an argument and what an answer gives are shown in the unit of the form', () => {
  const shown = [
    ['wall_thickness', null, 'mm', 'in'],
    ['room_name', null, null, null],
    ['floor_upper_number', null, null, null],
    ['by', null, 'm', 'ft'],
    ['rectangle', null, 'm', 'ft'],
    ['thickness', 'wall', 'mm', 'in'],
    ['width', 'door', 'm', 'ft'],
    ['width', 'column', 'mm', 'in'],
    ['depth', 'wall_beam', 'mm', 'in'],
    ['clearHeight', 'floor', 'm', 'ft'],
    ['area', 'room', 'm²', 'ft²'],
    ['name', 'room', null, null],
  ];
  for (const [name, kind, si, imperial] of shown) {
    assert.equal(unit(name, { kind }), si, name);
    assert.equal(unit(name, { kind, measurementSystem: 'imperial' }), imperial, name);
  }
  assert.deepEqual(buildingPlanShownUnit('wall_thickness'), {
    unit: 'mm',
    factor: 1000,
    decimals: 0,
  });
});

test('a bare number with that unit is the length a command takes', () => {
  assert.equal(readLength(`300 ${unit('wall_thickness')}`), 0.3);
  assert.equal(readLength(`4.2 ${unit('length')}`), 4.2);
  const imperial = { measurementSystem: 'imperial' };
  assert.equal(readLength(`12 ${unit('length', imperial)}`), 3.6576);
  assert.equal(readLength(`6 ${unit('wall_thickness', imperial)}`), 0.1524);
});

test('every length a command takes, and every number an answer gives, has one', async () => {
  const lengths = BUILDING_PLAN_COMMANDS.flatMap((command) => command.arguments).filter(
    ({ type }) => ['length', 'point', 'rectangle', 'corners'].includes(type)
  );
  for (const { name } of lengths) assert.ok(unit(name), name);

  const { run } = planByCommands();
  await run({ command: 'add_floor', values: FLOOR_ANSWERS });
  await run({ command: 'add_room', rectangle: { x: 0, y: 0, width: 5, height: 4 } });
  const { outline } = await run({ command: 'inspect' });
  const [room] = outline.rooms;
  const { walls } = (await run({ command: 'inspect', element: room.id })).element;
  await run({ command: 'add_door', wall: walls[0].id });
  await run({ command: 'add_window', wall: walls[1].id });
  await run({ command: 'add_column', room: room.id, at: { x: 1, y: 1 } });
  const { plan } = await run({ command: 'inspect', what: 'plan' });
  const { rooms, doors, windows, columns, roomCount, ...floor } = plan;
  const kinds = {
    ...{ floor: [floor], room: rooms, wall: plan.walls, door: doors, window: windows },
    column: columns,
  };
  for (const [kind, elements] of Object.entries(kinds))
    for (const [name, value] of elements.flatMap(Object.entries))
      if (typeof value === 'number') assert.ok(unit(name, { kind }), `${kind} ${name}`);
});
