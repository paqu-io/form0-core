import { box, layout, twoRooms } from '../helpers/room-layouts.js';

// The geometry suite's plans. Metres, y down as on the page. A `slants` entry lists corners dragged
// and saved before the drags that are checked: [room, [x, y], [dx, dy]].

const down = (room, x, y, by) => [[room, [x, y], [0, by]]];
const right = (room, x, y, by) => [[room, [x, y], [by, 0]]];

/** Room 2's corners on the shared wall, `y` its top: on the left (c0) or on the right. */
const twoRoomsSlants = (y) => ({
  square: [],
  c0: down(1, 3, y, -0.6),
  c1: down(1, 8, y, -0.6),
  c2: down(1, 8, y, 0.6),
  'up0.1': down(1, 8, y, -0.1),
  'down0.1': down(1, 8, y, 0.1),
});

/** The example's two rooms, `gap` apart: the shared wall is Room 2's top. */
const two = (gap, options = {}) => {
  const y = 3 + gap;
  return {
    width: 8,
    height: y + 3,
    names: ['B', 'R2'],
    rooms: twoRooms(gap),
    doors: [[4.05, 3 + gap / 2, 0.9]],
    slants: twoRoomsSlants(y),
    ...options,
  };
};

/** The two rooms again, with fewer slants: only something else about them differs. */
const twoWith = (options) => {
  const { square, c0, c1 } = twoRoomsSlants(3.2);
  return two(0.2, { ...options, slants: { square, c0, c1 } });
};

/** The bottom-left corner of the middle room, `y` its bottom, dragged along the page. */
const middleRoomSlants = (y) => ({
  square: [],
  in: right(1, 4.2, y, 0.6),
  out: right(1, 4.2, y, -0.6),
  'in0.1': right(1, 4.2, y, 0.1),
  'out0.1': right(1, 4.2, y, -0.1),
  both: [...right(1, 4.2, y, 0.6), ...right(1, 8.2, y, -0.6)],
});

const cornerSlants = (room, x, y, lowest = 0.6) => ({
  square: [],
  up: down(room, x, y, -0.6),
  down: down(room, x, y, lowest),
  'up0.1': down(room, x, y, -0.1),
  'down0.1': down(room, x, y, 0.1),
});

export const PLANS = {
  two: two(0.2),
  thin: two(0.1, { exterior: 0.3, interior: 0.1 }),
  usual: two(0.2, { exterior: 0.3, interior: 0.2 }),
  thick: two(0.4, { exterior: 0.2, interior: 0.4 }),
  // Single walls with a thickness of their own: the Bedroom's bottom, Room 2's top and left.
  own: two(0.2, {
    own: [
      [0, [1.5, 3], 0.3],
      [1, [6.5, 3.2], 0.15],
      [1, [3, 5], 0.3],
    ],
  }),
  // Answers of their own along the line the rooms share: on all three walls there, the shared one only
  // (`concrete`), and only two walls' sides (`finishes`).
  answers: twoWith({
    answers: [
      [0, [1.5, 3], { material: 'brick' }],
      [0, [4, 3], { material: 'concrete', finish: 'paint' }],
      [1, [6.5, 3.2], { material: 'stone', finish: 'plaster' }],
    ],
  }),
  concrete: twoWith({ answers: [[0, [4, 3], { material: 'concrete' }]] }),
  finishes: twoWith({
    answers: [
      [0, [4, 3], { finish: 'paint' }],
      [1, [6.5, 3.2], { finish: 'plaster' }],
    ],
  }),
  // The other setting for a shared wall's drag: it moves whole both ways.
  whole: twoWith({ sharedWallDrag: 'move_wall' }),
  row: {
    width: 12.4,
    height: 3,
    names: ['A', 'B', 'C'],
    rooms: [box(0, 0, 4, 3), box(4.2, 0, 4, 3), box(8.4, 0, 4, 3)],
    doors: [
      [4.1, 1.5, 0.8],
      [8.3, 1.5, 0.8],
    ],
    slants: middleRoomSlants(3),
  },
  stagger: {
    width: 12.4,
    height: 4.2,
    names: ['A', 'B', 'C'],
    rooms: [box(0, 1, 4, 3), box(4.2, 0, 4, 3.4), box(8.4, 1.2, 4, 3)],
    doors: [
      [4.1, 2.2, 0.8],
      [8.3, 2.2, 0.8],
    ],
    slants: middleRoomSlants(3.4),
  },
  // Three rooms that meet at a corner.
  corner: {
    width: 8,
    height: 6.2,
    names: ['A', 'B', 'C'],
    rooms: [box(0, 0, 5, 3), box(0, 3.2, 3, 3), box(3.2, 3.2, 4.8, 3)],
    doors: [
      [1.5, 3.1, 0.8],
      [4.1, 3.1, 0.8],
      [3.1, 4.7, 0.8],
    ],
    slants: {
      ...cornerSlants(2, 8, 3.2),
      left: right(2, 3.2, 6.2, -0.6),
      right: right(2, 3.2, 6.2, 0.6),
    },
  },
  // An L-shaped room with a room in its corner.
  ell: {
    width: 7.2,
    height: 6.2,
    names: ['L', 'R'],
    rooms: [
      [
        [0, 0],
        [6, 0],
        [6, 3],
        [3, 3],
        [3, 6],
        [0, 6],
      ],
      box(3.2, 3.2, 4, 3),
    ],
    doors: [
      [4.6, 3.1, 0.8],
      [3.1, 4.6, 0.8],
    ],
    slants: cornerSlants(1, 7.2, 3.2),
  },
  corridor: {
    width: 9,
    height: 7.6,
    names: ['K', 'A', 'B', 'C', 'D'],
    rooms: [
      box(0, 3.2, 9, 1.2),
      box(0, 0, 4.4, 3),
      box(4.6, 0, 4.4, 3),
      box(0, 4.6, 3, 3),
      box(3.2, 4.6, 5.8, 3),
    ],
    doors: [
      [2.2, 3.1, 0.8],
      [6.8, 3.1, 0.8],
      [1.5, 4.5, 0.8],
      [6, 4.5, 0.8],
    ],
    slants: cornerSlants(0, 9, 3.2, 0.4),
  },
};

const slantsOf = (...names) =>
  names.flatMap((name) => Object.keys(PLANS[name].slants).map((slant) => [name, slant]));
const asDrawn = (...names) => names.map((name) => [name, 'square']);
const OTHERS = asDrawn('thin', 'usual', 'thick', 'own', 'row', 'stagger', 'corner', 'ell');

/**
 * The plans whose drags are tried in pairs, a Save between: all but the corridor as drawn, which
 * alone would take as long as the rest, and the example's two rooms slanted too.
 */
export const PAIR_PLANS = [...slantsOf('two'), ...asDrawn('answers'), ...OTHERS];

/** The plans whose drags are tried by other distances too. */
export const LONG_PLANS = [...slantsOf('two', 'answers', 'whole'), ...OTHERS];

/** The plans whose walls are divided, then dragged. */
export const SPLIT_PLANS = [
  ...['two', 'answers'].flatMap((name) => ['square', 'c0', 'c1'].map((slant) => [name, slant])),
  ...asDrawn('whole', 'own', 'corner'),
];

/** The plans `npm test` tries: each of the last fixes to the engine changed a drag on one. */
export const QUICK_PLANS = [
  ['two', 'square'],
  ['two', 'c0'],
  ['two', 'c1'],
  ['thin', 'c0'],
  ['thick', 'c1'],
  ['own', 'square'],
  ['own', 'c0'],
  ['row', 'in'],
  ['stagger', 'in'],
  ['corner', 'square'],
  ['corner', 'up'],
  ['ell', 'up'],
  ['corridor', 'square'],
];

export function openPlan(name, slant, turn) {
  const { slants, names, ...options } = PLANS[name];
  return Object.assign(layout({ ...options, moved: slants[slant], turn }), { names });
}
