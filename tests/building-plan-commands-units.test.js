import test from 'node:test';
import assert from 'node:assert/strict';
import { readLength } from '../src/building-plan/commands/lengths.js';
import { FLOOR_ANSWERS, planByCommands, twoRooms } from './helpers/plan-commands.js';

// Lengths with their unit (2026-12-26): a number given to a command is metres, in any form; a text
// says its own unit, so nobody converts by hand. A text without one is refused.

const codes = ({ issues }) => issues.map(({ code }) => code);
const at = (...places) => places.map(([x, y]) => ({ x, y }));
const set = (element, values) => ({ command: 'set', element, values });

/** The plan without its ids, which differ from one drawing to the next. */
const drawn = async (plan) =>
  JSON.parse(
    JSON.stringify(await plan(), (key, value) =>
      ['id', 'room', 'wall', 'floor', 'sharedWith'].includes(key) ? undefined : value
    )
  );

test('a length is read with its unit, however people write it', () => {
  const lengths = [
    ['4.2 m', 4.2],
    ['4,2m', 4.2],
    ['420 cm', 4.2],
    ['300MM', 0.3],
    [' -30 cm ', -0.3],
    ['0 m', 0],
    ['-0 m', 0],
    // To the tenth of a millimetre, as a thickness is shown: a plasterboard of 12.5 mm was 13.
    ['12.5 mm', 0.0125],
    ['12,5mm', 0.0125],
    ['1.25 cm', 0.0125],
    ['0.0125 m', 0.0125],
    ['-12.5 mm', -0.0125],
    ['420.06 cm', 4.2006],
    ['12.34 mm', 0.0123],
    // Feet and inches to the sixteenth of an inch, as on the canvas.
    ['12\' 6"', 3.81],
    ['12’ 6½”', 3.8227],
    ['12 ft 6 in', 3.81],
    ['12ft6in', 3.81],
    ['12 feet', 3.6576],
    ['-1 ft', -0.3048],
    ['6 1/2 in', 0.1651],
    // As a refusal in an imperial form writes a height of 2 m.
    ['6.56 ft', 2.00025],
  ];
  for (const [text, metres] of lengths) assert.ok(Object.is(readLength(text), metres), text);
  for (const text of ['12', '12 6', '4.2', 'm', '', 'a m', '1e3 m', '5 min', '3 yards', '--2 m'])
    assert.equal(readLength(text), text);
  for (const value of [4.2, -1, null, undefined, true]) assert.equal(readLength(value), value);
});

test('every length a command takes can have its unit, in a metric form or an imperial one', async () => {
  const draw = async (options, [floorAnswers, rectangle, corners, steps]) => {
    const { run, plan, element } = planByCommands(options);
    const done = async (command) => {
      const answer = await run(command);
      assert.equal(answer.status, 'applied', JSON.stringify([command, answer.issues]));
      return answer.id;
    };
    await done({ command: 'add_floor', values: { ...FLOOR_ANSWERS, ...floorAnswers } });
    const room = await done({ command: 'add_room', rectangle });
    await done({ command: 'add_room', corners });
    const [wall, , bottom] = (await element(room)).walls.map(({ id }) => id);
    const [door, window, wide, length, distance, thickness, by] = steps;
    const made = await done({ command: 'add_door', wall, ...door });
    await done({ command: 'add_window', wall: bottom, ...window });
    await done(set(made, wide));
    await done({ command: 'set_length', element: wall, length });
    await done({ command: 'set_distance', element: made, from: 'left', length: distance });
    await done(set(wall, thickness));
    await done({ command: 'move', element: room, by });
    return drawn(plan);
  };
  const metres = [
    { floor_elevation: -0.3, floor_structural_clear_height: 2.7 },
    { x: 0, y: -1, width: 5, height: 3 },
    at([10, 0], [14, 0], [10, 3]),
    [
      { offset: 1, width: 0.8, height: 2.1 },
      { offset: 0.5, sill: 1, width: 1.2, height: 1 },
      { door_width: 0.75 },
      4.5,
      0.4,
      { wall_thickness: 0.25 },
      { x: -0.5, y: 0 },
    ],
  ];
  const withUnits = [
    { floor_elevation: '-30 cm', floor_structural_clear_height: '2.7 m' },
    { x: 0, y: '-1 m', width: '500 cm', height: 3 },
    at(['10 m', 0], ['14 m', 0], [10, '3000 mm']),
    [
      { offset: '1 m', width: '80 cm', height: '2100 mm' },
      { offset: '0,5 m', sill: '100 cm', width: '1.2 m', height: '1 m' },
      { door_width: '750 mm' },
      '4.5 m',
      '40 cm',
      { wall_thickness: '250 mm' },
      { x: '-50 cm', y: '0 m' },
    ],
  ];
  const expected = await draw({}, metres);
  assert.equal(expected.walls[0].length, 4.5);
  assert.deepEqual(await draw({}, withUnits), expected);
  // The form's units change neither a number nor a text.
  assert.deepEqual(await draw({ measurementSystem: 'imperial' }, metres), expected);
  assert.deepEqual(await draw({ measurementSystem: 'imperial' }, withUnits), expected);
});

test('feet and inches are taken in a metric form too, and answers are in metres', async () => {
  const { run, wallOfA } = await twoRooms();
  const top = (await run({ command: 'inspect', element: wallOfA })).element;
  const answer = await run({ command: 'set_length', element: top.id, length: '9 ft 6 in' });
  assert.equal(answer.status, 'applied', JSON.stringify(answer.issues));
  const { what } = answer.changed.find(({ id }) => id === wallOfA);
  assert.deepEqual(
    what.find(({ field }) => field === 'length'),
    { field: 'length', from: 3, to: 2.8956 }
  );
});

test('a thickness with its unit is the one a number gives, in a metric form or an imperial one', async () => {
  for (const measurementSystem of ['si', 'imperial'])
    for (const thickness of [0.0125, '12.5 mm', '1.25 cm']) {
      const { run, element, wallOfA } = await twoRooms({ measurementSystem });
      const answer = await run(set(wallOfA, { wall_thickness: thickness }));
      assert.equal(answer.status, 'applied', JSON.stringify(answer.issues));
      assert.equal(
        (await element(wallOfA)).thickness,
        0.0125,
        `${thickness}, ${measurementSystem}`
      );
    }
});

test('a text without a unit is refused, and so is a length out of its limits', async () => {
  const { run, editor, A, wallOfA } = await twoRooms();
  const before = editor.getSnapshot();
  const refusals = [
    [{ command: 'set_length', element: wallOfA, length: '4' }, 'invalid_argument'],
    [{ command: 'set_length', element: wallOfA, length: '0 cm' }, 'invalid_argument'],
    [{ command: 'set_length', element: wallOfA, length: '-3 m' }, 'invalid_argument'],
    [{ command: 'move', element: A, by: { x: '1', y: 0 } }, 'invalid_argument'],
    [
      { command: 'add_room', rectangle: { x: 20, y: 0, width: '0 m', height: 3 } },
      'invalid_argument',
    ],
    [{ command: 'add_room', corners: at([20, 0], [24, 0], [20, '3']) }, 'invalid_argument'],
    [set(wallOfA, { wall_thickness: '300' }), 'invalid_answer'],
  ];
  for (const [command, code] of refusals) {
    const answer = await run(command);
    assert.deepEqual([answer.status, codes(answer)], ['refused', [code]], JSON.stringify(command));
  }
  assert.deepEqual(editor.getSnapshot(), before);
  const [{ message }] = (await run(refusals[0][0])).issues;
  assert.match(message, /^length must be a number of metres, or a length with its unit/);
  const [{ expected }] = (await run(refusals.at(-1)[0])).issues;
  assert.equal(expected.unit, 'm');
});

test('only the plan’s measures are read so: an author’s number is a number', async () => {
  const count = {
    type: 'NumericField',
    key: 'sockets',
    data_name: 'sockets',
    label: 'Sockets',
    description: null,
    description_mode: null,
    visible: true,
    visible_conditions: null,
    required: false,
    required_conditions: null,
    read_only: false,
    read_only_conditions: null,
    default_value: null,
    format: 'integer',
  };
  const { run, A } = await twoRooms({ overrides: { rooms: { extra_elements: [count] } } });
  assert.deepEqual(codes(await run(set(A, { sockets: '4 m' }))), ['invalid_answer']);
  assert.equal((await run(set(A, { sockets: 4 }))).status, 'applied');
  // A name is a name, whatever it looks like.
  await run(set(A, { room_name: { other: '4 m' } }));
  assert.equal((await run({ command: 'inspect', element: A })).element.name, '4 m');
});
