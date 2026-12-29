import { beamPlacementIssues, beamTooShortIssues } from '../beam-contents.js';
import { buildingPlanPinIssues } from '../corner-edits.js';
import { buildingPlanBoundaryClearanceIssues } from '../footprints.js';
import {
  columnPlacementIssues,
  freeWallPlacementIssues,
  freeWallTooShortIssues,
} from '../room-contents.js';
import { copyBuildingPlanData as copy, findBuildingPlanFloor } from '../model.js';
import { extractBuildingPlanPrimary } from './extract.js';
import { deriveBuildingPlanPrimary } from './index.js';
import { applyRoomCommand } from './room-commands.js';
import { resizeFace } from './face-commands.js';
import { moveCorner } from './corner-commands.js';
import { resizePreserveGroup, resizeRoom } from './room-resizes.js';
import { rejoinCut, splitFace } from './cut-commands.js';
import { changeThickness } from './thickness-commands.js';
import { PARTITION_COMMANDS } from './partition-commands.js';
import { SELF_FACING_OPERATIONS, selfFacingWallIssues } from './self-facing-walls.js';
import { facingWallOverlapIssues } from './facing-wall-overlaps.js';
import {
  DATA_OPERATIONS,
  PROPERTY_OPERATIONS,
  applyDataEdits,
  floorContext,
  isDataBatch,
  isDataOperation,
  operationFloorIds,
  writtenFloorIds,
  thicknessContext,
} from './data-commands.js';
import { writeBackBuildingPlanFloor } from './write-back.js';
import { followAttached } from './follow-attached.js';
import {
  heldBeamRefusal,
  holdWallBeamEnds,
  isHeldWhole,
  releaseWallBeamEnds,
} from './wall-beam-ends.js';
import { nextStepLeftovers } from './kept-leftovers.js';
import { startPieces } from './kept-start.js';
import { stopLengthenedRows } from './lengthened-rows.js';
import { followBeamHeights } from './follow-beam-heights.js';
import { keepBandRows } from '../band-rows.js';
import { wallBeamPlacementIssues } from '../wall-beam-placement.js';

/** Edits a wall beam's ends don't follow through: a cut across a beam is refused (WB8). */
const CUT_OPERATIONS = ['split_face', 'rejoin_cut'];

/** Edits that begin with the walls of the floor as it is, before they change any of it. */
const FROM_START = ['resize_face', 'move_corner'];

/** Operations that run on the derived core; the plain data edits are in `plan-data-commands.js`. */
export const DERIVED_OPERATIONS = Object.freeze([
  'create_room',
  'move_room',
  'remove_room',
  'resize_face',
  'move_corner',
  'resize_room',
  'resize_preserve_group',
  'split_face',
  'rejoin_cut',
  ...Object.keys(PARTITION_COMMANDS),
  ...DATA_OPERATIONS,
]);
const FACE_COMMANDS = {
  resize_face: resizeFace,
  move_corner: moveCorner,
  resize_room: resizeRoom,
  resize_preserve_group: resizePreserveGroup,
  split_face: splitFace,
  rejoin_cut: rejoinCut,
  ...PARTITION_COMMANDS,
};
/** Derived operations, and batches made only of data operations (J3). */
export const usesDerivedPath = (operation) =>
  DERIVED_OPERATIONS.includes(operation?.type) || isDataBatch(operation);
export { operationFloorIds, writtenFloorIds };

/** `options.derived`: the rooms' walls as the edit left them, when they are known; used up here. */
function writeFloor(snapshot, floor, primary, { derived, ...options }) {
  const { specifications } = options;
  const written = writeBackBuildingPlanFloor(
    primary,
    deriveBuildingPlanPrimary(primary, specifications, derived),
    options
  );
  snapshot.floors[snapshot.floors.indexOf(floor)] = written.floor;
  return {
    divisions: written.divisions.map((division) => ({ ...division, floorId: floor.id })),
    removedWalls: written.removedWalls.map((entry) => ({ ...entry, floorId: floor.id })),
    issues: written.issues,
  };
}

/**
 * Attached contents follow their wall (4b): what touched a line the edit moved (`before`, the
 * floor's primary data before it) moves with it; then the floor is written. A free wall or a
 * beam (3a-4) that following would leave too short refuses the edit, named.
 */
function followAndWrite(snapshot, floor, before, primary, options, operation) {
  const { shortFaceIds, shortBeamIds } = followAttached(before, primary, {
    specifications: options.specifications,
    operation,
  });
  const written = writeFloor(snapshot, floor, primary, options);
  if (!shortFaceIds.length && !shortBeamIds.length) return written;
  const edited = snapshot.floors.find((entry) => entry.id === floor.id);
  return {
    ...written,
    issues: [
      ...written.issues,
      ...freeWallTooShortIssues(edited, shortFaceIds),
      ...beamTooShortIssues(edited, shortBeamIds),
    ],
  };
}

/** The bands' rows and the beams' heights after a floor is written; whether any changed. */
function finishBeams(previous, edited, createId) {
  const bands = keepBandRows(edited, createId);
  return followBeamHeights(previous, edited) || bands;
}

/**
 * Apply a room or face operation to a candidate snapshot through the derived core: extract the
 * floor's primary data, apply the command, derive, and put the floor written back in its place. The
 * floor it had is only read (`writtenFloorIds`).
 * `entryStates`: the plans the editor the edit runs in went through, earliest first, each
 * `{plan, kind}` (`entry-plans.js`; none outside an editor).
 * `startOf`: the floor's primary data before the edit, only read (`keptStart`, of a session).
 *
 * @returns {{result: Object, divisions: Array<Object>, removedWalls: Array<Object>,
 *   issues: Array<Object>, settled: boolean}} `settled`: nothing was changed after the floor was
 *   written and checked
 */
export function applyDerivedOperation(
  snapshot,
  operation,
  {
    createId,
    specifications,
    editingPolicy = {},
    entryStates = null,
    startOf = extractBuildingPlanPrimary,
  }
) {
  if (isDataOperation(operation))
    return applyDataOperation(snapshot, operation, { createId, specifications, editingPolicy });
  const floor = findBuildingPlanFloor(snapshot, operation.floorId);
  const primary = extractBuildingPlanPrimary(floor);
  const before = startOf(floor);
  if (FROM_START.includes(operation.type)) primary.leftovers = nextStepLeftovers(before);
  const command = FACE_COMMANDS[operation.type];
  const entryFloors = (entryStates || [])
    .map(({ plan, kind }) => ({ floor: plan.floors?.find((entry) => entry.id === floor.id), kind }))
    .filter((entry) => entry.floor);
  // A wall beam's end at its wall's end follows it (wall beams 2b): held as a point meanwhile.
  const held = CUT_OPERATIONS.includes(operation.type) ? [] : holdWallBeamEnds(primary);
  // A beam held at one end by a point isn't where the start has it, so the start's walls don't do.
  const fromStart =
    FROM_START.includes(operation.type) && held.every(({ entry }) => isHeldWhole(entry));
  let applied;
  try {
    applied = command
      ? command(primary, operation, {
          createId,
          specifications,
          editingPolicy,
          entryFloors,
          derived: fromStart ? startPieces(before, specifications) : undefined,
        })
      : applyRoomCommand(primary, operation, { createId, specifications });
  } catch (error) {
    throw heldBeamRefusal(error, held);
  }
  const { result, preferredRoomIds } = applied;
  // A row whose edge the edit lengthened stops where another room's wall was (option b).
  const { returned } = applied;
  const now = stopLengthenedRows(before, primary, specifications, createId, Boolean(returned));
  const short = releaseWallBeamEnds(primary, held);
  const written = followAndWrite(
    snapshot,
    floor,
    before,
    primary,
    // The beams' release may change what the walls are worked out from.
    { createId, specifications, preferredRoomIds, derived: (!held.length && now) || undefined },
    operation
  );
  const edited = snapshot.floors.find((entry) => entry.id === floor.id);
  const settled = !finishBeams(floor, edited, createId);
  return { result, ...written, issues: [...written.issues, ...short], settled };
}

/**
 * A data operation or a batch of them (items 4b, 4c): openings and answers change on the stored
 * floors, and each floor's thickness changes move its rooms (`changeThickness`) before it is
 * written back.
 */
function applyDataOperation(snapshot, operation, options) {
  // Each floor as it was, for the beams' heights to follow what they touch (wall beams 2b).
  const previous = new Map(
    snapshot.floors
      .filter((floor) => operationFloorIds(operation).includes(floor.id))
      .map((floor) => [floor.id, copy(floor)])
  );
  const { context, created, floors } = applyDataEdits(snapshot, operation, options);
  const carved = [];
  const divisions = [];
  const removedWalls = [];
  const issues = [];
  let settled = true;
  for (const { floor, before, original, primary } of floors) {
    const held = holdWallBeamEnds(primary);
    let moved;
    try {
      moved = changeThickness(primary, before, floorContext(context, floor.id), options);
    } catch (error) {
      throw heldBeamRefusal(error, held);
    }
    const { result, preferredRoomIds } = moved;
    issues.push(...releaseWallBeamEnds(primary, held));
    carved.push(...result.carvedRoomIds);
    // Against the floor before any of the edits: a column only resized keeps its contacts (D6).
    const written = followAndWrite(
      snapshot,
      floor,
      original,
      primary,
      { ...options, preferredRoomIds },
      operation
    );
    divisions.push(...written.divisions);
    removedWalls.push(...written.removedWalls);
    issues.push(...written.issues);
    const edited = snapshot.floors.find((entry) => entry.id === floor.id);
    if (finishBeams(previous.get(floor.id), edited, options.createId)) settled = false;
  }
  const result =
    operation.type === 'batch'
      ? { createdSubjects: created }
      : created.length
        ? { created: created[0] }
        : {};
  // A thickness change lists the rooms it carved (I5).
  if (operation.type === 'batch' || PROPERTY_OPERATIONS.includes(operation.type))
    result.carvedRoomIds = carved;
  return { result, divisions, removedWalls, issues, settled };
}

/**
 * Write a floor of a derived candidate again after a decision changed its answers. After a
 * property operation (`change`: the operation, the candidate before the decision and the plan
 * before the operation), a thickness the decision changed moves the rooms as the operation would.
 *
 * @returns {{divisions: Array<Object>, issues: Array<Object>, carvedRoomIds: string[]}}
 */
export function rederiveFloor(snapshot, floorId, options, change = null) {
  const { createId, specifications, editingPolicy = {} } = options;
  const floor = findBuildingPlanFloor(snapshot, floorId);
  const primary = extractBuildingPlanPrimary(floor);
  let moved = { result: { carvedRoomIds: [] }, preferredRoomIds: undefined };
  let before = null;
  if (change && isDataOperation(change.operation)) {
    before = extractBuildingPlanPrimary(findBuildingPlanFloor(change.previous, floorId));
    const context = thicknessContext(change.current, change.operation, editingPolicy);
    moved = changeThickness(primary, before, floorContext(context, floorId), options);
  }
  // A wall the decision would newly remove with its own answers refuses, as before queue item 1:
  // the question about removed walls comes before the decisions.
  const writeOptions = {
    createId,
    specifications,
    preferredRoomIds: moved.preferredRoomIds,
    refuseRemoved: true,
  };
  const written = before
    ? followAndWrite(snapshot, floor, before, primary, writeOptions, change.operation)
    : writeFloor(snapshot, floor, primary, writeOptions);
  // A decision can change a wall's band answers (bands unit 2).
  keepBandRows(findBuildingPlanFloor(snapshot, floorId), createId);
  return { ...written, carvedRoomIds: moved.result.carvedRoomIds };
}

/**
 * Split the write-back's issues as today's reconciliation does: conflicting room defaults become
 * a question; any other issue refuses the edit. Pins and wall clearance are checked as today; a
 * face or corner drag must not leave a slit against the room's own wall (Q5), nor any edit make
 * two rooms' walls cross (G20); columns and free walls stay where they may (`room-contents.js`),
 * beams too (`beam-contents.js`).
 */
export function derivedCandidateIssues(before, candidate, operation, writeIssues) {
  const defaultConflicts = writeIssues.filter(
    (issue) => issue.code === 'conflicting_room_defaults'
  );
  const issues = writeIssues.filter((issue) => issue.code !== 'conflicting_room_defaults');
  if (issues.length) return { defaultConflicts, issues };
  const floors = operationFloorIds(operation)
    .map((id) => candidate.floors.find((entry) => entry.id === id))
    .filter(Boolean);
  // A typed run, rise or angle's chain (D11): checked as its steps.
  const types =
    operation.type === 'batch'
      ? (operation.operations || []).map((entry) => entry.type)
      : [operation.type];
  const selfFacing = types.some((type) => SELF_FACING_OPERATIONS.includes(type))
    ? floors.flatMap((floor) => {
        const previous = before.floors.find((entry) => entry.id === floor.id);
        return previous ? selfFacingWallIssues(previous, floor) : [];
      })
    : [];
  return {
    defaultConflicts,
    issues: [
      ...buildingPlanPinIssues(before, candidate, operation.pinnedFaceIds),
      ...floors.flatMap((floor) => buildingPlanBoundaryClearanceIssues(floor)),
      ...selfFacing,
      ...floors.flatMap((floor) =>
        facingWallOverlapIssues(
          before.floors.find((entry) => entry.id === floor.id),
          floor,
          {
            dataEdit: isDataOperation(operation),
          }
        )
      ),
      // Columns stay in their room and its walls, clear of each other and of openings (4a-1).
      ...floors.flatMap((floor) =>
        columnPlacementIssues(
          floor,
          before.floors.find((entry) => entry.id === floor.id)
        )
      ),
      // Free walls stay in their room, room edits included (4a-2).
      ...floors.flatMap((floor) => freeWallPlacementIssues(floor)),
      // Beams too, their bodies included (3a-3).
      ...floors.flatMap((floor) =>
        beamPlacementIssues(
          floor,
          before.floors.find((entry) => entry.id === floor.id)
        )
      ),
      // Wall beams not above their wall, nor through an opening (wall beams 2b).
      ...floors.flatMap((floor) =>
        wallBeamPlacementIssues(
          floor,
          before.floors.find((entry) => entry.id === floor.id)
        )
      ),
    ],
  };
}
