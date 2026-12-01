import { planIssue } from './model.js';
import { newFreeWallFace, newFreeWallWidth } from './free-wall-lines.js';
import { NEW_BEAM_DEPTH, NEW_BEAM_WIDTH } from './beam-defaults.js';

/**
 * Free walls and room beams drawn (step 4, 4g-2, T14, TD7; 2026-12-01): commands by ids that a
 * host, an AI or a laser meter's app can run without a canvas, their centrelines in metres.
 *
 *   { type: 'create_free_wall', floorId, roomId, start, end, length? }
 *   { type: 'create_beam', floorId, roomId, start, end, length?, width?, depth?, values? }
 *
 * `length`, when given, puts the end that far from `start` towards `end` (a length typed after
 * the first end, the pointer giving the direction). A free wall runs as `create_wall`, its face
 * half its width beside the centreline (the width its room's defaults give a new free wall, as
 * `create_wall` will resolve it); a beam as `create_element`, 15 by 30 cm unless given, `values`
 * the record values a host keeps (the canvas's legacy wall fields). Both are one undo step, and
 * core's placement rules refuse one that would leave its room.
 */

// The commands' own keys; the rest (pins, the thickness anchor) go on with the edit.
const KEYS = ['type', 'start', 'end', 'length', 'width', 'depth', 'values'];
/** Ends closer than this (metres) are one point. */
const SAME_M = 1e-6;

const micron = (p) => ({ x: Math.round(p.x * 1e6) / 1e6, y: Math.round(p.y * 1e6) / 1e6 });
const finite = (value) => typeof value === 'number' && Number.isFinite(value);
const isPoint = (p) => finite(p?.x) && finite(p?.y);
const refuse = (code, message) => {
  throw Object.assign(new Error(message), { issues: [planIssue(code, message)] });
};
const rest = (command) =>
  Object.fromEntries(Object.entries(command).filter(([key]) => !KEYS.includes(key)));

/**
 * Where a drawn free wall's or beam's end goes: `end`, or with `length` that far from `start`
 * towards `end`.
 * @param {{ start: { x: number, y: number }, end: { x: number, y: number }, length?: number }} line
 *   metres
 * @returns {{ x: number, y: number }} metres
 * @throws {Error} with `issues`: `invalid_length`
 */
export function buildingPlanDrawnEnd({ start, end, length = null }) {
  if (!isPoint(start) || !isPoint(end))
    refuse('invalid_length', 'Give its first end and the way it goes.');
  const run = Math.hypot(end.x - start.x, end.y - start.y);
  if (length == null) {
    if (run < SAME_M) refuse('invalid_length', 'Give its two ends apart.');
    return micron(end);
  }
  if (!(length > 0)) refuse('invalid_length', 'Type a length above zero.');
  if (run < SAME_M) refuse('invalid_length', 'Give the way it goes: its two ends are one point.');
  const by = length / run;
  return micron({ x: start.x + (end.x - start.x) * by, y: start.y + (end.y - start.y) * by });
}

function findFloor(plan, { floorId, roomId }) {
  const floor = plan.floors?.find((entry) => entry.id === floorId);
  if (!floor?.rooms.some((room) => room.id === roomId))
    refuse('room_not_found', 'That room is not on this floor.');
  return floor;
}

/**
 * The operation a `create_free_wall` command stands for.
 * @param {object} plan the session's snapshot
 * @param {object} command
 * @param {object} [specifications] the plan's property specifications
 * @returns {object} a `create_wall`, with the command's other keys
 */
export function resolveBuildingPlanFreeWallCreation(plan, command, specifications) {
  const { floorId, roomId } = command;
  const floor = findFloor(plan, command);
  const end = buildingPlanDrawnEnd(command);
  const width = newFreeWallWidth(floor, roomId, specifications);
  return {
    ...rest(command),
    type: 'create_wall',
    floorId,
    roomId,
    vertices: newFreeWallFace([micron(command.start), end], width),
  };
}

/**
 * The operation a `create_beam` command stands for.
 * @param {object} plan the session's snapshot
 * @param {object} command
 * @returns {object} a `create_element` of the room's beams, with the command's other keys
 */
export function resolveBuildingPlanBeamCreation(plan, command) {
  const { floorId, roomId, width = NEW_BEAM_WIDTH, depth = NEW_BEAM_DEPTH } = command;
  findFloor(plan, command);
  if (!(width > 0) || !(depth > 0)) refuse('invalid_length', 'Give the beam a width and a depth.');
  const start = micron(command.start);
  const end = buildingPlanDrawnEnd(command);
  return {
    ...rest(command),
    type: 'create_element',
    floorId,
    roomId,
    collection: 'beams',
    element: { start, end, width, height: depth },
    values: {
      beam_identifier: '',
      beam_wall_segment_index: -1,
      beam_start_ratio: 0,
      beam_end_ratio: 1,
      ...(command.values || {}),
      beam_width: width,
      beam_depth: depth,
      beam_length: Math.round(Math.hypot(end.x - start.x, end.y - start.y) * 1e6) / 1e6,
    },
  };
}
