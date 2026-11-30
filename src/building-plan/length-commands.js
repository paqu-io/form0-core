import { distance, dot, segmentFrame, subtract } from './geometry.js';
import { planIssue } from './model.js';
import { buildingPlanRoomSides } from './room-sides.js';

/**
 * A typed length as a command (step 4, 4a, 2026-11-30): `set_length`, by ids, so a host, a laser
 * meter or an AI runs the same edit. The room, the length's two ends on one of its sides (refs as
 * a side's stations list them, `side-stations.js`; an opening may leave out its edge, meaning the
 * one nearer the other end), which end stays and the value in metres:
 *
 *   { type: 'set_length', floorId, roomId, from, to, keep: 'from' | 'to', length }
 *
 * One end stays and the other moves what is there (T3). In 4a only an opening's edge moves: the
 * opening slides, or its width changes when both ends are its own. Corners (4b) and split points
 * (T4) stay. A moved edge within half a millimetre of what it meets lands on it (T10). The session
 * translates the command to the operations core already has, so it previews, applies and undoes
 * as one edit, and its refusals are core's.
 */

/** @typedef {import('./side-stations.js').LengthRef} LengthRef */

// Half a millimetre: a typed edge this close to a row's end or another opening's lands on it.
const LANDING = 0.0005 + 1e-9;
const KEYS = ['type', 'floorId', 'roomId', 'from', 'to', 'keep', 'length'];

const refuse = (code, message) => {
  throw Object.assign(new Error(message), { issues: [planIssue(code, message)] });
};
const micron = (value) => Math.round(value * 1e6) / 1e6;
// What can move when its length is typed: an opening's edge (corners from 4b; split points, T4).
const movable = (ref) => ref?.kind === 'opening';

/**
 * The ends of the length between two stations of a side, `a` before `b`, and the one that stays
 * by default (the start, unless the far end can't move); null when neither end can move.
 * @param {{ refs: LengthRef[] }} a
 * @param {{ refs: LengthRef[] }} b
 * @returns {{ from: LengthRef, to: LengthRef, keep: 'from' | 'to',
 *   movable: { from: boolean, to: boolean } } | null}
 */
export function buildingPlanLengthEnds(a, b) {
  const openingIn = (station, edge) =>
    station.refs.find((ref) => ref.kind === 'opening' && ref.edge === edge);
  // An opening from one station to the other: the length is its width.
  const own = a.refs.find(
    (ref) =>
      ref.kind === 'opening' &&
      ref.edge === 'start' &&
      b.refs.some((other) => other.openingId === ref.openingId && other.edge === 'end')
  );
  let from, to;
  if (own) {
    from = own;
    to = { ...own, edge: 'end' };
  } else {
    // A gap: bounded by a split point at its end (the opening there is another row's), else by
    // the opening facing it, else the corner.
    const pick = (station, facing) =>
      station.refs.find((ref) => ref.kind === 'split') ||
      openingIn(station, facing) ||
      station.refs.find((ref) => ref.kind === 'corner') ||
      station.refs[0];
    from = pick(a, 'end');
    to = pick(b, 'start');
  }
  const ends = { from: movable(from), to: movable(to) };
  if (!ends.from && !ends.to) return null;
  return { from, to, keep: ends.to ? 'from' : 'to', movable: ends };
}

/**
 * The operation a `set_length` command stands for, on the plan as it is.
 * @param {object} plan the session's snapshot
 * @param {object} command
 * @returns {object} an `update_opening`, with the command's other keys (pins, removals)
 * @throws {Error} with `issues`: `invalid_length`, `length_ends_apart`, `length_end_fixed`
 */
export function resolveBuildingPlanLength(plan, command) {
  const { floorId, roomId, from, to, keep, length } = command;
  if (!Number.isFinite(length) || length < 0 || !['from', 'to'].includes(keep))
    refuse('invalid_length', 'Type a length of zero or more, and say which end stays.');
  const floor = plan.floors?.find((entry) => entry.id === floorId);
  const room = floor?.rooms.find((entry) => entry.id === roomId);
  const found =
    room &&
    buildingPlanRoomSides(floor, room, 1)
      .map((side) => locateEnds(side, from, to))
      .find(Boolean);
  if (!found) refuse('length_ends_apart', 'These two ends are not on one side of the room.');
  const [kept, moving] = keep === 'from' ? [found.from, found.to] : [found.to, found.from];
  if (!movable(moving.ref))
    refuse(
      'length_end_fixed',
      moving.ref.kind === 'split'
        ? "A split point doesn't move: keep it and type the other end."
        : "A corner doesn't move by a typed length yet: keep it and type the other end."
    );
  const width = kept.ref.kind === 'opening' && kept.ref.openingId === moving.ref.openingId;
  if (width && !(length > 0)) refuse('invalid_length', 'An opening needs a width.');
  // Which way from the kept end: as the ends lie, or as the command names them.
  const way = Math.sign(moving.along - kept.along) || (keep === 'from' ? 1 : -1);
  const delta = kept.along + way * length - moving.along;
  const rest = Object.fromEntries(Object.entries(command).filter(([key]) => !KEYS.includes(key)));
  return { ...rest, ...openingEdit(floor, found.tangent, moving.ref, delta, width) };
}

// The two ends on one side, with where they lie along it; null when either isn't on it. An
// opening named without its edge: the edge nearer the other end (both edges, for its own width).
function locateEnds(side, from, to) {
  const frame = segmentFrame(side.start, side.end);
  const along = (point) => dot(subtract(point, frame.start), frame.tangent);
  const matches = (candidate, ref) =>
    ref?.kind === 'opening'
      ? candidate.kind === 'opening' &&
        candidate.openingId === ref.openingId &&
        (!ref.edge || candidate.edge === ref.edge)
      : candidate.kind === ref?.kind && candidate.vertexId === ref?.vertexId;
  const entries = (ref) =>
    side.stations.flatMap((station) =>
      station.refs
        .filter((candidate) => matches(candidate, ref))
        .map((candidate) => ({ ref: candidate, along: along(station.at) }))
    );
  const a = entries(from);
  const b = entries(to);
  if (!a.length || !b.length) return null;
  if (from.kind === 'opening' && !from.edge && !to.edge && from.openingId === to.openingId)
    return {
      from: a.find((entry) => entry.ref.edge === 'start'),
      to: b.find((entry) => entry.ref.edge === 'end'),
      tangent: frame.tangent,
    };
  const centre = (list) => list.reduce((sum, entry) => sum + entry.along, 0) / list.length;
  const nearest = (list, value) =>
    list.reduce((best, entry) =>
      Math.abs(entry.along - value) < Math.abs(best.along - value) ? entry : best
    );
  return { from: nearest(a, centre(b)), to: nearest(b, centre(a)), tangent: frame.tangent };
}

// An opening's edge moved `delta` along the side: the opening slides, or its width changes.
function openingEdit(floor, tangent, ref, delta, width) {
  const wall = floor.walls.find((entry) =>
    [...(entry.doors || []), ...(entry.windows || [])].some((item) => item.id === ref.openingId)
  );
  const opening = [...wall.doors, ...wall.windows].find((item) => item.id === ref.openingId);
  const segment = wall.segments.find((entry) => entry.id === opening.segmentId);
  const along = segmentFrame(segment.start, segment.end);
  const way = Math.sign(dot(along.tangent, tangent)) || 1;
  // The side's start edge is the segment's low end when they run the same way.
  const low = (ref.edge === 'start') === way > 0;
  const shift = delta * way;
  let lo = opening.offset;
  let hi = opening.offset + opening.width;
  if (!width || low) lo += shift;
  if (!width || !low) hi += shift;
  const marks = landingMarks(floor, wall, segment, opening.id);
  const landing = (value) => {
    const near = marks.find((mark) => Math.abs(mark - value) <= LANDING);
    return near === undefined ? 0 : near - value;
  };
  if (width) {
    if (low) lo += landing(lo);
    else hi += landing(hi);
  } else {
    const moves = [landing(lo), landing(hi)].filter((value) => value !== 0);
    const nudge = moves.sort((p, q) => Math.abs(p) - Math.abs(q))[0] || 0;
    lo += nudge;
    hi += nudge;
  }
  return {
    type: 'update_opening',
    floorId: floor.id,
    wallId: wall.id,
    openingId: opening.id,
    segmentId: segment.id,
    offset: micron(lo),
    width: micron(hi - lo),
  };
}

// What a typed edge lands on: the segment's ends, its rows' ends, the other openings' edges.
function landingMarks(floor, wall, segment, openingId) {
  const marks = [0, distance(segment.start, segment.end)];
  for (const room of floor.rooms)
    for (const face of room.faces || [])
      for (const binding of face.bindings || [])
        if (binding.segmentId === segment.id) marks.push(...binding.interval);
  for (const other of [...(wall.doors || []), ...(wall.windows || [])])
    if (other.id !== openingId && other.segmentId === segment.id)
      marks.push(other.offset, other.offset + other.width);
  return marks;
}
