import { createFormEngine } from '../engine/form-engine.js';
import { buildRepeatableMetadata } from '../utilities/repeatable-helpers.js';
import { createCanvasUpdate } from './canvas-update.js';
import { createChangeLabels } from './change-labels.js';
import { createEventSession } from './event-session.js';
import { failed } from './failed.js';
import { createOpenPlans } from './open-plans.js';
import { createPlanActions } from './plan-actions.js';
import { createRecordCoordinator } from './record-coordinator.js';
import { createPayloads } from './record-payload.js';
import { createRecordScopes } from './record-scopes.js';
import { createRowActions } from './row-actions.js';
import { validPath } from './row-paths.js';
import { createSaving } from './saving.js';
import { createSessionAnswer } from './session-answer.js';

/**
 * One record being edited: its answers, its rows with those that are open, its events and questions,
 * and its building plan. Stored rows and open draft editors are deliberately distinct. It takes one
 * request at a time (`command`), each answered with the whole state; a host puts them in order.
 */
export function createRecordEditor({
  schema,
  initialState = {},
  configuration,
  serializeRecord,
  recordOptions = {},
  draftsAsRecords = false,
  createEngine = createFormEngine,
  submissionOptions = {},
  onResolveHiddenValue,
  initialFreshness = null,
  evaluationOptions = {},
  locale = 'en',
  measurementSystem,
}) {
  const dispatcher = createEventSession(configuration);
  const coordinator = createRecordCoordinator({
    ...evaluationOptions,
    schema,
    getOptions: () => ({ submissionOptions, initialFreshness }),
    seed: initialState,
  });
  const metadata = buildRepeatableMetadata(schema.form?.elements || []);
  const presentations = [];
  const controller = dispatcher.start();
  const context = {
    schema,
    configuration,
    evaluationOptions,
    onResolveHiddenValue,
    locale,
    measurementSystem,
    metadata,
    coordinator,
    dispatcher,
    controller,
    presentations,
    payloads: createPayloads({ schema, recordOptions, serializeRecord, draftsAsRecords }),
  };
  const scopes = createRecordScopes({
    ...context,
    initialState,
    createEngine,
    completeInPlan: (entry) => plans.updateBuildingPlan(entry),
  });
  const plans = createOpenPlans({ ...context, scopes });
  const response = createSessionAnswer({ ...context, scopes });
  const acting = { ...context, scopes, plans, response };
  const rows = createRowActions(acting);
  const saving = createSaving(acting);
  const drawing = createPlanActions(acting);
  const { entries, root, state, find } = scopes;

  async function resolveHiddenValue(request, entry, path) {
    if (configuration.readonly || path.length)
      return response(
        failed('readonly_scope', 'Resolve hidden values from the editable root record.')
      );
    try {
      const result = await coordinator.resolveHiddenValue(
        request.finding || {},
        onResolveHiddenValue
      );
      root.handle.dataChanged();
      return response(result);
    } catch (error) {
      return response(failed('hidden_value_recovery_failed', error.message));
    }
  }
  async function update(request, entry) {
    if (request.fieldKey && !entry.names.includes(request.fieldKey))
      return response(failed('invalid_request', 'Field changes use an owned data_name.'));
    if (configuration.readonly)
      return response(failed('readonly_scope', 'The editor is read-only.'));
    const updates = Object.hasOwn(request, 'values') ? request.values : {};
    try {
      if (
        updates &&
        Object.keys(updates).some((name) => entry.engine.getState().read_only?.[name] === true)
      )
        return response(failed('readonly_field', 'The field is read-only.'));
      entry.engine.setValues(updates);
    } catch (error) {
      if (!(error instanceof TypeError)) throw error;
      return response(failed('invalid_request', error.message));
    }
    await entry.pending;
    const planResult = await plans.updateBuildingPlan(entry);
    if (planResult?.issues.length) return response(planResult);
    if (Object.keys(updates).length) {
      entry.handle.dataChanged();
      if (!entry.path.length) coordinator.changed();
    }
    if (request.fieldKey) {
      const field =
        metadata.fieldOwnership.get(request.fieldKey)?.field || schema.form?.status_field;
      const value = state(entry).values[request.fieldKey];
      const detail = await controller.dispatch({
        type: 'change',
        fieldKey: request.fieldKey,
        scopeId: entry.scopeId,
        instancePath: entry.path,
        metadata: { value },
      });
      if (detail.issues.length) return response(detail);
      if (
        !entry.path.length &&
        field === schema.form?.status_field &&
        schema.form.status_field.enabled === true &&
        request.fieldKey === field.data_name
      )
        return response(
          await controller.dispatch({
            type: 'change-status',
            scopeId: entry.scopeId,
            instancePath: [],
            metadata: { value },
          })
        );
      return response(detail);
    }
    return response();
  }
  async function dispatch(request, entry) {
    return response(
      await controller.dispatch({
        type: request.type,
        fieldKey: request.fieldKey,
        scopeId: entry.scopeId,
        instancePath: entry.path,
        metadata: request.metadata,
      })
    );
  }

  /** By a request's `action`; each needs the scope it is about. */
  const ACTIONS = {
    update,
    dispatch,
    prepare: saving.prepare,
    'accept-row': saving.prepare,
    cancel: rows.cancel,
    'remove-row': rows.remove,
    'resolve-hidden-value': resolveHiddenValue,
    'building-plan-reset': drawing.resetOrUndo,
    'building-plan-history': drawing.resetOrUndo,
    'building-plan-complete': drawing.complete,
    'building-plan-operation': drawing.operate,
    'building-plan-command': drawing.command,
    'building-plan-elements': drawing.command,
    'canvas-update': createCanvasUpdate(acting),
  };

  const ready = rows.start();
  return {
    ready,
    persist: saving.persist,
    dispose() {
      if (!scopes.isAlive()) return;
      dispatcher.end();
      coordinator.dispose();
      scopes.end();
    },
    async command(request) {
      await ready;
      if (request.action === 'inspect') return response();
      if (request.action === 'changes') {
        const result = await controller.getSaveChanges(request);
        const label = createChangeLabels(schema, coordinator.capture());
        return {
          ...result,
          changes: result.changes?.map((change) => ({ ...change, label: label(change) })),
          sessionId: request.sessionId,
        };
      }
      if (request.action === 'acknowledge')
        return response(await controller.acknowledgeSave(request));
      if (!root.active) return response(failed('scope_closed', 'The record editor has ended.'));
      const path = request.instancePath ?? [];
      if (!Array.isArray(path))
        return response(failed('invalid_request', 'instancePath must be an array.'));
      if (!validPath(path)) return response(failed('invalid_request', 'Invalid instance path.'));
      const entry = find(path, request.scopeId);
      if (request.buildingPlanEditingPolicy) {
        try {
          // Preferences are scoped to this editor session; schema events cannot write them.
          const plans = new Set(
            [...entries.values()].map((item) => item.buildingPlan).filter(Boolean)
          );
          for (const plan of plans) plan.editor.setEditingPolicy(request.buildingPlanEditingPolicy);
        } catch (error) {
          return response(failed('invalid_editing_policy', error.message));
        }
      }
      if (request.action === 'ui-response') return saving.reply(request, entry);
      if (request.action === 'open-row') return rows.open(request, entry, path);
      if (!entry)
        return response(failed('invalid_target', 'No active editor matches this target.'));
      if (Object.hasOwn(ACTIONS, request.action))
        return ACTIONS[request.action](request, entry, path);
      return response(failed('invalid_request', 'Unknown action.'));
    },
  };
}
