import { dot, segmentFrame } from './geometry.js';
import { STEP_M } from './free-wall-snapping.js';

/**
 * A room's wall drag, a corner drag and a room move land on the step when nothing pulls them
 * (step 4, 4c-2, C5, 2026-11-30): the distance moved, not the position, goes on the centimetre,
 * or the inch in imperial, so a side that was a whole number stays one, and a wall or corner that
 * was off the step (an older plan, a pull) keeps its offset. Alt drops the pulls, not the step.
 * Pure functions in canvas units; the interaction helper calls them.
 */

/**
 * The step in canvas units, from a canvas scene (its `lengthStep` in metres and `gridSize`).
 * @param {{ lengthStep?: number, gridSize?: number }} view
 * @returns {number}
 */
export function dragStep(view) {
  return (view?.lengthStep || STEP_M) * (view?.gridSize || 20);
}

const onStep = (value, step) => Math.round(value / step) * step;

/**
 * `points`, moved from `originalPoints`, with the distance moved on the step: per axis (only the
 * `axes` nothing pulled), or for a slanted wall moved along its normal, that distance along it.
 * Unchanged without the original points (the distance moved is unknown).
 * @param {Array<{ x: number, y: number }>} points
 * @param {Array<{ x: number, y: number }>} originalPoints
 * @param {number} step canvas units
 * @param {Array<'x' | 'y'>} [axes]
 */
export function stepTranslation(points, originalPoints, step, axes = ['x', 'y']) {
  if (!(step > 0) || !originalPoints?.length || originalPoints.length !== points.length)
    return points;
  const moved = { x: points[0].x - originalPoints[0].x, y: points[0].y - originalPoints[0].y };
  let next = {
    x: axes.includes('x') ? onStep(moved.x, step) : moved.x,
    y: axes.includes('y') ? onStep(moved.y, step) : moved.y,
  };
  if (points.length === 2 && axes.length === 2) {
    const { normal } = segmentFrame(originalPoints[0], originalPoints[1]);
    const slanted = Math.abs(normal.x) > 1e-6 && Math.abs(normal.y) > 1e-6;
    if (slanted && Math.abs(moved.x * normal.y - moved.y * normal.x) < 1e-6) {
      const amount = onStep(dot(moved, normal), step);
      next = { x: normal.x * amount, y: normal.y * amount };
    }
  }
  const shift = { x: next.x - moved.x, y: next.y - moved.y };
  if (!shift.x && !shift.y) return points;
  return points.map((point) => ({ ...point, x: point.x + shift.x, y: point.y + shift.y }));
}

/**
 * A corner moved from `originalPoint` with the distance moved on the step, on the `axes` given.
 * @param {{ x: number, y: number }} point
 * @param {{ x: number, y: number }} originalPoint
 * @param {number} step canvas units
 * @param {Array<'x' | 'y'>} [axes]
 */
export function stepCorner(point, originalPoint, step, axes = ['x', 'y']) {
  if (!(step > 0) || !originalPoint) return point;
  const result = { ...point };
  for (const axis of axes)
    result[axis] = originalPoint[axis] + onStep(point[axis] - originalPoint[axis], step);
  return result;
}
