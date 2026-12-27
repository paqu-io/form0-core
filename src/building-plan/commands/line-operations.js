import { add, distance, dot, multiply, subtract } from '../geometry.js';
import { crossing, linearEdit } from '../linear-length-commands.js';
import { ON_FACE_M, gapTo, roomLinearElements } from '../linear-lengths.js';
import { refusalError } from '../refusal-words.js';
import { buildingPlanRoomSides } from '../room-sides.js';
import { findElement, otherCommand, refuseEnd } from './find-element.js';
import { wallEnds } from './plan-view.js';
import { measuredFrom } from './wall-line.js';

/**
 * What runs straight across a room, from its `start` to its `end` (2026-12-26): a beam or a free
 * wall. Moved whole or by one end, given a length, or a distance from a wall. An end that rests on
 * a wall, or on another of these, stays on it. What a free wall that is split or bent can't do,
 * core says.
 */

export const LINES = ['beam', 'free_wall'];

/** Ends closer than this (metres) leave nothing between them. */
const SHORTEST = 0.01;
const PARALLEL = 1e-6;

function lineOf({ floor, room, item, face }) {
  const own = (item ?? face).id;
  const line = roomLinearElements(floor, room).find(({ id }) => id === own);
  const along = multiply(subtract(line.end, line.start), 1 / distance(line.start, line.end));
  const segments = [
    ...buildingPlanRoomSides(floor, room, 1).flatMap(({ pieces }) =>
      pieces.map(({ from, to }) => [from, to])
    ),
    ...line.lines,
  ];
  /** What an end rests on, if anything. */
  const under = (end) => segments.find((segment) => gapTo(line[end], segment) < ON_FACE_M);
  return { ...line, along, under };
}

function placed({ floor, room }, line, { start = line.start, end = line.end }) {
  if (distance(start, end) < SHORTEST)
    throw refusalError('invalid_length', 'Give its two ends apart.');
  return linearEdit(floor, room, line, start, end);
}

export function moveLine(found, by) {
  const line = lineOf(found);
  return placed(found, line, { start: add(line.start, by), end: add(line.end, by) });
}

export function moveEndOperation({ element, end, by, to }, { plan }) {
  const found = findElement(plan, element, ['wall', ...LINES]);
  if (found.kind === 'wall')
    throw otherCommand(
      found,
      element,
      '{element} is a wall of its room: its ends are corners of the room.',
      'move_corner'
    );
  const { floor, room, face } = found;
  const cutId = face && face.freePath.at(end === 'start' ? 0 : -1).editingCutId;
  if (cutId) {
    // Where it is split, its two parts meet: both follow, and the wall bends.
    const [start, last] = wallEnds(floor, room, face);
    const point = to ?? add(end === 'start' ? start : last, by);
    return { type: 'move_free_wall_point', floorId: floor.id, roomId: room.id, cutId, point };
  }
  const line = lineOf(found);
  return placed(found, line, { [end]: to ?? add(line[end], by) });
}

export function lineLengthOperation(found, { element, length, keep }) {
  const { floor, room, item, face, kind } = found;
  if (['left', 'right'].includes(keep)) throw refuseEnd(found, element, 'keep');
  const { under } = lineOf(found);
  const rests = { start: under('start'), end: under('end') };
  if (rests.start && rests.end)
    throw refusalError('length_end_fixed', 'Both ends rest on walls, so neither can move.');
  const stays = keep ?? (rests.end ? 'end' : 'start');
  const ref = (end) => ({ kind, ...(item ? { beamId: item.id } : { faceId: face.id }), end });
  return {
    type: 'set_length',
    floorId: floor.id,
    roomId: room.id,
    from: ref('start'),
    to: ref('end'),
    keep: stays === 'start' ? 'from' : 'to',
    length,
  };
}

/**
 * Along the wall, it moves whole, its ends sliding on what they rest on. Otherwise its nearer end
 * is what is measured: that end alone moves when the other one rests on something.
 */
export function lineDistanceOperation(found, command, plan) {
  const line = lineOf(found);
  const { along, half } = line;
  const { start: origin, inwards } = measuredFrom(plan, found, command);
  const gapAt = (end) => dot(subtract(line[end], origin), inwards);
  const [near, far] = gapAt('start') <= gapAt('end') ? ['start', 'end'] : ['end', 'start'];
  const lean = dot(along, inwards);
  // Its side, as far as it is turned to the wall.
  const side = half * Math.sqrt(Math.max(0, 1 - lean * lean));
  const by = multiply(inwards, command.length - (gapAt(near) - side));
  if (Math.abs(lean) > PARALLEL) {
    if (!line.under(far)) return moveLine(found, by);
    const reached = multiply(along, dot(by, inwards) / lean);
    return placed(found, line, { [near]: add(line[near], reached) });
  }
  const slid = (end) => {
    const moved = add(line[end], by);
    const on = line.under(end);
    return (on && crossing(moved, along, on)) || moved;
  };
  return placed(found, line, { start: slid('start'), end: slid('end') });
}
