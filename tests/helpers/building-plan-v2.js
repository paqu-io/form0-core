import { at, segmentFrame } from '../../src/building-plan/geometry.js';

/** Automatic physical-piece stations are not the original corners chosen by these fixtures. */
export const originalVertices = (room) =>
  room.vertices.filter((point) => !point.physicalBoundaryId);

/**
 * One face per side the fixture drew, in outline order: the first face of each run of collinear
 * neighbouring faces (a shared stretch and its remainder, the pieces of a Split). Faces of one
 * Split or jog origin count once. Free walls are left out of the runs.
 */
export const originalFaces = (room) => {
  const vertex = (id) => room.vertices.find((point) => point.id === id);
  const edgeIndex = (face) =>
    Math.min(
      ...face.edgeIds
        .map((id) => room.edges.findIndex((edge) => edge.id === id))
        .filter((index) => index >= 0)
    );
  const line = (face) => {
    const edge = room.edges[edgeIndex(face)];
    if (!edge) return null;
    const [a, b] = [vertex(edge.startId), vertex(edge.endId)];
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    return { x: (b.x - a.x) / length, y: (b.y - a.y) / length, a };
  };
  const collinear = (p, q) =>
    Math.abs(p.x * q.y - p.y * q.x) < 1e-9 &&
    p.x * q.x + p.y * q.y > 0 &&
    Math.abs((q.a.x - p.a.x) * p.y - (q.a.y - p.a.y) * p.x) < 1e-9;
  const seen = new Set();
  let previous = null;
  return [...room.faces]
    .sort((a, b) => edgeIndex(a) - edgeIndex(b))
    .filter((face) => {
      const origin = face.lineage?.jogOriginFaceId || face.lineage?.editingOriginFaceId || face.id;
      if (seen.has(origin)) return false;
      seen.add(origin);
      if (face.freePath) return true;
      const current = line(face);
      const continues = previous && current && collinear(previous, current);
      if (current) previous = current;
      return !continues;
    });
};

/** The two faces of the wall rooms `a` and `b` share (rooms one wall apart join, D2). */
export function sharedFacePair(floor, a = floor.rooms[0].id, b = floor.rooms[1].id) {
  const [roomA, roomB] = [a, b].map((id) => floor.rooms.find((room) => room.id === id));
  const faceA = roomA.faces.find((face) =>
    roomB.faces.some((other) => other.wallId === face.wallId)
  );
  return [faceA.id, roomB.faces.find((face) => face.wallId === faceA.wallId).id];
}

/** Select the continuing shared piece after an automatic adjacency division. */
export function sharedFaceId(snapshot, originalId) {
  for (const floor of snapshot.floors) {
    const room = floor.rooms.find((entry) => entry.faces.some((face) => face.id === originalId));
    if (!room) continue;
    const candidates = room.faces.filter(
      (face) =>
        face.id === originalId ||
        face.lineage?.editingOriginFaceId === originalId ||
        face.lineage?.jogOriginFaceId === originalId
    );
    const shared = candidates.filter(
      (face) => floor.walls.find((wall) => wall.id === face.wallId)?.exposure === 'interior'
    );
    return (
      (shared.length ? shared : candidates).sort(
        (a, b) =>
          b.bindings.reduce(
            (n, binding) => n + binding.roomInterval[1] - binding.roomInterval[0],
            0
          ) -
          a.bindings.reduce(
            (n, binding) => n + binding.roomInterval[1] - binding.roomInterval[0],
            0
          )
      )[0]?.id || originalId
    );
  }
  return originalId;
}

/** Compare openings across host/offset rebasing in a stationary world frame. */
export function openingWorldPositions(floor) {
  const point = ({ x, y }) => ({ x: Math.round(x * 1e8) / 1e8, y: Math.round(y * 1e8) / 1e8 });
  return floor.walls
    .flatMap((wall) =>
      [...wall.doors, ...wall.windows].map((opening) => {
        const segment = wall.segments.find((segment) => segment.id === opening.segmentId);
        const frame = segmentFrame(segment.start, segment.end);
        return {
          id: opening.id,
          type: opening.type,
          width: opening.width,
          height: opening.height,
          sillHeight: opening.sillHeight,
          start: point(at(frame, opening.offset)),
          end: point(at(frame, opening.offset + opening.width)),
        };
      })
    )
    .sort((a, b) => a.id.localeCompare(b.id));
}

/**
 * Openings by where they stand, whichever way their wall runs: `openingWorldPositions` with the
 * two ends in a fixed order (by x, then y). A wall written in W3's canonical direction may run the
 * other way after an edit (G17, G19: accepted 2026-12-02); its openings stay where they are, their
 * offsets counted from the other end.
 */
export function openingSpans(floor) {
  const before = (p, q) => (Math.abs(p.x - q.x) > 1e-9 ? p.x < q.x : p.y <= q.y);
  return openingWorldPositions(floor).map(({ start, end, ...rest }) => ({
    ...rest,
    ends: before(start, end) ? [start, end] : [end, start],
  }));
}
