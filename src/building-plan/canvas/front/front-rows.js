/**
 * Which wall Front shows (A2 to A4, decided 2026-11-26): a wall's entry its own, an element's (a
 * door's, a window's, a wall beam's or a band's) the one it is on, a room's entry one of the room's
 * at a time. Elsewhere there is no Front.
 */
import { isAtPath } from './front-shapes.js';

const ON_A_WALL = new Set(['doors', 'windows', 'wallBeams']);

/**
 * What Front is about, for what is open.
 * @param {{ collection: string, id: string } | null | undefined} focus the entry's own element
 * @param {{ roomId?: string | null } | null | undefined} scope
 * @returns {{ wallId?: string, element?: { collection: string, id: string }, roomId?: string }
 *   | null} one of the three, or null where Front isn't there
 */
export function frontAbout(focus, scope) {
  if (focus?.collection === 'walls') return { wallId: focus.id };
  if (ON_A_WALL.has(focus?.collection)) return { element: focus };
  const inRoom = !focus || focus.collection === 'rooms';
  return inRoom && scope?.roomId ? { roomId: scope.roomId } : null;
}

/** Whether an entry about this element opens on Front: a wall beam's or a band's does. */
export const opensOnFront = (element) => element?.collection === 'wallBeams';

/** A room's wall rows in its Walls list's order, from the canvas snapshot's. */
export const frontWalls = (walls, roomId) =>
  (walls || []).filter((wall) => wall.roomId === roomId).sort((a, b) => a.index - b.index);

/** The wall row an element is on, or the row itself. */
export const frontWallOf = (plan, element) =>
  element?.collection === 'walls'
    ? element.id
    : (ON_A_WALL.has(element?.collection) &&
        plan?.[element.collection]?.find((entry) => entry.id === element.id)?.wallId) ||
      null;

/**
 * The first one shown in a room's entry: the wall selected on the plan, or the one what is selected
 * is on, if it is the room's; else the list's first.
 * @param {{ walls: object[], doors: object[], windows: object[], wallBeams: object[] }} plan the
 *   canvas snapshot
 */
export function frontStart(plan, roomId, selected) {
  const rows = frontWalls(plan?.walls, roomId);
  const own = frontWallOf(plan, selected);
  return rows.some((row) => row.id === own) ? own : rows[0]?.id || null;
}

/**
 * The row `by` further than one, round from the last to the first.
 * @param {Array<{ faceId: string }>} rows the front view's
 */
export function frontNext(rows, faceId, by) {
  const index = rows.findIndex((row) => row.faceId === faceId);
  return rows[(index + by + rows.length) % rows.length].faceId;
}

/** Whether a front view shows the element at an index path (an issue's). */
export const frontShows = (data, path) =>
  [
    ...data.pieces,
    ...data.openings,
    ...data.beams,
    ...(data.columns || []),
    ...(data.roomBeams || []),
    ...(data.freeWalls || []),
  ].some((part) => isAtPath(part, path));
