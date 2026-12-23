import { SAME } from './grid.js';
import { sinceOtherChange } from './entry-return.js';
import { rowIn, stoodAt } from './entry-rows.js';
import { sharedWallMode } from './shared-wall-drag.js';
import { resolutionFloor, resolveWallThickness } from './thickness.js';

/**
 * A shared wall the drags of an editor widened (N3, chunk 6; agreed 2026-12-22). Until the editor
 * is accepted, the width they gave it is not the wall's own: dragged back, the wall thins to its own
 * width first, the neighbour standing still, then moves whole; pulled on, it is held or the rooms
 * part as from its own width, and each keeps a wall of that width. So several drags end as one.
 * The mirror of the kept notch (`entry-return.js`).
 */

/**
 * The width the dragged wall had before the editor's drags widened it, and where the dragged face
 * then stood. Its own width is the one it had when the editor first saw it shared, or after the
 * last change other than a drag that changed it (a typed thickness, an Undo).
 *
 * @param {Object} operation `resize_face`
 * @param {{derived: Object, stretch: Object, sharing: Array<Object>}} prepared the dragged stretch
 *   and the neighbours sharing it (`face-plans.js`)
 * @param {{entryFloors?: Array<{floor: Object, kind: string}>, editingPolicy?: Object}} context
 * @returns {{own: number|null, back: number, subjectIds: string[]}|null} `own`: its explicit width
 *   then (null: none); `back`: how far outward the dragged face stood then; `subjectIds`: the wall
 *   and what is left of it outside (`leftOutside`). Null when no drag widened the wall.
 */
export function widenedInEntry(primary, operation, { derived, stretch, sharing }, context) {
  const { entryFloors = [], editingPolicy, specifications } = context;
  if (!entryFloors.length || sharing.length !== 1 || operation.interval) return null;
  if (sharedWallMode(operation, editingPolicy) !== 'widen') return null;
  const [{ subjectId, width }] = sharing;
  if (primary.subjects.get(subjectId)?.overrides?.wall_thickness == null) return null;
  const rows = entryFloors.map(({ floor }) => {
    const row = rowIn(floor, operation.faceId);
    return row?.shared ? row : null;
  });
  const widths = rows.map((row) => row?.width ?? null);
  const since = rows.slice(rows.length - sinceOtherChange(entryFloors, widths).length);
  const first = since.find(Boolean);
  if (!first) return null;
  const own = first.width;
  if (width <= ownWidth(primary, stretch, sharing[0], own, specifications) + SAME) return null;
  const last = since.filter((row) => row && row.width === own).at(-1);
  const { floor } = entryFloors[rows.indexOf(first)];
  const given = since.filter((row) => row && row.width !== own).map((row) => row.width);
  const left = leftOutside(primary, derived, [stretch, sharing[0]], floor, given);
  return { own, back: stoodAt(stretch.line, last) ?? 0, subjectIds: [subjectId, ...left] };
}

/**
 * Outside walls in line with the shared one that weren't there when the editor first saw it, with a
 * width its drags gave it: another edit left them of it (the room's side wall moved in), and they
 * copied that width.
 */
function leftOutside(primary, derived, stretches, floor, given) {
  const there = new Set(floor.walls.map((wall) => wall.id));
  const inLine = ({ roomId, index }) =>
    stretches.some(({ line }) => line.roomId === roomId && line.index === index);
  const ids = derived.pieces
    .filter(({ exposure, lines }) => exposure === 'exterior' && lines.some(inLine))
    .map(({ subjectId }) => subjectId)
    .filter((id) => {
      const width = primary.subjects.get(id)?.overrides?.wall_thickness;
      return !there.has(id) && given.some((entry) => Math.abs(entry - width) <= SAME);
    });
  return [...new Set(ids)];
}

/** The width the wall has with `own` as its explicit one (null: the one it inherits). */
export function ownWidth(primary, stretch, { subjectId, roomId }, own, specifications) {
  if (own != null) return own;
  const subject = primary.subjects.get(subjectId);
  const { wall_thickness: _dragged, ...overrides } = subject.overrides;
  const rooms = [stretch.roomId, roomId];
  const floor = resolutionFloor(primary);
  return resolveWallThickness(floor, specifications, { ...subject, overrides }, rooms).value;
}

/** Give the wall its own explicit width again: what a drag makes of it is set as that drag ends. */
export function restoreOwnWidth(primary, { own, subjectIds }) {
  for (const id of subjectIds) {
    const subject = primary.subjects.get(id);
    const { wall_thickness: _dragged, ...overrides } = subject.overrides;
    subject.overrides = own == null ? overrides : { ...overrides, wall_thickness: own };
  }
}

/**
 * How much of a drag towards the neighbour only thins the wall: down to its own width, and no
 * further than the dragged face stood before (the rest of a width the other room's side gave it
 * moves with the wall). Within SAME of that, all of it (a host rounds a drag).
 *
 * @returns {{distance: number, width: number, own: boolean}|null} `own`: the wall is back at its
 *   own width; null when the drag thins nothing
 */
export function thinningPlan(distance, back, width, atOwn) {
  const most = Math.min(width - atOwn, back);
  if (distance <= SAME || most <= SAME) return null;
  const thinned = distance > most - SAME ? most : distance;
  const left = width - thinned;
  return { distance: thinned, width: left, own: left - atOwn <= SAME };
}

/**
 * The rooms part: the stretches in line with the dragged wall that it covered beside it (its caps)
 * are part of it again, with its answers, as when one drag parts them.
 */
export function takeCoveredBeside(primary, { roomId, line }, subjectId) {
  const row = primary.anchors.find(
    (anchor) => anchor.roomId === roomId && anchor.subjectId === subjectId
  );
  const beside = (entry) =>
    entry.roomId === roomId &&
    entry.wallId === subjectId &&
    line.edges.some((edge) => edge.id === entry.edgeId);
  if (!row || !primary.coveredEdges) return;
  for (const { edgeId } of primary.coveredEdges.filter(beside))
    primary.anchors.push({ ...row, edgeId, from: 0, to: null, bindingId: null });
  primary.coveredEdges = primary.coveredEdges.filter((entry) => !beside(entry));
}
