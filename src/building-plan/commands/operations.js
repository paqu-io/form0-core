import { cleanLength as clean, samePoint } from '../geometry.js';
import { newOpeningHeights } from '../opening-heights.js';
import { offsetFromOtherEnd, segmentLength } from '../opening-sides.js';
import { resetOperation, setOperation } from './answer-operations.js';
import { addBeamOperation, addWallBeamOperation } from './beam-operations.js';
import { addColumnOperation } from './column-operations.js';
import { moveCornerOperation } from './corner-operations.js';
import { checkedAnswers } from './field-answers.js';
import { findElement, findFloor } from './find-element.js';
import { setDistanceOperation, setLengthOperation } from './length-operations.js';
import { moveEndOperation } from './line-operations.js';
import { moveOperation, moveWallOperation, seated } from './move-operation.js';
import { removeOperation } from './remove-operation.js';
import { addRowOperation } from './row-operation.js';

/**
 * Each command that edits, as one of core's operations: the same ones the canvas sends, so a plan
 * drawn by commands and one drawn by hand are one plan. No rule of their own: what core refuses,
 * a command reports.
 */

const DOOR_WIDTH = 0.9;
const WINDOW_WIDTH = 1.2;

/** Corners as core takes them: an outline closed by its first corner again is the same outline. */
const outline = (corners) =>
  samePoint(corners[0], corners.at(-1)) ? corners.slice(0, -1) : corners;

/** A new element's answers: plain values, and on a floor the values its rooms and walls follow. */
function newAnswers(meta, nodeKey, answers, roles) {
  const takes = ({ binding }) => !binding || roles.includes(binding.role);
  const node = meta.repeatablesByNodeKey[nodeKey];
  const { answers: checked, issues } = checkedAnswers(node, answers || {}, takes);
  if (issues.length) throw Object.assign(new Error(issues[0].message), { issues });
  return Object.fromEntries(checked.map(({ entry, value }) => [entry.originalDataName, value]));
}

/**
 * A door or window placed as the form's rows count it (WB3): from the wall's left end seen from
 * the room, whichever way the wall itself runs.
 */
function createOpening(kind, { wall: id, offset, width, height, sill }, plan) {
  const { floor, wall, face } = findElement(plan, id, ['wall', 'free_wall']);
  const [{ segmentId, side }] = face.bindings;
  const across = width ?? (kind === 'window' ? WINDOW_WIDTH : DOOR_WIDTH);
  const length = segmentLength(wall.segments, segmentId);
  const seen = offset ?? Math.max(0, clean((length - across) / 2));
  const heights = newOpeningHeights(floor, { wallId: wall.id, segmentId, kind });
  return {
    type: 'create_opening',
    floorId: floor.id,
    wallId: wall.id,
    segmentId,
    kind,
    side,
    offset: side === -1 ? offsetFromOtherEnd(seen, across, length) : seen,
    width: across,
    height: height ?? heights.height,
    sillHeight: sill ?? heights.sillHeight,
  };
}

const OPERATIONS = {
  set: setOperation,
  reset: resetOperation,
  set_length: setLengthOperation,
  set_distance: setDistanceOperation,
  add_floor: ({ values }, { meta }) => ({
    type: 'create_floor',
    values: newAnswers(meta, 'floors', values, ['value', 'provider']),
  }),
  add_room: ({ floor, rectangle, corners, attach, values }, { plan, meta }) => ({
    type: 'create_room',
    floorId: findFloor(plan, floor).id,
    ...(corners ? { vertices: outline(corners) } : { rectangle }),
    values: newAnswers(meta, 'rooms', values, ['value']),
    ...seated(attach),
  }),
  add_door: (command, { plan }) => createOpening('door', command, plan),
  add_window: (command, { plan }) => createOpening('window', command, plan),
  add_column: addColumnOperation,
  add_beam: addBeamOperation,
  add_wall_beam: addWallBeamOperation,
  add_free_wall: ({ room: id, start, end }, { plan }) => {
    const { floor, room } = findElement(plan, id, ['room']);
    return { type: 'create_free_wall', floorId: floor.id, roomId: room.id, start, end };
  },
  add_row: addRowOperation,
  move: moveOperation,
  move_end: moveEndOperation,
  move_wall: moveWallOperation,
  move_corner: moveCornerOperation,
  resize_room: ({ room: id, rectangle }, { plan }) => {
    const { floor, room } = findElement(plan, id, ['room']);
    return { type: 'resize_room', floorId: floor.id, roomId: room.id, rectangle };
  },
  split_wall: ({ wall: id, offset }, { plan }) => {
    const { floor, face } = findElement(plan, id, ['wall', 'free_wall']);
    return { type: 'split_face', floorId: floor.id, faceId: face.id, offset };
  },
  rejoin_wall: ({ cut }, { plan }) => ({
    type: 'rejoin_cut',
    floorId: findElement(plan, cut, ['cut']).floor.id,
    cutId: cut,
  }),
  remove: removeOperation,
};

/**
 * @param {object} command `{ command, ...arguments }`, its arguments checked
 * @param {{ plan: object, meta: object, record: object, scopes: object[] }} context the plan as
 *   it is, with its fields, the record it is kept in and the entries open in the form
 * @returns {object} core's operation
 * @throws a refusal: an id nothing has, an answer its field doesn't take
 */
export const operationFor = (command, context) => OPERATIONS[command.command](command, context);
