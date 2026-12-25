import { far } from '../helpers/room-layouts.js';
import { hasHandle, lengthOf, readState } from './plan-state.js';

// The drags a plan offers, and one of them tried: there, back, and back after a Save.

const DIRECTIONS = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
const place = ({ x, y }) => `${+x.toFixed(3)},${+y.toFixed(3)}`;

/** Every corner four ways and every wall both ways, by each distance. */
export function dragsOf(state, names, distances) {
  return state.rooms.flatMap(({ sides }, room) => {
    const corners = sides
      .filter((_, i) => hasHandle(sides, i))
      .flatMap(({ a }) =>
        Object.entries(DIRECTIONS).flatMap(([way, [x, y]]) =>
          distances.map((d) => ({
            key: `${names[room]} ${place(a)}${a.kind} ${way} ${d}`,
            kind: 'corner',
            room,
            at: [a.x, a.y],
            by: [x * d, y * d],
            distance: d,
          }))
        )
      );
    const longest = new Map();
    for (const side of sides.filter(({ cap }) => !cap))
      if (!longest.has(side.wall) || lengthOf(side) > lengthOf(longest.get(side.wall)))
        longest.set(side.wall, side);
    const walls = [...longest.values()].flatMap(({ a, b, wall, beyond }) => {
      const at = [(a.x + b.x) / 2, (a.y + b.y) / 2];
      return distances.flatMap((d) =>
        ['in', 'out'].map((way) => ({
          key: `${names[room]} wall ${place({ x: at[0], y: at[1] })} ${way} ${d}`,
          kind: 'wall',
          room,
          at,
          by: way === 'in' ? -d : d,
          distance: d,
          wall,
          shared: beyond >= 0,
        }))
      );
    });
    return [...corners, ...walls];
  });
}

const commandOf = (plan, { kind, room, at, by }) =>
  kind === 'corner' ? plan.cornerCommand(room, at, by) : plan.wallCommand(room, at, by);

/** `null` when it goes through; else why not. */
function refusalOf(plan, command) {
  let result;
  try {
    result = plan.apply(command);
  } catch (error) {
    return `threw ${error.message.replace(/\s+/g, ' ').slice(0, 80)}`;
  }
  if (result.status === 'applied') return null;
  const reason = result.issues?.[0]?.code ?? result.status;
  return `${result.status === 'conflict' ? 'refused' : 'asks'} ${reason}`;
}

const outcome = (plan, refusal) => {
  if (refusal) return { refusal };
  const [issue] = plan.validate();
  return issue ? { refusal: `leaves an invalid plan: ${issue.code}` } : { state: readState(plan) };
};

/** The way back: the same corner or wall, or what stands where a corner was dropped. */
function goBack(plan, drag, first) {
  const { room, at, by } = drag;
  const { vertices, faces } = plan.floor().rooms[room];
  let command = null;
  if (drag.kind === 'wall') {
    if (faces.some(({ id }) => id === first.faceId)) command = { ...first, distance: -by };
  } else {
    const point = plan.turned.to({ x: at[0], y: at[1] });
    const vertex =
      vertices.find(({ id }) => id === first.vertexId) ??
      vertices.find((entry) => far(entry, first.point) < 0.02);
    if (vertex) command = { ...first, vertexId: vertex.id, point };
  }
  if (!command) return { refusal: 'gone' };
  return outcome(plan, refusalOf(plan, command));
}

/**
 * One drag from a saved plan, which stays as it is.
 * @returns {{ refusal?: string, state?: Object, back?: Object, saved?: Object }} the state it leaves;
 *   with `ways`, also what the way back leaves, and the way back after a Save. After a Save a shared
 *   wall dragged back moves only its own room, by design: not tried.
 */
export function tryDrag(plan, drag, { ways = false } = {}) {
  const dragged = plan.copy();
  const command = commandOf(dragged, drag);
  const there = outcome(dragged, refusalOf(dragged, command));
  if (!ways || there.refusal) return there;
  const saved = drag.shared ? null : goBack(dragged.copy(), drag, command);
  return { ...there, back: goBack(dragged, drag, command), ...(saved && { saved }) };
}
