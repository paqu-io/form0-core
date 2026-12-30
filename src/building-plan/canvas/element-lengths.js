import { buildingPlanColumnLengths } from '../column-lengths.js';
import { buildingPlanLinearLengths } from '../linear-lengths.js';
import { WHOLE_STEP, lengthKey } from './room-lengths.js';

/**
 * A selected room content's lengths at rest (step 4, 4d, T6, E1 to E8; 2026-11-30), as dimensions
 * for `draw/dimensions.js` (canvas units): what core gives on the canvas snapshot, so they can be
 * typed like a room's (`length-typing.js`). 4d-1: a column's clearances, along the gap, and its
 * sizes, stood off its sides. 4d-2: a free wall's or a room beam's length, beside it clear of its
 * side, and its clearances. 4d-3: a free wall's chain (its openings' edges, tier 0) before its
 * whole length (tier 1, a step further out), as a room side's. A dragged column's, free wall's or
 * beam's clearances come from core too (`buildingPlanColumnLengths`, `buildingPlanLinearLengths`),
 * and a door's or window's chain while dragged along a free wall. Pure, no canvas.
 */

// How far a column's size line stands off its side, and a free wall's or beam's length off its
// side, in screen pixels.
const SIZE_OFFSET = 12;
const RUN_GAP = 12;
// A free wall's or beam's length, clear of its side; its whole length a step further out when its
// chain shows (4d-3).
const runOffset = (length, pixel) =>
  (length.half || 0) / pixel + RUN_GAP + (length.tier || 0) * WHOLE_STEP;

const typeable = (length, offset) => ({
  from: length.from,
  to: length.to,
  normal: length.normal,
  changing: false,
  offset,
  ends: length.ends,
  key: length.ends ? lengthKey(length.ends) : null,
  id: length.ends ? lengthKey(length.ends) : null,
  ...(length.held && { held: length.held }),
});

/**
 * @param {{ lengths?: Array<{ kind: string, from: object, to: object, normal: object,
 *   ends: object | null }> } | null | undefined} column a column of the canvas snapshot
 * @returns {Array<object>} dimensions with `ends` and `key` (null when not typeable)
 */
export function columnRestLengths(column) {
  return (column?.lengths || []).map((length) =>
    typeable(length, length.kind === 'size' ? SIZE_OFFSET : 0)
  );
}

/**
 * A free wall's run or a room beam at rest (4d-2): its length beside it, clear of its side (as
 * its drag shows it), its clearances along the gap; a bent free wall's run its length only,
 * read-only (core's). A free wall with doors or windows: its chain, then its whole length (4d-3).
 * @param {{ lengths?: Array<object> } | null | undefined} entry a free wall row or a beam of the
 *   canvas snapshot
 * @param {{ pixel: number }} options one screen pixel in canvas units
 */
export function linearRestLengths(entry, { pixel }) {
  return (entry?.lengths || []).map((length) =>
    typeable(length, length.kind === 'length' ? runOffset(length, pixel) : 0)
  );
}

/**
 * A selected door or window on a free wall (4d-3, F1): that free wall's chain and whole length,
 * without its clearances (beside the room's sides, as a door's chain on a side).
 * @param {{ lengths?: Array<object> } | null | undefined} row the free wall row it stands on
 * @param {{ pixel: number }} options
 */
export function freeWallChainLengths(row, { pixel }) {
  const lengths = (row?.lengths || []).filter((length) => length.kind === 'length');
  return linearRestLengths({ lengths }, { pixel });
}

/**
 * A door or window dragged along a free wall (4d-3, F7): the free wall's chain from core with the
 * dragged one where it is drawn, the lengths the drag changes marked as on a room's side (an end
 * dragged: its width and the gap at that end; slid: the gaps on both sides).
 * @param {{ sides?: Array<object> } | null | undefined} room the canvas snapshot's room
 * @param {{ id: string, points: Array<{ x: number, y: number }>, half: number }} wall the free
 *   wall row's centreline and half its width (canvas units)
 * @param {Array<{ id: string, start: object, end: object }>} openings its doors and windows as
 *   drawn (subject ids), the dragged one included
 * @param {{ id: string, handle: 'start' | 'end' | 'move' }} dragged
 * @param {{ pixel: number, minLength: number }} options
 */
export function freeWallOpeningDragChain(room, wall, openings, dragged, { pixel, minLength }) {
  const [start, end] = [wall.points[0], wall.points.at(-1)];
  const lengths = buildingPlanLinearLengths(
    room?.sides || [],
    {
      kind: 'free_wall',
      id: wall.id,
      start,
      end,
      half: wall.half,
      openings: openings.map((opening) => ({
        id: opening.id,
        from: opening.start,
        to: opening.end,
      })),
    },
    { minLength }
  ).filter((length) => length.kind === 'length');
  // Core names its edges from the free wall's start: which of them the handle moves.
  const own = openings.find((opening) => opening.id === dragged.id);
  const along = (p) => (p.x - start.x) * (end.x - start.x) + (p.y - start.y) * (end.y - start.y);
  const startIsLow = !own || along(own.start) <= along(own.end);
  const moves = (edge) => dragged.handle === 'move' || (dragged.handle === edge) === startIsLow;
  return lengths
    .filter(
      (length) => Math.hypot(length.to.x - length.from.x, length.to.y - length.from.y) >= minLength
    )
    .map((length) => {
      const edges = [length.ends?.from, length.ends?.to].filter(
        (ref) => ref?.kind === 'opening' && ref.openingId === dragged.id
      );
      const changing =
        edges.length === 2 ? dragged.handle !== 'move' : edges.some((ref) => moves(ref.edge));
      const { from, to, normal } = length;
      return { from, to, normal, changing, offset: runOffset(length, pixel) };
    });
}

/**
 * A dragged free wall's or beam's clearances (3c-4, 3a), from core: across from its sides and
 * along from its ends, the nearer of each, along the gap.
 * @param {{ sides?: Array<object> } | null | undefined} room the canvas snapshot's room
 * @param {{ start: object, end: object, half: number }} element its centreline as drawn, and half
 *   its width (canvas units)
 * @param {{ minLength: number }} options canvas units
 */
export function linearDragClearances(room, element, { minLength }) {
  return buildingPlanLinearLengths(
    room?.sides || [],
    { kind: 'free_wall', id: null, ...element },
    { minLength }
  )
    .filter((length) => length.kind === 'clearance')
    .map(({ from, to, normal }) => ({ from, to, normal, changing: true, offset: 0 }));
}

/**
 * A dragged column's clearances (3c-4), from core: one per axis, the nearer side, along the gap.
 * @param {{ sides?: Array<object> } | null | undefined} room the canvas snapshot's room
 * @param {{ x: number, y: number, width: number, height: number }} rect the column as drawn
 * @param {{ minLength: number }} options canvas units
 */
export function columnDragClearances(room, rect, { minLength }) {
  return buildingPlanColumnLengths(room?.sides || [], { id: null, rect }, { minLength })
    .filter((length) => length.kind === 'clearance')
    .map(({ from, to, normal }) => ({ from, to, normal, changing: true, offset: 0 }));
}

/**
 * A column resized by a corner (4f, C5), from core: its clearances along the gap and its width
 * and depth stood off its sides, as at rest; the sizes, and a clearance from a side that moves,
 * marked changing.
 * @param {{ sides?: Array<object> } | null | undefined} room the canvas snapshot's room
 * @param {{ x: number, y: number, width: number, height: number }} rect the column as drawn
 * @param {{ x: 'left' | 'right', y: 'top' | 'bottom' }} keep the corner that stays
 * @param {{ minLength: number }} options canvas units
 */
export function columnResizeLengths(room, rect, keep, { minLength }) {
  const moving = { x: keep.x === 'left' ? rect.x + rect.width : rect.x };
  moving.y = keep.y === 'top' ? rect.y + rect.height : rect.y;
  return buildingPlanColumnLengths(room?.sides || [], { id: null, rect }, { minLength }).map(
    ({ kind, axis, from, to, normal }) => ({
      from,
      to,
      normal,
      changing: kind === 'size' || Math.abs(from[axis] - moving[axis]) < 1e-6,
      offset: kind === 'size' ? SIZE_OFFSET : 0,
    })
  );
}
