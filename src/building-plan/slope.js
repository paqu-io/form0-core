/**
 * A diagonal's run, rise and angle (D11, 2026-12-21): its two right-angle projections, along the
 * plan's x and y, and its angle from the run (x), 0° to 90°. Pure geometry, in metres; the hosts
 * show these figures and `slope-commands.js` types them.
 */

/** @typedef {{ x: number, y: number }} Point */

// Within half a millimetre of x or y counts as along it (T10: an edge that close lands on what
// it meets).
const STRAIGHT = 0.0005;

/**
 * A line's run, rise and angle; null when it runs along x or y (within half a millimetre).
 * @param {Point} from
 * @param {Point} to
 * @returns {{ run: number, rise: number, angle: number } | null} the angle in degrees
 */
export function buildingPlanSlope(from, to) {
  const run = Math.abs(to.x - from.x);
  const rise = Math.abs(to.y - from.y);
  if (run < STRAIGHT || rise < STRAIGHT) return null;
  return { run, rise, angle: (Math.atan2(rise, run) * 180) / Math.PI };
}

/**
 * Where a diagonal's moving end goes for a typed value, its kept end staying: a run keeps the
 * rise, a rise keeps the run, an angle keeps the length; on the side of the kept end the moving
 * end lies, along x and along y.
 * @param {Point} kept
 * @param {Point} moving
 * @param {'run' | 'rise' | 'angle'} measure
 * @param {number} value metres, or degrees for an angle
 * @returns {Point}
 */
export function slopeTarget(kept, moving, measure, value) {
  const sx = Math.sign(moving.x - kept.x) || 1;
  const sy = Math.sign(moving.y - kept.y) || 1;
  if (measure === 'run') return { x: kept.x + sx * value, y: moving.y };
  if (measure === 'rise') return { x: moving.x, y: kept.y + sy * value };
  const length = Math.hypot(moving.x - kept.x, moving.y - kept.y);
  const turn = (value * Math.PI) / 180;
  return {
    x: kept.x + sx * length * Math.cos(turn),
    y: kept.y + sy * length * Math.sin(turn),
  };
}
