import { copyBuildingPlanData as copy } from './model.js';
import { applyChanges, patch } from './history-changes.js';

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

/**
 * The edits made to a plan, for Undo, Redo and an editor's Cancel. It holds changes, never the plan:
 * the session gives the one it has, checks what comes back and keeps it.
 */
export function createEditHistory() {
  let past = [];
  let future = [];
  return {
    /**
     * An edit was made.
     * @param {{ changes: object[], operation: object, scopeId: string | null, opening?: boolean }} entry
     *   `opening`: it made the row that the editor `scopeId` is about
     */
    record(entry) {
      past.push(entry);
      future = [];
    },
    /** What there is to redo no longer fits the plan. */
    forgetRedo() {
      future = [];
    },
    /** The edit that Undo or Redo would take, if any. */
    next: (direction) => (direction === 'undo' ? past : future).at(-1) ?? null,
    /** The plan without that edit, or with it again; null when it can't be. */
    without(direction, current) {
      const candidate = copy(current);
      const { changes } = this.next(direction);
      return applyChanges(candidate, changes, direction === 'undo') ? candidate : null;
    },
    /** It was taken. */
    take(direction) {
      if (direction === 'undo') future.push(past.pop());
      else past.push(future.pop());
    },
    /** The editor `scopeId` was saved: its edits are now of the one it is in. */
    accept(scopeId, parentScopeId) {
      for (const entry of past)
        if (entry.scopeId === scopeId) {
          entry.scopeId = parentScopeId;
          // Saved, the row's creation is an ordinary edit of the parent (Undo removes the row).
          delete entry.opening;
        }
      future = [];
    },
    /**
     * The plan without what the editors `owned` did.
     * @returns {{ candidate: object } | { blocked: object }} `blocked`: a later edit depends on it
     */
    withoutScopes(owned, current) {
      const candidate = copy(current);
      for (const entry of past.filter(({ scopeId }) => owned.has(scopeId)).reverse())
        if (!applyChanges(candidate, entry.changes, true))
          return { blocked: dependentEditDetails(current, past, owned, entry) };
      return { candidate };
    },
    /** They were cancelled. */
    forgetScopes(owned) {
      past = past.filter(({ scopeId }) => !owned.has(scopeId));
      future = [];
    },
    /** For the session's `getState`. */
    state() {
      const last = past.at(-1);
      return {
        canUndo: past.length > 0 && !last.opening,
        canRedo: future.length > 0,
        // The editor that owns the next undo and redo: only that one may take them (none when the
        // next undo would remove an editor's own new row).
        undoScopeId: last?.opening ? null : (last?.scopeId ?? null),
        redoScopeId: future.at(-1)?.scopeId ?? null,
      };
    },
  };
}
