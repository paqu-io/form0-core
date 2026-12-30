/**
 * The other rooms an edit made in one room changed (the small web items, 2026-12-29): those whose
 * outline has another shape or place, not those that only got a split point on a side. For a line on
 * the plan ("Room 2 changes too"): asked for a typed length and at a drag's release, not at each
 * step of a drag.
 */

// As a length shown changed (`length-pills.js`), in metres.
const MOVED = 0.0005;
// A vertex turning less than this (sine of the angle) is on a straight side.
const STRAIGHT = 1e-6;

const corners = (vertices) =>
  vertices.filter((vertex, index) => {
    const before = vertices.at(index - 1);
    const after = vertices[(index + 1) % vertices.length];
    const [a, b] = [
      { x: vertex.x - before.x, y: vertex.y - before.y },
      { x: after.x - vertex.x, y: after.y - vertex.y },
    ];
    const size = Math.hypot(a.x, a.y) * Math.hypot(b.x, b.y);
    return size > 0 && Math.abs(a.x * b.y - a.y * b.x) > STRAIGHT * size;
  });

function sameOutline(before, after) {
  if (before === after) return true;
  const [was, is] = [corners(before), corners(after)];
  return (
    was.length === is.length &&
    is.every((p) => was.some((q) => Math.hypot(p.x - q.x, p.y - q.y) < MOVED))
  );
}

/**
 * @param {object} before the plan
 * @param {object} after the plan with the edit
 * @param {{ floorId: string, roomId: string | null | undefined }} at the room the edit was made in
 * @returns {string[]} the other rooms' ids; none without a room
 */
export function otherRoomsChanged(before, after, { floorId, roomId }) {
  if (!roomId || before === after) return [];
  const roomsOf = (plan) => plan.floors.find((floor) => floor.id === floorId)?.rooms || [];
  const known = new Map(roomsOf(before).map((room) => [room.id, room]));
  return roomsOf(after)
    .filter((room) => room.id !== roomId && known.has(room.id))
    .filter((room) => !sameOutline(known.get(room.id).vertices, room.vertices))
    .map((room) => room.id);
}
