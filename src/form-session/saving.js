import { resolveBuildingPlanRow } from '../building-plan/transactions.js';
import { copyEventData as clone } from './event-session.js';
import { failed } from './failed.js';
import { parentPath } from './row-paths.js';

/**
 * Preparing the record for its save, or an open row for its list, and what a question answered
 * meanwhile goes on with.
 * @param {object} context `createRecordEditor`'s, with its `scopes`, `plans` and `response`
 */
export function createSaving({ controller, coordinator, payloads, scopes, plans, response }) {
  const { root, state, owner, refreshCommitted } = scopes;
  const { planEvaluator, planPath, distributeBuildingPlan } = plans;
  const { queueBuildingPlanQuestions, updateBuildingPlan } = plans;
  let prepared = null;

  async function acceptPreparedRow(entry, result) {
    const parent = owner(parentPath(entry.path));
    const key = entry.path.at(-1).repeatableKey;
    const rows = (parent.row.repeatable[key] ||= []);
    const index =
      entry.path.at(-1).identity === 'id'
        ? rows.findIndex((row) => (row.id ?? row.record_id) === entry.path.at(-1).instanceId)
        : entry.path.at(-1).index;
    const close = await controller.dispatch({
      type: 'unload-repeatable',
      fieldKey: entry.fieldKey,
      scopeId: entry.scopeId,
      instancePath: entry.path,
    });
    if (close.issues.length) return { ...close, eligible: false, payload: null };
    if (entry.buildingPlan) {
      const accepted = entry.buildingPlan.editor.acceptRow(entry.scopeId);
      if (accepted.issues.length) return { ...accepted, eligible: false, payload: null };
      distributeBuildingPlan(entry.buildingPlan);
    }
    if (index < 0 || entry.kind === 'new') rows.push(result.payload);
    else rows[index] = result.payload;
    // A row its author added to a room of the plan, which then has it too.
    const planned = entry.buildingPlan ? null : await updateBuildingPlan(parent);
    parent.handle.dataChanged();
    await parent.engine.eval();
    if (!parent.path.length) await refreshCommitted();
    const membership = await controller.dispatch({
      type: 'change',
      fieldKey: entry.fieldKey,
      scopeId: parent.scopeId,
      instancePath: parent.path,
      metadata: {
        action: entry.kind === 'new' ? 'add' : 'edit',
        affectedInstancePath: entry.path,
      },
    });
    const notices = [...(planned?.issues ?? []), ...membership.issues];
    if (notices.length) return { ...result, notificationIssues: notices };
    return result;
  }

  return {
    /** Hands the record that was prepared to `save`, unless it has changed since. */
    async persist(preparationId, save) {
      if (
        !prepared ||
        prepared.result.preparationId !== preparationId ||
        prepared.signature !== coordinator.signature()
      )
        return failed('stale_preparation', 'Prepare the current record before persisting it.');
      const selected = prepared;
      await save(clone(selected.result.payload), clone(selected.result.meta.freshness));
      if (selected !== prepared)
        return failed('stale_preparation', 'The preparation changed while persisting.');
      const result = await controller.acknowledgeSave({ preparationId });
      if (!result.issues.length) prepared = null;
      return result;
    },
    /** `prepare` and `accept-row`. */
    async prepare(request, entry) {
      if (request.recordOptions !== undefined) {
        if (
          !request.recordOptions ||
          typeof request.recordOptions !== 'object' ||
          Array.isArray(request.recordOptions)
        )
          return response(failed('invalid_request', 'Record options must be an object.'));
        payloads.addOptions(request.recordOptions);
      }
      const result = await controller.prepareSave({
        decision: request.decision,
        signal: request.signal,
        intent: request.action === 'accept-row' ? (request.intent ?? 'submit') : request.intent,
        scopeId: entry.scopeId,
        instancePath: entry.path,
      });
      if (request.action === 'accept-row' && result.eligible && entry.path.length) {
        if (entry.buildingPlan) {
          const planned = await updateBuildingPlan(entry, result.payload, { finishAll: true });
          if (planned.status === 'pending') entry.pendingPlanAcceptance = result;
          if (planned.issues.length || !['applied', 'unchanged'].includes(planned.status))
            return response({ ...planned, eligible: false, payload: null });
          result.payload = resolveBuildingPlanRow(
            entry.buildingPlan.editor.getRecord(),
            planPath(entry)
          );
        }
        return response(await acceptPreparedRow(entry, result));
      }
      if (!entry.path.length)
        prepared = result.eligible ? { result, signature: coordinator.signature() } : null;
      return response(result);
    },
    /** `ui-response`: to a question of the plan's, or of the form's own code. */
    async reply(request, entry) {
      if (!entry?.active) return response(failed('scope_closed', 'The question editor has ended.'));
      if (entry.buildingPlan?.editor.isUIRequestCurrent(request.requestId)) {
        const result = entry.buildingPlan.editor.resolveUIRequest(
          request.requestId,
          request.response
        );
        queueBuildingPlanQuestions(entry, result);
        if (result.status === 'applied') {
          await entry.buildingPlan.editor.evaluate(planEvaluator, state(root).values);
          distributeBuildingPlan(entry.buildingPlan);
          if (entry.pendingPlanAcceptance) {
            const preparedRow = entry.pendingPlanAcceptance;
            entry.pendingPlanAcceptance = null;
            preparedRow.payload = resolveBuildingPlanRow(
              entry.buildingPlan.editor.getRecord(),
              planPath(entry)
            );
            return response(await acceptPreparedRow(entry, preparedRow));
          }
        } else if (result.status !== 'pending') entry.pendingPlanAcceptance = null;
        return response(result);
      }
      const result = entry.engine.resolveUIRequest(request.requestId, request.response);
      if (!result.issues.length)
        await entry.processOperations(result.operations, {}, () => entry.active);
      return response({ status: result.issues.length ? 'failed' : 'completed', ...result });
    },
  };
}
