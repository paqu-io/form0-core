/**
 * The plan's tools, what its controller lets each canvas do, and the hover of a faded element.
 */

export const MODE_SELECT = 'select';
export const MODE_DRAW_ROOM = 'draw-room';
export const MODE_DRAW_WALL = 'draw-wall';
export const MODE_DRAW_DOOR = 'draw-door';
export const MODE_DRAW_WINDOW = 'draw-window';
export const MODE_DRAW_COLUMN = 'draw-column';
export const MODE_DRAW_BEAM = 'draw-beam';

/** The tools that draw by typing too (4g: TD1). */
export const DRAW_TYPED_MODES = [MODE_DRAW_ROOM, MODE_DRAW_WALL, MODE_DRAW_BEAM];

const CAPABILITY_DEFAULTS = {
  canMove: false,
  canMoveRoom: false,
  canMoveStructural: false,
  canResize: false,
  canDrawFloor: false,
  canDrawRoom: false,
  canDrawWall: false,
  canDrawColumn: false,
  canDrawBeam: false,
  canDrawDoor: false,
  canDrawWindow: false,
};

export function getCapabilities(controller) {
  if (controller && controller.toolbarState && typeof controller.toolbarState === 'object') {
    return { ...CAPABILITY_DEFAULTS, ...controller.toolbarState };
  }
  return { ...CAPABILITY_DEFAULTS };
}

// The pointer over a faded element, outside the room in scope (1e, V1): a plain arrow.
export const FADED_HOVER = Object.freeze({ type: 'faded' });
