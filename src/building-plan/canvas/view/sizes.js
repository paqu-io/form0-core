/**
 * Sizes the plan view's files share: canvas units (100 a metre), hit distances in screen pixels and
 * new elements' sizes in metres.
 */

// Canvas units per metre: at 100% zoom a metre is 100 px, so a 1,000 to 1,500 px canvas shows 10
// to 15 m, a usual floor plan. Labels, handles and pointer tolerances are in canvas units, so
// they keep their screen size at 100%; geometry is in metres throughout.
export const DEFAULT_GRID_SIZE = 100;
export const OPENING_HIT_TOLERANCE = 12;

// How far from an opening's or a beam's handle a press takes it (drawn by `draw/handles.js`).
export const OPENING_HANDLE_RADIUS = 10;

// A new door's or window's heights come from core (the bands on its wall, bands unit 5).
export const DEFAULT_DOOR_WIDTH_M = 0.9;
export const DEFAULT_WINDOW_WIDTH_M = 1.2;
export const DEFAULT_COLUMN_WIDTH_M = 0.3;
export const DEFAULT_COLUMN_HEIGHT_M = 0.3;
export const DEFAULT_COLUMN_VERTICAL_HEIGHT_M = 3;
export const DEFAULT_BEAM_WIDTH_M = 0.15;
export const DEFAULT_BEAM_HEIGHT_M = 0.3;
export const MIN_OPENING_RATIO = 0.05;
