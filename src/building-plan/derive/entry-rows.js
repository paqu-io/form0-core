import { along, offset, parallelTo } from './grid.js';
import { roomLines } from './room-lines.js';

/**
 * A wall row in one plan an editor went through (`entry-plans.js`): the room line it stands on,
 * whether it is the line's only row, whether its wall is shared, that wall's explicit width (null:
 * none) and its thickness, and the row's `points`. Null when that plan has no such row.
 *
 * @param {Object|undefined} floor the stored floor in that plan
 * @param {string} faceId
 */
export function rowIn(floor, faceId) {
  const room = floor?.rooms.find((entry) => entry.faces?.some((face) => face.id === faceId));
  const face = room?.faces.find((entry) => entry.id === faceId);
  if (!face || face.freePath) return null;
  const on = (line) => (entry) =>
    (entry.bindings || []).some(({ edgeId }) => line.edges.some((edge) => edge.id === edgeId));
  const line = roomLines(room).find((entry) => on(entry)(face));
  if (!line) return null;
  const wall = floor.walls.find((entry) => entry.id === face.wallId);
  const ends = room.edges
    .filter((edge) => face.edgeIds.includes(edge.id))
    .flatMap((edge) => [edge.startId, edge.endId]);
  return {
    line,
    alone: room.faces.filter(on(line)).length === 1,
    shared: wall?.exposure === 'interior',
    width: wall?.overrides?.wall_thickness ?? null,
    thickness: wall?.properties?.wall_thickness ?? 0,
    points: room.vertices.filter((vertex) => ends.includes(vertex.id)),
  };
}

/** How far outward from a room line a row stood (null: no row, or turned since). */
export const stoodAt = (line, row) =>
  row && parallelTo(line.frame, row.line.frame.start, row.line.frame.end)
    ? line.outward * offset(line.frame, row.line.frame.start)
    : null;

/** The part of a room line a row stands on or beside: its first and last station along it. */
export function spanAlong(line, { points }) {
  const stations = points.map((point) => along(line.frame, point));
  return [Math.min(...stations), Math.max(...stations)];
}
