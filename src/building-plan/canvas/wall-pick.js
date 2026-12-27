/**
 * Which wall a press on the canvas is on (2026-12-22). A stretch of a room's line covered by
 * another wall's end has no row (core's caps); core's `extentPoints` gives its wall's line over it,
 * the line a selected wall lights up over. A wall is picked along that line, the nearest first, so
 * a press on a covered stretch is a press on its wall. What is placed on a wall keeps to its row
 * (`findWallNearPoint`): a covered stretch holds no door or window.
 */

import { offLine } from './insertion-mark.js';
import { litWallId } from './selected.js';

/** This close to its row (metres), a point still lies on it. */
const ON_ROW_M = 0.0005;

/**
 * A wall's line over the covered stretches next to it; its own line while it is previewed.
 * @param {object} canvas the plan canvas
 * @param {object} wall one of its walls
 * @returns {Array<{ x: number, y: number }>}
 */
export function litWallPoints(canvas, wall) {
  const points = canvas.getRenderedWallPoints(wall);
  return points === wall.points && wall.extentPoints?.length > 1 ? wall.extentPoints : points;
}

/**
 * The wall a press at `point` picks, or null.
 * @param {object} canvas the plan canvas
 * @param {{ x: number, y: number }} point
 * @param {string | null} [roomId] only this room's walls
 * @param {number} [reach] how far from it at least, in screen pixels (a finger's)
 */
export const pickWall = (canvas, point, roomId = null, reach = 0) =>
  canvas.findWallNearPoint?.(point, roomId, (wall) => litWallPoints(canvas, wall), reach) || null;

/**
 * The walls whose end handles a press at `point` can take: the selected one, whose handles are
 * drawn, then the wall the press is on. Another wall's handles aren't shown, so beside its end they
 * don't take a press on this one. Off every wall's line, any wall's.
 * @returns {Array<object>}
 */
export function handleWalls(canvas, point) {
  const walls = canvas.walls || [];
  const lit = litWallId(canvas);
  const selected = walls.find((wall) => wall.id === lit);
  const picked = pickWall(canvas, point)?.wall;
  const rest = picked ? [picked] : walls;
  return [...(selected ? [selected] : []), ...rest.filter((wall) => wall !== selected)];
}

/**
 * Where on a wall's row a door or window pressed at `point` goes, or null: off the walls, or where
 * the nearest wall line is a covered stretch. A wall's name stands for its row.
 */
export function openingWallAt(canvas, point) {
  const pick = pickWall(canvas, point);
  if (!pick) return null;
  const row = canvas.getRenderedWallPoints(pick.wall);
  const near = ON_ROW_M * (canvas.gridSize || 100);
  if (!pick.onName && offLine(row, pick.closestPoint) > near) return null;
  return canvas.findWallNearPoint(point);
}
