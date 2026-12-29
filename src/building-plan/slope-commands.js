import { cross, subtract } from './geometry.js';
import { planIssue } from './model.js';
import { buildingPlanRoomSides } from './room-sides.js';
import {
  buildingPlanLengthReached,
  locateEnds,
  resolveBuildingPlanLength,
} from './length-commands.js';
import { resolveLinearSlope } from './linear-length-commands.js';
import { buildingPlanSlope, slopeTarget } from './slope.js';

/**
 * A diagonal's run, rise or angle typed (D11, 2026-12-21): `set_length` with one of them in place
 * of `length`, the same ends and kept end (T3; G37's bend and T4's split points stay):
 *
 *   { type: 'set_length', floorId, roomId, from, to, keep, run | rise | angle }
 *
 * The run and rise are along the plan's x and y; the angle is from the run, 0° to 90°, in degrees.
 * A typed run keeps the rise, a typed rise keeps the run, a typed angle keeps the length
 * (`slope.js`). Only between a side's two corners, or a free wall's or beam's two ends, and only on
 * a diagonal; 0 straightens it. A free wall's or beam's free end moves (`resolveLinearSlope`).
 *
 * A room side turns about its kept corner and the wall beyond the moving corner slides parallel
 * (T3), as two of today's edits run as one (the session's chain, a `batch` only a typed command
 * makes): the moving corner along the wall beyond's line to where the new direction meets it
 * (`move_corner`: that wall only gets shorter or longer), then along the new line to the value
 * (`set_length`, resolved on the plan the first step left). Turning first keeps a neighbour across
 * the shared wall in one slant; when it is refused (`orElse`), the other way round: along the side
 * first, then turned. Neither touches `derive/`.
 */

const MEASURES = ['length', 'run', 'rise', 'angle'];
const KEYS = ['type', 'floorId', 'roomId', 'from', 'to', 'keep', ...MEASURES];
// Lines closer than this to parallel don't meet.
const PARALLEL = 1e-9;
// A corner already this near where it goes doesn't move.
const STILL = 1e-9;

const refuse = (code, message) => {
  throw Object.assign(new Error(message), { issues: [planIssue(code, message)] });
};
const micron = (p) => ({ x: Math.round(p.x * 1e6) / 1e6 + 0, y: Math.round(p.y * 1e6) / 1e6 + 0 });
const gap = (p, q) => Math.hypot(q.x - p.x, q.y - p.y);

// Where the line through `p` along `dir` meets the line through `q` along `other`; null: parallel.
function meet(p, dir, q, other) {
  const denominator = cross(dir, other);
  if (Math.abs(denominator) <= PARALLEL) return null;
  const t = cross(subtract(q, p), other) / denominator;
  return { x: p.x + dir.x * t, y: p.y + dir.y * t };
}

/**
 * The operation a typed `set_length` stands for: its length (`length-commands.js`), or its run,
 * rise or angle (above).
 * @param {object} plan the session's snapshot
 * @param {object} command
 * @throws {Error} with `issues`: `invalid_length`, `slope_needs_whole_side`,
 *   `slope_needs_diagonal`, and a typed length's
 */
export function resolveBuildingPlanTypedLength(plan, command) {
  const given = MEASURES.filter((key) => command[key] !== undefined);
  if (given.length > 1)
    refuse('invalid_length', 'Type one value: a length, a run, a rise or an angle.');
  const [measure = 'length'] = given;
  if (measure === 'length') return resolveBuildingPlanLength(plan, command);
  const value = command[measure];
  if (
    !Number.isFinite(value) ||
    value < 0 ||
    (measure === 'angle' && value > 90) ||
    !['from', 'to'].includes(command.keep)
  )
    refuse(
      'invalid_length',
      'Type a run or rise of zero or more, or an angle from 0° to 90°, and say which end stays.'
    );
  const { floorId, roomId, from, to } = command;
  const floor = plan.floors?.find((entry) => entry.id === floorId);
  const room = floor?.rooms.find((entry) => entry.id === roomId);
  const rest = Object.fromEntries(Object.entries(command).filter(([key]) => !KEYS.includes(key)));
  if ([from?.kind, to?.kind].some((kind) => ['free_wall', 'beam'].includes(kind)))
    return { ...rest, ...resolveLinearSlope(floor, room, command, measure, value) };
  if (from?.kind !== 'corner' || to?.kind !== 'corner')
    refuse('slope_needs_whole_side', SLOPE_ENDS);
  return roomSideSlope(plan, floor, room, command, measure, value, rest);
}

/**
 * A bend kept where a shared wall ends slides along that wall as the side turns (by millimetres), so
 * a run, rise or angle aimed from its old place misses: the operations that aim it again from there.
 * @param {object} plan the plan the edit left
 * @param {object} command the `set_length` typed
 * @returns {object[]} none for a length, a value reached, or one that can't be aimed again
 */
export function aimBuildingPlanSlopeAgain(plan, { removeOpeningIds: _, ...command }) {
  if (command.length !== undefined || buildingPlanLengthReached(plan, command) !== false) return [];
  try {
    const next = resolveBuildingPlanTypedLength(plan, command);
    return next.type === 'batch' ? next.operations : [next];
  } catch {
    return [];
  }
}

function roomSideSlope(plan, floor, room, { from, to, keep }, measure, value, rest) {
  const sides = room ? buildingPlanRoomSides(floor, room, 1) : [];
  const found = sides.map((side) => locateEnds(side, from, to)).find(Boolean);
  if (!found) refuse('length_ends_apart', 'These two ends are not on one side of the room.');
  const { side } = found;
  const ends = [found.from.station, found.to.station];
  if (!ends.includes(side.stations[0]) || !ends.includes(side.stations.at(-1)))
    refuse('slope_needs_whole_side', SLOPE_ENDS);
  const [stays, moving] = keep === 'from' ? [found.from, found.to] : [found.to, found.from];
  if (moving.station.bend)
    refuse(
      'length_end_fixed',
      "The shared wall ends at this corner, so it doesn't move: keep it and type the other end."
    );
  const [K, C] = [stays.station.at, moving.station.at];
  if (!buildingPlanSlope(K, C))
    refuse('slope_needs_diagonal', 'This runs along x or y: type its length.');
  const target = slopeTarget(K, C, measure, value);
  // The wall beyond the moving corner, and the line it runs along.
  const index = sides.indexOf(side);
  const beyond =
    moving.station === side.stations[0] ? sides.at(index - 1) : sides[(index + 1) % sides.length];
  const along = subtract(beyond.end, beyond.start);
  // Each step keeps the command's other keys (pins, widths); openings to remove go on the chain.
  const { removeOpeningIds, ...kept } = rest;
  const step = (operation) => ({ ...kept, floorId: floor.id, roomId: room.id, ...operation });
  // A bend kept stays where it is (G37), where a drag would slide it.
  const holds = stays.station.bend ? { keepsBend: true } : {};
  const move = (point, more) =>
    step({
      type: 'move_corner',
      vertexId: moving.ref.vertexId,
      point: micron(point),
      ...holds,
      ...more,
    });
  const slide = (length) => step({ type: 'set_length', from, to, keep, length });
  const chain = (operations) => ({ ...rest, type: 'batch', floorId: floor.id, operations });
  const length = gap(K, target);
  // Turning first: where the new direction meets the wall beyond's line.
  const turned = meet(K, subtract(target, K), C, along);
  // Sliding first: where the side's line meets the wall beyond's line moved through the target.
  const slid = meet(K, subtract(C, K), target, along);
  const turn =
    turned &&
    (gap(turned, C) <= STILL
      ? [slide(length)]
      : gap(turned, target) <= STILL
        ? [move(target)]
        : [move(turned, { towards: target }), slide(length)]);
  const slideFirst = slid && [slide(gap(K, slid)), move(target)];
  const [first, second] = [turn, slideFirst].filter(Boolean);
  if (!first) refuse('length_end_fixed', "This corner can't move along its side: keep it instead.");
  // One step: the edit itself, with the openings to remove; a length resolves here, as typed.
  if (first.length === 1) {
    const [only] = first;
    const operation = removeOpeningIds ? { ...only, removeOpeningIds } : only;
    return only.type === 'set_length' ? resolveBuildingPlanLength(plan, operation) : operation;
  }
  return second ? { ...chain(first), orElse: chain(second) } : chain(first);
}

const SLOPE_ENDS =
  "A run, rise or angle is typed between a side's two corners, or a free wall's or beam's two ends.";
