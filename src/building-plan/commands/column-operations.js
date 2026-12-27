import { cleanLength as clean, distance, dot, subtract } from '../geometry.js';
import { refusalError, said } from '../refusal-words.js';
import { refuseArgument } from './command-arguments.js';
import { findElement, outsideWall, partOf } from './find-element.js';
import { wallEnds } from './plan-view.js';

/**
 * A room's columns (2026-12-26): one is added by its centre, or flush against a wall as a door is
 * put on it, and moved to a distance from a wall. They go where they are told, with none of the
 * canvas's pulls; whether one fits there is core's to say (`room-contents.js`).
 */

const COLUMN_SIZE = 0.3;

const clearPoint = ({ x, y }) => ({ x: clean(x), y: clean(y) });

/** A wall's left end, the way along it to its right one, and the way into its room. */
function lineOf({ floor, room, face }) {
  const [start, end] = wallEnds(floor, room, face);
  const length = distance(start, end);
  const along = { x: (end.x - start.x) / length, y: (end.y - start.y) / length };
  // y points down: into the room is a right turn from left to right.
  return { start, length, along, inwards: { x: -along.y, y: along.x } };
}

/** How far a column reaches from its centre along a direction; one that slopes meets a corner. */
const reach = ({ width, height }, { x, y }) => (Math.abs(x) * width + Math.abs(y) * height) / 2;

/** Its centre when it stands against a wall, `offset` from the wall's left end to its near side. */
function againstWall(line, size, offset) {
  const half = reach(size, line.along);
  const at = offset == null ? line.length / 2 : offset + half;
  const off = reach(size, line.inwards);
  return {
    x: line.start.x + line.along.x * at + line.inwards.x * off,
    y: line.start.y + line.along.y * at + line.inwards.y * off,
  };
}

/** What moves a column to a new centre. */
export const columnAt = ({ floor, room, item }, position) => ({
  type: 'update_element',
  floorId: floor.id,
  roomId: room.id,
  collection: 'columns',
  elementId: item.id,
  element: { position: clearPoint(position) },
});

export function addColumnOperation(command, { plan }) {
  const { room: id, at, wall, offset, width = COLUMN_SIZE, depth = COLUMN_SIZE } = command;
  if (at && offset != null) throw refuseArgument('offset');
  if (wall && id != null) throw refuseArgument('room');
  if (at && id == null)
    throw refusalError(
      'missing_argument',
      said('This command needs {argument}.', { argument: 'room' }),
      { argument: 'room' }
    );
  const size = { width, height: depth };
  const place = wall ? outsideWall(plan, wall) : findElement(plan, id, ['room']);
  const position = wall ? againstWall(lineOf(place), size, offset) : at;
  return {
    type: 'create_element',
    floorId: place.floor.id,
    roomId: place.room.id,
    collection: 'columns',
    element: { position: clearPoint(position), ...size, rotation: 0 },
  };
}

/** Straight away from the wall, or to it: the gap from its inside face to the column's side. */
export function columnDistanceOperation(found, { element, from, length }, plan) {
  const { room, item } = found;
  if (['left', 'right'].includes(from))
    throw refusalError(
      'needs_wall',
      'A column’s distance is from a wall of its room: give the wall’s id.'
    );
  if (item.rotation)
    throw refusalError('length_end_fixed', "A turned column's lengths can't be typed.");
  const wall = outsideWall(plan, from);
  if (wall.room.id !== room.id)
    throw refusalError(
      'wrong_room',
      said('{element} is not in the room this wall is seen from.', {
        element: partOf(found, element),
      }),
      { subject: { type: 'column', id: item.id }, rooms: [room.id] }
    );
  const { start, inwards } = lineOf(wall);
  const gap = dot(subtract(item.position, start), inwards) - reach(item, inwards);
  const { x, y } = item.position;
  const by = length - gap;
  return columnAt(found, { x: x + inwards.x * by, y: y + inwards.y * by });
}
