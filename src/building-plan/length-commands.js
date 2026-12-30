import { dot, segmentFrame, subtract } from './geometry.js';
import { planIssue } from './model.js';
import { buildingPlanRoomSides } from './room-sides.js';
import { resolveColumnLength } from './column-lengths.js';
import { resolveLinearLength } from './linear-length-commands.js';
import { openingEdgeEdit } from './opening-edge-edit.js';
import { onFreeWall } from './free-wall-chain.js';

/**
 * A typed length as a command (step 4, 4a, 2026-11-30): `set_length`, by ids, so a host, a laser
 * meter or an AI runs the same edit. The room, the length's two ends on one of its sides (refs as
 * a side's stations list them, `side-stations.js`; an opening may leave out its edge, meaning the
 * one nearer the other end), which end stays and the value in metres:
 *
 *   { type: 'set_length', floorId, roomId, from, to, keep: 'from' | 'to', length }
 *
 * One end stays and the other moves what is there (T3): an opening's edge slides the opening, or
 * changes its width when both ends are its own (4a); a corner moves the side beyond it, parallel,
 * the whole side with every row in line (4b, T5: `resize_face` with `wholeLine`). Split points
 * stay, and a row's own length (from a split point to a corner) can't be typed (T4). A column's
 * side moves the column or resizes it (4d-1, `column-lengths.js`); a free wall's or a room beam's
 * end or side moves it or changes its length (4d-2, `linear-lengths.js`). A moved edge
 * within half a millimetre of what it meets lands on it (T10). The session translates the command
 * to the operations core already has, so it previews, applies and undoes as one edit, and its
 * refusals are core's (a pinned wall's among them).
 *
 * A bend where a shared wall ends (a station a neighbour's slant bent, G4) doesn't move either, as
 * a split point: moving it would step the wall beyond it instead (G37, 2026-12-21). And a typed
 * room-side length the edit doesn't reach is refused (`buildingPlanLengthReached`), so a length
 * never lands silently on another value.
 */

/** @typedef {import('./side-stations.js').LengthRef} LengthRef */

const KEYS = ['type', 'floorId', 'roomId', 'from', 'to', 'keep', 'length'];

const refuse = (code, message) => {
  throw Object.assign(new Error(message), { issues: [planIssue(code, message)] });
};
const micron = (value) => Math.round(value * 1e6) / 1e6;
// A corner turning less than this from the side beyond it can't be moved along its side.
const SQUARE_ENOUGH = 0.05;
// A typed length is reached within half a millimetre (T10: an edge that close lands on what it
// meets), plus the micron the moves round to.
const REACHED = 0.0005 + 1e-6;

/**
 * Whether a length's end can move when the length is typed: an opening's edge; a corner whose
 * side beyond has rows, none pinned, unless the length's other end is a split point (a row's own
 * length, T4); never a split point, nor a bend where a shared wall ends (no rows, G37).
 */
function movable(ref, station, other, pinned) {
  if (ref?.kind === 'opening') return true;
  if (ref?.kind !== 'corner' || other?.kind === 'split') return false;
  const rows = station.moves || [];
  return rows.length > 0 && !rows.some((id) => pinned.has(id));
}

/**
 * The ends of the length between two stations of a side, `a` before `b`, and the one that stays
 * by default (the start, unless the far end can't move); null when neither end can move.
 * @param {{ refs: LengthRef[], moves?: string[] }} a
 * @param {{ refs: LengthRef[], moves?: string[] }} b
 * @param {{ pinnedFaceIds?: Iterable<string> }} [options] pinned rows: a corner whose side beyond
 *   has one stays
 * @returns {{ from: LengthRef, to: LengthRef, keep: 'from' | 'to',
 *   movable: { from: boolean, to: boolean } } | null}
 */
export function buildingPlanLengthEnds(a, b, { pinnedFaceIds = [] } = {}) {
  const pinned = new Set(pinnedFaceIds);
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
  const ends = { from: movable(from, a, to, pinned), to: movable(to, b, from, pinned) };
  if (!ends.from && !ends.to) return null;
  return { from, to, keep: ends.to ? 'from' : 'to', movable: ends };
}

/**
 * Why neither end of a length between two stations can move (`buildingPlanLengthEnds` gave null):
 * `split`, it ends at a split point; else both its corners stay: `pinned`, `bend` (a shared wall
 * ends there) or `pinnedBend`, one of each. Null for anything else.
 * @param {{ refs: LengthRef[], moves?: string[], bend?: boolean }} a
 * @param {{ refs: LengthRef[], moves?: string[], bend?: boolean }} b
 * @param {{ pinnedFaceIds?: Iterable<string> }} [options]
 * @returns {'split' | 'pinned' | 'bend' | 'pinnedBend' | null}
 */
export function buildingPlanLengthStays(a, b, { pinnedFaceIds = [] } = {}) {
  if ([a, b].some((station) => station.refs.some((ref) => ref.kind === 'split'))) return 'split';
  const pinned = new Set(pinnedFaceIds);
  const [first, second] = [a, b].map((station) =>
    station.bend ? 'bend' : (station.moves || []).some((id) => pinned.has(id)) ? 'pinned' : null
  );
  if (!first || !second) return null;
  return first === second ? first : 'pinnedBend';
}

/**
 * The operation a `set_length` command stands for, on the plan as it is.
 * @param {object} plan the session's snapshot
 * @param {object} command
 * @returns {object} an `update_opening`, or a `resize_face` of the whole side beyond a corner,
 *   with the command's other keys (pins, removals)
 * @throws {Error} with `issues`: `invalid_length`, `length_ends_apart`, `length_end_fixed`
 */
export function resolveBuildingPlanLength(plan, command) {
  const { floorId, roomId, from, to, keep, length } = command;
  if (!Number.isFinite(length) || length < 0 || !['from', 'to'].includes(keep))
    refuse('invalid_length', 'Type a length of zero or more, and say which end stays.');
  const floor = plan.floors?.find((entry) => entry.id === floorId);
  const room = floor?.rooms.find((entry) => entry.id === roomId);
  const rest = Object.fromEntries(Object.entries(command).filter(([key]) => !KEYS.includes(key)));
  // A column's clearance or size (4d-1, `column-lengths.js`).
  if ([from?.kind, to?.kind].includes('column'))
    return { ...rest, ...resolveColumnLength(floor, room, command) };
  // A free wall's or a room beam's length or clearance (4d-2, `linear-lengths.js`), or a free
  // wall's chain (4d-3, `free-wall-chain.js`).
  const linear = (ref) => ['free_wall', 'beam'].includes(ref?.kind) || onFreeWall(floor, room, ref);
  if (linear(from) || linear(to)) return { ...rest, ...resolveLinearLength(floor, room, command) };
  const sides = room ? buildingPlanRoomSides(floor, room, 1) : [];
  const found = sides.map((side) => locateEnds(side, from, to)).find(Boolean);
  if (!found) refuse('length_ends_apart', 'These two ends are not on one side of the room.');
  const [kept, moving] = keep === 'from' ? [found.from, found.to] : [found.to, found.from];
  if (moving.ref.kind === 'split')
    refuse('length_end_fixed', "A split point doesn't move: keep it and type the other end.");
  if (moving.ref.kind === 'corner' && kept.ref.kind === 'split')
    refuse(
      'length_end_fixed',
      "This portion's own length can't be typed: its split point doesn't move."
    );
  if (moving.ref.kind === 'corner' && moving.station.bend)
    refuse(
      'length_end_fixed',
      "The shared wall ends at this corner, so it doesn't move: keep it and type the other end."
    );
  const width = kept.ref.kind === 'opening' && kept.ref.openingId === moving.ref.openingId;
  if (width && !(length > 0)) refuse('invalid_length', 'An opening needs a width.');
  // Which way from the kept end: as the ends lie, or as the command names them.
  const way = Math.sign(moving.along - kept.along) || (keep === 'from' ? 1 : -1);
  const delta = kept.along + way * length - moving.along;
  const edit =
    moving.ref.kind === 'corner'
      ? cornerEdit(floor, room, sides, found, moving.ref, delta)
      : openingEdgeEdit(floor, found.tangent, moving.ref, delta, width);
  return { ...rest, ...edit };
}

// A corner moved `delta` along its side: the side beyond it moves parallel, whole (T5), by what
// brings the corner there (more than `delta` where the corner isn't square).
function cornerEdit(floor, room, sides, found, ref, delta) {
  const index = sides.indexOf(found.side);
  const atStart = found.side.stations[0].refs.some(
    (entry) => entry.kind === 'corner' && entry.vertexId === ref.vertexId
  );
  const beyond = atStart ? sides.at(index - 1) : sides[(index + 1) % sides.length];
  // Its normal points into the room: outward is the other way.
  const outward = { x: -beyond.normal.x, y: -beyond.normal.y };
  const slant = dot(outward, found.tangent);
  if (Math.abs(slant) < SQUARE_ENOUGH)
    refuse('length_end_fixed', "This corner can't move along its side: keep it instead.");
  const row = (room.faces || [])
    .filter((face) => !face.freePath)
    .flatMap((face) => (face.bindings || []).map((binding) => ({ face, binding })))
    .find(({ binding }) => beyond.edgeIds.includes(binding.edgeId));
  if (!row) refuse('length_end_fixed', "This corner's wall can't move: keep it instead.");
  return {
    type: 'resize_face',
    floorId: floor.id,
    faceId: row.face.id,
    edgeId: row.binding.edgeId,
    distance: micron(delta * slant),
    wholeLine: true,
  };
}

/**
 * Whether a typed room-side length was reached (G37's guard): on the plan after the edit, its two
 * ends lie on one side of the room at the typed distance, within half a millimetre. A typed run
 * or rise (D11): their distance along x or y; an angle: the moving end within half a millimetre
 * of the line from the kept end at that angle.
 * @param {object} plan the plan after the edit
 * @param {{ floorId: string, roomId: string, from: LengthRef, to: LengthRef, length?: number,
 *   run?: number, rise?: number, angle?: number }} command the `set_length` typed
 * @returns {boolean | null} null when it isn't this check's to tell: a column's, free wall's or
 *   beam's length, or an end no longer in the room (an edit may make new ids)
 */
export function buildingPlanLengthReached(
  plan,
  { floorId, roomId, from, to, length, run, rise, angle }
) {
  if ([from?.kind, to?.kind].some((kind) => !['corner', 'split', 'opening'].includes(kind)))
    return null;
  const floor = plan.floors?.find((entry) => entry.id === floorId);
  const room = floor?.rooms.find((entry) => entry.id === roomId);
  if (!room || onFreeWall(floor, room, from) || onFreeWall(floor, room, to)) return null;
  const sides = buildingPlanRoomSides(floor, room, 1);
  const known = (ref) =>
    sides.some((side) =>
      side.stations.some((station) => station.refs.some((candidate) => matches(candidate, ref)))
    );
  if (!known(from) || !known(to)) return null;
  const found = sides.map((side) => locateEnds(side, from, to)).find(Boolean);
  if (!found) return false;
  const [p, q] = [found.from.station.at, found.to.station.at];
  const [dx, dy] = [Math.abs(q.x - p.x), Math.abs(q.y - p.y)];
  const turn = (angle * Math.PI) / 180;
  const miss =
    run !== undefined
      ? dx - run
      : rise !== undefined
        ? dy - rise
        : angle !== undefined
          ? dx * Math.sin(turn) - dy * Math.cos(turn)
          : Math.abs(found.to.along - found.from.along) - length;
  return Math.abs(miss) <= REACHED;
}

// A station's ref is the one a command names. An opening named without its edge matches either.
const matches = (candidate, ref) =>
  ref?.kind === 'opening'
    ? candidate.kind === 'opening' &&
      candidate.openingId === ref.openingId &&
      (!ref.edge || candidate.edge === ref.edge)
    : candidate.kind === ref?.kind && candidate.vertexId === ref?.vertexId;

/**
 * The two ends on one side, with where they lie along it and their station; null when either
 * isn't on it. An opening named without its edge: the edge nearer the other end (both edges, for
 * its own width).
 * @param {import('./room-sides.js').RoomSide} side
 * @param {LengthRef} from
 * @param {LengthRef} to
 */
export function locateEnds(side, from, to) {
  const frame = segmentFrame(side.start, side.end);
  const along = (point) => dot(subtract(point, frame.start), frame.tangent);
  const entries = (ref) =>
    side.stations.flatMap((station) =>
      station.refs
        .filter((candidate) => matches(candidate, ref))
        .map((candidate) => ({ ref: candidate, along: along(station.at), station }))
    );
  const a = entries(from);
  const b = entries(to);
  if (!a.length || !b.length) return null;
  if (from.kind === 'opening' && !from.edge && !to.edge && from.openingId === to.openingId)
    return {
      from: a.find((entry) => entry.ref.edge === 'start'),
      to: b.find((entry) => entry.ref.edge === 'end'),
      tangent: frame.tangent,
      side,
    };
  const centre = (list) => list.reduce((sum, entry) => sum + entry.along, 0) / list.length;
  const nearest = (list, value) =>
    list.reduce((best, entry) =>
      Math.abs(entry.along - value) < Math.abs(best.along - value) ? entry : best
    );
  return {
    from: nearest(a, centre(b)),
    to: nearest(b, centre(a)),
    tangent: frame.tangent,
    side,
  };
}
