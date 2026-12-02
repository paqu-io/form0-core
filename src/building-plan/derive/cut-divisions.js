import { SAME } from './grid.js';

// A stretch with no piece of its own may be a cap: its source wall runs on from there.
function capSource(context, roomId, output) {
  if (!output.line) return null;
  const cap = (context.caps || []).find(
    (entry) =>
      entry.roomId === roomId &&
      entry.index === output.line.index &&
      entry.from - SAME <= output.from &&
      output.to <= entry.to + SAME
  );
  return cap?.piece || null;
}

/**
 * G10 (2026-12-02): an explicit cut divides with its wall. A Split of a shared wall has a vertex
 * in each room with one `editingCutId`; it is one cut while a piece of wall (or a cap's source
 * wall, at a bent Split point) runs from its vertices in both rooms. When the rooms part (a room
 * moved away, a side detached), each room's vertices are a cut of their own: the stationary
 * room's (`preferredRoomIds`, as a dividing wall keeps its identity) keep the ID, the others get a
 * new one, so a Rejoin in one room leaves the other's Split alone (as the old engine did).
 *
 * @param {Object} context The write-back's context (`createId`, `preferredRoomIds`, `caps`).
 * @param {Array<{room: Object, outputs: Array<Object>}>} rebuilt Rooms after their stations were
 *   placed; a room's vertices are replaced where one of its cuts is renamed.
 */
export function divideCuts(context, rebuilt) {
  // Per cut, per room: the walls that run from its vertices there.
  const cuts = new Map();
  for (const { room, outputs } of rebuilt)
    for (const vertex of room.vertices) {
      if (!vertex.editingCutId) continue;
      const pieces = outputs
        .filter((output) => output.startId === vertex.id || output.endId === vertex.id)
        .map((output) => output.piece || capSource(context, room.id, output))
        .filter(Boolean);
      const rooms = cuts.get(vertex.editingCutId) || new Map();
      rooms.set(room.id, [...(rooms.get(room.id) || []), ...pieces]);
      cuts.set(vertex.editingCutId, rooms);
    }

  const renamed = new Map();
  for (const [cutId, rooms] of cuts) {
    if (rooms.size < 2) continue;
    // Rooms whose vertices of this cut share a wall are one group.
    const groups = [];
    for (const [roomId, pieces] of rooms) {
      const joined = groups.filter((group) => group.pieces.some((piece) => pieces.includes(piece)));
      const group = { roomIds: [roomId], pieces: [...pieces] };
      for (const other of joined) {
        group.roomIds.push(...other.roomIds);
        group.pieces.push(...other.pieces);
        groups.splice(groups.indexOf(other), 1);
      }
      groups.push(group);
    }
    if (groups.length < 2) continue;
    const stationary = (group) =>
      group.roomIds.some((id) => (context.preferredRoomIds || []).includes(id));
    const kept = groups.find(stationary) || groups[0];
    for (const group of groups) {
      if (group === kept) continue;
      const id = context.createId();
      for (const roomId of group.roomIds) renamed.set(`${roomId}:${cutId}`, id);
    }
  }
  if (!renamed.size) return;
  for (const entry of rebuilt)
    entry.room.vertices = entry.room.vertices.map((vertex) => {
      const id = vertex.editingCutId && renamed.get(`${entry.room.id}:${vertex.editingCutId}`);
      return id ? { ...vertex, editingCutId: id } : vertex;
    });
}
