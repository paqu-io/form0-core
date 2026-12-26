import { cleanLength as clean } from '../geometry.js';
import { newOpeningHeights } from '../opening-heights.js';
import { offsetFromOtherEnd, segmentLength } from '../opening-sides.js';
import { checkedAnswers } from './field-answers.js';
import { findElement, findFloor, refuseElement } from './find-element.js';

/**
 * Each command that edits, as one of core's operations: the same ones the canvas sends, so a plan
 * drawn by commands and one drawn by hand are one plan. No rule of their own: what core refuses,
 * a command reports.
 */

// As far as the canvas seats a room dropped beside another (`canvas-controller.js`).
const ATTACH_WITHIN = 0.25;
const DOOR_WIDTH = 0.9;
const WINDOW_WIDTH = 1.2;

const seated = (attach) =>
  attach ? { attach: true, attachmentTolerance: ATTACH_WITHIN } : { attach: false };

/** A new element's answers: plain values, and on a floor the values its rooms and walls follow. */
function newAnswers(meta, nodeKey, answers, roles) {
  const takes = ({ binding }) => !binding || roles.includes(binding.role);
  const { values, issues } = checkedAnswers(
    meta.repeatablesByNodeKey[nodeKey],
    answers || {},
    takes
  );
  if (issues.length) throw Object.assign(new Error(issues[0].message), { issues });
  return values;
}

/** A wall of its room's outline; a free wall inside a room is another command's. */
function outsideWall(plan, id) {
  const found = findElement(plan, id, ['wall']);
  if (found.face.freePath) throw refuseElement(found, id);
  return found;
}

/**
 * A door or window placed as the form's rows count it (WB3): from the wall's left end seen from
 * the room, whichever way the wall itself runs.
 */
function createOpening(kind, { wall: id, offset, width, height, sill }, plan) {
  const { floor, wall, face } = findElement(plan, id, ['wall']);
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
  add_floor: ({ values }, plan, meta) => ({
    type: 'create_floor',
    values: newAnswers(meta, 'floors', values, ['value', 'provider']),
  }),
  add_room: ({ floor, rectangle, attach, values }, plan, meta) => ({
    type: 'create_room',
    floorId: findFloor(plan, floor).id,
    rectangle,
    values: newAnswers(meta, 'rooms', values, ['value']),
    ...seated(attach),
  }),
  add_door: (command, plan) => createOpening('door', command, plan),
  add_window: (command, plan) => createOpening('window', command, plan),
  move_room: ({ room: id, by, attach }, plan) => {
    const { floor, room } = findElement(plan, id, ['room']);
    return { type: 'move_room', floorId: floor.id, roomId: room.id, delta: by, ...seated(attach) };
  },
  move_wall: ({ wall: id, by }, plan) => {
    const { floor, face } = outsideWall(plan, id);
    return {
      type: 'resize_face',
      floorId: floor.id,
      faceId: face.id,
      edgeId: face.bindings[0].edgeId,
      distance: by,
    };
  },
  resize_room: ({ room: id, rectangle }, plan) => {
    const { floor, room } = findElement(plan, id, ['room']);
    return { type: 'resize_room', floorId: floor.id, roomId: room.id, rectangle };
  },
  split_wall: ({ wall: id, offset }, plan) => {
    const { floor, face } = findElement(plan, id, ['wall']);
    return { type: 'split_face', floorId: floor.id, faceId: face.id, offset };
  },
  rejoin_wall: ({ cut }, plan) => ({
    type: 'rejoin_cut',
    floorId: findElement(plan, cut, ['cut']).floor.id,
    cutId: cut,
  }),
  remove: ({ element }, plan) => {
    const { floor, wall, opening } = findElement(plan, element, ['door', 'window']);
    return {
      type: 'remove_opening',
      floorId: floor.id,
      wallId: wall.id,
      openingId: opening.id,
    };
  },
};

/**
 * @param {object} command `{ command, ...arguments }`, its arguments checked
 * @param {object} plan the plan as it is
 * @param {object} meta the plan's metadata (its fields)
 * @returns {object} core's operation
 * @throws a refusal: an id nothing has, an answer its field doesn't take
 */
export const operationFor = (command, plan, meta) =>
  OPERATIONS[command.command](command, plan, meta);
