import { distance, dot, segmentFrame } from './geometry.js';

/**
 * An opening's edge moved along the line it stands on (step 4, 4a; moved here for 4d-3, so a room
 * side's chain and a free wall's share it): the opening slides, or its width changes, as an
 * `update_opening`. A moved edge within half a millimetre of what it meets lands on it (T10).
 */

// Half a millimetre: a typed edge this close to a row's end or another opening's lands on it.
const LANDING = 0.0005 + 1e-9;

const micron = (value) => Math.round(value * 1e6) / 1e6;

// An opening's edge moved `delta` along the side: the opening slides, or its width changes.
export function openingEdgeEdit(floor, tangent, ref, delta, width) {
  const wall = floor.walls.find((entry) =>
    [...(entry.doors || []), ...(entry.windows || [])].some((item) => item.id === ref.openingId)
  );
  const opening = [...wall.doors, ...wall.windows].find((item) => item.id === ref.openingId);
  const segment = wall.segments.find((entry) => entry.id === opening.segmentId);
  const along = segmentFrame(segment.start, segment.end);
  const way = Math.sign(dot(along.tangent, tangent)) || 1;
  // The side's start edge is the segment's low end when they run the same way.
  const low = (ref.edge === 'start') === way > 0;
  const shift = delta * way;
  let lo = opening.offset;
  let hi = opening.offset + opening.width;
  if (!width || low) lo += shift;
  if (!width || !low) hi += shift;
  const marks = landingMarks(floor, wall, segment, opening.id);
  const landing = (value) => {
    const near = marks.find((mark) => Math.abs(mark - value) <= LANDING);
    return near === undefined ? 0 : near - value;
  };
  if (width) {
    if (low) lo += landing(lo);
    else hi += landing(hi);
  } else {
    const moves = [landing(lo), landing(hi)].filter((value) => value !== 0);
    const nudge = moves.sort((p, q) => Math.abs(p) - Math.abs(q))[0] || 0;
    lo += nudge;
    hi += nudge;
  }
  return {
    type: 'update_opening',
    floorId: floor.id,
    wallId: wall.id,
    openingId: opening.id,
    segmentId: segment.id,
    offset: micron(lo),
    width: micron(hi - lo),
  };
}

// What a typed edge lands on: the segment's ends, its rows' ends, the other openings' edges.
function landingMarks(floor, wall, segment, openingId) {
  const marks = [0, distance(segment.start, segment.end)];
  for (const room of floor.rooms)
    for (const face of room.faces || [])
      for (const binding of face.bindings || [])
        if (binding.segmentId === segment.id) marks.push(...binding.interval);
  for (const other of [...(wall.doors || []), ...(wall.windows || [])])
    if (other.id !== openingId && other.segmentId === segment.id)
      marks.push(other.offset, other.offset + other.width);
  return marks;
}
