import { buildingPlan3dCamera } from './camera.js';

/**
 * The element an entry's 3D view is about: a wall by one of its rows, a door, window, wall beam or
 * band, a column, a room beam, by the canvas's subject id. Null for a room's or a floor's.
 */
export function subjectOf(floor, subjectId) {
  if (!subjectId) return null;
  for (const room of floor.rooms || []) {
    const face = (room.faces || []).find((entry) => entry.id === subjectId);
    if (face) return { kind: 'wall', id: face.wallId, wallId: face.wallId };
    if ((room.columns || []).some((entry) => entry.id === subjectId))
      return { kind: 'column', id: subjectId, wallId: null };
    if ((room.beams || []).some((entry) => entry.id === subjectId))
      return { kind: 'room_beam', id: subjectId, wallId: null };
  }
  for (const wall of floor.walls || []) {
    if ([...(wall.doors || []), ...(wall.windows || [])].some((entry) => entry.id === subjectId))
      return { kind: 'opening', id: subjectId, wallId: wall.id };
    if ((wall.beams || []).some((entry) => entry.id === subjectId))
      return { kind: 'wall_beam', id: subjectId, wallId: wall.id };
  }
  return null;
}

/**
 * The angle a view opens at: an entry about a wall, or something in one, with that wall across
 * the room, so it is never one of those faded for being in the way.
 * @param {object | null} subject
 * @param {object[]} faces the wall parts seen from inside a room shown
 */
export function openingAngle(subject, faces) {
  const { turn, tilt } = buildingPlan3dCamera.START;
  if (!subject?.wallId) return { turn, tilt };
  const own = faces.filter((face) =>
    subject.kind === 'opening'
      ? face.openingIds.includes(subject.id)
      : face.wallId === subject.wallId
  );
  if (!own.length) return { turn, tilt };
  const widest = own.reduce((best, face) => (face.width > best.width ? face : best));
  const { x, y } = widest.shows.normal;
  return { turn: (Math.atan2(x, y) * 180) / Math.PI + turn, tilt };
}
