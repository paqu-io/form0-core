import { GEOMETRY_EPSILON, segmentFrame } from './geometry.js';

/**
 * A free wall's chain (step 4, 4d-3, F1 to F5; 2026-11-30): a straight free wall's lengths between
 * its ends and its openings' edges, as a room side's chain (4a): the gaps and the openings' widths
 * (tier 0); `linear-lengths.js` adds its whole length outermost (tier 1). Ends by id: the free
 * wall's `{ kind: 'free_wall', faceId, end }` and `{ kind: 'opening', openingId, edge }`, the start
 * edge nearer the free wall's start. One end stays, the other moves (T3): the start, unless the far
 * end can't move; an opening's edge always can, a free wall's end when nothing holds it. A bent or
 * split free wall's chain is read-only (`fixed`). Pure: points in the caller's units.
 */

/** @typedef {{ x: number, y: number }} Point */

const isOpening = (ref, edge) => ref.kind === 'opening' && (!edge || ref.edge === edge);

/**
 * @param {{ id: string | null, start: Point, end: Point,
 *   openings?: Array<{ id: string, from: Point, to: Point }> }} element its centreline and its
 *   openings' ends on it (either way round)
 * @param {{ attached: { from: boolean, to: boolean }, fixed?: boolean, normal: Point,
 *   half: number }} options `attached`: its start and end resting on a face or another element
 * @returns {Array<object>} the chain's lengths, start to end; none without openings
 */
export function buildingPlanFreeWallChain(element, { attached, fixed = false, normal, half }) {
  const { id, start, end, openings = [] } = element;
  if (!openings.length) return [];
  const frame = segmentFrame(start, end);
  const along = (point) =>
    Math.min(
      frame.length,
      Math.max(0, (point.x - start.x) * frame.tangent.x + (point.y - start.y) * frame.tangent.y)
    );
  const at = (value) => ({
    x: start.x + frame.tangent.x * value,
    y: start.y + frame.tangent.y * value,
  });
  const own = (which) => ({ kind: 'free_wall', faceId: id, end: which });
  const marks = [
    { value: 0, ref: own('start') },
    ...openings.flatMap((opening) => {
      const [low, high] = [along(opening.from), along(opening.to)].sort((a, b) => a - b);
      return [
        { value: low, ref: { kind: 'opening', openingId: opening.id, edge: 'start' } },
        { value: high, ref: { kind: 'opening', openingId: opening.id, edge: 'end' } },
      ];
    }),
    { value: frame.length, ref: own('end') },
  ];
  // A stable sort keeps the order above among things at one point, as a side's stations.
  marks.sort((a, b) => a.value - b.value);
  const stations = [];
  for (const mark of marks) {
    const last = stations.at(-1);
    if (last && mark.value - last.value <= GEOMETRY_EPSILON) last.refs.push(mark.ref);
    else stations.push({ value: mark.value, refs: [mark.ref] });
  }
  const movable = (ref) =>
    ref.kind === 'opening' || (!fixed && !attached[ref.end === 'start' ? 'from' : 'to']);
  const chain = [];
  for (let index = 1; index < stations.length; index += 1) {
    const [a, b] = [stations[index - 1], stations[index]];
    // An opening from one station to the other: the length is its width.
    const width = a.refs.find(
      (ref) =>
        isOpening(ref, 'start') &&
        b.refs.some((other) => isOpening(other, 'end') && other.openingId === ref.openingId)
    );
    // A gap: bounded by the opening facing it, else the free wall's end.
    const from =
      width ||
      a.refs.find((ref) => isOpening(ref, 'end')) ||
      a.refs.find((ref) => ref.kind === 'free_wall') ||
      a.refs[0];
    const to = width
      ? { ...width, edge: 'end' }
      : b.refs.find((ref) => isOpening(ref, 'start')) ||
        b.refs.find((ref) => ref.kind === 'free_wall') ||
        b.refs[0];
    const ends = { from: movable(from), to: movable(to) };
    chain.push({
      kind: 'length',
      tier: 0,
      from: at(a.value),
      to: at(b.value),
      normal,
      half,
      ends:
        fixed || (!ends.from && !ends.to)
          ? null
          : { from, to, keep: ends.to ? 'from' : 'to', movable: ends },
      ...(fixed && { held: 'bent' }),
    });
  }
  return chain;
}

/**
 * The doors and windows on a free wall's row, their ends on its physical wall (metres).
 * @param {object} floor
 * @param {object} face a free wall's row
 * @returns {Array<{ id: string, from: Point, to: Point }>}
 */
export function freeWallOpenings(floor, face) {
  const physical = floor.walls.find((wall) => wall.id === face.wallId);
  if (!physical) return [];
  const result = [];
  for (const opening of [...(physical.doors || []), ...(physical.windows || [])]) {
    const on = (face.bindings || []).some(
      (binding) =>
        binding.segmentId === opening.segmentId &&
        opening.offset >= binding.interval[0] - 1e-6 &&
        opening.offset + opening.width <= binding.interval[1] + 1e-6
    );
    const segment = on && physical.segments.find((entry) => entry.id === opening.segmentId);
    if (!segment) continue;
    const frame = segmentFrame(segment.start, segment.end);
    const at = (value) => ({
      x: frame.start.x + frame.tangent.x * value,
      y: frame.start.y + frame.tangent.y * value,
    });
    result.push({
      id: opening.id,
      from: at(opening.offset),
      to: at(opening.offset + opening.width),
    });
  }
  return result;
}

/**
 * Whether a `set_length` end is an opening on one of the room's free walls (its chain, 4d-3).
 * @param {object | undefined} floor
 * @param {object | undefined} room
 * @param {object} ref
 */
export function onFreeWall(floor, room, ref) {
  if (ref?.kind !== 'opening' || !floor || !room) return false;
  const wall = floor.walls.find((entry) =>
    [...(entry.doors || []), ...(entry.windows || [])].some((item) => item.id === ref.openingId)
  );
  return Boolean(
    wall && (room.faces || []).some((face) => face.freePath && face.wallId === wall.id)
  );
}
