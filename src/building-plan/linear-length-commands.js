import { planIssue } from './model.js';
import { buildingPlanRoomSides } from './room-sides.js';
import { freeWallSideDistance, offsetLine } from './free-wall-lines.js';
import { openingEdgeEdit } from './opening-edge-edit.js';
import { buildingPlanSlope, slopeTarget } from './slope.js';
import {
  ON_FACE_M,
  buildingPlanLinearLengths,
  gapTo,
  roomLinearElements,
} from './linear-lengths.js';

/**
 * `set_length` with a free wall's or a room beam's ends (step 4, 4d-2): the length or clearance
 * `linear-lengths.js` gives, matched either way round, as the edit core already has. A free wall's
 * chain (4d-3, `free-wall-chain.js`): an opening's edge slides it or changes its width, as on a
 * room side (`update_opening`); a free end moves along the wall, its openings keeping their place.
 * Its run, rise or angle (D11, `resolveLinearSlope`): the free end moves, an end on a wall stays.
 */

const PARALLEL = 1e-9;
const cross = (a, b) => a.x * b.y - a.y * b.x;
const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y });
const add = (a, b, by = 1) => ({ x: a.x + b.x * by, y: a.y + b.y * by });
const unit = (v) => {
  const length = Math.hypot(v.x, v.y);
  return length ? { x: v.x / length, y: v.y / length } : null;
};
const micron = (p) => ({ x: Math.round(p.x * 1e6) / 1e6, y: Math.round(p.y * 1e6) / 1e6 });
const refuse = (code, message) => {
  throw Object.assign(new Error(message), { issues: [planIssue(code, message)] });
};

const dot = (a, b) => a.x * b.x + a.y * b.y;

// An opening named without its edge matches either (the one nearer the other end, by the chain).
const same = (a, b) =>
  a?.kind === b?.kind &&
  (a.kind === 'face'
    ? a.faceId === b.faceId
    : a.kind === 'opening'
      ? a.openingId === b.openingId && (!a.edge || !b.edge || a.edge === b.edge)
      : (a.faceId ?? a.beamId) === (b.faceId ?? b.beamId) &&
        (a.end ?? a.side) === (b.end ?? b.side));

// Where the line through `p` along `dir` crosses the line through `a`–`b` (null: parallel).
export function crossing(p, dir, [a, b]) {
  const edge = sub(b, a);
  const denominator = cross(dir, edge);
  if (Math.abs(denominator) <= PARALLEL) return null;
  return add(p, dir, cross(sub(a, p), edge) / denominator);
}

/**
 * The operation a `set_length` with a free wall's or a beam's ends stands for: an `update_wall`
 * (a free wall's face, from its new centreline) or an `update_element` (a beam's ends).
 * @param {object} floor
 * @param {object | undefined} room
 * @param {{ from: object, to: object, keep: 'from' | 'to', length: number }} command
 */
export function resolveLinearLength(floor, room, { from, to, keep, length }) {
  const own = [from, to].find((ref) => ['free_wall', 'beam'].includes(ref?.kind));
  const opening = [from, to].find((ref) => ref?.kind === 'opening');
  const element = room
    ? roomLinearElements(floor, room).find((entry) =>
        own
          ? entry.kind === own.kind && entry.id === (own.faceId ?? own.beamId)
          : (entry.openings || []).some((item) => item.id === opening?.openingId)
      )
    : null;
  if (!element) refuse('length_ends_apart', 'That free wall or beam is not in this room.');
  if (element.fixed)
    refuse('length_end_fixed', "A free wall that bends or is split can't have its lengths typed.");
  const sides = buildingPlanRoomSides(floor, room, 1);
  const options = { minLength: ON_FACE_M, lines: element.lines };
  const found = buildingPlanLinearLengths(sides, element, options).find(
    (entry) =>
      entry.ends &&
      ((same(entry.ends.from, from) && same(entry.ends.to, to)) ||
        (same(entry.ends.from, to) && same(entry.ends.to, from)))
  );
  if (!found) refuse('length_ends_apart', 'These two ends have no length between them.');
  const direct = same(found.ends.from, from) && same(found.ends.to, to);
  const movingSide = (keep === 'from') === direct ? 'to' : 'from';
  const keptSide = movingSide === 'from' ? 'to' : 'from';
  const moving = found.ends[movingSide];
  if (!found.ends.movable[movingSide])
    refuse(
      'length_end_fixed',
      found.kind === 'clearance'
        ? "The wall doesn't move: keep it and type the other end."
        : 'This end rests on a wall: keep it and type the other end.'
    );
  let { start, end } = element;
  const dir = unit(sub(end, start));
  const segments = [
    ...sides.flatMap((side) => side.pieces.map((piece) => [piece.from, piece.to])),
    ...element.lines,
  ];
  const restsOn = (point) => segments.find((segment) => gapTo(point, segment) < ON_FACE_M);
  if ([found.ends.from, found.ends.to].some((ref) => ref.kind === 'opening')) {
    // A free wall's chain (4d-3): the moving end goes to the length from the kept one.
    const along = (point) => dot(sub(point, start), dir);
    const [kept, moved] = [along(found[keptSide]), along(found[movingSide])];
    const target = kept + (Math.sign(moved - kept) || (movingSide === 'to' ? 1 : -1)) * length;
    if (moving.kind === 'opening') {
      const width = found.ends[keptSide].openingId === moving.openingId;
      if (width && !(length > 0)) refuse('invalid_length', 'An opening needs a width.');
      return openingEdgeEdit(floor, dir, moving, target - moved, width);
    }
    if (moving.end === 'end') end = add(start, dir, target);
    else start = add(start, dir, target);
  } else if (found.kind === 'length') {
    if (!(length > 0)) refuse('invalid_length', 'Type a length above zero.');
    if (moving.end === 'end') end = add(start, dir, length);
    else start = add(end, dir, -length);
  } else {
    const direction = unit(sub(found.to, found.from));
    const shift = Math.hypot(found.to.x - found.from.x, found.to.y - found.from.y) - length;
    const [onStart, onEnd] = [restsOn(start), restsOn(end)];
    if (moving.end && (onStart || onEnd)) {
      // Along it with the other end resting on a line: only the free end moves.
      if (moving.end === 'end') end = add(end, direction, shift);
      else start = add(start, direction, shift);
    } else {
      start = add(start, direction, shift);
      end = add(end, direction, shift);
      // Across it, an end resting on a line slides along that line.
      if (onStart) start = crossing(start, dir, onStart) || start;
      if (onEnd) end = crossing(end, dir, onEnd) || end;
    }
  }
  return linearEdit(floor, room, element, start, end);
}

// The edit that puts a free wall's centreline or a beam's ends at `start` and `end`.
export function linearEdit(floor, room, element, start, end) {
  [start, end] = [micron(start), micron(end)];
  if (element.kind === 'beam')
    return {
      type: 'update_element',
      floorId: floor.id,
      roomId: room.id,
      collection: 'beams',
      elementId: element.id,
      element: { start, end },
    };
  return {
    type: 'update_wall',
    floorId: floor.id,
    faceId: element.face.id,
    wallId: element.face.wallId,
    vertices: offsetLine([start, end], freeWallSideDistance(element.centre, element.face.freePath)),
  };
}

/**
 * The operation a `set_length` with a free wall's or a beam's two ends and a `run`, `rise` or
 * `angle` stands for (D11): the moving end goes where the value puts it (`slope.js`), the kept end
 * stays. An end on a room face, another free wall or a beam doesn't move (4d-2).
 * @param {object} floor
 * @param {object | undefined} room
 * @param {{ from: object, to: object, keep: 'from' | 'to' }} command
 * @param {'run' | 'rise' | 'angle'} measure
 * @param {number} value
 */
export function resolveLinearSlope(floor, room, { from, to, keep }, measure, value) {
  const id = (ref) => ref?.faceId ?? ref?.beamId;
  const whole =
    ['free_wall', 'beam'].includes(from?.kind) &&
    to?.kind === from.kind &&
    id(to) === id(from) &&
    ['start', 'end'].includes(from.end) &&
    ['start', 'end'].includes(to.end) &&
    from.end !== to.end;
  if (!whole) refuse('slope_needs_whole_side', SLOPE_ENDS);
  const element = room
    ? roomLinearElements(floor, room).find(
        (entry) => entry.kind === from.kind && entry.id === id(from)
      )
    : null;
  if (!element) refuse('length_ends_apart', 'That free wall or beam is not in this room.');
  if (element.fixed)
    refuse('length_end_fixed', "A free wall that bends or is split can't have its lengths typed.");
  const sides = buildingPlanRoomSides(floor, room, 1);
  const options = { minLength: ON_FACE_M, lines: element.lines };
  // Its whole length: after a free wall's chain, when it has doors or windows (4d-3).
  const found = buildingPlanLinearLengths(sides, element, options)
    .filter((entry) => entry.kind === 'length')
    .at(-1);
  if (!found?.ends) refuse('length_end_fixed', 'Both ends rest on walls, so neither can move.');
  const moving = (keep === 'from' ? to : from).end;
  const movingSide = found.ends.from.end === moving ? 'from' : 'to';
  if (!found.ends.movable[movingSide])
    refuse('length_end_fixed', 'This end rests on a wall: keep it and type the other end.');
  let { start, end } = element;
  const [kept, moved] = moving === 'end' ? [start, end] : [end, start];
  if (!buildingPlanSlope(kept, moved))
    refuse('slope_needs_diagonal', 'This runs along x or y: type its length.');
  const target = slopeTarget(kept, moved, measure, value);
  if (moving === 'end') end = target;
  else start = target;
  return linearEdit(floor, room, element, start, end);
}

const SLOPE_ENDS =
  "A run, rise or angle is typed between a side's two corners, or a free wall's or beam's two ends.";
