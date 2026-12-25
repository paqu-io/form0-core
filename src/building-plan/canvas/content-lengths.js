/**
 * Lengths while a room's contents are dragged (step 3, 3-L1, unit 3c-4), as dimensions for
 * `draw/dimensions.js` (canvas units): a free wall's runs when an end or a split point is
 * dragged, along the centreline. The clearances when a column, a free wall or a beam moves come
 * from core since 4d-1 and 4d-2 (`element-lengths.js`). Pure geometry, no canvas.
 */

/** @typedef {{ x: number, y: number }} Point */
/** @typedef {{ from: Point, to: Point, normal: Point, changing: boolean, offset?: number }} Dimension */

// A run's length stands this many screen pixels clear of the wall's face.
const RUN_GAP = 12;
// Lines this close to parallel (sine of the angle) don't meet.
const PARALLEL = 1e-9;

const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y });
const dot = (a, b) => a.x * b.x + a.y * b.y;
const cross = (a, b) => a.x * b.y - a.y * b.x;
const unit = (v) => {
  const length = Math.hypot(v.x, v.y);
  return length ? { x: v.x / length, y: v.y / length } : null;
};
const perpendicular = (v) => ({ x: -v.y, y: v.x });

/**
 * How far a free wall's face stands from its centreline (half its width, canvas units), from the
 * canvas wall's centreline (`points`) and its row's face (`sidePoints`).
 * @param {{ points?: Point[], sidePoints?: Point[] }} wall
 * @returns {number}
 */
export function freeWallHalfWidth(wall) {
  const [a, b] = wall?.points || [];
  const face = wall?.sidePoints?.[0];
  const along = a && b ? unit(sub(b, a)) : null;
  return along && face ? Math.abs(cross(along, sub(face, a))) : 0;
}

/**
 * A free wall run's length along its centreline, end to end, beside the wall: clear of its face,
 * on the side `away` points to (else above it, or left of it when it runs up and down, as a room
 * being drawn shows its lengths).
 * @param {Point[]} points the run's centreline
 * @param {{ halfWidth: number, pixel: number, away?: Point | null, minLength: number }} options
 *   `pixel`: one screen pixel in canvas units
 * @returns {Dimension | null}
 */
export function runLength(points, { halfWidth, pixel, away = null, minLength }) {
  const from = points?.[0];
  const to = points?.at(-1);
  const along = from && to ? unit(sub(to, from)) : null;
  if (!along || Math.hypot(to.x - from.x, to.y - from.y) < minLength) return null;
  let normal = perpendicular(along);
  const flip = away
    ? dot(normal, away) < 0
    : normal.y > PARALLEL || (Math.abs(normal.y) <= PARALLEL && normal.x > 0);
  if (flip) normal = { x: -normal.x, y: -normal.y };
  return { from, to, normal, changing: true, offset: halfWidth / pixel + RUN_GAP };
}

/**
 * The runs a split point's drag changes: the two meeting there, each on the outside of the bend
 * (away from the other run's far end); a straight wall's on the default side.
 * @param {Point[][]} runs the runs' centrelines
 * @param {Point} point the split point, as dragged
 * @param {{ halfWidth: number, pixel: number, minLength: number }} options
 * @returns {Dimension[]}
 */
export function splitPointLengths(runs, point, options) {
  const farEnd = (run) => {
    const [first, last] = [run[0], run.at(-1)];
    return Math.hypot(first.x - point.x, first.y - point.y) >
      Math.hypot(last.x - point.x, last.y - point.y)
      ? first
      : last;
  };
  return runs
    .map((run, index) => {
      const other = runs[1 - index];
      if (!other || runs.length !== 2) return runLength(run, options);
      const along = unit(sub(run.at(-1), run[0]));
      const away = along && unit(sub(point, farEnd(other)));
      const bent = away && Math.abs(cross(along, away)) > 1e-3;
      return runLength(run, { ...options, away: bent ? away : null });
    })
    .filter(Boolean);
}
