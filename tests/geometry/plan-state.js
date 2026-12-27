import { far } from '../helpers/room-layouts.js';

// What a plan shows, as written in `plans.js` however it is laid on the page, and the same as text:
//   B 0,0 W1 0.2; 5,0 W2 0.2; 5,3 W3.1 0.2 R2; 3,3s W3 0.2 | door1 4.05,3.1 W3.1
// Each corner, then the side that starts there: its wall, thickness and the room beyond. `s`: the
// point where a shared wall ends; `x`: a Split point; `end of W3`: a stretch that is a wall's end.
// `W3 brick/paint 0.2`: the wall's material and this side's finish, where they have
// an answer of their own. `W3 none`: its thickness was cleared.
// Saved plans also have windows (`window2 1,0 W1`), columns (`column1 2,1 room1`), free walls by their
// middle line (`free W9 0.2 1,0.9 4,0.9`), and drags that ask first, with the answers
// offered (`asks apply/preserve`).

const kindOf = (vertex) => (vertex.editingCutId ? 'x' : vertex.physicalBoundaryId ? 's' : '');

/** `brick`, `brick/paint`, `/paint`, or nothing when all follow the defaults. */
const answersText = (wall, sides) =>
  [wall.overrides.material, ...sides.map((side) => side.overrides.finish)]
    .map((answer) => (answer ?? '').replace(/[\s;|/]+/g, '_'))
    .join('/')
    .replace(/\/+$/, '');
const answersOf = (wall, room) =>
  answersText(
    wall,
    wall.sides.filter((side) => side.roomId === room.id)
  );

function sidesOf(room, floor, turned) {
  const vertexOf = new Map(room.vertices.map((vertex) => [vertex.id, vertex]));
  // A free wall's face has a path of its own, no edges.
  const faceOf = new Map(
    room.faces.flatMap((face) => (face.edgeIds ?? []).map((id) => [id, face]))
  );
  const corner = (id) => {
    const vertex = vertexOf.get(id);
    return { ...turned.back(vertex), kind: kindOf(vertex) };
  };
  const sides = room.edges.map((edge) => {
    const face = faceOf.get(edge.id);
    const wall = floor.walls.find((entry) => entry.id === (face?.wallId ?? edge.profile?.wallId));
    const roomIds = face ? wall.sides.map((side) => side.roomId) : [];
    const beyond = floor.rooms.findIndex(({ id }) => id !== room.id && roomIds.includes(id));
    return {
      a: corner(edge.startId),
      b: corner(edge.endId),
      cap: !face,
      wall: wall?.autoLabel ?? '?',
      thickness: face ? wall.properties.wall_thickness : 0,
      answers: face ? answersOf(wall, room) : '',
      beyond,
    };
  });
  return turned.flipped
    ? sides.reverse().map((side) => ({ ...side, a: side.b, b: side.a }))
    : sides;
}

/** The free walls by their middle line, its ends always in the same order. */
function freeWallsOf(floor, turned) {
  const free = new Set(
    floor.rooms.flatMap(({ faces }) => faces.filter((face) => face.freePath).map((f) => f.wallId))
  );
  const isBefore = (a, b) => a.x < b.x - 1e-9 || (Math.abs(a.x - b.x) < 1e-9 && a.y < b.y);
  return floor.walls
    .filter(({ id }) => free.has(id))
    .map((wall) => {
      const [{ start, end }] = wall.segments;
      const [a, b] = [turned.back(start), turned.back(end)];
      const isTurned = isBefore(b, a);
      const sides = [...wall.sides].sort((p, q) => (isTurned ? p.sign - q.sign : q.sign - p.sign));
      const { autoLabel, properties } = wall;
      const answers = answersText(wall, sides);
      const ends = isTurned ? { a: b, b: a } : { a, b };
      return { wall: autoLabel, answers, thickness: properties.wall_thickness ?? null, ...ends };
    })
    .sort((p, q) => (isBefore(p.a, q.a) ? -1 : 1));
}

const columnsOf = (floor, turned) =>
  floor.rooms
    .flatMap(({ columns = [] }, room) => columns.map(({ position }) => ({ position, room })))
    // A column may have no place yet.
    .filter(({ position }) => position)
    .map(({ position, room }, i) => ({
      name: `column${i + 1}`,
      at: turned.back(position),
      wall: `room${room + 1}`,
    }));

/**
 * @param {{ floor: () => Object, turned: Object, doorIds: string[], openings: () => Array }} plan
 * @returns {{ rooms: Array<{ sides: Array }>, placed: Array<{ name, at, wall }>, free: Array }}
 *   `placed`: the doors, windows and columns, each by its middle; a column's `wall` is its room.
 *   `free`: the free walls.
 */
export function readState(plan) {
  const floor = plan.floor();
  const openings = plan.openings().map(({ id, kind, at, wall }) => {
    return { name: `${kind}${plan.doorIds.indexOf(id) + 1}`, at, wall };
  });
  return {
    rooms: floor.rooms.map((room) => ({ sides: sidesOf(room, floor, plan.turned) })),
    placed: [...openings, ...columnsOf(floor, plan.turned)].sort((a, b) =>
      a.name.localeCompare(b.name)
    ),
    free: freeWallsOf(floor, plan.turned),
  };
}

export const isSameState = (a, b) => JSON.stringify(a) === JSON.stringify(b);
export const lengthOf = ({ a, b }) => far(a, b);

/** Each wall of a room once, by its longest stretch there. */
export function longestSides(sides) {
  const longest = new Map();
  for (const side of sides.filter(({ cap }) => !cap))
    if (!longest.has(side.wall) || lengthOf(side) > lengthOf(longest.get(side.wall)))
      longest.set(side.wall, side);
  return [...longest.values()];
}

/** Points on a straight wall beside a wall's end: the canvas gives them no handle. */
export function hasHandle(sides, index) {
  const [before, side] = [sides[(index + sides.length - 1) % sides.length], sides[index]];
  if (side.a.kind === 'x' || !(side.cap || before.cap)) return true;
  const unit = ({ a, b }) => [(b.x - a.x) / (far(a, b) || 1), (b.y - a.y) / (far(a, b) || 1)];
  const [u, v] = [unit(before), unit(side)];
  return u[0] * v[0] + u[1] * v[1] < 1 - 1e-6;
}

const number = (value) => String(+value.toFixed(5) + 0);
const place = ({ x, y }) => `${number(x)},${number(y)}`;

function partsOf(state, names) {
  const wallText = ({ wall, answers, thickness }) =>
    `${wall}${answers && ` ${answers}`} ${thickness == null ? 'none' : number(thickness)}`;
  const sideText = ({ a, cap, beyond, ...side }) =>
    `${place(a)}${a.kind} ${cap ? `end of ${side.wall}` : wallText(side)}` +
    (beyond < 0 ? '' : ` ${names[beyond]}`);
  const freeText = ({ a, b, ...wall }) => `${wallText(wall)} ${place(a)} ${place(b)}`;
  return [
    ...state.rooms.map(({ sides }, i) => [names[i], sides.map(sideText).join('; ')]),
    ...state.placed.map(({ name, at, wall }) => [name, `${place(at)} ${wall}`]),
    ...(state.free.length ? [['free', state.free.map(freeText).join('; ')]] : []),
    ...(state.asks ? [['asks', state.asks]] : []),
  ];
}

const NOTHING = 'nothing';
/** Before a saved plan is opened. */
export const EMPTY = { rooms: [], placed: [], free: [] };

export const stateText = (state, names) =>
  partsOf(state, names)
    .map((part) => part.join(' '))
    .join(' | ') || NOTHING;

/** The rooms, doors and so on that aren't as in `before`; `nothing` when they all are. */
export function changeText(before, after, names) {
  const was = new Map(partsOf(before, names));
  const is = new Map(partsOf(after, names));
  const changed = [...is].filter(([name, text]) => was.get(name) !== text);
  const gone = [...was.keys()].filter((name) => !is.has(name)).map((name) => [name, 'gone']);
  return [...changed, ...gone].map((part) => part.join(' ')).join(' | ') || NOTHING;
}

const AT = '(-?[\\d.]+),(-?[\\d.]+)';
const WALL = '(\\S+)(?: ([A-Za-z/]\\S*))? ([\\d.]+|none)';
const SIDE = new RegExp(`^${AT}([sx]?) (?:end of (\\S+)|${WALL}(?: (\\S+))?)$`);
const PLACED = new RegExp(`^${AT} (\\S+)$`);
const FREE = new RegExp(`^${WALL} ${AT} ${AT}$`);
const thicknessIn = (text) => (text === 'none' ? null : +text);

function parseRoom(text, names) {
  const sides = text.split('; ').map((entry) => {
    const found = SIDE.exec(entry);
    if (!found) throw new Error(`Not a side of a room: ${entry}`);
    const [, x, y, kind, capOf, wall, answers = '', thickness, beyond] = found;
    const a = { x: +x, y: +y, kind };
    const side = {
      cap: capOf != null,
      wall: capOf ?? wall,
      thickness: thicknessIn(thickness ?? 0),
      answers,
    };
    return { a, ...side, beyond: names.indexOf(beyond) };
  });
  return { sides: sides.map((side, i) => ({ ...side, b: sides[(i + 1) % sides.length].a })) };
}

const parseFree = (text) =>
  text.split('; ').map((entry) => {
    const [, wall, answers = '', thickness, ...at] = FREE.exec(entry);
    const [ax, ay, bx, by] = at.map(Number);
    return {
      wall,
      answers,
      thickness: thicknessIn(thickness),
      a: { x: ax, y: ay },
      b: { x: bx, y: by },
    };
  });

/** A stored state, or what a drag changed in `before`, read back. */
export function parseState(text, names, before = EMPTY) {
  const rooms = [...before.rooms];
  const placed = new Map(before.placed.map((entry) => [entry.name, entry]));
  const state = { free: before.free };
  if (text !== NOTHING)
    for (const part of text.split(' | ')) {
      const [name] = part.split(' ', 1);
      const rest = part.slice(name.length + 1);
      if (names.includes(name)) rooms[names.indexOf(name)] = parseRoom(rest, names);
      else if (name === 'free') state.free = rest === 'gone' ? [] : parseFree(rest);
      else if (name === 'asks') state.asks = rest;
      else if (rest === 'gone') placed.delete(name);
      else {
        const [, x, y, wall] = PLACED.exec(rest);
        placed.set(name, { name, at: { x: +x, y: +y }, wall });
      }
    }
  return { rooms, placed: [...placed.values()], ...state };
}
