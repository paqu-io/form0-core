/**
 * The insertion mark (3b of the building plan UI round, 2026-11-20): in a room entry, a click on
 * one of the room's walls or inside the room leaves a mark where it landed, and "Add door",
 * "Add window" and "Add column" add there. A click elsewhere moves it; a drag, another selection
 * or adding clears it.
 */
import { litWallId, selectedId, shownEntry } from './selected.js';

/** The mark's step along a wall and in the room: a centimetre, or the snapshot's (an inch, 4c). */
const STEP_M = 0.01;

/**
 * @typedef {{ kind: 'wall', wallId: string, roomId: string, point: { x: number, y: number } }
 *   | { kind: 'room', roomId: string, point: { x: number, y: number } }} InsertionMark
 */

export function inPolygon(point, polygon = []) {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[j];
    const b = polygon[i];
    if (
      a.y > point.y !== b.y > point.y &&
      point.x < ((b.x - a.x) * (point.y - a.y)) / (b.y - a.y) + a.x
    )
      inside = !inside;
  }
  return inside;
}

/** `point` projected on the nearest segment of `points`, on the step along it. */
function onLine(points, point, step) {
  let best = null;
  for (let index = 0; index < points.length - 1; index += 1) {
    const a = points[index];
    const b = points[index + 1];
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    if (!length) continue;
    const t = Math.max(
      0,
      Math.min(length, ((point.x - a.x) * (b.x - a.x) + (point.y - a.y) * (b.y - a.y)) / length)
    );
    const along = Math.min(length, Math.round(t / step) * step);
    const foot = {
      x: a.x + ((b.x - a.x) * along) / length,
      y: a.y + ((b.y - a.y) * along) / length,
    };
    const away = Math.hypot(point.x - foot.x, point.y - foot.y);
    if (!best || away < best.away) best = { foot, away };
  }
  return best?.foot || null;
}

/**
 * The mark a click at `point` leaves, or null: only in a room entry and with the Select tool; on
 * the selected wall when the click selected one of the room's walls, else inside the room when
 * nothing else (a column, an opening, a beam) took the click.
 * @param {object} plan the plan canvas
 * @param {{ x: number, y: number } | null} point where the press landed (canvas units)
 * @returns {InsertionMark | null}
 */
export function markFromClick(plan, point) {
  const roomId = plan.controller?.scope?.roomId;
  if (!roomId || !point || plan.mode !== 'select' || plan.readOnly) return null;
  const step = (plan.lengthStep || STEP_M) * plan.gridSize;
  if (['doors', 'windows', 'columns', 'beams'].includes(plan.selection?.collection)) return null;
  if (selectedId(plan, 'walls')) {
    const wall = shownEntry(plan, plan.selection);
    if (!wall || wall.roomId !== roomId) return null;
    const foot = onLine(plan.getRenderedWallPoints(wall) || [], point, step);
    return foot ? { kind: 'wall', wallId: wall.id, roomId, point: foot } : null;
  }
  const room = (plan.rooms || []).find((entry) => entry.id === roomId);
  if (!room || !inPolygon(point, room.vertices)) return null;
  const round = (value) => Math.round(value / step) * step;
  return { kind: 'room', roomId, point: { x: round(point.x), y: round(point.y) } };
}

// A mark this close to its wall (metres) still lies on it.
const ON_WALL_M = 0.0005;

/** How far `point` lies from the line through `points`. */
export function offLine(points, point) {
  let best = Infinity;
  for (let index = 0; index < points.length - 1; index += 1) {
    const a = points[index];
    const dx = points[index + 1].x - a.x;
    const dy = points[index + 1].y - a.y;
    const along = (point.x - a.x) * dx + (point.y - a.y) * dy;
    const t = dx || dy ? Math.max(0, Math.min(1, along / (dx * dx + dy * dy))) : 0;
    best = Math.min(best, Math.hypot(point.x - a.x - t * dx, point.y - a.y - t * dy));
  }
  return best;
}

/**
 * The mark when it still stands for something the canvas shows, else null: its wall selected and
 * the mark still on it, or its room still holding it. Whatever moves the wall or the room (a typed
 * length or its preview, undo, the form) leaves the mark only where it still lies (4e hand test).
 */
export function currentMark(plan) {
  const mark = plan.insertionMark;
  if (!mark) return null;
  if (mark.kind === 'wall') {
    const wall = (plan.walls || []).find((entry) => entry.id === mark.wallId);
    if (!wall || litWallId(plan) !== mark.wallId) return null;
    const near = ON_WALL_M * (plan.gridSize || 100);
    return offLine(plan.getRenderedWallPoints(wall) || [], mark.point) <= near ? mark : null;
  }
  const room = (plan.rooms || []).find((entry) => entry.id === mark.roomId);
  return room && inPolygon(mark.point, room.vertices) ? mark : null;
}
