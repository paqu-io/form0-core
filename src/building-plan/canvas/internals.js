/**
 * What the plan canvas is made of: drawing on a 2D context, lengths, picks and placement, typed
 * lengths, plan questions, and the state they share. For form0's own packages and tests: any of it
 * may change in any version. A frontend's names are in `index.js`, given here too.
 *
 * Much of it works on a canvas object, the `PlanView`, which holds the plan's view and state, and
 * asks it for what it needs from the screen around it (`index.js`, "Its screen") and tells it what
 * to show beside the drawing (`tell(name, value)`, `view/reports.js`).
 */
export * from './index.js';
export { ADD_NEEDS, addPlanElement } from './add-elements.js';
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
export { DIMENSION_OFFSET, drawDimensions, pillWidth, drawPill } from './draw/dimensions.js';
export {
  FRONT_FIT,
  FRONT_MARGIN,
  FRONT_ZOOM,
  frontCentre,
  frontTransform,
  frontZoomed,
} from './front/front-camera.js';
export { frontChains } from './front/front-chains.js';
export { drawFrontLengths } from './front/front-draw-lengths.js';
export { drawFrontMap, frontMapAt } from './front/front-draw-map.js';
export { drawFrontShapes } from './front/front-draw.js';
export { FRONT_MAP, frontMapLayout } from './front/front-map.js';
export {
  frontAbout,
  frontNext,
  frontShows,
  frontStart,
  frontWallOf,
  frontWalls,
  opensOnFront,
} from './front/front-rows.js';
export { frontShapes } from './front/front-shapes.js';
export {
  findingsInScope,
  indexPathOf,
  isFindingFixed,
  locatePlanRow,
  planIssueView,
  planSideStates,
} from './plan-findings.js';
export {
  planFloorProblems,
  planProblemIssues,
  planProblemLabel,
  planProblemView,
} from './plan-problem-items.js';
export {
  NO_PLAN_REFUSALS,
  nextPlanRefusals,
  planRefusalIssues,
  withPlanRefusals,
} from './plan-refusals.js';
export { isElsewhere, nextEntryStep } from './entry-chain.js';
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
export { plasterBands, clipInside, drawPlasterBands } from './draw/plaster-bands.js';
export { bandAlong, markWidth, outlineAround, tracePolygon } from './draw/selection-band.js';
export { drawSplitMark } from './draw/split-mark.js';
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
export { movePoint, freeEndRunning, freeMoveRunning, freeMoveKey } from './move-one-way.js';
export { columnStretch, keepInStretch } from './opening-clear.js';
export {
  canFlipOpenings,
  openingFlipPlaces,
  reportOpeningFlips,
  flipSelectedOpening,
} from './opening-flips.js';
export { OPENING_STEP_M, snapOpeningRatios } from './opening-snap.js';
export { planIssueTargets } from './plan-messages.js';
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
export { view3dNote } from './view-3d/view-3d-note.js';
export { fadedTo, linePaint, surfacePaint, view3dBase } from './view-3d/view-3d-paint.js';
export { cameraMatrix } from './view-3d/scene-camera.js';
export {
  VIEW_MOTION_MS,
  viewBetween,
  restingView,
  stopViewMotion,
  moveView,
} from './view-motion.js';
export { litWallPoints, pickWall, handleWalls, openingWallAt } from './wall-pick.js';
