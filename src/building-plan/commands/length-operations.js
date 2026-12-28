import { cleanLength as clean, distance, dot, subtract } from '../geometry.js';
import {
  faceSeesSegmentReversed,
  offsetFromOtherEnd,
  offsetSeenFrom,
  segmentLength,
} from '../opening-sides.js';
import { refusalError } from '../refusal-words.js';
import { buildingPlanRoomSides } from '../room-sides.js';
import { columnDistanceOperation } from './column-operations.js';
import { refuseArgument } from './command-arguments.js';
import {
  findElement,
  WALL_ENDS,
  refuseElement,
  refuseEnd,
  seenFrom,
  sidesOf,
} from './find-element.js';
import { LINES, lineDistanceOperation, lineLengthOperation } from './line-operations.js';
import { wallKind } from './plan-view.js';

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
  const named = findElement(plan, id, ['wall', ...LINES]);
  if (named.kind !== 'wall') {
    if (whole != null) throw refuseArgument('whole_side');
    if (sharedWallDrag) throw refuseArgument('shared_wall');
    return lineLengthOperation(named, command);
  }
  const { floor, room, face } = named;
  if (['start', 'end'].includes(keep)) throw refuseEnd(named, id, 'keep');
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

/**
 * On a free wall, by its place from the wall's `start`, as an answer gives it: core's own typed
 * lengths there are only between neighbours, and not where the wall is split.
 * @param {string} from `start`, `end`, or another door or window of the wall
 */
function alongFreeWall({ floor, wall, face, opening }, id, from, plan, length) {
  const { segments } = wall;
  const seen = (one) => offsetSeenFrom(face, one, segments);
  const total = segmentLength(segments, opening.segmentId);
  let offset = from === 'start' ? length : total - length - opening.width;
  if (!WALL_ENDS.includes(from)) {
    const { opening: next } = findElement(plan, from, ['door', 'window']);
    if (next.id === opening.id) throw refuseElement({ kind: opening.type, opening }, id);
    if (next.segmentId !== opening.segmentId)
      throw refusalError('length_ends_apart', 'These two are not on the same wall.');
    offset =
      seen(next) < seen(opening)
        ? seen(next) + next.width + length
        : seen(next) - length - opening.width;
  }
  const isReversed = faceSeesSegmentReversed(face, opening.segmentId);
  return {
    type: 'update_opening',
    floorId: floor.id,
    wallId: wall.id,
    openingId: opening.id,
    offset: isReversed ? offsetFromOtherEnd(offset, opening.width, total) : clean(offset),
  };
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
  const named = findElement(plan, element, ['door', 'window', 'column', ...LINES]);
  if (!named.opening) {
    if (room != null) throw refuseArgument('room');
    const isColumn = named.kind === 'column';
    return (isColumn ? columnDistanceOperation : lineDistanceOperation)(named, command, plan);
  }
  const found = seenFrom(plan, named, element, room);
  const [{ room: seenIn, face }] = sidesOf(found);
  const isFree = wallKind(face) === 'free_wall';
  const ends = isFree ? ['start', 'end'] : ['left', 'right'];
  if (WALL_ENDS.includes(from) && !ends.includes(from)) {
    const on = { ...found, kind: wallKind(face), room: seenIn, face, opening: null };
    throw refuseEnd(on, element, 'from');
  }
  if (isFree) return alongFreeWall({ ...found, face }, element, from, plan, length);
  return ends.includes(from)
    ? fromWallEnd(found, from, length)
    : fromOpening(found, element, from, plan, length);
}
