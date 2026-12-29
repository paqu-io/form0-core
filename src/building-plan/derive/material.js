import { wallCornerPolygon } from '../corner-profiles.js';
import { SAME, lineFrame, offset, pointAt } from './grid.js';
import { roomLines, signedArea } from './room-lines.js';
import { convexPolygonOps } from './polygon-ops.js';
import { extractBuildingPlanPrimary } from './extract.js';

const band = (frame, from, to, half) => [
  pointAt(frame, from, half),
  pointAt(frame, to, half),
  pointAt(frame, to, -half),
  pointAt(frame, from, -half),
];

/** Opening rectangles of the stored walls, as world polygons with their supporting axis. */
function openingRects(floor) {
  const rects = [];
  for (const wall of floor.walls)
    for (const opening of [...wall.doors, ...wall.windows]) {
      const segment = wall.segments.find((entry) => entry.id === opening.segmentId);
      const frame = segment && lineFrame(segment.start, segment.end);
      const width = wall.properties?.wall_thickness;
      if (!frame || !(width > 0)) continue;
      rects.push({
        axis: frame,
        polygon: band(frame, opening.offset, opening.offset + opening.width, width / 2),
      });
    }
  return rects;
}

const collinear = (a, b) =>
  Math.abs(offset(a, b.start)) <= SAME * 4 && Math.abs(offset(a, b.end)) <= SAME * 4;

/**
 * Wall material from derived pieces: a band per piece and a fill at each outer room corner
 * where two pieces (or a supplied cap) meet, minus the clear space of the pieces' rooms and the
 * openings on the same axis. Material belongs to the piece's subject; a corner fill belongs to
 * the incoming piece, as today.
 *
 * @param {Object} floor Stored floor (rooms, openings).
 * @param {{pieces: Array<Object>, caps: Array<Object>}} derived Output of the derivation.
 * @param {{ops?: import('./polygon-ops.js').PolygonOps}} [options]
 * @returns {{bySubject: Map<string|null, Array<Array<{x: number, y: number}>>>,
 *   byPiece: Map<Object, Array<Array<{x: number, y: number}>>>}}
 */
export function deriveBuildingPlanMaterial(floor, derived, options = {}) {
  const { partitions } = extractBuildingPlanPrimary(floor);
  return pieceMaterial(
    { rooms: floor.rooms, partitions, openings: openingRects(floor) },
    derived,
    options
  );
}

/**
 * The same from primary geometry: `rooms` (clear polygons), `partitions` (primary partitions)
 * and `openings` (rectangles with their axis; none to judge solid material).
 * `near`: whether a polygon can matter to who asks; one that can't gets no material.
 * `kept`: a drag's `kept-leftovers.js`, for solid material only.
 */
export function pieceMaterial(
  { rooms: roomList, partitions, openings = [] },
  derived,
  { ops = convexPolygonOps, near = () => true, kept = null } = {}
) {
  const rooms = new Map(roomList.map((room) => [room.id, room]));
  const linesByRoom = new Map(roomList.map((room) => [room.id, roomLines(room)]));
  const bySubject = new Map();
  const byPiece = new Map();
  const corners = [];
  // Counter-clockwise, as today's footprints, so overlapping pieces never cancel in a union.
  const oriented = (polygon) => (signedArea(polygon) < 0 ? [...polygon].reverse() : polygon);
  const add = (piece, polygons) => {
    bySubject.set(piece.subjectId, [...(bySubject.get(piece.subjectId) || []), ...polygons]);
    byPiece.set(piece, [...(byPiece.get(piece) || []), ...polygons]);
  };
  // A room is divided once, not again for every wall and corner it clips.
  const divided = new Map();
  const partsOf = (id) => {
    if (!divided.has(id)) divided.set(id, ops.convexParts(rooms.get(id).vertices));
    return divided.get(id);
  };
  const clipFor = (polygon, roomIds, axes) => {
    const ids = [...new Set(roomIds)].filter(Boolean);
    const workOut = () => {
      const clips = ids.flatMap(partsOf);
      for (const opening of openings)
        if (axes.some((axis) => collinear(axis, opening.axis))) clips.push(opening.polygon);
      const left = ops.difference(polygon, clips);
      return left.filter((part) => part.length >= 3).map(oriented);
    };
    if (!kept || openings.length) return workOut();
    const shapes = ids.map((id) => kept.shapeOf(rooms.get(id)));
    return kept.material(polygon, shapes, workOut);
  };
  const axisOf = (piece) => lineFrame(piece.axis.start, piece.axis.end);

  // Material follows the resolved thickness: an unknown thickness draws no material (hosts show
  // a schematic line), although its geometry keeps the last width.
  for (const piece of derived.pieces) {
    const axis = axisOf(piece);
    if (!axis || !(piece.thickness > 0)) continue;
    const whole = band(axis, 0, axis.length, piece.thickness / 2);
    if (!near(whole)) continue;
    // A partition stands inside its room, so its room's clear space does not clip it.
    const clipRooms = piece.partition ? [] : piece.roomIds;
    add(piece, clipFor(whole, clipRooms, [axis]));
  }

  // Corner fills: where line k of a room ends and line k+1 starts.
  const boundary = derived.pieces.filter((piece) => !piece.partition);
  const endPiece = (roomId, index, atEnd, length) =>
    boundary.find((piece) =>
      piece.lines.some(
        (line) =>
          line.roomId === roomId &&
          line.index === index &&
          Math.abs((atEnd ? line.to : line.from) - (atEnd ? length : 0)) <= SAME
      )
    ) ||
    derived.caps.find(
      (cap) =>
        cap.roomId === roomId &&
        cap.index === index &&
        Math.abs((atEnd ? cap.to : cap.from) - (atEnd ? length : 0)) <= SAME
    );
  // A supplied cap takes its source's thickness and axis.
  const sourcePiece = (entry) => (entry.axis ? entry : entry.source);
  const widthOf = (entry) => sourcePiece(entry)?.thickness;
  for (const room of roomList) {
    const lines = linesByRoom.get(room.id);
    const side = -(lines[0]?.outward ?? 1);
    for (let k = 0; k < lines.length; k++) {
      const incoming = lines[k];
      const outgoing = lines[(k + 1) % lines.length];
      const a = endPiece(room.id, incoming.index, true, incoming.frame.length);
      const b = endPiece(room.id, outgoing.index, false, outgoing.frame.length);
      if (!a || !b) continue;
      const polygon = wallCornerPolygon(
        incoming.frame,
        outgoing.frame,
        incoming.frame.end,
        widthOf(a),
        widthOf(b),
        side
      );
      if (!polygon || !near(polygon)) continue;
      const owner = sourcePiece(a);
      if (!owner) continue;
      // A supplied cap stands on its source's axis, so openings there clip the corner too.
      const axes = [a, b].map(sourcePiece).filter(Boolean).map(axisOf).filter(Boolean);
      const fill = clipFor(polygon, [room.id, ...(a.roomIds || []), ...(b.roomIds || [])], axes);
      add(owner, fill);
      corners.push({ roomId: room.id, pieces: [a, b].map(sourcePiece), polygons: fill });
    }
  }

  // A Split inside a partition can leave a jog; fill its outer corner like a room corner.
  for (const a of partitions)
    for (const b of partitions) {
      const point = a.path.at(-1);
      const next = b.path[0];
      if (
        a === b ||
        a.roomId !== b.roomId ||
        !point.editingCutId ||
        point.editingCutId !== next.editingCutId ||
        Math.hypot(point.x - next.x, point.y - next.y) > SAME ||
        a.sides.at(-1) == null ||
        a.sides.at(-1) !== b.sides[0]
      )
        continue;
      const [pieceA, pieceB] = [a, b].map((entry) =>
        derived.pieces.find((piece) => piece.partition && piece.faceIds[0] === entry.faceId)
      );
      const incoming = lineFrame(a.path.at(-2), point);
      const outgoing = lineFrame(next, b.path[1]);
      if (!pieceA || !pieceB || !incoming || !outgoing) continue;
      const polygon = wallCornerPolygon(
        incoming,
        outgoing,
        point,
        pieceA.thickness,
        pieceB.thickness,
        a.sides.at(-1)
      );
      if (polygon) add(pieceA, [oriented(polygon)]);
    }
  return { bySubject, byPiece, corners };
}
