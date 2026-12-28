import { putTogether, takeApart } from './author-answers.js';
import { applyChanges, diffBuildingPlanSnapshots as difference, patch } from './history-changes.js';
import { copyBuildingPlanData as copy, equalValue } from './model.js';

/** The operations that give answers; all others draw. */
const ANSWERING = new Set([
  'set_property',
  'set_defaults',
  'set_provider',
  'set_values',
  'set_custom_rows',
]);
const steps = (operation) =>
  operation?.type === 'batch' ? operation.operations.flatMap(steps) : [operation?.type];
export const onlyAnswers = (operation) => steps(operation).every((type) => ANSWERING.has(type));
/** These carry all the values of their element's row, with those just given. */
const WITH_ANSWERS = new Set([...ANSWERING, 'update_opening', 'update_element']);
const givesAnswers = (operation) => steps(operation).some((type) => WITH_ANSWERS.has(type));

const isEmpty = (value) =>
  value === undefined ||
  (value !== null && typeof value === 'object' && Object.keys(value).length === 0);
/** A place for answers that an edit made or took away, with none in it: no answer of anyone's. */
const isBarePlace = ({ before, after }) => isEmpty(before) && isEmpty(after);

/**
 * What stops an editor's edit from being undone on cancel, for hosts to log: the edit, the path
 * of its first change whose value is no longer the one it left, and the edits made since in other
 * editors (none means the value changed outside the history).
 */
function dependentEditDetails(current, log, owned, blocked) {
  const scratch = copy(current);
  const later = log.slice(log.indexOf(blocked) + 1);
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

/**
 * The edits made to a plan, in two lists (2026-12-27):
 *
 * - the log, everything in order, which only an editor's Cancel reads: it gives back all that was done
 *   in the editor, answers included;
 * - the steps, which Undo and Redo read: what was drawn. An answer of the author's questions
 *   (`author-answers.js`) makes no step, and stays as it is when one is taken back; those of an
 *   element that goes are kept with the step, and come back with it.
 *
 * It holds changes, never the plan: the session gives the one it has, checks what comes back and
 * keeps it.
 * @param {Record<string, Set<string>>} [answerNames] `authorAnswerNames`'
 */
export function createEditHistory(answerNames) {
  // Each `{ changes, operation, scopeId }`.
  let log = [];
  // Each `{ drawing, answers, operation, scopeId, name?, opening?, entry }`: the changes that lead
  // back, and its entry in the log, which one to redo has none of.
  let undoable = [];
  let redoable = [];
  const apart = (plan) => takeApart(plan, answerNames);
  const listOf = (direction) => (direction === 'undo' ? undoable : redoable);

  /**
   * Notes in the log that `step` was undone. What its editor did since, all answers, becomes one
   * entry with it, or none when nothing of it is left: undone, an edit is not in the way of others.
   */
  function logUndone(step, before, after) {
    const { operation, scopeId } = step;
    const at = log.indexOf(step.entry);
    const since = log.slice(at);
    const start = copy(before);
    const isWhole =
      at >= 0 &&
      since.every((entry) => entry.scopeId === scopeId) &&
      [...since].reverse().every(({ changes }) => applyChanges(start, changes, true));
    const changes = difference(isWhole ? start : before, after);
    if (isWhole) log = log.slice(0, at);
    if (changes.length)
      log.push({ changes, operation: isWhole ? since.at(-1).operation : operation, scopeId });
  }

  return {
    /**
     * An edit was made.
     * @param {object} edit
     * @param {object} edit.before the plan it began on
     * @param {object} edit.after
     * @param {object[]} edit.changes from one to the other
     * @param {object} edit.operation
     * @param {string | null} edit.scopeId the editor it was made in
     * @param {boolean} [edit.opening] it made the row which that editor is about
     * @param {string | null} [edit.name] what the host calls it
     */
    record({ before, after, changes, operation, scopeId, opening, name }) {
      const entry = { changes, operation, scopeId };
      log.push(entry);
      const [from, to] = [apart(before), apart(after)];
      const drawing = difference(from.drawing, to.drawing);
      if (!drawing.length) return;
      // Drawing moves answers too (a split copies them, a join merges them), which go back with it;
      // those given along with it stay.
      const moved = difference(from.answers, to.answers);
      const answers = givesAnswers(operation) ? moved.filter(isBarePlace) : moved;
      const more = { ...(opening ? { opening } : {}), ...(name ? { name } : {}) };
      undoable.push({ drawing, answers, operation, scopeId, entry, ...more });
      redoable = [];
    },
    /** The plan was changed by no edit: what there is to redo stays only if it is drawn the same. */
    replaced(before, after) {
      if (redoable.length && !equalValue(apart(before).drawing, apart(after).drawing))
        redoable = [];
    },
    /** The step that Undo or Redo would take, if any. */
    next: (direction) => listOf(direction).at(-1) ?? null,
    /** The plan with that step taken; null when what it left has changed since. */
    stepped(direction, current) {
      const step = listOf(direction).at(-1);
      const { drawing, answers } = apart(current);
      if (!applyChanges(drawing, step.drawing, true)) return null;
      // One answered again since stays as it is.
      for (const change of [...step.answers].reverse()) patch(answers, change, true);
      return putTogether(drawing, answers);
    },
    /** It was taken. @returns the step */
    take(direction, before, after) {
      const step = listOf(direction).pop();
      const { operation, scopeId, name } = step;
      const [from, to] = [apart(before), apart(after)];
      const back = {
        drawing: difference(from.drawing, to.drawing),
        answers: difference(from.answers, to.answers),
        operation,
        scopeId,
        ...(name ? { name } : {}),
      };
      if (direction === 'undo') {
        logUndone(step, before, after);
        redoable.push(back);
      } else {
        const entry = { changes: difference(before, after), operation, scopeId };
        log.push(entry);
        undoable.push({ ...back, entry });
      }
      return step;
    },
    /** The editor `scopeId` was saved: its edits are now of the one it is in. */
    accept(scopeId, parentScopeId) {
      for (const entry of [...log, ...undoable])
        if (entry.scopeId === scopeId) {
          entry.scopeId = parentScopeId;
          // Saved, the row's creation is an ordinary edit of the parent (Undo removes the row).
          delete entry.opening;
        }
      redoable = [];
    },
    /**
     * The plan without what the editors `owned` did.
     * @returns {{ candidate: object } | { blocked: object }} `blocked`: a later edit depends on it
     */
    withoutScopes(owned, current) {
      const candidate = copy(current);
      for (const entry of log.filter(({ scopeId }) => owned.has(scopeId)).reverse())
        if (!applyChanges(candidate, entry.changes, true))
          return { blocked: dependentEditDetails(current, log, owned, entry) };
      return { candidate };
    },
    /** They were cancelled. */
    forgetScopes(owned) {
      const isKept = ({ scopeId }) => !owned.has(scopeId);
      log = log.filter(isKept);
      undoable = undoable.filter(isKept);
      redoable = [];
    },
    /** For the session's `getState`. */
    state() {
      const last = undoable.at(-1);
      return {
        canUndo: undoable.length > 0 && !last.opening,
        canRedo: redoable.length > 0,
        undoSteps: undoable.length,
        // The editor that owns the next undo and redo: only that one may take them (none when the
        // next undo would remove an editor's own new row).
        undoScopeId: last?.opening ? null : (last?.scopeId ?? null),
        redoScopeId: redoable.at(-1)?.scopeId ?? null,
      };
    },
  };
}
