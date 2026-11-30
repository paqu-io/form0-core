import { faceCentreline } from './free-wall-lines.js';

/**
 * A free wall's and a room beam's lengths (step 4, 4d-2, E4, E5, E6; 2026-11-30): a straight
 * element with a width, given by its centreline. For the canvas at rest and while dragging, and
 * for `set_length` with their ends:
 *
 * - its length, end to end: an end on a room face, on another free wall's side or a beam's stays
 *   (both on one: read-only); both free, the start stays by default and either can;
 * - its clearances, across it (from the middle of each side) and along it (from each end), the
 *   nearer of each pair, to the room's inside face it reaches (the row there, by id); none when
 *   that side or end is on a face (under `minLength`). The face stays; the element moves, an end
 *   on a line sliding along it; along with the other end on a line, only the free end moves.
 *
 * A free wall that bends or is split into portions shows its runs' lengths read-only (`fixed`).
 * Sides are named as seen walking from the start: left, right. Units are the sides' (canvas units
 * in the snapshot, metres for a command).
 */

/** @typedef {{ x: number, y: number }} Point */

const PARALLEL = 1e-9;
// Under this, a side or an end is on a face or a line (5 mm, as the canvas's lengths).
export const ON_FACE_M = 0.005;

const cross = (a, b) => a.x * b.y - a.y * b.x;
const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y });
const add = (a, b, by = 1) => ({ x: a.x + b.x * by, y: a.y + b.y * by });
const unit = (v) => {
  const length = Math.hypot(v.x, v.y);
  return length ? { x: v.x / length, y: v.y / length } : null;
};

// How far `point` lies from segment `a`–`b`.
export function gapTo(point, [a, b]) {
  const edge = sub(b, a);
  const squared = edge.x * edge.x + edge.y * edge.y;
  const t = squared
    ? Math.max(0, Math.min(1, ((point.x - a.x) * edge.x + (point.y - a.y) * edge.y) / squared))
    : 0;
  return Math.hypot(point.x - (a.x + edge.x * t), point.y - (a.y + edge.y * t));
}

// Where a ray first meets a row of the room's sides (as `column-lengths.js`).
function reach(sides, origin, direction, tolerance) {
  let best = null;
  for (const side of sides)
    for (const piece of side.pieces || []) {
      const edge = sub(piece.to, piece.from);
      const denominator = cross(direction, edge);
      if (Math.abs(denominator) <= PARALLEL) continue;
      const toStart = sub(piece.from, origin);
      const along = cross(toStart, edge) / denominator;
      const onEdge = cross(toStart, direction) / denominator;
      const slack = tolerance / Math.hypot(edge.x, edge.y);
      if (along < -tolerance || onEdge < -slack || onEdge > 1 + slack) continue;
      const distance = Math.max(0, along);
      if (!best || distance < best.distance)
        best = { distance, faceId: piece.faceId ?? null, point: add(origin, direction, distance) };
    }
  return best;
}

/**
 * @param {Array<{ pieces?: Array<{ from: Point, to: Point, faceId: string | null }> }>} sides
 *   the room's sides (`room-sides.js`)
 * @param {{ kind: 'free_wall' | 'beam', id: string | null, start: Point, end: Point,
 *   half: number }} element its centreline and half its width
 * @param {{ minLength: number, lines?: Array<[Point, Point]>, fixed?: boolean }} options `lines`:
 *   other free walls' and beams' sides, an end on one stays; `fixed`: its length only, read-only
 * @returns {Array<object>} its length, then its clearances (across, along), as column lengths
 */
export function buildingPlanLinearLengths(
  sides,
  element,
  { minLength, lines = [], fixed = false }
) {
  const { start, end, half = 0 } = element || {};
  const dir = start && end ? unit(sub(end, start)) : null;
  if (!dir) return [];
  const ref = (extra) =>
    element.kind === 'beam'
      ? { kind: 'beam', beamId: element.id, ...extra }
      : { kind: 'free_wall', faceId: element.id, ...extra };
  const segments = [
    ...(sides || []).flatMap((side) => (side.pieces || []).map((piece) => [piece.from, piece.to])),
    ...lines,
  ];
  const on = (point) => segments.some((segment) => gapTo(point, segment) < minLength);
  const attached = { from: on(start), to: on(end) };
  // Beside it, above it (left of it when it runs up and down), as a drag shows it.
  let normal = { x: -dir.y, y: dir.x };
  if (normal.y > PARALLEL || (Math.abs(normal.y) <= PARALLEL && normal.x > 0))
    normal = { x: -normal.x, y: -normal.y };
  const length = {
    kind: 'length',
    from: start,
    to: end,
    normal: { x: normal.x + 0, y: normal.y + 0 },
    half,
    ends:
      fixed || (attached.from && attached.to)
        ? null
        : {
            from: ref({ end: 'start' }),
            to: ref({ end: 'end' }),
            keep: attached.to && !attached.from ? 'to' : 'from',
            movable: { from: !attached.from, to: !attached.to },
          },
  };
  if (fixed) return [length];
  const left = { x: dir.y, y: -dir.x };
  const right = { x: -dir.y, y: dir.x };
  const middle = { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 };
  const axes = [
    [
      { name: { side: 'left' }, origin: add(middle, left, half), direction: left },
      { name: { side: 'right' }, origin: add(middle, right, half), direction: right },
    ],
    [
      { name: { end: 'end' }, origin: end, direction: dir },
      { name: { end: 'start' }, origin: start, direction: { x: -dir.x, y: -dir.y } },
    ],
  ];
  const result = [length];
  for (const rays of axes) {
    const hits = rays
      .map((ray) => ({ ray, hit: reach(sides || [], ray.origin, ray.direction, minLength) }))
      .filter(({ hit }) => hit)
      .sort((a, b) => a.hit.distance - b.hit.distance);
    const nearest = hits[0];
    if (!nearest || nearest.hit.distance < minLength) continue;
    const { ray, hit } = nearest;
    result.push({
      kind: 'clearance',
      axis: ray.name.side ? 'across' : 'along',
      from: ray.origin,
      to: hit.point,
      normal: { x: -ray.direction.y + 0, y: ray.direction.x + 0 },
      ends: hit.faceId
        ? {
            from: ref(ray.name),
            to: { kind: 'face', faceId: hit.faceId },
            keep: 'to',
            movable: { from: true, to: false },
          }
        : null,
    });
  }
  return result;
}

/**
 * The room's free walls and beams as straight elements, in metres, each with the other ones'
 * sides (where its ends may rest) and whether it is read-only (a bent or split free wall).
 * @param {object} floor
 * @param {object} room
 */
export function roomLinearElements(floor, room) {
  const elements = [];
  for (const face of room.faces || []) {
    if (!face.freePath) continue;
    const centre = faceCentreline(floor, room, face);
    const physical = floor.walls.find((wall) => wall.id === face.wallId);
    if (centre.length < 2 || !physical) continue;
    elements.push({
      kind: 'free_wall',
      id: face.id,
      start: centre[0],
      end: centre.at(-1),
      half: (physical.properties?.wall_thickness ?? 0) / 2,
      fixed:
        centre.length !== 2 ||
        face.freePath.length !== 2 ||
        face.freePath.some((point) => point.editingCutId) ||
        Boolean(face.lineage?.editingReturn),
      face,
      centre,
    });
  }
  for (const beam of room.beams || [])
    if (beam.start && beam.end)
      elements.push({
        kind: 'beam',
        id: beam.id,
        start: beam.start,
        end: beam.end,
        half: (beam.width ?? 0.25) / 2,
      });
  const sidesOf = (element) => {
    const dir = unit(sub(element.end, element.start));
    if (!dir) return [];
    const normal = { x: -dir.y, y: dir.x };
    return [1, -1].map((sign) => [
      add(element.start, normal, sign * element.half),
      add(element.end, normal, sign * element.half),
    ]);
  };
  return elements.map((element) => ({
    ...element,
    lines: elements.filter((other) => other !== element).flatMap(sidesOf),
  }));
}

/**
 * Each free wall's and beam's lengths in a room, by id, in canvas units, for the snapshot.
 * @param {object} floor
 * @param {object} room
 * @param {Array<object>} sides the room's sides in canvas units
 * @param {number} gridSize canvas units per metre
 * @returns {Map<string, Array<object>>}
 */
export function buildingPlanRoomLinearLengths(floor, room, sides, gridSize) {
  const scale = (p) => ({ x: p.x * gridSize, y: p.y * gridSize });
  const lengths = new Map();
  for (const element of roomLinearElements(floor, room))
    lengths.set(
      element.id,
      buildingPlanLinearLengths(
        sides,
        {
          kind: element.kind,
          id: element.id,
          start: scale(element.start),
          end: scale(element.end),
          half: element.half * gridSize,
        },
        {
          minLength: ON_FACE_M * gridSize,
          lines: element.lines.map((line) => line.map(scale)),
          fixed: element.fixed,
        }
      )
    );
  return lengths;
}
