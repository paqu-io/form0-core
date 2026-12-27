import { refusalError } from '../refusal-words.js';
import { resolveBuildingPlanRow } from '../transactions.js';
import { elementRow } from './element-rows.js';
import { findElement, sidesOf } from './find-element.js';
import { rowsOperation } from './own-rows.js';

/**
 * `remove`: a floor or a room with all that is in it, a free wall with what is on it, or a door, a
 * window, a column, a beam or a row of an author's own list. A room's own walls stay as long as it
 * does, which core says. Core keeps a wall shared with a neighbour, and its doors, for the
 * neighbour. Nothing asks first: the answer says what went, and `undo` brings it back, but for a row
 * of such a list, which has no undo.
 */

const REMOVED = [
  'floor',
  'room',
  'wall',
  'free_wall',
  'door',
  'window',
  'wall_beam',
  'column',
  'beam',
  'row',
];

/** The rows of what is open in the form, each with those it is in. */
const openRows = (record, scopes) =>
  scopes.flatMap(({ subject }) =>
    (subject?.path || []).map((_, index, path) =>
      resolveBuildingPlanRow(record, path.slice(0, index + 1))
    )
  );

/** An entry open on what goes, or on something in it, would be left about nothing. */
function refuseOpen(found, context) {
  if (!context.scopes.length) return;
  const open = openRows(context.record, context.scopes);
  const places = found.opening ? sidesOf(found) : [{}];
  if (places.some((side) => open.includes(elementRow({ ...found, ...side }, context).row)))
    throw refusalError('open_entry', 'This is open in the form: save or cancel it first.');
}

export function removeOperation({ element }, context) {
  const found = findElement(context.plan, element, REMOVED);
  const { kind, floor, room, face, wall, opening, item, own } = found;
  refuseOpen(found, context);
  if (own)
    return rowsOperation(floor, own.owner, own.trail, (rows) =>
      rows.filter(({ id }) => id !== own.row.id)
    );
  if (kind === 'floor') return { type: 'remove_floor', floorId: floor.id };
  if (kind === 'room') return { type: 'remove_room', floorId: floor.id, roomId: room.id };
  if (item)
    return {
      type: 'remove_element',
      floorId: floor.id,
      roomId: room.id,
      collection: `${kind}s`,
      elementId: item.id,
    };
  if (!opening) return { type: 'remove_face', floorId: floor.id, faceId: face.id };
  return { type: 'remove_opening', floorId: floor.id, wallId: wall.id, openingId: opening.id };
}
