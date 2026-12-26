import { distanceTo, far } from '../helpers/room-layouts.js';

// How two states of one plan differ as a person sees them. Internal ids don't count.

const nearest = (point, list) => Math.min(Infinity, ...list.map((entry) => far(point, entry)));
const cornersOf = ({ sides }) => sides.map((side) => side.a);
const place = ({ x, y }) => `${+x.toFixed(3)},${+y.toFixed(3)}`;
export const millimetres = (metres) => `${+(metres * 1000).toFixed(metres < 0.01 ? 2 : 0)} mm`;

/** How far one outline lies from the other as drawn: points on a straight wall don't count. */
function outlineOff(room, other) {
  const off = (from, to) =>
    cornersOf(from).map((c) => Math.min(...to.sides.map(({ a, b }) => distanceTo(c, a, b))));
  return Math.max(...off(room, other), ...off(other, room));
}

/** The same outline may start at another corner: the shift that brings the corners together. */
function bestShift(room, other) {
  const [corners, others] = [cornersOf(room), cornersOf(other)];
  let best = { shift: 0, off: Infinity };
  for (let shift = 0; shift < corners.length; shift++) {
    const off = Math.max(
      ...corners.map((corner, i) => far(corner, others[(i + shift) % others.length]))
    );
    if (off < best.off) best = { shift, off };
  }
  return best;
}

function roomDifference(room, other, name, tolerance) {
  const drawn = outlineOff(room, other);
  const [count, now] = [room.sides.length, other.sides.length];
  const corners = count === now ? '' : `, ${count} corners now ${now}`;
  if (drawn > tolerance)
    return { kind: 'outline', text: `${name}'s outline ${millimetres(drawn)} off${corners}` };
  if (count !== now) return { kind: 'points', text: `points along ${name}'s walls${corners}` };
  const { shift, off } = bestShift(room, other);
  if (off > tolerance)
    return { kind: 'points', text: `a point along ${name}'s walls ${millimetres(off)} off` };
  const pairs = room.sides.map((side, i) => [side, other.sides[(i + shift) % now]]);
  const splits = pairs.filter(([{ a }, { a: b }]) => (a.kind === 'x') !== (b.kind === 'x'));
  if (splits.length)
    return {
      kind: 'points',
      text: splits
        .map(([{ a }]) => `${name}'s Split point ${a.kind === 'x' ? 'gone' : 'new'} at ${place(a)}`)
        .join(', '),
    };
  const say = (list, text) => [...new Set(list.map(text))].join(', ');
  const walls = pairs.filter(
    ([a, b]) =>
      a.beyond !== b.beyond ||
      a.cap !== b.cap ||
      a.answers !== b.answers ||
      Math.abs(a.thickness - b.thickness) > 1e-5
  );
  const wall = ({ cap, wall: name, answers, thickness }) =>
    cap ? `the end of ${name}` : `${name}${answers && ` ${answers}`} ${thickness}`;
  if (walls.length)
    return {
      kind: 'walls',
      text: `${name}: ${say(walls, ([a, b]) => `${wall(a)} is ${wall(b)}`)}`,
    };
  const names = pairs.filter(([a, b]) => a.wall !== b.wall);
  if (names.length)
    return { kind: 'names', text: `${name}: ${say(names, ([a, b]) => `${a.wall} is ${b.wall}`)}` };
  return null;
}

function freeWallDifference(wall, walls, tolerance) {
  const offOf = (other) => Math.max(far(wall.a, other.a), far(wall.b, other.b));
  const now = walls.reduce((best, other) => (offOf(other) < offOf(best) ? other : best));
  const off = offOf(now);
  const about = ({ answers, thickness }) => `${answers && `${answers} `}${thickness}`;
  if (off > tolerance)
    return { kind: 'outline', text: `the free wall ${wall.wall} ${millimetres(off)} off` };
  if (now.answers !== wall.answers || Math.abs(now.thickness - wall.thickness) > 1e-5)
    return { kind: 'walls', text: `the free wall ${wall.wall} ${about(wall)} is ${about(now)}` };
  return now.wall === wall.wall
    ? null
    : { kind: 'names', text: `the free wall ${wall.wall} is ${now.wall}` };
}

function freeWallDifferences(before, after, tolerance) {
  const [was, is] = [before.length, after.length];
  return was === is
    ? before.map((wall) => freeWallDifference(wall, after, tolerance))
    : [{ kind: 'walls', text: `free walls: ${was}, now ${is}` }];
}

/**
 * @param {Object} options
 * @param {string[]} options.names the rooms'
 * @param {number} [options.tolerance] metres; as `near` in the other tests
 * @returns {Array<{ kind: 'outline'|'points'|'walls'|'names'|'door', text: string }>}
 */
export function differences(before, after, { names, tolerance = 5e-6 }) {
  const found = before.rooms.map((room, i) =>
    roomDifference(room, after.rooms[i], names[i], tolerance)
  );
  for (const door of before.placed) {
    const now = after.placed.find((entry) => entry.name === door.name);
    const off = now && far(door.at, now.at);
    if (!now) found.push({ kind: 'door', text: `${door.name} is gone` });
    else if (off > Math.max(tolerance, 1e-5))
      found.push({ kind: 'door', text: `${door.name} ${millimetres(off)} off` });
  }
  return [...found, ...freeWallDifferences(before.free, after.free, tolerance)].filter(Boolean);
}
