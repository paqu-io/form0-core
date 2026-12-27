import { copyEventData as clone } from './event-session.js';
import { failed } from './failed.js';
import { applyRecordState } from './record-coordinator.js';
import { parentPath, samePath } from './row-paths.js';

/**
 * `canvas-update`: a whole floor as an older canvas sends it, taken in or left as it was.
 * @param {object} context `createRecordEditor`'s, with its `scopes`, `plans` and `response`
 */
export function createCanvasUpdate({ configuration, coordinator, scopes, plans, response }) {
  const { entries, root, state, owner } = scopes;
  const { stageCanvasFloor } = plans;
  return async (request, entry, path) => {
    if (entry.buildingPlan)
      return response(
        failed('invalid_request', 'Versioned BuildingPlan edits require a semantic operation.')
      );
    if (
      configuration.readonly ||
      stageCanvasFloor.readOnly(path, state(owner(parentPath(path)) || root))
    )
      return response(failed('readonly_scope', 'The editor is read-only.'));
    const affected = [...entries.values()].filter(
      (child) =>
        child.path.length >= path.length && samePath(path, child.path.slice(0, path.length))
    );
    const before = affected.map((child) => ({
      entry: child,
      state: clone(child.engine.getState()),
      row: clone(child.row),
      diagnostics: clone(child.diagnostics),
    }));
    let staged;
    try {
      staged = stageCanvasFloor(
        path,
        { ...entry.row, ...state(entry) },
        request.row,
        affected
          .filter((child) => child !== entry)
          .map((child) => ({ path: child.path, row: { ...child.row, ...state(child) } }))
      );
    } catch (error) {
      if (!(error instanceof TypeError)) throw error;
      return response(failed('invalid_request', error.message));
    }
    try {
      // Preflight the complete visible floor, then distribute writes to their existing editors.
      // Open children retain their own lifetimes and never enter an accepted parent snapshot.
      for (const planned of staged.editors) {
        const child = affected.find((item) => samePath(item.path, planned.path));
        Object.assign(child.engine.getState().values, clone(planned.row.values));
        child.row.repeatable = planned.row.repeatable;
      }
      // Evaluate changed records from leaves to their owning floor, using the same engines
      // for open rows so calculations and validation do not replay lifecycle events.
      for (const node of staged.nodes) {
        const child = affected.find((item) => samePath(item.path, node.path));
        if (child) await child.engine.eval();
        else {
          const evaluated = await coordinator.evaluate(node.path);
          if (evaluated.status !== 'evaluated')
            throw new Error(evaluated.issues?.[0]?.message || 'Canvas scope evaluation failed.');
          Object.assign(node.row, clone(evaluated.state));
        }
      }
      for (const child of affected) child.handle.dataChanged();
      coordinator.changed();
      return response();
    } catch (error) {
      for (const previous of before) {
        previous.entry.row = previous.row;
        previous.entry.diagnostics = previous.diagnostics;
        applyRecordState(previous.entry.engine, previous.state);
      }
      return response(failed('canvas_update_failed', error.message));
    }
  };
}
