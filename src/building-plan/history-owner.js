/**
 * Whether the entry with `scopeId` owns the next undo or redo: the plan's editor takes them only from
 * the entry that made the edit, so one with nothing of its own to undo has Undo off.
 * @param {{ getState: () => { undoScopeId?: string | null, redoScopeId?: string | null,
 *   canUndo: boolean, canRedo: boolean } }} editor
 * @param {string | null | undefined} scopeId
 * @param {'undo' | 'redo'} direction
 */
export function ownsBuildingPlanHistory(editor, scopeId, direction) {
  const state = editor.getState();
  const can = direction === 'undo' ? state.canUndo : state.canRedo;
  const owner = direction === 'undo' ? state.undoScopeId : state.redoScopeId;
  return can && (owner === undefined || owner === (scopeId ?? null));
}
