import {
  add,
  cross,
  distance,
  dot,
  multiply,
  pointInPolygon,
  polygonArea,
  subtract,
} from '../geometry.js';

/**
 * The flat stretches of a floor's wall material that show (3D view, 2026-12-24): each a part of a
 * footprint edge with open space beyond it, from `bottom` up to its wall's top. Beyond another
 * wall it starts at that wall's top (a wall higher than the one it meets), beyond its own wall it
 * isn't one. Two pieces of wall sharing an edge (a cap over its neighbour's corner) give it once,
 * the higher one's. Where two walls touch, each has a stretch `against` the other, up to where
 * both reach, and so has the one that gave up a shared edge: it shows when the other has faded,
 * or through its door or window.
 * Metres, plan axes; pieces convex, as
 * `footprints.js` gives them.
 */

/** @typedef {{ x: number, y: number }} Point */
/** @typedef {{ wallId: string, top: number, points: Point[] }} WallPiece
 *   two points: a wall of unknown thickness, a sheet showing both its faces */
/** @typedef {{ wallId: string, roomId: string | null, start: Point, tangent: Point, normal: Point,
 *   from: number, to: number, bottom: number, top: number, against: string[] }} WallStretch
 *   `from`, `to`: along `tangent` from `start`; `normal`: towards the open side; `roomId`: the
 *   room it faces, null outside and against another wall; `against`: the walls it touches */

/** One millimetre: how far beyond an edge what stands there is looked for. */
export const NEAR = 1e-3;
const LEAST = 3 * NEAR;

export const along = (stretch, distanceAlong) =>
  add(stretch.start, multiply(stretch.tangent, distanceAlong));

/** Values between two ends, rising, each once: where a stretch or a height is divided. */
export function stations(values, low, high) {
  const inner = values.filter((value) => value > low + NEAR && value < high - NEAR);
  return [low, ...inner.sort((a, b) => a - b), high].filter(
    (value, index, all) => index === 0 || value - all[index - 1] > NEAR
  );
}

/** The part of a line, from `origin` along `tangent`, inside a convex polygon; null for none. */
function insideOf({ points, side, box }, origin, tangent, length) {
  const end = add(origin, multiply(tangent, length));
  if (
    Math.max(origin.x, end.x) < box.minX ||
    Math.min(origin.x, end.x) > box.maxX ||
    Math.max(origin.y, end.y) < box.minY ||
    Math.min(origin.y, end.y) > box.maxY
  )
    return null;
  let [from, to] = [0, length];
  for (const [index, point] of points.entries()) {
    const edge = subtract(points[(index + 1) % points.length], point);
    const size = Math.hypot(edge.x, edge.y);
    if (size < 1e-6) continue;
    const inward = { x: (-edge.y / size) * side, y: (edge.x / size) * side };
    const depth = dot(inward, subtract(origin, point));
    const slope = dot(inward, tangent);
    if (Math.abs(slope) < 1e-9) {
      if (depth < 0) return null;
    } else if (slope > 0) from = Math.max(from, -depth / slope);
    else to = Math.min(to, -depth / slope);
  }
  return to - from > NEAR ? { from, to } : null;
}

const has = (span, at) => Boolean(span) && span.from < at && span.to > at;

/**
 * @param {WallPiece[]} pieces
 * @param {Array<{ id: string, vertices: Point[] }>} rooms the floor's
 * @returns {WallStretch[]}
 */
export function wallStretches(pieces, rooms) {
  const solids = pieces.map((piece) => ({
    ...piece,
    side: Math.sign(polygonArea(piece.points)) || 1,
    sheet: piece.points.length === 2,
    box: {
      minX: Math.min(...piece.points.map((point) => point.x)),
      maxX: Math.max(...piece.points.map((point) => point.x)),
      minY: Math.min(...piece.points.map((point) => point.y)),
      maxY: Math.max(...piece.points.map((point) => point.y)),
    },
  }));
  const result = [];
  for (const [index, piece] of solids.entries())
    for (const [corner, start] of piece.points.entries()) {
      const end = piece.points[(corner + 1) % piece.points.length];
      const length = distance(start, end);
      if (length < LEAST) continue;
      const tangent = multiply(subtract(end, start), 1 / length);
      const normal = { x: tangent.y * piece.side, y: -tangent.x * piece.side };
      const beyond = add(start, multiply(normal, NEAR));
      const within = add(start, multiply(normal, -NEAR));
      const others = solids.flatMap((other, position) => {
        if (position === index || other.sheet) return [];
        const covers = insideOf(other, beyond, tangent, length);
        const shares = piece.sheet ? null : insideOf(other, within, tangent, length);
        return covers || shares ? [{ other, position, covers, shares }] : [];
      });
      // A room's corner on the line: what the stretch faces can change there.
      const corners = rooms.flatMap((room) =>
        room.vertices
          .map((vertex) => subtract(vertex, start))
          .filter((offset) => Math.abs(cross(tangent, offset)) < NEAR)
          .map((offset) => dot(offset, tangent))
      );
      const cuts = stations(
        [
          ...corners,
          ...others.flatMap(({ covers, shares }) =>
            [covers, shares].flatMap((span) => (span ? [span.from, span.to] : []))
          ),
        ],
        0,
        length
      );
      for (const [cut, from] of cuts.slice(0, -1).entries()) {
        const to = cuts[cut + 1];
        const middle = (from + to) / 2;
        if (to - from < LEAST) continue;
        const here = others.filter(
          ({ covers, shares }) => has(covers, middle) || has(shares, middle)
        );
        const covering = here.filter(({ covers }) => has(covers, middle));
        if (covering.some(({ other }) => other.wallId === piece.wallId)) continue;
        const twins = here.filter(
          ({ other, position, covers }) =>
            !has(covers, middle) &&
            (other.top > piece.top + NEAR ||
              (Math.abs(other.top - piece.top) <= NEAR && position < index))
        );
        const bottom = Math.max(0, ...covering.map(({ other }) => other.top));
        const place = { wallId: piece.wallId, start, tangent, normal, from, to };
        const against = (others, low, high) => {
          const ids = [...new Set(others.map(({ other }) => other.wallId))].sort();
          if (!piece.sheet && !ids.includes(piece.wallId) && high - low > NEAR)
            result.push({ ...place, roomId: null, bottom: low, top: high, against: ids });
        };
        if (covering.length) against(covering, 0, Math.min(bottom, piece.top));
        if (twins.length) {
          against(twins, bottom, piece.top);
          continue;
        }
        if (covering.length && bottom >= piece.top - NEAR) continue;
        const facing = add(add(start, multiply(tangent, middle)), multiply(normal, 5 * NEAR));
        const room = rooms.find((entry) => pointInPolygon(facing, entry.vertices));
        const roomId = room?.id ?? null;
        result.push({ ...place, roomId, bottom, top: piece.top, against: [] });
      }
    }
  return joined(result);
}

/** Stretches of one wall that run on in line, facing the same room from the same level, as one. */
function joined(stretches) {
  const result = [];
  for (const stretch of stretches) {
    const [a, b] = [along(stretch, stretch.from), along(stretch, stretch.to)];
    const next = result.find(
      (other) =>
        other.wallId === stretch.wallId &&
        other.roomId === stretch.roomId &&
        Math.abs(other.bottom - stretch.bottom) < NEAR &&
        Math.abs(other.top - stretch.top) < NEAR &&
        String(other.against) === String(stretch.against) &&
        dot(other.tangent, stretch.tangent) > 1 - 1e-9 &&
        dot(other.normal, stretch.normal) > 0 &&
        (distance(along(other, other.to), a) < NEAR || distance(along(other, other.from), b) < NEAR)
    );
    if (!next) {
      result.push({ ...stretch });
      continue;
    }
    if (distance(along(next, next.to), a) < NEAR) next.to += stretch.to - stretch.from;
    else next.from -= stretch.to - stretch.from;
  }
  return result.length < stretches.length ? joined(result) : result;
}
