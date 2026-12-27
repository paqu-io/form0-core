import { refusalError, roomPart, openingPart, said, wallPart } from '../refusal-words.js';
import { wallChildren } from '../wall-children.js';
import { ownRows } from './own-rows.js';
import { VIEW_KINDS, openingSides, wallKind } from './plan-view.js';

/**
 * The element an id names, in the plan's own terms. What is on a wall goes by its own id or by the
 * one a room sees it by (`<wall>:<opening>`), which also says which wall it is seen on.
 */

const LISTS = Object.entries(VIEW_KINDS).filter(([, kind]) => ['column', 'beam'].includes(kind));

function onWalls(floor, id) {
  const [first, second] = id.split(':');
  const openingId = second ?? first;
  for (const wall of floor.walls)
    for (const opening of wallChildren(wall)) {
      if (opening.id !== openingId) continue;
      const faces = floor.rooms.flatMap((room) => room.faces.map((face) => ({ room, face })));
      const seen = second && faces.find(({ face }) => face.id === first && face.wallId === wall.id);
      if (second && !seen) return null;
      const kind = opening.type === 'beam' ? 'wall_beam' : opening.type;
      return { kind, floor, wall, opening, ...(seen || {}) };
    }
  return null;
}

function onFloor(floor, id) {
  if (floor.id === id) return { kind: 'floor', floor };
  for (const room of floor.rooms) {
    if (room.id === id) return { kind: 'room', floor, room };
    const face = room.faces.find((entry) => entry.id === id);
    if (face)
      return {
        kind: wallKind(face),
        floor,
        room,
        face,
        wall: floor.walls.find((entry) => entry.id === face.wallId),
      };
    for (const [list, kind] of LISTS) {
      const item = (room[list] || []).find((entry) => entry.id === id);
      if (item) return { kind, floor, room, item };
    }
    if (
      [...room.vertices, ...room.faces.flatMap((entry) => entry.freePath || [])].some(
        (place) => place.editingCutId === id
      )
    )
      return { kind: 'cut', floor, room };
  }
  const own = onWalls(floor, id) ? null : ownRows(floor).find(({ row }) => row.id === id);
  return own ? { kind: 'row', floor, own } : onWalls(floor, id);
}

/** An element by its name, for a refusal; a floor or a split has none of its own to say. */
export function partOf({ kind, floor, room, wall, opening, item, own }, id) {
  if (own) return `${own.list} ${id}`;
  if (kind === 'room') return roomPart(room, floor.rooms);
  if (['wall', 'free_wall'].includes(kind))
    return wallPart(wall.values?.wall_label || wall.autoLabel);
  if (opening) return openingPart(opening);
  return item?.values?.[`${kind}_label`] || id;
}

/** This command does not work on `element` (one of the wrong kind, as a rule). */
export const refuseElement = (element, id) =>
  refusalError(
    'wrong_element',
    said('This command does not work on {element}.', { element: partOf(element, id) }),
    { subject: { type: element.kind, id } }
  );

/** Another command does this to a room's wall, or to a free one: `use`. */
export const otherCommand = (found, id, text, use) =>
  refusalError(
    found.kind === 'free_wall' ? 'free_wall' : 'room_wall',
    said(text, { element: partOf(found, id) }),
    { subject: { type: found.kind, id }, use }
  );

/**
 * @param {object} plan
 * @param {string} id
 * @param {string[] | null} [kinds] the kinds the command works on; any when none
 * @throws a refusal when nothing has the id, or it is of another kind
 */
export function findElement(plan, id, kinds = null) {
  let found = null;
  for (const floor of plan.floors) found ??= onFloor(floor, id);
  if (!found)
    throw refusalError('unknown_element', said('Nothing in the plan has the id {id}.', { id }), {
      subject: { id },
    });
  if (kinds && !kinds.includes(found.kind)) throw refuseElement(found, id);
  return found;
}

/** The ends a wall can be measured from: a room's wall as it is seen, a free wall as it was drawn. */
export const WALL_ENDS = ['left', 'right', 'start', 'end'];

/**
 * An end a command names, of what has only the other two.
 * @param {string} argument the command's
 */
export function refuseEnd(found, id, argument) {
  const isSeen = found.kind === 'wall';
  const text = isSeen
    ? '{element} has a left and a right end, seen from its room: name one of those.'
    : '{element} has a start and an end: name one of those.';
  return refusalError('invalid_argument', said(text, { element: partOf(found, id) }), {
    argument,
    choices: isSeen ? ['left', 'right'] : ['start', 'end'],
  });
}

/** A wall of its room's outline; a free wall inside a room is another command's. */
export const outsideWall = (plan, id) => findElement(plan, id, ['wall']);

/**
 * The rooms, with their walls, that what is on a wall is seen from: the one its id names, or each
 * that sees it. `differs`: what the command gives that differs by room, so that one has to be named.
 */
export function sidesOf({ floor, room, face, wall, opening }, differs = null) {
  if (face) return [{ room, face }];
  const sides = openingSides(floor, wall, opening);
  if (differs == null || sides.length < 2) return sides;
  throw refusalError(
    'choose_side',
    said('{field} depends on the room it is seen from: say which room.', { field: differs }),
    { rooms: sides.map((side) => side.room.id) }
  );
}

/**
 * What is on a wall, as the room a command names sees it: the same as by its id from there. Both
 * ids stay when the wall changes; `<wall>:<opening>` doesn't.
 * @param {object} found `findElement`'s for `id`
 * @param {string} [roomId]
 */
export function seenFrom(plan, found, id, roomId) {
  if (roomId == null) return found;
  const { room } = findElement(plan, roomId, ['room']);
  const sides = found.opening ? sidesOf(found) : [];
  const side = sides.find((entry) => entry.room.id === room.id);
  if (side) return { ...found, ...side };
  throw refusalError(
    'wrong_room',
    said('{element} is not on a wall of this room.', { element: partOf(found, id) }),
    { subject: { type: found.kind, id }, rooms: sides.map((entry) => entry.room.id) }
  );
}

/**
 * What an issue is about, by an id a command takes: core names a wall by the one both its rooms
 * share, or by one of its sides, and a command by the wall a room sees.
 */
function seenSubject(plan, subject) {
  const faces = plan.floors.flatMap(({ rooms }) => rooms.flatMap((room) => room.faces));
  const face = faces.find(({ wallId, sideId }) => [wallId, sideId].includes(subject?.id));
  return face ? { type: wallKind(face), id: face.id } : subject;
}

/**
 * A refusal, about what is in the plan. Core also names the room it was asked to add, which isn't;
 * when that one is placed too near another, the other's wall is what there is to see.
 */
export function seenIssue(plan, issue) {
  const { subject, ...rest } = issue;
  if (!subject) return issue;
  const isThere = ({ id }) => id == null || plan.floors.some((floor) => onFloor(floor, id));
  const seen = seenSubject(plan, subject);
  if (isThere(seen)) return { ...issue, subject: seen };
  const wall = seenSubject(plan, { id: issue.wallId });
  if (issue.code !== 'wall_clearance_conflict' || !wall.id || !isThere(wall)) return rest;
  const words = said('This is too close to another room: leave space for the wall between them.');
  return { ...rest, ...words, subject: wall };
}

/** The floor a command names, or the plan's only one. */
export function findFloor(plan, id) {
  if (id != null) return findElement(plan, id, ['floor']).floor;
  if (plan.floors.length === 1) return plan.floors[0];
  throw plan.floors.length
    ? refusalError('choose_floor', 'The plan has several floors: say which one.', {
        floors: plan.floors.map((floor) => floor.id),
      })
    : refusalError('no_floor', 'The plan has no floor yet: add one first.');
}
