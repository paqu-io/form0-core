import { planCommand } from '../building-plan/commands/definitions.js';
import { failed } from './failed.js';
import { parentPath } from './row-paths.js';

/**
 * Requests about a building plan: on a floor open as a row, from its canvas and its fields, and on
 * the whole plan, by commands.
 * @param {object} context `createRecordEditor`'s, with its `scopes`, `plans` and `response`
 */
export function createPlanActions({ configuration, scopes, plans, response }) {
  const { entries, root, state, owner } = scopes;
  const { planEvaluator, stageCanvasFloor, wholePlanFor, distributeBuildingPlan } = plans;
  const { queueBuildingPlanQuestions, updateBuildingPlan } = plans;
  return {
    /** `building-plan-reset` and `building-plan-history` */
    async resetOrUndo(request, entry) {
      if (
        !entry.buildingPlan ||
        configuration.readonly ||
        stageCanvasFloor.readOnly(
          entry.buildingPlan.floorPath,
          state(owner(parentPath(entry.buildingPlan.floorPath)) || root)
        )
      )
        return response(failed('readonly_scope', 'Open an editable BuildingPlan row first.'));
      const editor = entry.buildingPlan.editor;
      let result;
      if (request.action === 'building-plan-history')
        result =
          request.direction === 'undo'
            ? editor.undo({ scopeId: entry.scopeId })
            : request.direction === 'redo'
              ? editor.redo({ scopeId: entry.scopeId })
              : failed('invalid_request', 'Choose Undo or Redo.');
      else
        result = editor.updateRow(
          entry.scopeId,
          { ...entry.row, ...state(entry) },
          { resetProperties: [request.property] }
        );
      if (!result.issues.length) {
        await editor.evaluate(planEvaluator, state(root).values);
        distributeBuildingPlan(entry.buildingPlan);
        for (const child of [...entries.values()]
          .filter((candidate) => candidate.buildingPlan === entry.buildingPlan)
          .reverse())
          await child.engine.eval();
      }
      return response({ status: result.status, issues: result.issues });
    },
    /** `building-plan-complete`: a field was left. */
    async complete(request, entry) {
      if (!entry.buildingPlan || configuration.readonly) return response();
      const result = await updateBuildingPlan(entry, undefined, { fieldName: request.fieldKey });
      return response(result);
    },
    /** `building-plan-operation` */
    async operate(request, entry) {
      if (
        !entry.buildingPlan ||
        configuration.readonly ||
        stageCanvasFloor.readOnly(
          entry.buildingPlan.floorPath,
          state(owner(parentPath(entry.buildingPlan.floorPath)) || root)
        )
      )
        return response(failed('readonly_scope', 'Open an editable BuildingPlan floor first.'));
      const result = entry.buildingPlan.editor.apply(request.operation, {
        scopeId: entry.scopeId,
      });
      queueBuildingPlanQuestions(entry, result);
      if (!result.issues.length) {
        await entry.buildingPlan.editor.evaluate(planEvaluator, state(root).values);
        distributeBuildingPlan(entry.buildingPlan);
        for (const child of [...entries.values()]
          .filter((candidate) => candidate.buildingPlan === entry.buildingPlan)
          .reverse())
          await child.engine.eval();
      }
      const { record: _record, snapshot: _snapshot, ...details } = result;
      return response(details);
    },
    /** `building-plan-command` and `building-plan-elements` */
    async command(request, entry, path) {
      const plan = path.length ? null : wholePlanFor(request.planKey);
      if (!plan) return response(failed('invalid_target', 'The form has no such building plan.'));
      const { action, planCommand: command, planHost } = request;
      const isEdit = action === 'building-plan-command' && !planCommand(command?.command)?.reads;
      if (isEdit && (configuration.readonly || stageCanvasFloor.readOnly(plan.path, state(root))))
        return response(failed('readonly_scope', 'The building plan is read-only.'));
      // A floor open as a row is in an editor of its own, which knows nothing of these edits.
      if (isEdit && [...entries.values()].some((open) => open.buildingPlan?.meta === plan.meta))
        return response(failed('editor_already_open', 'Save or cancel the open floor first.'));
      try {
        if (action === 'building-plan-elements')
          return { ...(await response()), planElements: await plan.elementsAt(request.paths) };
        const { answer: planAnswer, problems, undoSteps } = await plan.run(command, planHost);
        return {
          ...(await response()),
          planAnswer,
          planProblems: problems,
          planUndoSteps: undoSteps,
        };
      } catch (error) {
        return response(failed('building_plan_failed', error.message));
      }
    },
  };
}
