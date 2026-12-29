import { project, segmentFrame } from './geometry.js';

/**
 * A wall that follows a finger from where it is known to drag (2026-12-28). A mouse's wall holds on
 * to the line it starts from, so a click that slips moves nothing; a finger has already moved a
 * tap's reach by then (`canvas/view/touch.js`), and the hold would be a wall that lags and jumps.
 * So what would keep the wall on its own line doesn't: the line itself, and walls or corners
 * elsewhere in line with it. Once the wall has gone some way they pull it again, near only, so it
 * can be put back where it was. Pure functions in canvas units; the interaction helper calls them.
 */

/** How far a wall goes, in screen pixels, before its own line pulls it again; that reaches 8. */
const PULLS_AGAIN = 16;

/** Whether `points`, dragged from `began`, have gone far enough to be pulled back. */
export function goneFrom(began, points, zoom) {
  if (began.length < 2) return true;
  const frame = segmentFrame(began[0], began.at(-1));
  return Math.abs(project(frame, points[0]).offset) * zoom > PULLS_AGAIN;
}

/**
 * The pulls of a wall that leaves its line at once: those onto that line left out until it is
 * `gone`, and near only after that, not across another wall's thickness.
 * @param {object[]} pulls the interaction's candidates
 * @param {{ began: Array<{ x: number, y: number }>, points: Array<{ x: number, y: number }>,
 *   gone: boolean }} drag where the wall began, and where the finger has it
 */
export function pullsAway(pulls, { began, points, gone }) {
  if (began.length < 2) return pulls;
  const frame = segmentFrame(began[0], began.at(-1));
  const ontoItsLine = ({ delta }) =>
    points.every(
      ({ x, y }) => Math.abs(project(frame, { x: x + delta.x, y: y + delta.y }).offset) < 1e-6
    );
  return pulls.flatMap((pull) => {
    if (!ontoItsLine(pull)) return [pull];
    return gone ? [{ ...pull, captureError: pull.error }] : [];
  });
}
