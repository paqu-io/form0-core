import { add, cross, distance, dot, multiply, polygonArea, subtract } from './geometry.js';
import { buildingPlanSegmentThickness } from './model.js';
import { SAME, lineFrame } from './derive/grid.js';

// Where a room's own wall goes on from a thinner shared one (the wider check, 2026-12-24). A wall
// ends square: beside a slant its extra depth went a few millimetres into the other room at its
// corner, and the edit was refused as a wall running into that room. There the wall's band is
// trimmed along the other room's side.

/** Going the same way, less than 45 degrees off. */
const onward = (u, v) => dot(u, v) > Math.SQRT1_2;
/** At most this many strips and steps stand between a shared wall and the wall it goes on to. */
const BETWEEN = 4;

/** A room's edges in order: where each runs, its wall's segment (none for a cap), the room beyond. */
function edgesOf(room, walls) {
  const byId = new Map(room.vertices.map((vertex) => [vertex.id, vertex]));
  const bindings = room.faces
    .filter((face) => !face.freePath)
    .flatMap((face) => face.bindings.map((binding) => ({ ...binding, wallId: face.wallId })));
  return room.vertices.flatMap((vertex) => {
    const edge = room.edges.find((entry) => entry.startId === vertex.id);
    const frame = edge && lineFrame(vertex, byId.get(edge.endId));
    if (!frame) return [];
    const binding = bindings.find((entry) => entry.edgeId === edge.id);
    const wall = walls.get(binding?.wallId);
    const segment = wall?.segments.find((entry) => entry.id === binding.segmentId);
    const width = (segment && buildingPlanSegmentThickness(wall, segment)) || 0;
    const beyond = wall?.sides.find((side) => side.roomId && side.roomId !== room.id)?.roomId;
    return [{ frame, segment, width, beyond, key: `${wall?.id}:${segment?.id}` }];
  });
}

/** The room's own wall a shared one goes on to, past the strips and the step at its end. */
function ownWallPast(edges, index, step) {
  const { length } = edges;
  const shared = edges[index];
  const edgeAt = (k) => edges[(index + k * step + length * k) % length];
  const between = (edge, next) =>
    (!edge.segment || !onward(edge.frame.tangent, shared.frame.tangent)) &&
    edge.frame.length <= Math.max(next.width, shared.width) + SAME;
  let k = 1;
  while (k <= Math.min(length - 1, BETWEEN) && between(edgeAt(k), edgeAt(k + 1))) k++;
  const own = edgeAt(k);
  const thicker = own.segment && !own.beyond && own.width > shared.width + SAME;
  return thicker && onward(own.frame.tangent, shared.frame.tangent) ? own : null;
}

/**
 * The other room's corner at the end `point` of a shared wall: the way its side goes on from there,
 * off that wall (`away`: out of the first room), and the way its face runs along the wall.
 */
function cornerAcross({ vertices }, point, away, width) {
  const count = vertices.length;
  return vertices
    .flatMap((corner, i) =>
      [1, count - 1].flatMap((step) => {
        const side = lineFrame(corner, vertices[(i + step) % count]);
        const face = lineFrame(corner, vertices[(i + count - step) % count]);
        return side && face && onward(side.tangent, away)
          ? [{ corner, side: side.tangent, face: face.tangent }]
          : [];
      })
    )
    .filter(({ corner }) => distance(corner, point) <= width * 1.5 + SAME)
    .sort((a, b) => distance(a.corner, point) - distance(b.corner, point))[0];
}

/**
 * The ends of a floor's walls to trim.
 *
 * @param {Object} floor a floor of the plan
 * @returns {Map<string, Array<{corner: Object, side: Object, inward: Object, away: Object,
 *   square: Object}>>} by `wallId:segmentId`: the other room's corner, the way its side runs from
 *   there, the ways into the wall from its end and across it, and how far across, as a point on the
 *   wall's end, it stays square
 */
export function thickEnds(floor) {
  const walls = new Map(floor.walls.map((wall) => [wall.id, wall]));
  const found = new Map();
  for (const room of floor.rooms) {
    const edges = edgesOf(room, walls);
    const out = polygonArea(room.vertices) > 0 ? -1 : 1;
    edges.forEach((shared, index) => {
      if (!shared.beyond || !(shared.width > 0)) return;
      const other = floor.rooms.find((entry) => entry.id === shared.beyond);
      for (const step of [1, -1]) {
        const own = ownWallPast(edges, index, step);
        if (!own) continue;
        const away = multiply(own.frame.normal, out);
        const inward = multiply(own.frame.tangent, step);
        const [sharedEnd, end] =
          step > 0 ? [shared.frame.end, own.frame.start] : [shared.frame.start, own.frame.end];
        const across = cornerAcross(other, sharedEnd, away, shared.width);
        if (!across) continue;
        // How deep the other room starts within the band: at its corner, or where its face along
        // the shared wall passes the band's end.
        const from = subtract(across.corner, end);
        const [reach, turn] = [dot(from, inward), dot(across.face, inward)];
        const atEnd = reach > 0 && turn < 0 ? (-reach / turn) * dot(across.face, away) : 0;
        const depth = dot(from, away) + Math.min(0, atEnd);
        if (!(depth > SAME) || depth >= own.width - SAME) continue;
        const square = add(end, multiply(away, depth));
        const { corner, side } = across;
        found.set(own.key, [...(found.get(own.key) || []), { corner, side, inward, away, square }]);
      }
    });
  }
  return found;
}

const size = (polygons) => polygons.reduce((sum, points) => sum + Math.abs(polygonArea(points)), 0);

/**
 * A wall's band in pieces, trimmed at the ends `thickEnds` found: square as deep as the other room's
 * corner stands, and from there along that room's side. Whole when nothing goes past it.
 *
 * @param {Array<Object>} band the wall's polygon
 * @param {Array<Object>|undefined} ends of `thickEnds`, for this wall's segment
 * @param {Function} halfPlane `footprints.js`'s
 * @param {number} [inset] metres, as for the band
 * @returns {Array<Array<Object>>}
 */
export function trimBand(band, ends, halfPlane, inset = 0) {
  /** What of `points` lies `towards` a line through `at` going `way`. */
  const keep = (points, at, way, towards) =>
    halfPlane(points, at, add(at, way), Math.sign(cross(way, towards)));
  const trim = (points, { corner, side, inward, away, square }) => {
    const level = add(square, multiply(away, -inset));
    const near = keep(points, level, inward, multiply(away, -1));
    const past = keep(points, level, inward, away);
    const beside = keep(past, add(corner, multiply(inward, inset)), side, inward);
    const pieces = [near, beside].filter((piece) => piece.length >= 3);
    return size([points]) - size(pieces) > SAME * SAME ? pieces : [points];
  };
  return (ends || []).reduce(
    (pieces, end) => pieces.flatMap((points) => trim(points, end)),
    [band]
  );
}
