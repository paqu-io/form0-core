import { SAME } from './grid.js';
import { sinceOtherChange } from './entry-return.js';
import { rowIn, stoodAt } from './entry-rows.js';

/**
 * A wall dragged one way and then back past where it started ends as if dragged there directly
 * (chunk 6, unit D; agreed 2026-12-22). A drag that passes the start runs as two edits in one: to
 * the start, where the steps the first drag made close, then on. Each is written back, as two
 * drags would be (without that, a slanted shared wall keeps a stub at its end).
 *
 * The start is where the wall stood when the editor opened, or after the last change other than a
 * drag that moved it (a typed thickness, an Undo), as for the kept notch (`entry-return.js`).
 */

/**
 * How far a wall drag goes to reach where the wall started, when it passes that place. A wall with
 * another width since has no start, but for a shared one drags have widened: on its way to the start
 * it thins (N3, `entry-widening.js`). Nor has a typed length that moves several rows in line.
 *
 * @param {Object} plan the plan before the drag
 * @param {Object} operation a `resize_face`
 * @param {Array<{plan: Object, kind: string}>|null} entryStates the plans the editor went through,
 *   earliest first (`entry-plans.js`; none outside an editor)
 * @returns {number} the signed distance to the start (0: the drag doesn't pass it)
 */
export function distanceToStart(plan, operation, entryStates) {
  if (operation.type !== 'resize_face' || operation.interval || !entryStates?.length) return 0;
  const row = (from) =>
    rowIn(
      from.floors?.find((entry) => entry.id === operation.floorId),
      operation.faceId
    );
  const now = row(plan);
  if (!now || (operation.wholeLine && !now.alone)) return 0;
  const { line, width } = now;
  const rows = entryStates.map((entry) => row(entry.plan));
  const [widthAtStart] = sinceOtherChange(
    entryStates,
    rows.map((row) => row?.width ?? null)
  );
  const widened = now.shared && width != null && width > (widthAtStart ?? 0);
  if (widthAtStart !== width && !widened) return 0;
  const stood = rows.map((entry) => stoodAt(line, entry));
  const start = sinceOtherChange(entryStates, stood).find((distance) => distance != null) ?? 0;
  const passes =
    Math.abs(start) > SAME &&
    Math.sign(start) === Math.sign(operation.distance) &&
    Math.abs(operation.distance) > Math.abs(start) + SAME;
  return passes ? start : 0;
}

/**
 * The two edits of a drag past the start: back to the start itself (nothing else pulls it there),
 * then the rest. A typed length (`wholeLine`) moves the row it moved before: at the start, others
 * may be in line with it again.
 *
 * @param {Object} operation the whole drag
 * @param {number} start `distanceToStart`
 */
export const stepsPastStart = (operation, start) => [
  { ...operation, distance: start, attachmentTolerance: 0 },
  { ...operation, distance: operation.distance - start, wholeLine: false },
];
