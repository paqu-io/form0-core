import { add, distance, dot, subtract } from '../geometry.js';
import { refusalError, said } from '../refusal-words.js';
import { findElement, otherCommand, partOf } from './find-element.js';
import { wallEnds } from './plan-view.js';

/** Closer than this (metres), two points are one: a wall's end and its room's corner. */
const NEAR = 1e-6;

/** Whether a room's outline goes straight on at one of its points. */
function isStraight({ vertices }, index) {
  const at = (step) => vertices[(index + step + vertices.length) % vertices.length];
  const [before, after] = [subtract(at(0), at(-1)), subtract(at(1), at(0))];
  const lengths = Math.hypot(before.x, before.y) * Math.hypot(after.x, after.y);
  return dot(before, after) >= (1 - 1e-6) * lengths;
}

/**
 * `move_corner` (2026-12-27): a corner of a room, named by a wall and the end of it that is there,
 * since corners have no ids of their own in an answer. The two walls that meet there follow; where
 * a wall is split, it bends, as on the canvas. A point where a neighbour's wall only touches this
 * one isn't the room's to move.
 */
export function moveCornerOperation({ wall: id, end, by, to }, { plan }) {
  const found = findElement(plan, id, ['wall', 'free_wall']);
  if (found.kind === 'free_wall')
    throw otherCommand(
      found,
      id,
      '{element} is a free wall, inside its room: it has ends, not corners.',
      'move_end'
    );
  const { floor, room, face } = found;
  const [left, right] = wallEnds(floor, room, face);
  const place = end === 'left' ? left : right;
  const index = room.vertices.findIndex((vertex) => distance(vertex, place) < NEAR);
  const corner = room.vertices[index];
  if (!corner || (corner.physicalBoundaryId && !corner.editingCutId && isStraight(room, index)))
    throw refusalError(
      'no_corner',
      said('There is no corner at this end of {element}: only another wall that meets it.', {
        element: partOf(found, id),
      }),
      { subject: { type: found.kind, id } }
    );
  return {
    type: 'move_corner',
    floorId: floor.id,
    roomId: room.id,
    vertexId: corner.id,
    point: to ?? add(corner, by),
  };
}
