/**
 * What is open on a plan canvas (`{ floorId, roomId }`), and what that lets its pointer do (decided
 * 2026-11-22): nothing open, the whole building is only looked at; a floor open, its rooms are
 * drawn, moved and joined; a room open, everything in it is edited, and the rest is dimmed. The room
 * itself moves on its floor, and doors, windows, walls, columns and beams are edited in their room.
 */

/** @typedef {{ floorId: string | null, roomId: string | null }} BuildingPlanScope */

const LOOKING = Object.freeze({
  // A whole room.
  canMoveRoom: false,
  canDrawRoom: false,
  // What is in a room: doors and windows; walls, columns and beams; and their sizes.
  canMove: false,
  canMoveStructural: false,
  canResize: false,
  canDrawWall: false,
  canDrawColumn: false,
  canDrawBeam: false,
  canDrawDoor: false,
  canDrawWindow: false,
});
const ON_A_FLOOR = Object.freeze({ ...LOOKING, canMoveRoom: true, canDrawRoom: true });
const IN_A_ROOM = Object.freeze({
  ...LOOKING,
  canMove: true,
  canMoveStructural: true,
  canResize: true,
  canDrawWall: true,
  canDrawColumn: true,
  canDrawBeam: true,
  canDrawDoor: true,
  canDrawWindow: true,
});

/**
 * What a plan canvas may edit with this open.
 * @param {Partial<BuildingPlanScope> | null} [scope] none: the whole building
 * @returns {typeof LOOKING}
 */
export function buildingPlanEdits(scope = null) {
  if (scope?.roomId) return IN_A_ROOM;
  return scope?.floorId ? ON_A_FLOOR : LOOKING;
}

/**
 * A scope with both ids; a room given alone brings its floor.
 * @param {Partial<BuildingPlanScope> | null} scope
 * @param {{ floors: Array<{ id: string, rooms: Array<{ id: string }> }> } | null} [plan]
 * @returns {BuildingPlanScope}
 */
export function buildingPlanScope(scope, plan = null) {
  const roomId = scope?.roomId || null;
  const holds = (floor) => floor.rooms.some((room) => room.id === roomId);
  const floorId = scope?.floorId || (roomId && plan?.floors.find(holds)?.id) || null;
  return { floorId, roomId };
}

const DIMMED = ['rooms', 'walls', 'columns', 'beams', 'doors', 'windows'];

/** Marks a canvas snapshot's elements outside the room open (`isDimmed`); none without one. */
export function dimOutside(view, scope) {
  const open = scope?.roomId;
  if (!open) return view;
  for (const collection of DIMMED)
    for (const item of view[collection])
      item.isDimmed = (collection === 'rooms' ? item.id : item.roomId) !== open;
  return view;
}
