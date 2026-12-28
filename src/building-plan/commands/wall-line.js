import { cleanLength as clean, distance } from '../geometry.js';
import { refusalError, said } from '../refusal-words.js';
import { WALL_ENDS, findElement, partOf } from './find-element.js';
import { wallEnds } from './plan-view.js';

/**
 * A room's wall as what stands in the room is placed by it (2026-12-26): against it, or at a
 * distance from its inside face.
 */

export const clearPoint = ({ x, y }) => ({ x: clean(x), y: clean(y) });

/** Its left end, the way along it to its right one, and the way into the room. */
export function wallLine({ floor, room, face }) {
  const [start, end] = wallEnds(floor, room, face);
  const length = distance(start, end);
  const along = { x: (end.x - start.x) / length, y: (end.y - start.y) / length };
  // y points down: into the room is a right turn from left to right.
  return { start, length, along, inwards: { x: -along.y, y: along.x } };
}

/**
 * The wall that `set_distance` measures from, for what stands in a room: one of the room's own.
 * @param {object} found `findElement`'s, of what moves
 */
export function measuredFrom(plan, found, { element, from }) {
  const isWall = !WALL_ENDS.includes(from) && findElement(plan, from).kind === 'wall';
  if (!isWall)
    throw refusalError(
      'needs_wall',
      said('The distance of {element} is from a wall of its room: give the wall’s id.', {
        element: partOf(found, element),
      })
    );
  const wall = findElement(plan, from);
  if (wall.room.id !== found.room.id)
    throw refusalError(
      'wrong_room',
      said('{element} is not in the room this wall is seen from.', {
        element: partOf(found, element),
      }),
      { subject: { type: found.kind, id: element }, rooms: [found.room.id] }
    );
  return wallLine(wall);
}
