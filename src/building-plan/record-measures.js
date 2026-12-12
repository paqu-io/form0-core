import { cleanLength, distance, polygonArea } from './geometry.js';
import { faceCentreline } from './free-wall-lines.js';
import { buildingPlanRoomSides } from './room-sides.js';

/**
 * The plan's measures in the record (step 6, 2, unit 6; decided 2026-12-12), in metres and square
 * metres, cleaned of float noise (`cleanLength`). Written from the model each time the record is
 * written, never read back (role `reference`; `schema/building-plan-measure-fields.js` adds the
 * fields):
 *
 * - a room's area and perimeter, from its outline (its vertices): columns and free walls standing
 *   in it are not subtracted, nor counted;
 * - a room's wall row, its length along the room's side as the canvas shows it: its stretch of the
 *   room's sides with the caps the sides give it (`room-sides.js`), so a room's boundary rows add up
 *   to its perimeter; a free wall's row, its length end to end (its centreline);
 * - a wall, its axis length: its segments in `wall_geometry`, as its saved axis ends.
 */

const pathLength = (points) =>
  points.reduce((sum, point, index) => (index ? sum + distance(points[index - 1], point) : 0), 0);

/** A face's own stretch along the room, without caps: for a row no side lists. */
const boundLength = (face) =>
  (face.bindings || []).reduce(
    (sum, binding) => sum + Math.abs(binding.roomInterval[1] - binding.roomInterval[0]),
    0
  );

/**
 * A room's measures and its wall rows' lengths (by face id).
 * @param {object} floor
 * @param {object} room
 * @returns {{ area: number, perimeter: number, faces: Map<string, number> }}
 */
export function buildingPlanRoomMeasures(floor, room) {
  const vertices = room.vertices || [];
  const perimeter = vertices.reduce(
    (sum, point, index) => sum + distance(point, vertices[(index + 1) % vertices.length]),
    0
  );
  const pieces = new Map();
  for (const side of buildingPlanRoomSides(floor, room, 1))
    for (const piece of side.pieces)
      if (piece.faceId)
        pieces.set(piece.faceId, (pieces.get(piece.faceId) || 0) + distance(piece.from, piece.to));
  const faces = new Map(
    room.faces.map((face) => [
      face.id,
      cleanLength(
        face.freePath
          ? pathLength(faceCentreline(floor, room, face))
          : (pieces.get(face.id) ?? boundLength(face))
      ),
    ])
  );
  return {
    area: cleanLength(Math.abs(polygonArea(vertices))),
    perimeter: cleanLength(perimeter),
    faces,
  };
}

/**
 * A wall's axis length, along its segments.
 * @param {{ segments: Array<{ start: object, end: object }> }} wall
 */
export const buildingPlanWallAxisLength = (wall) =>
  cleanLength(
    wall.segments.reduce((sum, segment) => sum + distance(segment.start, segment.end), 0)
  );
