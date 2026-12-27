import { readFileSync } from 'node:fs';
import { brotliDecompressSync } from 'node:zlib';
import {
  BUILDING_PLAN_PROPERTIES,
  createBuildingPlanSnapshot,
  validateBuildingPlanSnapshot,
} from '../../src/building-plan/model.js';
import { writeBack } from '../helpers/building-plan-derive.js';
import { planTurn } from '../helpers/plan-turns.js';
import { far, openSnapshot, openingPlaces } from '../helpers/room-layouts.js';
import { addResult, invalid, outwardsOf, place, thrown, tryDrag } from './drags.js';
import { EMPTY, lengthOf, readState } from './plan-state.js';

// Plans saved while the building plan was developed, most of them by its tests: every floor worked out
// again as its first edit does, and every drag of a wall or a corner recorded on them. `saved/` holds
// them, as JSON compressed with Brotli.

/** The rooms' names, in every saved plan. */
export const SAVED_ROOMS = ['R1', 'R2', 'R3'];

const readSaved = (name) => {
  const file = readFileSync(new URL(`./saved/${name}.json.br`, import.meta.url));
  return JSON.parse(brotliDecompressSync(file));
};

const attempt = (run) => {
  try {
    return run();
  } catch (error) {
    const code = error.issues?.[0]?.code ?? error.code;
    return { refusal: code ? `refused ${code}` : thrown(error) };
  }
};

const AS_DRAWN = planTurn();

function workOut(floor, properties) {
  const written = writeBack(floor, { ...BUILDING_PLAN_PROPERTIES, ...properties }).floor;
  const [issue] = validateBuildingPlanSnapshot({
    ...createBuildingPlanSnapshot(),
    floors: [written],
  });
  if (issue) return { refusal: invalid(issue) };
  return {
    state: readState({
      floor: () => written,
      turned: AS_DRAWN,
      doorIds: openingPlaces(floor, AS_DRAWN).map(({ id }) => id),
      openings: () => openingPlaces(written, AS_DRAWN),
    }),
  };
}

/** @returns {{ start: Object, tried: Map, results: Map<string, Object> }} what each saved floor becomes */
export function savedFloors() {
  const { specifications, floors } = readSaved('floors');
  const tried = new Map(floors.map((entry, i) => [`floor ${i + 1}`, entry]));
  const results = new Map(
    [...tried].map(([key, { floor, specifications: at }]) => [
      key,
      attempt(() => workOut(floor, specifications[at])),
    ])
  );
  return { start: EMPTY, tried, results };
}

/** A recorded command as the suite's own drags are: where, which way, how far. */
function dragOf(command, floor, { rooms }) {
  const room = floor.rooms.findIndex(
    ({ id, faces }) => id === command.roomId || faces.some((face) => face.id === command.faceId)
  );
  const { vertices, edges, faces } = floor.rooms[room];
  const { sides } = rooms[room];
  const name = SAVED_ROOMS[room];
  if (command.type === 'move_corner') {
    const vertex = vertices.find(({ id }) => id === command.vertexId);
    const at = [vertex.x, vertex.y];
    const by = [command.point.x - vertex.x, command.point.y - vertex.y];
    const { kind } = sides[edges.findIndex(({ startId }) => startId === vertex.id)].a;
    const key = `${name} ${place(vertex)}${kind} by ${place({ x: by[0], y: by[1] })}`;
    return { key, kind: 'corner', room, at, by, distance: far(vertex, command.point) };
  }
  if (command.type !== 'resize_face') return { key: `${name} ${command.type}`, kind: 'other' };
  const { edgeIds } = faces.find(({ id }) => id === command.faceId);
  const side = edgeIds
    .map((id) => sides[edges.findIndex((edge) => edge.id === id)])
    .reduce((best, entry) => (lengthOf(entry) > lengthOf(best) ? entry : best));
  const { a, b, wall, beyond } = side;
  const at = [(a.x + b.x) / 2, (a.y + b.y) / 2];
  const { distance: by } = command;
  const distance = Math.abs(by);
  return {
    key: `${name} wall ${place({ x: at[0], y: at[1] })} ${by < 0 ? 'in' : 'out'} ${+distance.toFixed(3)}`,
    kind: 'wall',
    room,
    at,
    by,
    outwards: outwardsOf(side),
    distance,
    wall,
    shared: beyond >= 0,
  };
}

/** One saved plan, and each drag recorded on it, back at once too. */
function dragsOn({ snapshot, commands, ...options }, properties) {
  const plan = openSnapshot({ snapshot, properties, ...options });
  const start = readState(plan);
  const tried = new Map();
  const results = new Map();
  for (const command of commands) {
    const drag = { ...dragOf(command, plan.floor(), start), command };
    let { key } = drag;
    for (let i = 2; tried.has(key); i++) key = `${drag.key} (${i})`;
    tried.set(key, drag);
    const there = tryDrag(plan, drag, { back: drag.kind !== 'other' });
    addResult(results, key, there, start, SAVED_ROOMS);
  }
  return { start, tried, results };
}

/**
 * @returns {{ start: Object, tried: Map, results: Map<string, Object>,
 *   after: Map<string, { start: Object, tried: Map, results: Map }>, onlyOpened: boolean }}
 *   `results`: each saved plan as opened. `after`: by plan, the drags recorded on it. `onlyOpened`:
 *   `tried` holds no drags itself.
 */
export function recordedDrags() {
  const { specifications, plans } = readSaved('drags');
  const tried = new Map(plans.map((entry, i) => [`plan ${i + 1}`, entry]));
  const results = new Map();
  const after = new Map();
  for (const [key, { specifications: at, ...plan }] of tried) {
    const from = attempt(() => dragsOn({ answer: 'apply', ...plan }, specifications[at]));
    results.set(key, from.refusal ? from : { state: from.start });
    if (!from.refusal) after.set(key, from);
  }
  return { start: EMPTY, tried, results, after, onlyOpened: true };
}
