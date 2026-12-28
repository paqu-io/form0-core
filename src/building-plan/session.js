import { prepareBuildingPlanEdit } from './opening-edits.js';
import { generateUuidV7 } from '../utilities/uuid.js';
import { normalizeBuildingPlanEditingPolicy } from './editing-policy.js';
import {
  BUILDING_PLAN_PROPERTIES,
  copyBuildingPlanData as copy,
  createBuildingPlanSnapshot,
  equalValue,
  findBuildingPlanFloor,
  own,
  planIssue,
  reconcileBuildingPlanProperties,
  validateBuildingPlanSnapshot,
} from './model.js';
import { createUIRequestRegistry } from '../utilities/ui-requests.js';
import { reconcileWallLabels } from './wall-labels.js';
import { createEntryPlans } from './entry-plans.js';
import { assignBuildingPlanDefaultNames } from './default-names.js';
import { sharedValueQuestion } from './shared-value-question.js';
import { reviewQuestion } from './review-question.js';
import { removedWallsQuestion } from './removed-walls-question.js';
import { buildingPlanQuestionFocus } from './question-focus.js';
import { buildingPlanIssueWords } from './refusal-words.js';
import { nextBandQuestion } from './band-questions.js';
import {
  applySharedValueChoice,
  carriedJoinChoices,
  groupSharedValueChoices,
} from './shared-value-choices.js';
import { applyOpeningOperation } from './opening-operations.js';
import { buildingPlanEditContext } from './edit-context.js';
import { buildingPlanLengthReached, resolveBuildingPlanLength } from './length-commands.js';
import { resolveBuildingPlanTypedLength } from './slope-commands.js';
import { resolveBuildingPlanColumnResize } from './column-resize.js';
import {
  resolveBuildingPlanBeamCreation,
  resolveBuildingPlanFreeWallCreation,
} from './draw-commands.js';
import { keepingContactThickness, keepsContactThickness } from './attachment-seating.js';
import {
  applyDerivedOperation,
  derivedCandidateIssues,
  operationFloorIds,
  rederiveFloor,
  writtenFloorIds,
} from './derive/derived-edit.js';
import { distanceToStart, stepsPastStart } from './derive/past-start.js';
import { dragsInARow, rowDrag, rowStartedAt } from './derive/drags-in-a-row.js';
import { dragsWallEnd } from './derive/corner-run.js';
import { applyPlanDataOperation, buildingPlanOperationPath } from './derive/plan-data-commands.js';
import { applyChanges, diffBuildingPlanSnapshots, patch } from './history-changes.js';
import { lazily } from './lazily.js';

/**
 * A command on the derived core is prepared again for "Keep previous values": an attached room
 * is seated, and a dragged face or its jogs land, at the walls' current widths.
 */
const reseatsDerivedRoom = (operation) =>
  // A typed run, rise or angle's chain (D11): its length's step moves a face.
  (operation.type === 'batch' &&
    (operation.operations || []).some(
      (entry) => entry.type === 'set_length' || reseatsDerivedRoom(entry)
    )) ||
  (operation.type === 'create_room' && operation.attach !== false) ||
  (operation.type === 'move_room' && operation.attach !== false) ||
  operation.type === 'resize_face';

/**
 * What stops an editor's edit from being undone on cancel, for hosts to log: the edit, the path
 * of its first change whose value is no longer the one it left, and the edits made since in other
 * editors (none means the value changed outside the history).
 */
function dependentEditDetails(current, past, owned, blocked) {
  const scratch = copy(current);
  const later = past.slice(past.indexOf(blocked) + 1);
  for (const entry of [...later].reverse())
    if (owned.has(entry.scopeId)) applyChanges(scratch, entry.changes, true);
  const change = [...blocked.changes].reverse().find((entry) => !patch(scratch, entry, true));
  return {
    operation: blocked.operation?.type ?? null,
    path: change ? copy(change.path) : null,
    laterEdits: later
      .filter((entry) => !owned.has(entry.scopeId))
      .map((entry) => ({ operation: entry.operation?.type ?? null, scopeId: entry.scopeId })),
  };
}

function validate(snapshot, settled) {
  try {
    return validateBuildingPlanSnapshot(snapshot, settled);
  } catch {
    return [
      planIssue(
        'invalid_snapshot',
        'The building-plan snapshot has malformed subject or geometry data.'
      ),
    ];
  }
}

/**
 * Own immutable candidate operations, accepted history, and nested editor scopes.
 * Hosts own rendering, form lifecycle events, and actual record persistence.
 * `locale` names what an edit adds ("Pièce 2") and words its questions; `measurementSystem` ('si'
 * or 'imperial', the form's `measurement_system`) writes the questions' values as the fields show
 * them (G33).
 * `checked`: the snapshot was read from a record just now (`readBuildingPlanRecord`), so its
 * properties are worked out and it is valid: neither is done again.
 * @param {{snapshot?: Object, checked?: boolean, properties?: Object, createId?: () => string, readOnly?: boolean, editingPolicy?: {inheritedChangePolicy?: 'ask'|'apply', copyCustomAnswersAutomatically?: boolean, snapping?: boolean, edgeAutoPan?: boolean, thicknessAnchor?: 'room_face'|'midline', sharedWallDrag?: 'widen'|'move_wall'}, locale?: string, measurementSystem?: 'si'|'imperial'}} [options]
 * @returns {Object} Portable building-plan session.
 */
export function createBuildingPlanSession({
  snapshot = createBuildingPlanSnapshot(),
  checked = false,
  properties = {},
  createId = generateUuidV7,
  readOnly = false,
  editingPolicy = {},
  locale = 'en',
  measurementSystem = 'si',
} = {}) {
  if (!['si', 'imperial'].includes(measurementSystem))
    throw new TypeError('measurement_system must be si or imperial');
  // The questions' language and units (G33), and the refusals' (refusals unit).
  const speech = { locale, measurementSystem };
  const issueWords = buildingPlanIssueWords(speech);
  editingPolicy = normalizeBuildingPlanEditingPolicy(editingPolicy);
  const specifications = copy({ ...BUILDING_PLAN_PROPERTIES, ...properties });
  let current = copy(snapshot);
  for (const floor of current?.floors || []) reconcileWallLabels(floor);
  let revision = 0;
  let past = [];
  let future = [];
  const proposals = new WeakMap();
  const scopes = new Map();
  const entryPlans = createEntryPlans();
  const remember = (operation = null, drag = null) =>
    entryPlans.remember(scopes.values(), current, operation, drag);
  const questions = createUIRequestRegistry({ createId });
  let pendingGeneration = 0;
  const initialIssues = checked
    ? []
    : [...reconcileBuildingPlanProperties(current, specifications), ...validate(current)];
  if (initialIssues.length) {
    const error = new TypeError(initialIssues[0].message);
    error.issues = initialIssues;
    throw error;
  }
  // Every result leaves here: its issues in the plan's language and units.
  const response = (status, issues = [], extra = {}) => ({
    status,
    revision,
    issues: issueWords.issues(copy(issues)),
    ...extra,
  });
  const scopeExists = (scopeId) => scopeId == null || scopes.has(scopeId);
  const locked = () =>
    response('blocked', [planIssue('readonly', 'This building plan is read-only.')]);
  const stale = () =>
    response('conflict', [
      planIssue('stale_proposal', 'The plan changed after this preview. Try the edit again.'),
    ]);
  const getSnapshot = () => copy(current);
  /** The plan itself, for core's own reading: it is never changed, an edit makes another. */
  const currentPlan = () => current;

  /**
   * `opening`: the edit that creates the row an editor scope opened on (`openRow`). Cancel
   * reverses it; Undo does not (it would remove the editor's own row), until the scope is saved
   * and the edit becomes its parent's.
   */
  function preview(operation, { scopeId = null, opening = false } = {}) {
    if (readOnly) return locked();
    if (!scopeExists(scopeId)) return stale();
    try {
      pendingGeneration++;
      questions.cancelAll();
      // A typed length (step 4) runs as the operation it stands for, and must reach its value
      // (G37's guard, below). A typed run, rise or angle (D11) may stand for a chain of today's
      // edits, run in turn as one (`slope-commands.js`), with another order to try if refused.
      const typed = operation?.type === 'set_length' ? operation : null;
      if (typed) operation = resolveBuildingPlanTypedLength(current, operation);
      const chain = Boolean(typed) && operation?.type === 'batch';
      // A column resized by a corner (4f) too.
      if (operation?.type === 'resize_column')
        operation = resolveBuildingPlanColumnResize(current, operation);
      // A free wall or a room beam drawn (4g-2), by its centreline in metres.
      if (operation?.type === 'create_free_wall')
        operation = resolveBuildingPlanFreeWallCreation(current, operation, specifications);
      if (operation?.type === 'create_beam')
        operation = resolveBuildingPlanBeamCreation(current, operation);
      operation = buildingPlanEditContext(current, copy(operation), editingPolicy);
      let divisions = [],
        removedWalls = [],
        defaultConflicts = [],
        derivedIssues = [],
        settled = false;
      // One engine (the switch, S1): the derived core; a floor created or removed, and an empty
      // batch, are plain data edits.
      const path = chain ? 'derived' : buildingPlanOperationPath(operation);
      const entryStates = scopeId == null ? null : entryPlans.of(scopes.get(scopeId));
      // `run`: the plan the edit starts from, the edit on it, and the plans before it. `start`: a
      // wall dragged back past where it started goes there first (chunk 6, unit D).
      const prepare = ({ from, operation, entryStates, start }) => {
        const prepared = prepareBuildingPlanEdit(
          from,
          copy(operation),
          (candidate, edit) => {
            if (path === 'plan') return applyPlanDataOperation(candidate, edit, { createId });
            // Openings a confirmed edit removes first are plain data edits of the candidate; the
            // edit's own write-back reads them.
            if (edit.type === 'remove_opening' && operation.type !== 'remove_opening')
              return applyOpeningOperation(findBuildingPlanFloor(candidate, edit.floorId), edit);
            // A chain's steps in turn, a length resolved on the plan the step before left; the
            // write-back's issues are the last step's, on the plan the chain ends with.
            divisions = [];
            removedWalls = [];
            let result = {};
            const steps = start ? stepsPastStart(edit, start) : chain ? edit.operations : [edit];
            for (const step of steps) {
              const applied = applyDerivedOperation(
                candidate,
                step.type === 'set_length' ? resolveBuildingPlanLength(candidate, step) : step,
                { createId, specifications, editingPolicy, entryStates }
              );
              divisions.push(...applied.divisions);
              removedWalls.push(...(applied.removedWalls || []));
              derivedIssues = applied.issues;
              settled = applied.settled;
              result = applied.result;
            }
            return result;
          },
          (candidate) => {
            if (path === 'plan') {
              const resolved = planDataIssues(candidate);
              defaultConflicts = resolved.defaultConflicts;
              return resolved.issues;
            }
            const checked = derivedCandidateIssues(from, candidate, operation, derivedIssues);
            defaultConflicts = checked.defaultConflicts;
            return checked.issues;
          },
          path === 'plan' ? undefined : writtenFloorIds(operation)
        );
        if (typed && buildingPlanLengthReached(prepared.candidate, typed) === false)
          throw Object.assign(new Error('not reached'), {
            issues: [
              planIssue(
                'length_not_reached',
                "This length can't be reached by moving this end: keep it and type the other end."
              ),
            ],
          });
        return prepared;
      };
      const attempt = (run) => {
        const start = chain ? 0 : distanceToStart(run.from, run.operation, run.entryStates);
        try {
          return prepare({ ...run, start });
        } catch (error) {
          // A chain refused one way round goes the other, a drag refused by way of its start goes
          // in one, and a shared wall that can't turn whole lets its end go alone; refused both
          // ways, the first refusal.
          let other = run.operation;
          if (chain && operation.orElse)
            other = operation = buildingPlanEditContext(
              current,
              copy(operation.orElse),
              editingPolicy
            );
          else if (dragsWallEnd(run.from, run.operation)) other = { ...other, edgesOnly: true };
          else if (!start) throw error;
          try {
            return prepare({ ...run, operation: other, start: 0 });
          } catch {
            throw error;
          }
        }
      };
      // Drags of the same wall or corner in a row are one, from the plan before the first; when
      // that is refused, the drag goes on from the plan as it is.
      const row = typed ? null : dragsInARow(operation, entryStates);
      let from = row ? row.from : current;
      let prepared = null;
      try {
        if (row) prepared = attempt(row);
      } catch {
        from = current;
      }
      prepared ??= attempt({ from, operation, entryStates });
      const { candidate, result } = prepared;

      if (assignBuildingPlanDefaultNames(from, candidate, locale)) settled = false;
      for (const floor of candidate.floors)
        for (const wall of floor.walls) {
          if (
            !wall.lineage?.copiedFromWallId ||
            from.floors.some((entry) => entry.walls.some((old) => old.id === wall.id))
          )
            continue;
          const source = from.floors
            .find((entry) => entry.id === floor.id)
            ?.walls.find((entry) => entry.id === wall.lineage.copiedFromWallId);
          if (source && !divisions.some((entry) => entry.source.id === source.id))
            divisions.push({ source, floorId: floor.id, walls: [wall] });
        }
      // What it changes, worked out when asked for: a drag's previews never are.
      const before = current;
      const proposal = response('ready', [], copy(result));
      const kept = {
        revision,
        from,
        candidate,
        operation: copy(operation),
        drag: typed ? null : rowDrag(operation),
        // "Keep previous values" prepares a typed chain again from what was typed.
        ...(chain ? { typed: copy(typed) } : {}),
        path,
        scopeId,
        opening,
        result,
        divisions,
        removedWalls,
        defaultConflicts,
        settled,
        generation: pendingGeneration,
      };
      lazily(kept, 'changes', () => diffBuildingPlanSnapshots(before, candidate));
      lazily(proposal, 'changes', () => copy(kept.changes));
      lazily(proposal, 'snapshot', () => copy(candidate));
      proposals.set(proposal, kept);
      return proposal;
    } catch (error) {
      return response('conflict', error.issues || [planIssue('invalid_operation', error.message)]);
    }
  }

  function transferRequirements(prepared) {
    const affected = [];
    for (const { source, floorId, copiedSideIds } of prepared.divisions || []) {
      // A side every copy cleared (it faces another room or the outside) copies nothing.
      const sides = (source.sides || []).filter(
        (side) => !copiedSideIds || copiedSideIds.includes(side.id)
      );
      for (const subject of [source, ...sides]) {
        const scope = subject === source ? 'physical_wall' : 'wall_face';
        const explicit = Object.keys(subject.overrides || {}).filter((property) => {
          const spec = Object.values(specifications).find(
            (entry) => entry.scope === scope && (entry.property || property) === property
          );
          return (
            spec &&
            !['wall_thickness', 'wall_height'].includes(property) &&
            spec.on_split !== 'copy'
          );
        });
        const collections = Object.keys(subject.repeatable || {}).filter(
          (name) =>
            subject.repeatable[name]?.length &&
            !Object.values(specifications).some(
              (entry) =>
                entry.kind === 'collection' &&
                entry.scope === scope &&
                entry.property === name &&
                entry.on_split === 'copy'
            )
        );
        if (explicit.length || collections.length)
          affected.push({ floorId, subjectId: subject.id, properties: explicit, collections });
      }
    }
    return affected;
  }

  function inheritedChanges(prepared) {
    const changes = [];
    // A property-only edit is already an explicit request, not an implicit topology transition.
    const types =
      prepared.operation.type === 'batch'
        ? prepared.operation.operations.map((entry) => entry.type)
        : [prepared.operation.type];
    if (
      types.every((type) =>
        ['set_property', 'set_defaults', 'set_provider', 'set_values', 'set_custom_rows'].includes(
          type
        )
      )
    )
      return changes;
    for (const floor of prepared.candidate.floors)
      for (const wall of floor.walls) {
        const previousWalls = current.floors.find((entry) => entry.id === floor.id)?.walls || [];
        const parentIds = [
          wall.id,
          wall.lineage?.dividedFromWallId,
          wall.lineage?.profileSource?.wallId,
          wall.lineage?.copiedFromWallId,
          wall.lineage?.splitFromWallId,
        ];
        const old = parentIds
          .map((id) => previousWalls.find((entry) => entry.id === id))
          .find(Boolean);
        if (!old) continue;
        for (const [property, value] of Object.entries(wall.properties || {})) {
          if (own(wall.overrides, property) || equalValue(value, old.properties[property]))
            continue;
          changes.push({
            floorId: floor.id,
            wallId: wall.id,
            fromWallId: old.id,
            property,
            before: copy(old.properties[property]),
            after: copy(value),
            exposureChanged: wall.exposure !== old.exposure,
          });
        }
      }
    return changes;
  }

  /** A plain data edit's checks: the answers resolved again, as when a plan is loaded. */
  function planDataIssues(candidate) {
    const resolved = reconcileBuildingPlanProperties(candidate, specifications);
    return {
      defaultConflicts: resolved.filter((issue) => issue.code === 'conflicting_room_defaults'),
      issues: resolved.filter((issue) => issue.code !== 'conflicting_room_defaults'),
    };
  }

  /** `previous`: the candidate before a decision changed its answers (property operations). */
  function reconcilePrepared(prepared, previous = null) {
    try {
      if (prepared.path === 'plan') {
        const resolved = planDataIssues(prepared.candidate);
        prepared.defaultConflicts = resolved.defaultConflicts;
        prepared.changes = diffBuildingPlanSnapshots(current, prepared.candidate);
        return resolved.issues;
      }
      const writeIssues = [];
      const change = previous && { operation: prepared.operation, previous, current };
      for (const floorId of operationFloorIds(prepared.operation)) {
        const written = rederiveFloor(
          prepared.candidate,
          floorId,
          { createId, specifications, editingPolicy },
          change
        );
        prepared.divisions.push(...written.divisions);
        writeIssues.push(...written.issues);
        if (prepared.result?.carvedRoomIds)
          prepared.result.carvedRoomIds = [
            ...new Set([...prepared.result.carvedRoomIds, ...written.carvedRoomIds]),
          ].sort();
      }
      const checked = derivedCandidateIssues(
        prepared.from,
        prepared.candidate,
        prepared.operation,
        writeIssues
      );
      prepared.defaultConflicts = checked.defaultConflicts;
      prepared.changes = diffBuildingPlanSnapshots(current, prepared.candidate);
      return checked.issues;
    } catch (error) {
      return error.issues || [planIssue('invalid_operation', error.message)];
    }
  }

  // A question with what it names for the canvas (G34): kept from the plan after the edit,
  // removed from the plan before it.
  const withFocus = ({ named = [], ...question }, prepared) => ({
    ...question,
    focus: buildingPlanQuestionFocus({
      current,
      candidate: prepared.candidate,
      named,
      floorId: prepared.operation ? operationFloorIds(prepared.operation)[0] : null,
    }),
    context: { revision, scopeId: prepared.scopeId },
  });

  const ask = (prepared, question) => {
    prepared.asked = true;
    return response('pending', [], { snapshot: getSnapshot(), uiOperations: [question] });
  };

  function commit(proposal, decision = null) {
    if (readOnly) return locked();
    const prepared = proposals.get(proposal);
    if (!prepared || prepared.revision !== revision || !scopeExists(prepared.scopeId))
      return stale();
    if (prepared.generation !== pendingGeneration) return stale();
    // An answer changes the candidate: the proposal keeps what it previewed.
    if (decision) void proposal.snapshot;
    prepared.settled = false;
    // Walls the edit removes go with their own answers (point 2, 2026-12-14, buried inside other
    // walls; queue item 1, 2026-12-15, on no room's edge): asked first, since it decides whether
    // the edit happens; the canvas shows them gone.
    if (prepared.removedWalls?.length && !prepared.removalAccepted) {
      if (decision !== 'remove-walls') {
        const question = questions.create(
          withFocus(
            removedWallsQuestion(prepared.removedWalls, {
              candidate: prepared.candidate,
              specifications,
              ...speech,
            }),
            prepared
          ),
          (reply) => ({ proposal, reply }),
          () =>
            !readOnly &&
            revision === prepared.revision &&
            prepared.generation === pendingGeneration &&
            scopeExists(prepared.scopeId)
        );
        return ask(prepared, question);
      }
      prepared.removalAccepted = true;
      decision = null;
    }
    // Values walls give differently: one question per wall summarising them (2026-11-16).
    const [choice] = groupSharedValueChoices(prepared.defaultConflicts || [], prepared.candidate);
    if (choice) {
      if (decision?.startsWith('candidate:')) {
        const before = prepared.defaultConflicts;
        const previous = copy(prepared.candidate);
        if (!applySharedValueChoice(prepared.candidate, choice, Number(decision.slice(10))))
          return stale();
        const issues = reconcilePrepared(prepared, previous);
        if (issues.length) return response('conflict', issues);
        prepared.defaultConflicts.push(
          ...carriedJoinChoices(before, choice, prepared.defaultConflicts, prepared.candidate)
        );
        decision = null;
      } else {
        const question = questions.create(
          withFocus(
            sharedValueQuestion(choice, prepared.candidate, specifications, speech),
            prepared
          ),
          (reply) => ({ proposal, reply }),
          () =>
            !readOnly &&
            revision === prepared.revision &&
            pendingGeneration === prepared.generation &&
            scopeExists(prepared.scopeId)
        );
        return ask(prepared, question);
      }
      if (prepared.defaultConflicts.length) return commit(proposal);
    }
    const transfers = editingPolicy.copyCustomAnswersAutomatically
      ? []
      : transferRequirements(prepared);
    const inherited = inheritedChanges(prepared);
    if (
      !decision &&
      (transfers.length || (editingPolicy.inheritedChangePolicy === 'ask' && inherited.length))
    ) {
      const question = questions.create(
        withFocus(
          reviewQuestion({
            inherited,
            transfers,
            candidate: prepared.candidate,
            current,
            specifications,
            reseats: reseatsDerivedRoom(prepared.operation),
            ...speech,
          }),
          prepared
        ),
        (reply) => ({ proposal, reply }),
        () =>
          !readOnly &&
          revision === prepared.revision &&
          prepared.generation === pendingGeneration &&
          scopeExists(prepared.scopeId)
      );
      return ask(prepared, question);
    }
    if (
      decision === 'preserve' &&
      reseatsDerivedRoom(prepared.operation) &&
      !keepsContactThickness(prepared.operation)
    ) {
      // Keeping previous widths changes where the attached room must sit. Prepare the
      // attachment again instead of refitting rooms that were already in place.
      const replacement = preview(keepingContactThickness(prepared.typed ?? prepared.operation), {
        scopeId: prepared.scopeId,
      });
      if (replacement.status !== 'ready') return replacement;
      proposals.get(replacement).asked = true;
      return commit(replacement, 'preserve');
    }
    if (decision === 'preserve') {
      for (const change of inherited) {
        // On the derived core a contact the edit formed or broke has the width its geometry
        // gives (prepared again at the current widths); only answers are restored.
        if (change.property === 'wall_thickness' && change.exposureChanged) continue;
        const wall = prepared.candidate.floors
          .find((entry) => entry.id === change.floorId)
          .walls.find((entry) => entry.id === change.wallId);
        wall.overrides[change.property] = copy(change.before);
      }
      const issues = reconcilePrepared(prepared);
      if (issues.length) return response('conflict', issues);
      if (prepared.defaultConflicts.length) return commit(proposal);
    }
    // Bands (4b, 4c): own values removed by a No, bands run into openings; answered in place.
    const band = nextBandQuestion(prepared, prepared.from, decision, speech);
    if (band.question) {
      const question = questions.create(
        withFocus(band.question, prepared),
        (reply) => ({ proposal, reply }),
        () =>
          !readOnly &&
          revision === prepared.revision &&
          prepared.generation === pendingGeneration &&
          scopeExists(prepared.scopeId)
      );
      return ask(prepared, question);
    }
    if (band.changed) prepared.changes = diffBuildingPlanSnapshots(current, prepared.candidate);
    proposals.delete(proposal);
    questions.cancelAll();
    if (prepared.changes.length) {
      current = prepared.candidate;
      past.push({
        changes: prepared.changes,
        operation: prepared.operation,
        scopeId: prepared.scopeId,
        ...(prepared.opening ? { opening: true } : {}),
      });
      future = [];
      revision++;
      remember(prepared.operation, prepared.asked ? null : prepared.drag);
    }
    return response('applied', [], {
      snapshot: getSnapshot(),
      changes: copy(prepared.changes),
      // A question was answered on the way: the next drag doesn't go on with this one.
      ...(prepared.asked ? { asked: true } : {}),
      ...copy(prepared.result),
    });
  }

  function apply(operation, options) {
    const proposal = preview(operation, options);
    return proposal.status === 'ready' ? commit(proposal) : proposal;
  }

  function beginScope({ id = createId(), parentScopeId = null, subject = null } = {}) {
    if (readOnly) return locked();
    if (typeof id !== 'string' || !id || scopes.has(id) || !scopeExists(parentScopeId))
      return response('conflict', [
        planIssue(
          'invalid_editor_scope',
          'The editor scope must be unique and have an open parent.'
        ),
      ]);
    questions.cancelAll();
    pendingGeneration++;
    const scope = { id, parentScopeId, subject: copy(subject) };
    scopes.set(id, scope);
    entryPlans.open(scope, current);
    return response('opened', [], { scopeId: id });
  }

  function descendants(scopeId) {
    const result = new Set([scopeId]);
    for (const scope of scopes.values()) {
      let cursor = scope;
      while (cursor.parentScopeId != null) {
        if (cursor.parentScopeId === scopeId) {
          result.add(scope.id);
          break;
        }
        cursor = scopes.get(cursor.parentScopeId);
      }
    }
    return result;
  }

  function acceptScope(scopeId) {
    if (readOnly) return locked();
    const scope = scopes.get(scopeId);
    if (!scope) return stale();
    if (descendants(scopeId).size > 1)
      return response('blocked', [
        planIssue('open_child_editor', 'Save or cancel the entry open inside this one first.'),
      ]);
    for (const entry of past)
      if (entry.scopeId === scopeId) {
        entry.scopeId = scope.parentScopeId;
        // Saved, the row's creation is an ordinary edit of the parent (Undo removes the row).
        delete entry.opening;
      }
    scopes.delete(scopeId);
    questions.cancelAll();
    pendingGeneration++;
    future = [];
    revision++;
    return response('accepted', [], { snapshot: getSnapshot() });
  }

  function cancelScope(scopeId) {
    if (readOnly) return locked();
    if (!scopes.has(scopeId)) return stale();
    const owned = descendants(scopeId);
    questions.cancelAll();
    pendingGeneration++;
    const candidate = copy(current);
    const entries = past.filter((entry) => owned.has(entry.scopeId));
    for (const entry of [...entries].reverse())
      if (!applyChanges(candidate, entry.changes, true))
        return response('conflict', [
          planIssue(
            'dependent_edit',
            'A later edit depends on this entry. Undo it before cancelling.',
            null,
            dependentEditDetails(current, past, owned, entry)
          ),
        ]);
    const issues = [
      ...reconcileBuildingPlanProperties(candidate, specifications),
      ...validate(candidate),
    ];
    if (issues.length) return response('conflict', issues);
    current = candidate;
    past = past.filter((entry) => !owned.has(entry.scopeId));
    future = [];
    for (const id of owned) scopes.delete(id);
    revision++;
    remember();
    return response('cancelled', [], { snapshot: getSnapshot() });
  }

  function history(direction, { scopeId = null } = {}) {
    if (readOnly) return locked();
    const source = direction === 'undo' ? past : future;
    const entry = source.at(-1);
    if (!entry) return response('unchanged', [], { snapshot: getSnapshot() });
    if (!scopeExists(scopeId) || entry.scopeId !== scopeId)
      return response('blocked', [
        planIssue(
          'different_editor_scope',
          'Undo and Redo belong to the editor that owns the operation.'
        ),
      ]);
    // The edit that created the editor's own row: Cancel reverses it, Undo leaves it.
    if (entry.opening) return response('unchanged', [], { snapshot: getSnapshot() });
    const candidate = copy(current);
    if (!applyChanges(candidate, entry.changes, direction === 'undo')) return stale();
    const issues = validate(candidate);
    if (issues.length) return response('conflict', issues);
    current = candidate;
    source.pop();
    (direction === 'undo' ? future : past).push(entry);
    revision++;
    remember();
    return response(direction === 'undo' ? 'undone' : 'redone', [], { snapshot: getSnapshot() });
  }

  return {
    getSnapshot,
    currentPlan,
    resolveUIRequest(requestId, responseValue) {
      try {
        const result = questions.resolve(requestId, responseValue);
        if (!result || !result.reply) return stale();
        if (result.reply.cancelled || result.reply.value === 'cancel') {
          proposals.delete(result.proposal);
          return response('unchanged', [], { snapshot: getSnapshot() });
        }
        return commit(result.proposal, result.reply.value);
      } catch (error) {
        return response(
          'conflict',
          error.issues || [planIssue('invalid_ui_response', error.message)]
        );
      }
    },
    isUIRequestCurrent: questions.has,
    cancelUIRequests() {
      questions.cancelAll();
      pendingGeneration++;
    },
    /** Editor preferences affect future proposals, never the accepted record or history. */
    setEditingPolicy(policy) {
      const next = normalizeBuildingPlanEditingPolicy(policy);
      if (!equalValue(next, editingPolicy)) entryPlans.endRows(scopes.values());
      editingPolicy = next;
    },
    preview,
    /**
     * The plan a proposal of `preview` holds, itself and not a copy, for a canvas that draws it at
     * each step of a drag: to be read only. Others take the proposal's `snapshot`.
     */
    previewedPlan: (proposal) => proposals.get(proposal)?.candidate ?? proposal.snapshot,
    /** Whether a proposal could be committed: nothing was edited, previewed or closed since. */
    isCurrent(proposal) {
      const prepared = proposals.get(proposal);
      return (
        prepared?.revision === revision &&
        prepared.generation === pendingGeneration &&
        scopeExists(prepared.scopeId)
      );
    },
    /**
     * Whether the previewed plan is as its edit wrote and checked it, so that nothing is left for
     * the writing of its record to refuse.
     */
    previewSettled: (proposal) => proposals.get(proposal)?.settled === true,
    /** A floor of the plan as it is now, itself and not a copy: to be read only, as above. */
    readFloor: (floorId) => current.floors.find((floor) => floor.id === floorId),
    /**
     * Where the wall row or corner that a drag (`operation`) moves stood before the drags it goes
     * on with in the editor `scopeId` (metres; `derive/drags-in-a-row.js`); empty when none.
     */
    dragStart: (operation, { scopeId = null } = {}) =>
      scopes.has(scopeId) ? rowStartedAt(operation, entryPlans.of(scopes.get(scopeId))) : [],
    commit,
    apply,
    /**
     * Adopt a validated host draft without manufacturing a gesture or lifecycle event.
     * `operation`: the edit the draft carries, when the caller made it (a canvas's own drag);
     * `asked`: its commit asked a question (the result's `asked`).
     */
    synchronize(snapshot, { operation = null, asked = false } = {}) {
      // A floor that is the same is `current`'s own, shared as an edit shares it.
      const changed = [];
      const candidate = copy({ ...snapshot, floors: [] });
      candidate.floors = (snapshot.floors || []).map((floor) => {
        const before = current.floors.find((entry) => entry.id === floor.id);
        if (before && equalValue(floor, before)) return before;
        const taken = copy(floor);
        reconcileWallLabels(taken, before);
        changed.push(taken);
        return taken;
      });
      const issues = [
        ...reconcileBuildingPlanProperties({ ...candidate, floors: changed }, specifications),
        ...validate(
          candidate,
          candidate.floors.filter((floor) => !changed.includes(floor))
        ),
      ];
      if (issues.length) return response('conflict', issues);
      if (!equalValue(candidate, current)) {
        current = candidate;
        future = [];
        revision++;
        remember(operation, asked ? null : rowDrag(operation));
      }
      return response('synchronized', [], { snapshot: getSnapshot() });
    },
    beginScope,
    acceptScope,
    cancelScope,
    undo: (options) => history('undo', options),
    redo: (options) => history('redo', options),
    getState: () => ({
      revision,
      readOnly,
      canUndo: past.length > 0 && !past.at(-1).opening,
      canRedo: future.length > 0,
      // The editor that owns the next undo and redo: only that one may take them (none when the
      // next undo would remove an editor's own new row).
      undoScopeId: past.at(-1)?.opening ? null : (past.at(-1)?.scopeId ?? null),
      redoScopeId: future.at(-1)?.scopeId ?? null,
      scopes: copy([...scopes.values()]),
    }),
    validate: () => validate(current),
  };
}
