import { SAME, offset, parallelTo } from './grid.js';
import { roomLines } from './room-lines.js';
import { sinceOtherChange } from './entry-return.js';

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
 * A wall row in one plan: the room line it stands on, whether it is the line's only row, and its
 * wall's explicit width (null: none). Null when that plan has no such row.
 */
function rowIn(plan, { floorId, faceId }) {
  const floor = plan.floors?.find((entry) => entry.id === floorId);
  const room = floor?.rooms.find((entry) => entry.faces?.some((face) => face.id === faceId));
  const face = room?.faces.find((entry) => entry.id === faceId);
  if (!face || face.freePath) return null;
  const on = (line) => (entry) =>
    (entry.bindings || []).some(({ edgeId }) => line.edges.some((edge) => edge.id === edgeId));
  const line = roomLines(room).find((entry) => on(entry)(face));
  if (!line) return null;
  const wall = floor.walls.find((entry) => entry.id === face.wallId);
  return {
    line,
    alone: room.faces.filter(on(line)).length === 1,
    width: wall?.overrides?.wall_thickness ?? null,
  };
}

/**
 * How far a wall drag goes to reach where the wall started, when it passes that place. A shared
 * wall that a drag has widened since has no start: it goes on whole, at that width (N3). Nor has a
 * typed length that moves several rows in line.
 *
 * @param {Object} plan the plan before the drag
 * @param {Object} operation a `resize_face`
 * @param {Array<{plan: Object, kind: string}>|null} entryStates the plans the editor went through,
 *   earliest first (`entry-plans.js`; none outside an editor)
 * @returns {number} the signed distance to the start (0: the drag doesn't pass it)
 */
export function distanceToStart(plan, operation, entryStates) {
  if (operation.type !== 'resize_face' || operation.interval || !entryStates?.length) return 0;
  const now = rowIn(plan, operation);
  if (!now || (operation.wholeLine && !now.alone)) return 0;
  const { line, width } = now;
  const rows = entryStates.map((entry) => rowIn(entry.plan, operation));
  const [widthAtStart] = sinceOtherChange(
    entryStates,
    rows.map((row) => row?.width ?? null)
  );
  if (widthAtStart !== width) return 0;
  const stood = rows.map((row) =>
    row && parallelTo(line.frame, row.line.frame.start, row.line.frame.end)
      ? line.outward * offset(line.frame, row.line.frame.start)
      : null
  );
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
