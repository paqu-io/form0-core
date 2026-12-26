/**
 * The plan canvas, shared by the web's and mobile's: `PlanView` (`view/plan-view.js`), which draws a
 * plan and edits it with a pointer, and what it is made of: drawing on a 2D context, lengths, picks
 * and placement, typed lengths, plan questions, and the plan's words. No DOM and no React. For
 * form0's own packages: unlike `form0-core/building-plan`, its names may change in any version.
 *
 * Much of it works on a canvas object, the `PlanView`, which holds the plan's view and state. What it
 * needs from the screen around it, it asks that object for (the web's: form0-react's
 * `plan-page.js`):
 * - `tell(name, detail)`: something to show beside the drawing. It needs no answer, and comes only
 *   when it changed; a null detail: gone. Places are screen pixels from the canvas's top left.
 *   - `lengthEdit`: the field a length is typed in, `{ key, text, status, imperial, x, y }`, with
 *     `measure` on a diagonal and `live` while the pointer still gives it. What is typed goes back
 *     through `fieldTyped`, `fieldKey` and `fieldLeft`.
 *   - `openingFlips`: the selected door's or window's two buttons (`openingFlipPlaces`).
 *   - `tooltip`: `{ text, box }`, the box of what it is about.
 * - `setCursor(name)`, `holdPointer(id)` and `releasePointer(id)`: a CSS cursor name, and a drag's
 *   pointer kept until its release; they may do nothing on a touch screen.
 * - `nextFrame(callback)`, `cancelFrame(id)` and `lessMotion()`: frames for a view that glides
 *   (`callback` gets the time in milliseconds), and whether it moves at once instead.
 */
export { PlanView } from './view/plan-view.js';
export { ADD_NEEDS, waitingCommands, addPlanElement } from './add-elements.js';
export {
  snapBeamEnd,
  snapBeamMove,
  beamPreview,
  beamDragLengths,
  beamOutlineAt,
} from './beam-placement.js';
export { resizeCursor, hoverCursor, dragCursor } from './canvas-cursors.js';
export {
  picksOn,
  HIGHLIGHT_FIELDS,
  lockedPress,
  lockedCursor,
  releaseLockedPress,
  pickElement,
  applyMarks,
  setMarks,
} from './canvas-selection.js';
export {
  COLUMN_CORNER_MIN_PX,
  columnCornerHandles,
  columnCornerAt,
  startColumnCorner,
  dragColumnCorner,
  columnCornerKeys,
  endColumnCorner,
  cancelColumnCorner,
  columnCornerLengths,
} from './column-corners.js';
export { columnRatios, snapColumnCentre } from './column-placement.js';
export { freeWallHalfWidth, runLength, splitPointLengths } from './content-lengths.js';
export { insideRun, openingChain, changedSides, draftRoomLengths } from './drag-lengths.js';
export { drawPointer, lineTarget, wallDraftLengths } from './draw-targets.js';
export {
  startRoomDraw,
  startLineDraw,
  releasedAsClick,
  pointDraw,
  finishDraw,
  typeDraw,
  swapDraw,
  applyDraw,
  cancelDraw,
  afterDrawDrawn,
} from './draw-typing.js';
export { PILL_HEIGHT, layoutPills } from './draw/dimension-layout.js';
export {
  DIMENSION_OFFSET,
  formatLength,
  drawDimensions,
  pillWidth,
  drawPill,
} from './draw/dimensions.js';
export { drawFloorBelow } from './draw/floor-below.js';
export { gridLevels, drawGrid } from './draw/grid.js';
export { ringRadius, drawGuides } from './draw/guides.js';
export {
  HANDLE_RADIUS,
  COLUMN_GRIP_RADIUS,
  WALL_GRIP_RADIUS,
  PIN_BADGE_RADIUS,
  drawHandle,
  drawCapsule,
  drawGrip,
  drawPinBadge,
  quarterAlong,
} from './draw/handles.js';
export { drawInsertionMark } from './draw/insertion-mark.js';
export { elementAtPath, findingMarkerAnchors, drawFindingMarkers } from './draw/issue-markers.js';
export { onLengthSquare, onLengthArrow, drawLengthEnds } from './draw/length-ends.js';
export { DEFAULT_PLAN_THEME } from './draw/plan-theme.js';
export { plasterBands, clipOutside, clipInside, drawPlasterBands } from './draw/plaster-bands.js';
export { questionPillBox, drawQuestionMarks } from './draw/question-marks.js';
export {
  refusalGhost,
  refusalArrowStart,
  refusalOutlines,
  drawRefusalMarks,
} from './draw/refusal-marks.js';
export { FULL, HALF, OUT, NO_SCOPE, scopeLevels, levelTheme } from './draw/scope-levels.js';
export { nameBeside, nameAboveLine, nameToward } from './draw/selection-name.js';
export { drawSlopeTriangle } from './draw/slope-triangle.js';
export {
  drawDoorSymbol,
  drawWindowSymbol,
  drawColumnSymbol,
  drawBeamSymbol,
  drawPlanLabel,
} from './draw/symbols.js';
export { shownWallBeams, drawWallBeams, wallBeamNameAt, wallBeamLines } from './draw/wall-beams.js';
export { drawWallFootprints } from './draw/walls.js';
export {
  columnRestLengths,
  linearRestLengths,
  freeWallChainLengths,
  freeWallOpeningDragChain,
  linearDragClearances,
  columnDragClearances,
  columnResizeLengths,
} from './element-lengths.js';
export { fieldTyped, fieldKey, fieldLeft } from './field-typing.js';
export { freeWallSide } from './free-wall-side.js';
export { inPolygon, markFromClick, offLine, currentMark } from './insertion-mark.js';
export { LengthEdit, parseTypedLength } from './length-edit.js';
export {
  editsLengths,
  canTypeLengths,
  shownReadOnly,
  typeablePillAt,
  slopeSiblingAt,
  readOnlyPillAt,
  nextTypeablePill,
  lengthLineEnds,
  lengthBaseline,
  changedSince,
} from './length-pills.js';
export { updateLengthTip } from './length-tip.js';
export {
  LENGTH_PREVIEW_DELAY,
  pillValue,
  lengthHover,
  lengthPress,
  startLengthEdit,
  typeLength,
  applyLengthEdit,
  commitLengthEdit,
  cancelLengthEdit,
  swapLengthEnd,
  afterLengthsDrawn,
  lengthEditMarks,
} from './length-typing.js';
export { LineDrawEdit } from './line-draw-edit.js';
export { movePoint, freeMoveRunning, freeMoveKey } from './move-one-way.js';
export { columnStretch, keepInStretch } from './opening-clear.js';
export {
  canFlipOpenings,
  openingFlipPlaces,
  reportOpeningFlips,
  flipSelectedOpening,
} from './opening-flips.js';
export { OPENING_STEP_M, snapOpeningRatios } from './opening-snap.js';
export { planIssueTargets } from './plan-messages.js';
export { planText, planTextParts } from './plan-text.js';
export { formatThickness, plasterLabel } from './plaster-values.js';
export {
  openQuestion,
  closeQuestion,
  frameQuestion,
  questionPointer,
  drawQuestion,
} from './question-mode.js';
export { RoomDrawEdit } from './room-draw-edit.js';
export {
  SIDE_OFFSET,
  WHOLE_STEP,
  ROOM_MIN_PIXELS,
  lengthKey,
  roomLengths,
  roomTooSmall,
} from './room-lengths.js';
export {
  SLOPE_MEASURES,
  ARC_RADIUS,
  slopeLengths,
  slopeShownKey,
  slopeFades,
  roomSlopeFor,
  elementSlopeFor,
  slopePillSpots,
  arcRadius,
  formatAngle,
  parseTypedAngle,
} from './slope-lengths.js';
export { SplitEdit } from './split-edit.js';
export {
  steppedPlacement,
  splitLengths,
  placeSplit,
  typeSplit,
  swapSplit,
  applySplit,
  splitAtOnce,
  cancelSplit,
  afterSplitDrawn,
} from './split-typing.js';
export {
  VIEW_MOTION_MS,
  viewBetween,
  restingView,
  stopViewMotion,
  moveView,
} from './view-motion.js';
export { litWallPoints, pickWall, handleWalls, openingWallAt } from './wall-pick.js';
