import { add } from '../geometry.js';
import { refusalError, said } from '../refusal-words.js';
import { columnAt } from './column-operations.js';
import { refuseArgument } from './command-arguments.js';
import { findElement, partOf } from './find-element.js';
import { LINES, moveLine } from './line-operations.js';

/**
 * `move`: what moves whole, along x and y: a room with everything in it, a column, a beam or a free
 * wall. A room's own wall goes out or in instead (`move_wall`).
 */

// As far as the canvas seats a room dropped beside another (`canvas-controller.js`).
const ATTACH_WITHIN = 0.25;

/** Whether a room is seated against a neighbour, as core takes it. */
export const seated = (attach) =>
  attach ? { attach: true, attachmentTolerance: ATTACH_WITHIN } : { attach: false };

/** What moves the other way; `use`: the command that does it. */
const otherMove = (found, id, text, use) =>
  refusalError(
    use === 'move' ? 'free_wall' : 'room_wall',
    said(text, { element: partOf(found, id) }),
    {
      subject: { type: found.kind, id },
      use,
    }
  );

export function moveOperation({ element, by, to, attach }, { plan }) {
  const found = findElement(plan, element, ['room', 'column', 'wall', ...LINES]);
  const { kind, floor, room, item } = found;
  if (kind === 'wall')
    throw otherMove(
      found,
      element,
      '{element} is a wall of its room: it is moved out of the room or into it.',
      'move_wall'
    );
  if (kind !== 'room' && attach != null) throw refuseArgument('attach');
  if (kind === 'column') return columnAt(found, to ?? add(item.position, by));
  if (to)
    throw refusalError(
      'unknown_argument',
      said('{element} moves by a distance along x and y: give by instead of to.', {
        element: partOf(found, element),
      }),
      { argument: 'to' }
    );
  if (LINES.includes(kind)) return moveLine(found, by);
  return { type: 'move_room', floorId: floor.id, roomId: room.id, delta: by, ...seated(attach) };
}

export function moveWallOperation({ wall: id, by, shared_wall: sharedWallDrag }, { plan }) {
  const found = findElement(plan, id, ['wall', 'free_wall']);
  const { kind, floor, face } = found;
  if (kind === 'free_wall')
    throw otherMove(
      found,
      id,
      '{element} is a free wall, inside its room: it is moved along x and y.',
      'move'
    );
  return {
    type: 'resize_face',
    floorId: floor.id,
    faceId: face.id,
    edgeId: face.bindings[0].edgeId,
    distance: by,
    ...(sharedWallDrag ? { sharedWallDrag } : {}),
  };
}
