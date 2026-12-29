/**
 * What shows that a room's corner is dragged (decided 2026-12-28): a ring round it, wide enough to be
 * seen round a finger, and its two walls lit, not its room.
 */
import { FINGER_RING_RADIUS, HELD_RING_RADIUS } from './draw/handles.js';

// Two edges whose directions differ by less than this are in line.
const IN_LINE = 1e-6;

/** @typedef {{ x: number, y: number }} Point */

const nearest = (points, to) =>
  points.reduce(
    (best, point, index) => {
      const gap = Math.hypot(point.x - to.x, point.y - to.y);
      return gap < best.gap ? { index, gap } : best;
    },
    { index: 0, gap: Infinity }
  ).index;

/**
 * The two sides of a room that meet at one of its corners: each up to where the outline turns next,
 * over every wall in line, and both the way the outline runs.
 * @param {Point[]} vertices
 * @param {Point} corner
 * @returns {Point[][]}
 */
export function cornerSides(vertices, corner) {
  const count = vertices?.length || 0;
  if (count < 3) return [];
  const from = nearest(vertices, corner);
  return [-1, 1].map((way) => {
    const at = (step) => vertices[(((from + way * step) % count) + count) % count];
    const side = [at(0)];
    let along = null;
    for (let step = 1; step < count; step += 1) {
      const [a, b] = [side.at(-1), at(step)];
      const length = Math.hypot(b.x - a.x, b.y - a.y);
      if (!length) continue;
      const next = { x: (b.x - a.x) / length, y: (b.y - a.y) / length };
      if (along && along.x * next.x + along.y * next.y < 1 - IN_LINE) break;
      along = next;
      side.push(b);
    }
    return way < 0 ? side.reverse() : side;
  });
}

/**
 * The corner being dragged as it is drawn, or null: where it is, its room's sides or its free wall's
 * portions, and its ring's radius in screen pixels.
 * @returns {{ point: Point, room: object | null, sides: Point[][], wallIds: string[],
 *   radius: number } | null}
 */
export function heldCorner(view) {
  const held = view.cornerDragState;
  if (!held) return null;
  // Where the plan has it: a place core refuses isn't taken.
  const corner = (view.corners || []).find(
    (entry) => entry.id === held.id && entry.roomId === held.roomId
  );
  const point = corner?.point || held.point;
  const room = (view.rooms || []).find((entry) => entry.id === held.roomId) || null;
  return {
    point,
    room,
    sides: held.freeWall ? [] : cornerSides(room?.vertices, point),
    wallIds: held.freeWall?.faceIds || [],
    radius: view.touch ? FINGER_RING_RADIUS : HELD_RING_RADIUS,
  };
}
