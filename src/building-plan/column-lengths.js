import { planIssue } from './model.js';
import { buildingPlanRoomSides } from './room-sides.js';

/**
 * A column's lengths (step 4, 4d-1, E2, E3, E6; 2026-11-30), for the canvas at rest and while
 * dragging, and for `set_length` with a column's ends:
 *
 * - a clearance per axis: from the middle of the nearer side to the room's inside face it reaches
 *   (the row there, by id), none when that side stands on a face (under `minLength`) or no face
 *   lies that way; the face stays, the column moves;
 * - its sizes: the width along the side away from the up-and-down clearance (the top without
 *   one), the depth along the side away from the left-and-right one (the left without one), never
 *   off a side standing on a face when the other side is free (4d-1b). The
 *   side towards the shown clearance stays (T7), or the side standing on a face, which never
 *   moves; neither when both do.
 *
 * Sides are named on the plan as drawn: left (least x), right, top (least y), bottom. Units are
 * the sides' (canvas units in the snapshot, metres for a command). A turned column has none.
 */

/** @typedef {{ x: number, y: number }} Point */
/**
 * @typedef {{
 *   kind: 'clearance' | 'size', axis: 'x' | 'y', from: Point, to: Point, normal: Point,
 *   ends: { from: object, to: object, keep: 'from' | 'to',
 *     movable: { from: boolean, to: boolean } } | null,
 * }} ColumnLength `normal`: the side its line stands off to (a size), or across it (a clearance);
 *   `ends`: by id, the one that stays by default and which can move; null when it can't be typed,
 *   a size then with `held: 'standing'` (both its sides on faces), for its tooltip
 */

const SIDES = {
  left: { axis: 'x', out: { x: -1, y: 0 } },
  right: { axis: 'x', out: { x: 1, y: 0 } },
  top: { axis: 'y', out: { x: 0, y: -1 } },
  bottom: { axis: 'y', out: { x: 0, y: 1 } },
};
const AXES = { x: ['left', 'right'], y: ['top', 'bottom'] };
// Lines this close to parallel (sine of the angle) don't meet.
const PARALLEL = 1e-9;
// Under this, a side stands on a face (5 mm, as the canvas's lengths).
const ON_FACE_M = 0.005;

const cross = (a, b) => a.x * b.y - a.y * b.x;
const micron = (value) => Math.round(value * 1e6) / 1e6;
const refuse = (code, message) => {
  throw Object.assign(new Error(message), { issues: [planIssue(code, message)] });
};

function middleOf(rect, side) {
  const x = rect.x + rect.width / 2;
  const y = rect.y + rect.height / 2;
  return {
    left: { x: rect.x, y },
    right: { x: rect.x + rect.width, y },
    top: { x, y: rect.y },
    bottom: { x, y: rect.y + rect.height },
  }[side];
}

// Where a ray first meets a row of the room's sides: its distance, the row and the point. A ray
// starting on a face, or just past it, meets it at 0.
function reach(sides, origin, direction, tolerance) {
  let best = null;
  for (const side of sides)
    for (const piece of side.pieces || []) {
      const edge = { x: piece.to.x - piece.from.x, y: piece.to.y - piece.from.y };
      const denominator = cross(direction, edge);
      if (Math.abs(denominator) <= PARALLEL) continue;
      const toStart = { x: piece.from.x - origin.x, y: piece.from.y - origin.y };
      const along = cross(toStart, edge) / denominator;
      const onEdge = cross(toStart, direction) / denominator;
      const slack = tolerance / Math.hypot(edge.x, edge.y);
      if (along < -tolerance || onEdge < -slack || onEdge > 1 + slack) continue;
      const distance = Math.max(0, along);
      if (!best || distance < best.distance)
        best = {
          distance,
          faceId: piece.faceId ?? null,
          point: { x: origin.x + direction.x * distance, y: origin.y + direction.y * distance },
        };
    }
  return best;
}

/**
 * @param {Array<{ pieces?: Array<{ from: Point, to: Point, faceId: string | null }> }>} sides
 *   the room's sides (`room-sides.js`)
 * @param {{ id: string, rect: { x: number, y: number, width: number, height: number } }} column
 * @param {{ minLength: number }} options in the sides' units
 * @returns {ColumnLength[]} the clearances (x, then y), then the width and the depth
 */
export function buildingPlanColumnLengths(sides, column, { minLength }) {
  const { rect } = column || {};
  if (!(rect?.width > 0) || !(rect?.height > 0)) return [];
  const ref = (side) => ({ kind: 'column', columnId: column.id, side });
  const hits = {};
  for (const side of Object.keys(SIDES)) {
    const origin = middleOf(rect, side);
    const hit = reach(sides || [], origin, SIDES[side].out, minLength);
    hits[side] = hit && { ...hit, origin, onFace: hit.distance < minLength };
  }
  // The clearance shown per axis: the nearer side's, unless that side stands on a face.
  const shown = {};
  const lengths = [];
  for (const axis of ['x', 'y']) {
    const nearest = AXES[axis]
      .filter((side) => hits[side])
      .sort((a, b) => hits[a].distance - hits[b].distance)[0];
    if (!nearest || hits[nearest].onFace) continue;
    shown[axis] = nearest;
    const { out } = SIDES[nearest];
    const hit = hits[nearest];
    lengths.push({
      kind: 'clearance',
      axis,
      from: hit.origin,
      to: hit.point,
      normal: { x: -out.y + 0, y: out.x + 0 },
      ends: hit.faceId
        ? {
            from: ref(nearest),
            to: { kind: 'face', faceId: hit.faceId },
            keep: 'to',
            movable: { from: true, to: false },
          }
        : null,
    });
  }
  const right = rect.x + rect.width;
  const bottom = rect.y + rect.height;
  // The line a size stands off, by the side it stands off.
  const lines = {
    top: [
      { x: rect.x, y: rect.y },
      { x: right, y: rect.y },
      { x: 0, y: -1 },
    ],
    bottom: [
      { x: rect.x, y: bottom },
      { x: right, y: bottom },
      { x: 0, y: 1 },
    ],
    left: [
      { x: rect.x, y: rect.y },
      { x: rect.x, y: bottom },
      { x: -1, y: 0 },
    ],
    right: [
      { x: right, y: rect.y },
      { x: right, y: bottom },
      { x: 1, y: 0 },
    ],
  };
  for (const axis of ['x', 'y']) {
    const [first, second] = AXES[axis];
    // Along the side away from the other axis' clearance, unless that side stands on a face and
    // the other doesn't (4d-1b: not over the wall).
    const across = AXES[axis === 'x' ? 'y' : 'x'];
    let off = shown[axis === 'x' ? 'y' : 'x'] === across[0] ? across[1] : across[0];
    const facing = off === across[0] ? across[1] : across[0];
    if (hits[off]?.onFace && !hits[facing]?.onFace) off = facing;
    const [from, to, normal] = lines[off];
    const fixed = { from: Boolean(hits[first]?.onFace), to: Boolean(hits[second]?.onFace) };
    const keep = fixed.from ? 'from' : fixed.to ? 'to' : shown[axis] === second ? 'to' : 'from';
    lengths.push({
      kind: 'size',
      axis,
      from,
      to,
      normal,
      ends:
        fixed.from && fixed.to
          ? null
          : {
              from: ref(first),
              to: ref(second),
              keep,
              movable: { from: !fixed.from, to: !fixed.to },
            },
      ...(fixed.from && fixed.to && { held: 'standing' }),
    });
  }
  return lengths;
}

const same = (a, b) =>
  a?.kind === b?.kind &&
  (a.kind === 'face' ? a.faceId === b.faceId : a.columnId === b.columnId && a.side === b.side);

/**
 * The operation a `set_length` with a column's ends stands for: an `update_element` moving the
 * column (a clearance) or resizing it from its kept side (a size).
 * @param {object} floor the plan's floor
 * @param {object | undefined} room
 * @param {{ from: object, to: object, keep: 'from' | 'to', length: number }} command
 * @throws {Error} with `issues`: `length_ends_apart`, `length_end_fixed`, `invalid_length`
 */
export function resolveColumnLength(floor, room, { from, to, keep, length }) {
  const columnId = [from, to].find((ref) => ref?.kind === 'column')?.columnId;
  const column = room?.columns?.find((entry) => entry.id === columnId);
  if (!column?.position) refuse('length_ends_apart', 'That column is not in this room.');
  if (column.rotation) refuse('length_end_fixed', "A turned column's lengths can't be typed.");
  const rect = {
    x: column.position.x - column.width / 2,
    y: column.position.y - column.height / 2,
    width: column.width,
    height: column.height,
  };
  const found = buildingPlanColumnLengths(
    buildingPlanRoomSides(floor, room, 1),
    { id: column.id, rect },
    { minLength: ON_FACE_M }
  ).find(
    (entry) =>
      entry.ends &&
      ((same(entry.ends.from, from) && same(entry.ends.to, to)) ||
        (same(entry.ends.from, to) && same(entry.ends.to, from)))
  );
  if (!found) refuse('length_ends_apart', 'These two ends have no length between them.');
  const [kept, moving] = keep === 'from' ? [from, to] : [to, from];
  if (!found.ends.movable[same(found.ends.from, moving) ? 'from' : 'to'])
    refuse(
      'length_end_fixed',
      found.kind === 'clearance'
        ? "The wall doesn't move: keep it and type the column's side."
        : 'This side stands on a wall: keep it and type the other side.'
    );
  const position = { ...column.position };
  let { width, height } = column;
  if (found.kind === 'clearance') {
    const { out } = SIDES[moving.side];
    const shift = Math.hypot(found.to.x - found.from.x, found.to.y - found.from.y) - length;
    position.x += out.x * shift;
    position.y += out.y * shift;
  } else {
    if (!(length > 0)) refuse('invalid_length', 'A column needs a width and a depth.');
    const { axis, out } = SIDES[moving.side];
    const keptAt = middleOf(rect, kept.side)[axis];
    position[axis] = keptAt + out[axis] * (length / 2);
    if (axis === 'x') width = length;
    else height = length;
  }
  return {
    type: 'update_element',
    floorId: floor.id,
    roomId: room.id,
    collection: 'columns',
    elementId: column.id,
    element: {
      position: { x: micron(position.x), y: micron(position.y) },
      width: micron(width),
      height: micron(height),
    },
  };
}
