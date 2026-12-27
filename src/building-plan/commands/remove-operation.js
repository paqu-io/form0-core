import { refusalError } from '../refusal-words.js';
import { resolveBuildingPlanRow } from '../transactions.js';
import { elementRow } from './element-rows.js';
import { findElement, sidesOf } from './find-element.js';

/**
 * `remove`: a floor or a room with all that is in it, or a door, a window, a column or a beam on a wall.
 * Core keeps a wall shared with a neighbour, and its doors, for the neighbour. Nothing asks first:
 * the answer says what went, and `undo` brings it back.
 */

const REMOVED = ['floor', 'room', 'door', 'window', 'wall_beam', 'column'];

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
  const { kind, floor, room, wall, opening, item } = found;
  refuseOpen(found, context);
  if (kind === 'floor') return { type: 'remove_floor', floorId: floor.id };
  if (kind === 'room') return { type: 'remove_room', floorId: floor.id, roomId: room.id };
  if (kind === 'column')
    return {
      type: 'remove_element',
      floorId: floor.id,
      roomId: room.id,
      collection: 'columns',
      elementId: item.id,
    };
  return { type: 'remove_opening', floorId: floor.id, wallId: wall.id, openingId: opening.id };
}
