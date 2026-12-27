import { createBuildingPlanEditor } from '../building-plan/editor.js';
import { copyEventData as clone } from './event-session.js';
import { failed } from './failed.js';
import { maps } from './record-scopes.js';
import { parentPath, samePath, validPath } from './row-paths.js';

/**
 * Opening the record and its rows, cancelling them and removing rows, each with its events.
 * @param {object} context `createRecordEditor`'s, with its `scopes`, `plans` and `response`
 */
export function createRowActions({ configuration, controller, scopes, plans, response }) {
  const { entries, root, makeEntry, state, definition, owner, rowsFor, refreshCommitted } = scopes;
  const { buildingPlans, buildingPlanOptions, planEvaluator } = plans;
  const { attachBuildingPlan, distributeBuildingPlan, queueBuildingPlanQuestions } = plans;
  const { isPlanRow, updateBuildingPlan } = plans;
  // The record as it opened, which cancelling goes back to.
  let source;

  async function initialize(entry) {
    await entry.engine.eval();
    const suffix = entry.path.length ? 'repeatable' : 'record';
    const load = await controller.dispatch({
      type: 'load-' + suffix,
      scopeId: entry.scopeId,
      instancePath: entry.path,
      fieldKey: entry.fieldKey,
    });
    if (load.issues.length) return load;
    if (configuration.lifecycle && !configuration.readonly) {
      return controller.dispatch({
        type:
          (entry.path.length ? entry.kind : configuration.recordKind) === 'new'
            ? 'new-' + suffix
            : 'edit-' + suffix,
        scopeId: entry.scopeId,
        instancePath: entry.path,
        fieldKey: entry.fieldKey,
      });
    }
    return load;
  }

  return {
    /** Opens the record itself. */
    async start() {
      const result = await initialize(root);
      source = state(root);
      return result;
    },
    /** `open-row` */
    async open(request, entry, path) {
      if (configuration.readonly)
        return response(failed('readonly_scope', 'The editor is read-only.'));
      const info = definition(path);
      const parent = owner(parentPath(path));
      if (
        !path.length ||
        !info ||
        !parent?.active ||
        (request.parentScopeId !== undefined && request.parentScopeId !== parent.scopeId) ||
        (parent.path.some((part) => part.identity === 'position') &&
          request.parentScopeId !== parent.scopeId)
      )
        return response(failed('invalid_target', 'Open the parent editor first.'));
      if (entry) return response(failed('editor_already_open', 'This row editor is already open.'));
      const part = path.at(-1);
      const siblings = parent.row.repeatable?.[part.repeatableKey] || [];
      const matches =
        part.identity === 'id'
          ? siblings.filter((row) => (row.id ?? row.record_id) === part.instanceId)
          : [];
      if (matches.length > 1)
        return response(
          failed('invalid_target', 'This row ID is ambiguous within its collection.')
        );
      if (request.recordKind === 'new' && matches.length)
        return response(failed('invalid_target', 'A new row cannot reuse an existing row ID.'));
      const original = rowsFor(path);
      if (!original && request.recordKind !== 'new')
        return response(failed('invalid_target', 'The row no longer exists.'));
      const draft = makeEntry(
        path,
        [...info.fields.keys()],
        info.field.data_name,
        original || request.row || { values: {}, repeatable: {} },
        original ? 'existing' : 'new'
      );
      try {
        attachBuildingPlan(draft);
        if (draft.buildingPlan) distributeBuildingPlan(draft.buildingPlan);
      } catch (error) {
        draft.handle.retire();
        return response(failed('invalid_building_plan', error.message));
      }
      return response(await initialize(draft));
    },
    /** `cancel` */
    async cancel(request, entry) {
      const suffix = entry.path.length ? 'repeatable' : 'record';
      const cancel = await controller.dispatch({
        type: 'cancel-' + suffix,
        scopeId: entry.scopeId,
        instancePath: entry.path,
        fieldKey: entry.fieldKey,
      });
      if (cancel.issues.length) return response(cancel);
      if (entry.buildingPlan) {
        const cancelled = entry.buildingPlan.editor.cancelRow(entry.scopeId);
        if (cancelled.issues.length) return response(cancelled);
        await entry.buildingPlan.editor.evaluate(planEvaluator, state(root).values);
        distributeBuildingPlan(entry.buildingPlan);
      }
      const close = await controller.dispatch({
        type: 'unload-' + suffix,
        scopeId: entry.scopeId,
        instancePath: entry.path,
        fieldKey: entry.fieldKey,
      });
      if (!entry.path.length && !close.issues.length) {
        root.row.repeatable = clone(source.repeatable || {});
        for (const map of maps) {
          const target = root.engine.getState()[map];
          for (const key of Object.keys(target)) delete target[key];
          Object.assign(target, clone(source[map]));
        }
      }
      return response(close);
    },
    /** `remove-row` */
    async remove(request, entry) {
      if (configuration.readonly)
        return response(failed('readonly_scope', 'The editor is read-only.'));
      const targetPath = request.affectedPath;
      if (
        !validPath(targetPath) ||
        !targetPath.length ||
        !samePath(entry.path, parentPath(targetPath))
      )
        return response(failed('invalid_target', 'Invalid repeatable owner.'));
      const info = definition(targetPath),
        part = targetPath.at(-1);
      if (!info) return response(failed('invalid_target', 'Unknown repeatable.'));
      const rows = entry.row.repeatable?.[part.repeatableKey] || [];
      if (
        part.identity === 'id' &&
        rows.filter((row) => (row.id ?? row.record_id) === part.instanceId).length > 1
      )
        return response(
          failed('invalid_target', 'This row ID is ambiguous within its collection.')
        );
      const index =
        part.identity === 'id'
          ? rows.findIndex((row) => (row.id ?? row.record_id) === part.instanceId)
          : part.index;
      if (index < 0 || !rows[index])
        return response(failed('invalid_target', 'The row no longer exists.'));
      const floorMeta = buildingPlans.find(
        (candidate) => candidate.repeatablesByNodeKey.floors.preferredKey === part.repeatableKey
      );
      if (floorMeta && !entry.buildingPlan) {
        const guard = createBuildingPlanEditor({
          meta: floorMeta,
          ...buildingPlanOptions,
          record: { values: {}, repeatable: { [part.repeatableKey]: rows } },
        });
        const proposed = guard.removeRow([part], {
          preview: true,
        });
        if (proposed.issues.length) return response(proposed);
      }
      const opened = [...entries.values()].find((item) => samePath(item.path, targetPath));
      if (
        targetPath.some((part) => part.identity === 'position') &&
        request.targetScopeId !== opened?.scopeId
      )
        return response(
          failed('invalid_target', 'A positional row requires its observed active scopeId.')
        );
      if (opened) {
        const close = await controller.dispatch({
          type: 'unload-repeatable',
          fieldKey: opened.fieldKey,
          scopeId: opened.scopeId,
          instancePath: opened.path,
        });
        if (close.issues.length) return response(close);
      }
      if (entry.buildingPlan && isPlanRow(targetPath)) {
        const removed = entry.buildingPlan.editor.removeRow(
          targetPath.slice(entry.buildingPlan.floorPath.length - 1),
          {
            scopeId: entry.scopeId,
          }
        );
        queueBuildingPlanQuestions(entry, removed);
        if (removed.issues.length || removed.status === 'pending') return response(removed);
        await entry.buildingPlan.editor.evaluate(planEvaluator, state(root).values);
        distributeBuildingPlan(entry.buildingPlan);
      } else {
        rows.splice(index, 1);
        await updateBuildingPlan(entry);
      }
      entry.handle.dataChanged();
      await entry.engine.eval();
      if (!entry.path.length) await refreshCommitted();
      // Positional siblings cannot keep a lifetime that would now name another record.
      for (const sibling of [...entries.values()])
        if (
          sibling.path.length >= targetPath.length &&
          samePath(parentPath(targetPath), sibling.path.slice(0, targetPath.length - 1)) &&
          sibling.path[targetPath.length - 1].repeatableKey === part.repeatableKey &&
          sibling.path[targetPath.length - 1].identity === 'position'
        )
          sibling.handle.retire();
      const membership = await controller.dispatch({
        type: 'change',
        fieldKey: info.field.data_name,
        scopeId: entry.scopeId,
        instancePath: entry.path,
        metadata: { action: 'remove', affectedInstancePath: targetPath },
      });
      return response(
        membership.issues.length
          ? { status: 'completed', issues: [], notificationIssues: membership.issues }
          : membership
      );
    },
  };
}
