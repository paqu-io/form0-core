import { far } from '../helpers/room-layouts.js';

// What a plan shows, as written in `plans.js` however it is laid on the page, and the same as text:
//   B 0,0 W1 0.2; 5,0 W2 0.2; 5,3 W3.1 0.2 R2; 3,3s W3 0.2 | door1 4.05,3.1 W3.1
// Each corner, then the side that starts there: its wall, thickness and the room beyond. `s`: the
// point where a shared wall ends; `x`: a Split point; `end of W3`: a stretch that is a wall's end.
// `W3 brick/paint 0.2`: the wall's material and this side's finish, where they have
// an answer of their own.

const kindOf = (vertex) => (vertex.editingCutId ? 'x' : vertex.physicalBoundaryId ? 's' : '');

/** `brick`, `brick/paint`, `/paint`, or nothing when both follow the defaults. */
function answersOf(wall, room) {
  const { finish } = wall.sides.find((side) => side.roomId === room.id).overrides;
  return `${wall.overrides.material ?? ''}${finish ? `/${finish}` : ''}`;
}

function sidesOf(room, floor, turned) {
  const vertexOf = new Map(room.vertices.map((vertex) => [vertex.id, vertex]));
  const faceOf = new Map(room.faces.flatMap((face) => face.edgeIds.map((id) => [id, face])));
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

/** @returns {{ rooms: Array<{ sides: Array }>, doors: Array<{ name, at, wall }> }} */
export function readState(plan) {
  const floor = plan.floor();
  const nameOf = (id) => `door${plan.doorIds.indexOf(id) + 1}`;
  return {
    rooms: floor.rooms.map((room) => ({ sides: sidesOf(room, floor, plan.turned) })),
    doors: plan
      .doorPlaces()
      .map(({ id, at, wall }) => ({ name: nameOf(id), at, wall }))
      .sort((a, b) => a.name.localeCompare(b.name)),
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
  const sideText = ({ a, cap, wall, thickness, answers, beyond }) =>
    `${place(a)}${a.kind} ` +
    (cap ? `end of ${wall}` : `${wall}${answers && ` ${answers}`} ${number(thickness)}`) +
    (beyond < 0 ? '' : ` ${names[beyond]}`);
  return [
    ...state.rooms.map(({ sides }, i) => [names[i], sides.map(sideText).join('; ')]),
    ...state.doors.map(({ name, at, wall }) => [name, `${place(at)} ${wall}`]),
  ];
}

export const stateText = (state, names) =>
  partsOf(state, names)
    .map((part) => part.join(' '))
    .join(' | ');

/** The rooms and doors that aren't as in `before`; `nothing` when they all are. */
export function changeText(before, after, names) {
  const was = new Map(partsOf(before, names));
  const is = new Map(partsOf(after, names));
  const changed = [...is].filter(([name, text]) => was.get(name) !== text);
  const gone = [...was.keys()].filter((name) => !is.has(name)).map((name) => [name, 'gone']);
  return [...changed, ...gone].map((part) => part.join(' ')).join(' | ') || 'nothing';
}

const SIDE =
  /^(-?[\d.]+),(-?[\d.]+)([sx]?) (?:end of (\S+)|(\S+)(?: ([A-Za-z/]\S*))? ([\d.]+)(?: (\S+))?)$/;
const DOOR = /^(-?[\d.]+),(-?[\d.]+) (\S+)$/;

function parseRoom(text, names) {
  const sides = text.split('; ').map((entry) => {
    const found = SIDE.exec(entry);
    if (!found) throw new Error(`Not a side of a room: ${entry}`);
    const [, x, y, kind, capOf, wall, answers = '', thickness, beyond] = found;
    const a = { x: +x, y: +y, kind };
    const side = {
      cap: capOf != null,
      wall: capOf ?? wall,
      thickness: +(thickness ?? 0),
      answers,
    };
    return { a, ...side, beyond: names.indexOf(beyond) };
  });
  return { sides: sides.map((side, i) => ({ ...side, b: sides[(i + 1) % sides.length].a })) };
}

/** A stored state, or what a drag changed in `before`, read back. */
export function parseState(text, names, before = { rooms: [], doors: [] }) {
  const state = { rooms: [...before.rooms], doors: new Map(before.doors.map((d) => [d.name, d])) };
  if (text !== 'nothing')
    for (const part of text.split(' | ')) {
      const [name] = part.split(' ', 1);
      const rest = part.slice(name.length + 1);
      if (names.includes(name)) state.rooms[names.indexOf(name)] = parseRoom(rest, names);
      else if (rest === 'gone') state.doors.delete(name);
      else {
        const [, x, y, wall] = DOOR.exec(rest);
        state.doors.set(name, { name, at: { x: +x, y: +y }, wall });
      }
    }
  return { rooms: state.rooms, doors: [...state.doors.values()] };
}
