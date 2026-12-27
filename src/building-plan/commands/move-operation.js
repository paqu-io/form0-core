import { add } from '../geometry.js';
import { refusalError, said } from '../refusal-words.js';
import { columnAt } from './column-operations.js';
import { refuseArgument } from './command-arguments.js';
import { findElement, partOf } from './find-element.js';

/**
 * `move`: what moves whole, along x and y: a room with everything in it, or a column. A room's wall
 * goes out or in instead (`move_wall`).
 */

// As far as the canvas seats a room dropped beside another (`canvas-controller.js`).
const ATTACH_WITHIN = 0.25;

/** Whether a room is seated against a neighbour, as core takes it. */
export const seated = (attach) =>
  attach ? { attach: true, attachmentTolerance: ATTACH_WITHIN } : { attach: false };

export function moveOperation({ element, by, to, attach }, { plan }) {
  const found = findElement(plan, element, ['room', 'column']);
  const { kind, floor, room, item } = found;
  if (kind === 'column') {
    if (attach != null) throw refuseArgument('attach');
    return columnAt(found, to ?? add(item.position, by));
  }
  if (to)
    throw refusalError(
      'unknown_argument',
      said('{element} moves by a distance along x and y: give by instead of to.', {
        element: partOf(found, element),
      }),
      { argument: 'to' }
    );
  return { type: 'move_room', floorId: floor.id, roomId: room.id, delta: by, ...seated(attach) };
}
