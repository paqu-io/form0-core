/**
 * Whether one wall ends and another starts between two edges of a room that lie in line: two walls'
 * faces, or a wall's face and the end of another wall. A wall's own end beside its face is that wall
 * going on, so of the two points at a wall's end between two others only one counts.
 * @param {Object} room
 * @param {{ id: string }} before
 * @param {{ id: string }} after
 */
export function wallsMeetBetween(room, before, after) {
  const faces = [before, after].map(({ id }) =>
    room.faces.find((face) => face.bindings.some((binding) => binding.edgeId === id))
  );
  if (faces.every(Boolean)) return true;
  if (!faces.some(Boolean)) return false;
  const [first, second] = [before, after].map(
    ({ id }, i) => (faces[i] ?? room.edges.find((edge) => edge.id === id)?.profile)?.wallId
  );
  return Boolean(first && second) && first !== second;
}
