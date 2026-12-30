// Portable BuildingPlan entry for browser and native consumers. No engine runtime or DOM.
export { createBuildingPlanSession } from './session.js';
export { createBuildingPlanEditor } from './editor.js';
export { BuildingPlanCanvasController, buildingPlanCanvasSnapshot } from './canvas-controller.js';
export { buildingPlanEdits } from './canvas-scope.js';
export {
  createBuildingPlanSnapshot,
  validateBuildingPlanSnapshot,
  resolveBuildingPlanProperty,
  resolveBuildingPlanSegmentProperty,
  buildingPlanFaceSegments,
} from './model.js';
export { buildingPlanPointFromViewport } from './geometry.js';
export { buildingPlanLabelPlacement } from './label-placement.js';
// Typed lengths (step 4): a length's ends and its text.
export { buildingPlanLengthEnds } from './length-commands.js';
export {
  buildingPlanLengthStep,
  formatBuildingPlanLength,
  parseBuildingPlanLength,
  roundBuildingPlanLength,
} from './length-text.js';
export { buildingPlanColumnLengths } from './column-lengths.js';
export { buildingPlanLinearLengths } from './linear-lengths.js';
export { isBuildingPlanInternalCollection } from './metadata.js';
export {
  normalizeBuildingPlanEditingPolicy,
  BUILDING_PLAN_EDITING_DEFAULTS,
} from './editing-policy.js';
export { createBuildingPlanInteraction, BUILDING_PLAN_ZOOM_LIMITS } from './interaction.js';
export { placeBuildingPlanColumn, placeBuildingPlanOpening } from './element-placement.js';
export { openingStretches as buildingPlanOpeningStretches } from './opening-stretches.js';
export { freeWallSideLine as buildingPlanFreeWallSide } from './free-wall-lines.js';
export { beamOutline as buildingPlanBeamOutline } from './beam-body.js';
export {
  readBuildingPlanRecord,
  writeBuildingPlanRecord,
  refreshBuildingPlanProjections,
} from './records.js';
export { findNewerBuildingPlanVersion } from './record-versions.js';
export {
  createBuildingPlanRecordSession,
  buildingPlanOperationsForRow,
  getBuildingPlanFieldState,
  resolveBuildingPlanRow,
} from './transactions.js';

export { settleBuildingPlanQuestions } from './questions.js';
export { ownsBuildingPlanHistory } from './history-owner.js';
export { buildingPlanEntryElement } from './entry-element.js';
export { buildingPlanIssueFocus } from './issue-focus.js';
export { getBuildingPlanProblems } from './plan-problems.js';
export { buildingPlanIssueMessages, groupBuildingPlanIssues } from './issue-messages.js';
export { buildingPlanDoorSwing, buildingPlanWindowSwing } from './opening-swing.js';
export { buildingPlan3dCamera } from './view-3d/camera.js';
export { buildingPlan3dShownParts } from './view-3d/shown-parts.js';
export { buildingPlanFloorTitle, buildingPlanRowTitle } from './row-title.js';
export { buildingPlanFloorsByLevel } from './floor-order.js';
export { createBuildingPlanPresentation, normalizeBuildingPlanLocale } from './presentation.js';
export { keepsBuildingPlanFieldDraft, typeInBuildingPlanField } from './field-draft.js';

// The plan by commands, typed or called by an AI (2026-12-26).
export { createBuildingPlanCommands, BUILDING_PLAN_COMMANDS } from './commands/index.js';
export { buildingPlanShownUnit } from './commands/shown-units.js';
