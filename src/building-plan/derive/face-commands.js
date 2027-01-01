import { SAME } from './grid.js';
import { deriveBuildingPlanPieces } from './pieces.js';
import { resolutionFloor } from './thickness.js';
import { explicitContactWidths, seatDistance, seatJogStation } from './face-contacts.js';
import { keepWallWithStationaryRoom, sharedWallMode, widenPlan } from './shared-wall-drag.js';
import { followers, inward, locateFace } from './face-plans.js';
import { facingBeside } from './facing-beside.js';
import { editRuns, prepareEnds } from './run-edits.js';
import { junctionFollowers } from './junction-follow.js';
import { standingEndsFollow } from './standing-ends.js';
import { seatLengthenedStretches } from './lengthened-seats.js';
import { entryReturnDistance } from './entry-return.js';
import {
  ownWidth,
  restoreOwnWidth,
  takeCoveredBeside,
  thinningPlan,
  widenedInEntry,
} from './entry-widening.js';
import { stopDistance } from './drag-stops.js';
import { sharedWallStops } from './shared-wall-step.js';

const refuse = (code, message, subject) => {
  throw Object.assign(new Error(message), {
    issues: [{ code, message, ...(subject ? { subject } : {}) }],
  });
};

/**
 * The dragged stretch, the neighbours sharing it, and those beside it that give way (`takesFacing`), on
 * the floor as it is now (`derived`).
 */
function prepareFace(
  primary,
  operation,
  specifications,
  derived = deriveBuildingPlanPieces(primary, specifications)
) {
  const stretch = locateFace(primary, operation, derived.lines);
  const sharing = followers(derived, derived.lines, stretch);
  if (!operation.takesFacing) return { derived, stretch, sharing, beside: [] };
  const beside = facingBeside(derived, stretch, operation.distance);
  // Nothing to take along: the same push again.
  if (!beside.length) refuse('invalid_dimension', 'No wall beside this one can give way.');
  return { derived, stretch, sharing, beside };
}

/**
 * `resize_face` on the derived core: the row's edge (or `interval`) moves `distance` outward from
 * its room; rooms sharing it follow; each end slides at a corner or makes a jog. With `wholeLine`,
 * the whole room line moves, every row in line with the one named (step 4, T5).
 *
 * In an editor (`entryFloors`), a drag away from the neighbour first moves the whole wall back as
 * far as earlier pushes in that editor moved the neighbour's face, then widens (the kept notch,
 * option 2; `entry-return.js`). A wall those drags widened thins before it moves whole, and is held
 * or parted from its own width (N3; `entry-widening.js`).
 *
 * `options.derived`: the floor's pieces before the edit, only read, when they are known.
 *
 * @returns {{result: Object, preferredRoomIds: string[]}}
 */
export function resizeFace(primary, operation, options) {
  if (!Number.isFinite(operation.distance))
    refuse('invalid_dimension', 'A finite face displacement is required.');
  const prepared = prepareFace(primary, operation, options.specifications, options.derived);
  const widened = widenedInEntry(primary, operation, prepared, options);
  const thinned = widened && thinning(primary, operation, prepared, widened, options);
  if (thinned) {
    const thinner = { ...options, plan: thinned.plan, widened };
    const first = resizeOnce(primary, operation, thinner, prepared);
    return goOn(primary, operation, options, first, operation.distance - thinned.distance);
  }
  const back = entryReturnDistance(operation, prepared, options);
  const once = widened && operation.distance < 0 ? { ...options, widened } : options;
  if (back <= SAME) return resizeOnce(primary, operation, once, prepared);
  const returned = resizeOnce(
    primary,
    { ...operation, distance: -back, sharedWallDrag: 'move_wall' },
    options,
    prepared
  );
  // `returned`: the rows the return lengthens follow it (`lengthened-rows.js`).
  return { ...goOn(primary, operation, once, returned, operation.distance + back), returned: true };
}

/** The rest of a drag whose first part is done. */
function goOn(primary, operation, options, first, rest) {
  if (Math.abs(rest) <= SAME) return first;
  const { preferredRoomIds } = resizeOnce(primary, { ...operation, distance: rest }, options);
  return {
    result: {},
    preferredRoomIds: first.preferredRoomIds.filter((id) => preferredRoomIds.includes(id)),
  };
}

/** The part of a drag that only thins a wall the editor's drags widened, as a plan (null: none). */
function thinning(primary, { distance }, { stretch, sharing }, { own, back }, { specifications }) {
  const atOwn = ownWidth(primary, stretch, sharing[0], own, specifications);
  const thinned = thinningPlan(distance, back, sharing[0].width, atOwn);
  if (!thinned) return null;
  // At its own width again, the wall needs no explicit one (`restoreOwnWidth`).
  const width = thinned.own ? null : thinned.width;
  return { ...thinned, plan: { kind: 'widen', distance: thinned.distance, width } };
}

function resizeOnce(
  primary,
  operation,
  { createId, specifications, editingPolicy, widened, plan: given },
  { derived, stretch, sharing, beside } = prepareFace(primary, operation, specifications)
) {
  const all = primary.rooms.map((room) => room.id);
  if (Math.abs(operation.distance) <= SAME) return { result: {}, preferredRoomIds: all };

  // A width the editor's drags gave the wall isn't its own (`entry-widening.js`).
  if (widened) restoreOwnWidth(primary, widened);
  const floor = resolutionFloor(primary);
  const runs = [{ ...stretch, preferMoved: stretch.edgeIds || [stretch.edgeId] }];
  // sharedWallDrag: towards the neighbour (or `move_wall`) the whole wall moves; away from it
  // `widen` keeps the neighbour, widens the wall, holds at the limit, then detaches.
  const widens =
    sharing.length === 1 &&
    operation.distance < 0 &&
    sharedWallMode(operation, editingPolicy) === 'widen';
  const plan =
    given ||
    (widens
      ? widenPlan(primary, floor, specifications, {
          subjectId: sharing[0].subjectId,
          roomIds: [stretch.roomId, sharing[0].roomId],
          width: sharing[0].width,
          distance: operation.distance,
        })
      : { kind: 'move', distance: operation.distance });
  if (Math.abs(plan.distance) <= SAME) {
    // Held where it was: as thick as it was.
    const [held] = sharing;
    if (widened) restoreOwnWidth(primary, { own: held.width, subjectIds: [held.subjectId] });
    return { result: {}, preferredRoomIds: all };
  }
  if (plan.kind === 'detach') {
    // What an earlier drag left covered beside the wall, before the wall is the staying room's.
    if (widened) takeCoveredBeside(primary, stretch, sharing[0].subjectId);
    keepWallWithStationaryRoom(primary, sharing[0].subjectId, stretch.roomId, sharing[0].roomId);
  }
  // A detached neighbour stays as the stationary partner: the moved stretch's jogs still return
  // against its walls as while widening or holding.
  for (const follower of [...sharing, ...beside]) {
    const run = {
      ...follower,
      partnerRun: runs[0],
      stationary: plan.kind !== 'move',
      detached: plan.kind === 'detach',
    };
    runs.push(run);
    runs[0].partnerRun = run;
    // The wider of the two: the partner is found across the wall as it stands (a thinned one too).
    runs[0].width = Math.max(plan.width ?? 0, follower.width);
    if (follower.reach) runs[0].reach = Math.max(runs[0].reach ?? 0, follower.reach);
  }
  prepareEnds(derived, runs, primary.subjects);

  // R1: the moved lines and the jogs adapt to the faces already in place.
  const context = {
    floor,
    specifications,
    tolerance: operation.attachmentTolerance ?? 0,
    keep: operation.keepContactThickness === true,
    kept: [],
  };
  const seated =
    plan.kind === 'move' ? seatDistance(primary, runs, plan.distance, context) : plan.distance;
  // A drag within SAME of where a moved line passes a corner lands there (unless R1 seated it).
  const stops = (run) => sharedWallStops(derived, run);
  const distance = seated === plan.distance ? stopDistance(primary, runs, seated, stops) : seated;
  // A widened wall is an explicit value on that piece (decision R1): as wide as the drag left it.
  const width = plan.width == null ? null : plan.width + plan.distance - distance;
  if (width != null) context.kept.push({ roomId: stretch.roomId, line: runs[1].line, width });
  const out = { x: -inward(stretch.line).x, y: -inward(stretch.line).y };
  const delta = { x: out.x * distance, y: out.y * distance };

  // The growing room is edited first, whichever side was dragged (G25): a shrinking room's new
  // jog seats (R1) against the walls in place, and the growing room's moved corner lengthens them.
  const grows = (run) => delta.x * inward(run.line).x + delta.y * inward(run.line).y < -SAME;
  // Neighbours whose junction sits at a corner the drag slides along a shared wall follow it.
  const moving = [
    ...runs.filter((run) => !run.stationary).sort((a, b) => grows(b) - grows(a)),
    ...junctionFollowers(
      derived,
      runs,
      delta,
      [...sharing, ...beside].map((entry) => entry.roomId)
    ),
  ];
  editRuns(primary, derived, moving, delta, {
    createId,
    specifications,
    seatJog: (run, plan, atEnd) => seatJogStation(primary, run, plan, atEnd, delta, context),
  });
  const [, across] = runs;
  if (across?.stationary && !across.detached)
    standingEndsFollow(primary, across, stretch.roomId, createId);
  // M6: a stretch the edit lengthened into another room's wall lands at the contact's width.
  const editedIds = [...new Set(moving.map((run) => run.roomId))];
  seatLengthenedStretches(primary, derived, editedIds, context, createId);
  primary.contactWidths = explicitContactWidths(
    primary,
    derived,
    moving.map((run) => run.roomId),
    context
  );
  const edited = new Set(moving.map((run) => run.roomId));
  return { result: {}, preferredRoomIds: all.filter((id) => !edited.has(id)) };
}
