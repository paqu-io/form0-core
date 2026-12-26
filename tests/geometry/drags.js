import { far } from '../helpers/room-layouts.js';
import { differences } from './differences.js';
import { hasHandle, longestSides, readState } from './plan-state.js';

// The drags a plan offers, and one of them tried: there, back, and back after a Save.

export const WAYS_BACK = ['back', 'halves', 'saved'];

/** Which way is out of the room: outlines run clockwise on the page. */
export const outwardsOf = ({ a, b }) => [(b.y - a.y) / far(a, b), (a.x - b.x) / far(a, b)];

const DIRECTIONS = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
export const place = ({ x, y }) => `${+x.toFixed(3)},${+y.toFixed(3)}`;

function listDrags(state, names, distances) {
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
    const walls = longestSides(sides).flatMap((side) => {
      const { a, b, wall, beyond } = side;
      const at = [(a.x + b.x) / 2, (a.y + b.y) / 2];
      return distances.flatMap((d) =>
        ['in', 'out'].map((way) => ({
          key: `${names[room]} wall ${place({ x: at[0], y: at[1] })} ${way} ${d}`,
          kind: 'wall',
          room,
          at,
          by: way === 'in' ? -d : d,
          outwards: outwardsOf(side),
          distance: d,
          wall,
          shared: beyond >= 0,
        }))
      );
    });
    return [...corners, ...walls];
  });
}

/** @returns {Map<string, Object>} every corner four ways and every wall both ways, by each distance */
export function dragsOf(state, names, distances) {
  const drags = new Map();
  for (const drag of listDrags(state, names, distances)) {
    // Two corners less than a millimetre apart.
    let { key } = drag;
    for (let i = 2; drags.has(key); i++) key = `${drag.key} (${i})`;
    drags.set(key, { ...drag, key });
  }
  return drags;
}

/** A recorded drag has its command. */
const commandOf = (plan, { command, kind, room, at, by }) =>
  command ??
  (kind === 'corner' ? plan.cornerCommand(room, at, by) : plan.wallCommand(room, at, by));

export const thrown = (error) => `threw ${error.message.replace(/\s+/g, ' ').slice(0, 80)}`;
export const invalid = (issue) => `leaves an invalid plan: ${issue.code}`;

/**
 * @returns {{ refusal: string } | { state: Object }} what a command leaves on a plan, or why it doesn't
 *   go. `state.asks`: the answers it asked to choose from first, on a plan that gives one.
 */
export function outcomeOf(plan, command) {
  let result;
  try {
    result = plan.apply(command);
  } catch (error) {
    return { refusal: thrown(error) };
  }
  if (result.status !== 'applied') {
    const reason = result.issues?.[0]?.code ?? result.status;
    return { refusal: `${result.status === 'conflict' ? 'refused' : 'asks'} ${reason}` };
  }
  const [issue] = plan.validate();
  if (issue) return { refusal: invalid(issue) };
  return { state: { ...readState(plan), ...(result.asked && { asks: result.asked }) } };
}

/** The same corner back at its place, or the one that stands where it was dropped. */
function cornerBack(plan, { room, at }, first) {
  const { vertices } = plan.floor().rooms[room];
  const vertex =
    vertices.find(({ id }) => id === first.vertexId) ??
    vertices.find((entry) => far(entry, first.point) < 0.02);
  const point = plan.turned.to({ x: at[0], y: at[1] });
  return vertex && { ...first, vertexId: vertex.id, point };
}

/** The same wall back by `distance`, or the one that stands where it was dropped, `off` its place. */
function wallBack(plan, { room, at, outwards }, first, off, distance) {
  const isThere = plan.floor().rooms[room].faces.some(({ id }) => id === first.faceId);
  const dropped = at.map((value, i) => value + outwards[i] * off);
  const face = isThere ? { id: first.faceId } : plan.findFace(room, dropped, outwards);
  return face && { ...first, faceId: face.id, distance };
}

/** The way back, a wall's in `goes` equal parts. */
function goBack(plan, drag, { removeOpeningIds: _, ...first }, goes = 1) {
  let there;
  for (let left = goes; left > 0; left--) {
    const command =
      drag.kind === 'corner'
        ? cornerBack(plan, drag, first)
        : wallBack(plan, drag, first, (drag.by * left) / goes, -drag.by / goes);
    there = command ? outcomeOf(plan, command) : { refusal: 'gone' };
    if (there.refusal) break;
  }
  return there;
}

/** One drag in a copy of a saved plan. */
export function dragOnce(plan, drag) {
  const dragged = plan.copy();
  const command = commandOf(dragged, drag);
  return { dragged, command, there: outcomeOf(dragged, command) };
}

function inHalves(plan, drag) {
  const { dragged, command } = dragOnce(plan, drag);
  return goBack(dragged, drag, command, 2);
}

/**
 * One drag from a saved plan, which stays as it is.
 * @param {Object} [options]
 * @param {boolean} [options.back] also dragged back at once
 * @param {boolean} [options.halves] a shared wall is also dragged back in two goes: dragged far, it
 *   parts into two walls, which become one on the way
 * @param {boolean} [options.saved] also dragged back after a Save. A shared wall isn't: it then moves
 *   only its own room, by design.
 * @returns {{ refusal?: string, state?: Object, back?: Object, halves?: Object, saved?: Object }} the
 *   state it leaves, and what each way back leaves
 */
export function tryDrag(plan, drag, { back = false, halves = false, saved = false } = {}) {
  const { dragged, command, there } = dragOnce(plan, drag);
  if (there.refusal) return there;
  const reopened = saved && !drag.shared && dragged.copy();
  return {
    ...there,
    ...(back && { back: goBack(dragged, drag, command) }),
    ...(halves && drag.shared && { halves: inHalves(plan, drag) }),
    ...(reopened && { saved: goBack(reopened, drag, command) }),
  };
}

/** Adds a result, and under `<key> / <way back>` those that don't return to `start`. */
export function addResult(results, key, { refusal, state, ...ways }, start, names) {
  results.set(key, refusal ? { refusal } : { state });
  for (const step of WAYS_BACK) {
    const back = ways[step];
    if (back && (back.refusal || differences(start, back.state, { names }).length))
      results.set(`${key} / ${step}`, back);
  }
}
