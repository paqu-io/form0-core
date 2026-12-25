/**
 * Colours the plan canvas draws with. A canvas can't read CSS, so the host resolves the plan
 * tokens (`plan-tokens.css.js`, derived from the form theme) to concrete colours and hands them
 * to the canvas; these defaults are the light theme's, used until then and in tests.
 */
export const DEFAULT_PLAN_THEME = Object.freeze({
  wall: '#33373e', // walls (the cut, solid) and columns' outlines and diagonals
  room: '#ffffff', // room surface and the gap of an opening
  symbol: '#14171c', // door and window lines, beams, drafts
  accent: '#2356d8', // every selection, handles, guides
  handle: '#ffffff', // handle fill
  cross: '#b9bfc8', // grid crosses (every metre)
  dot: '#b9bfc8', // grid dots
  label: '#14171c', // room names
  labelMuted: '#596373', // wall, opening, column and beam names
  overlay: 'rgba(246, 247, 249, 0.82)', // the "no floors" veil
  error: '#c4291c', // a refused edit: its ghost and the element in the way
  // Scope levels (1e, V1): the room in scope's other walls and lines at half strength, and
  // what lies outside it faint on the ground.
  ground: '#f6f7f9', // the canvas behind the rooms
  wallHalf: '#999b9f',
  wallFaint: '#c7c9cc',
  symbolHalf: '#8a8b8e',
  symbolFaint: '#c0c1c4',
  labelFaint: '#b2b4b7',
  below: '#8b929d', // the floor below's outlines, under this floor (F2)
  plaster: '#d8be9b', // plaster on wall faces, a sand band (step 2)
  plasterFaint: '#ece3d8', // the same outside the room in scope
  // What an open plan question names (G34): what the edit keeps, a light accent under the
  // accent's outline; what it removes, a light error under a dashed error outline.
  keptFill: '#dce4f9',
  removedFill: '#f7e3e1',
});
