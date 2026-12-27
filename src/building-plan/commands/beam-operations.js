import { NEW_BEAM_DEPTH, newWallBeamOperation } from '../beam-defaults.js';
import { cleanLength as clean } from '../geometry.js';
import { offsetFromOtherEnd, segmentLength } from '../opening-sides.js';
import { findElement } from './find-element.js';

/** Beams added (2026-12-26): one across a room, or one along a wall. */

export function addBeamOperation({ room: id, start, end, width, depth }, { plan }) {
  const { floor, room } = findElement(plan, id, ['room']);
  return {
    type: 'create_beam',
    floorId: floor.id,
    roomId: room.id,
    start,
    end,
    ...(width == null ? {} : { width }),
    ...(depth == null ? {} : { depth }),
  };
}

/** As the wall's own list adds one, unless told otherwise: all along it, its top at the wall's. */
export function addWallBeamOperation(command, { plan }) {
  const { wall: id, offset, length, width, depth = NEW_BEAM_DEPTH, underside } = command;
  const { floor, wall, face } = findElement(plan, id, ['wall', 'free_wall']);
  const whole = newWallBeamOperation({ floorId: floor.id }, wall, face);
  const total = segmentLength(wall.segments, whole.segmentId);
  const reversed = face.bindings[0].side === -1;
  // From the left end as the room sees it, as a door's.
  const left = reversed ? offsetFromOtherEnd(whole.offset, whole.length, total) : whole.offset;
  const seen = offset ?? left;
  const along = length ?? clean(left + whole.length - seen);
  const top = wall.properties?.wall_height;
  return {
    ...whole,
    offset: reversed ? offsetFromOtherEnd(seen, along, total) : seen,
    length: along,
    width: width ?? whole.width,
    depth,
    underside: underside ?? (top == null ? null : clean(top - depth)),
  };
}
