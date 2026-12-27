import { cleanLength as clean, distance, dot, subtract } from '../geometry.js';
import { refusalError, said } from '../refusal-words.js';
import { buildingPlanRoomSides } from '../room-sides.js';
import { columnDistanceOperation } from './column-operations.js';
import { refuseArgument } from './command-arguments.js';
import {
  findElement,
  outsideWall,
  partOf,
  refuseElement,
  seenFrom,
  sidesOf,
} from './find-element.js';
import { lineDistanceOperation, lineLengthOperation } from './line-operations.js';

/**
 * `set_length` and `set_distance`: a length given instead of a move, as one typed on the canvas.
 * Both are core's `set_length` (`length-commands.js`), which takes the two ends on one of a room's
 * sides and which one stays; here the ends are found from what a person names.
 */

const NEAR = 1e-6;

/** The room's side a wall is on, with the wall's own stretch of it. */
function sideWith(floor, room, face) {
  for (const side of buildingPlanRoomSides(floor, room, 1)) {
    const piece = side.pieces.find(({ faceId, cap }) => faceId === face.id && !cap);
    if (piece) return { side, piece };
  }
  return null;
}

/** Whether a side runs from its left to its right, as its room sees it (y points down). */
function runsRight({ start, end, normal }) {
  const along = subtract(end, start);
  return along.x * normal.y - along.y * normal.x > 0;
}

/** What bounds a wall at one end: the room's corner, or the point it is split from the next at. */
const boundAt = ({ stations }, point) =>
  stations
    .find((station) => distance(station.at, point) < NEAR)
    .refs.find(({ kind }) => kind !== 'opening');

export function setLengthOperation(command, { plan }) {
  const { element: id, length, keep, whole_side: whole, shared_wall: sharedWallDrag } = command;
  const named = findElement(plan, id, ['wall', 'beam']);
  if (named.kind === 'beam') {
    if (whole != null) throw refuseArgument('whole_side');
    if (sharedWallDrag) throw refuseArgument('shared_wall');
    return lineLengthOperation(named, command);
  }
  const { floor, room, face } = outsideWall(plan, id);
  if (['start', 'end'].includes(keep))
    throw refusalError(
      'invalid_argument',
      said('{element} has a left and a right end, seen from its room: keep one of those.', {
        element: partOf(named, id),
      }),
      { argument: 'keep', choices: ['left', 'right'] }
    );
  const { side } = sideWith(floor, room, face);
  const walls = [...new Set(side.pieces.map(({ faceId }) => faceId).filter(Boolean))];
  if (walls.length > 1 && !whole)
    throw refusalError(
      'part_of_side',
      'This wall is only a part of its side of the room: a length can be set for the whole side.',
      { side: { length: clean(distance(side.start, side.end)), walls } }
    );
  const [start, end] = [side.stations[0], side.stations.at(-1)];
  // The left end stays, as a wall is measured from it, unless the right one can't move.
  const right = runsRight(side);
  const rightMoves = (right ? end : start).moves.length > 0;
  const left = keep ? keep === 'left' : rightMoves;
  return {
    type: 'set_length',
    floorId: floor.id,
    roomId: room.id,
    from: boundAt(side, side.start),
    to: boundAt(side, side.end),
    keep: left === right ? 'from' : 'to',
    length,
    ...(sharedWallDrag ? { sharedWallDrag } : {}),
  };
}

/** `ends`: the door's or window's own and the other, which stays; they go along the side. */
const distanceOperation = (floor, room, { own, other, otherFirst }, length) => ({
  type: 'set_length',
  floorId: floor.id,
  roomId: room.id,
  from: otherFirst ? other : own,
  to: otherFirst ? own : other,
  keep: otherFirst ? 'from' : 'to',
  length,
});

const ref = ({ id }) => ({ kind: 'opening', openingId: id });

function fromWallEnd(found, from, length) {
  const { floor, opening } = found;
  const [{ room, face }] = sidesOf(found, from);
  const { side, piece } = sideWith(floor, room, face);
  const otherFirst = (from === 'left') === runsRight(side);
  const other = boundAt(side, otherFirst ? piece.from : piece.to);
  return distanceOperation(floor, room, { own: ref(opening), other, otherFirst }, length);
}

function fromOpening(found, id, from, plan, length) {
  const { floor, opening } = found;
  const { opening: next } = findElement(plan, from, ['door', 'window']);
  if (next.id === opening.id) throw refuseElement(found, id);
  const on = (side, { id: which }) => side.openings.find(({ subjectId }) => subjectId === which);
  // One that a wall between two rooms has is seen from both: the room that sees the other too.
  for (const { room } of sidesOf(found))
    for (const side of buildingPlanRoomSides(floor, room, 1)) {
      const [a, b] = [on(side, next), on(side, opening)];
      if (!a || !b) continue;
      const otherFirst = dot(subtract(b.from, a.from), subtract(side.end, side.start)) > 0;
      const ends = { own: ref(opening), other: ref(next), otherFirst };
      return distanceOperation(floor, room, ends, length);
    }
  throw refusalError('length_ends_apart', 'These two ends are not on one side of the room.');
}

export function setDistanceOperation(command, { plan }) {
  const { element, from, length, room } = command;
  const named = findElement(plan, element, ['door', 'window', 'column', 'beam']);
  if (named.item) {
    if (room != null) throw refuseArgument('room');
    const distanceFrom = { column: columnDistanceOperation, beam: lineDistanceOperation };
    return distanceFrom[named.kind](named, command, plan);
  }
  const found = seenFrom(plan, named, element, room);
  return ['left', 'right'].includes(from)
    ? fromWallEnd(found, from, length)
    : fromOpening(found, element, from, plan, length);
}
