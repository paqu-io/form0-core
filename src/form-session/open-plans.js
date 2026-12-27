import { createBuildingPlanEditor } from '../building-plan/editor.js';
import { getBuildingPlanMetadata } from '../building-plan/metadata.js';
import { resolveBuildingPlanRow } from '../building-plan/transactions.js';
import { createRecordEvaluator } from '../engine/record-evaluator.js';
import { createCanvasFloorStager } from './building-plan-updates.js';
import { copyEventData as clone } from './event-session.js';
import { parentPath, samePath } from './row-paths.js';
import { createWholePlan } from './whole-plan.js';

/**
 * The building plans of a record being edited: one editor for each floor open as a row, shared with
 * the rows open inside it, and one for the whole plan when it is drawn by commands.
 * @param {object} context `createRecordEditor`'s, with its `scopes`
 */
export function createOpenPlans({
  schema,
  locale,
  measurementSystem,
  evaluationOptions,
  metadata,
  coordinator,
  presentations,
  scopes,
}) {
  const { entries, root, state, definition, owner, refreshCommitted } = scopes;
  // The plan's questions in the page's language and the form's units (G33): the page sends both
  // when it opens the session; a system other than si or imperial is the form's.
  const buildingPlanOptions = {
    locale: typeof locale === 'string' ? locale : 'en',
    measurementSystem: ['si', 'imperial'].includes(measurementSystem)
      ? measurementSystem
      : schema.form?.measurement_system === 'imperial'
        ? 'imperial'
        : 'si',
  };
  const stageCanvasFloor = createCanvasFloorStager(schema, metadata);
  const buildingPlans = getBuildingPlanMetadata(schema);
  const planEvaluator = buildingPlans.length
    ? createRecordEvaluator({ schema, ...evaluationOptions, diagnostics: { console: false } })
    : null;

  /** A plan of the form itself, for commands; null for one inside a row, or none. */
  const wholePlans = new Map();
  function wholePlanFor(key) {
    const meta = buildingPlans.find(
      (candidate) => candidate.repeatablesByNodeKey.floors.preferredKey === key
    );
    const path = [{ repeatableKey: key }];
    if (!meta || !definition(path)) return null;
    if (!wholePlans.has(key)) {
      const plan = createWholePlan({
        meta,
        words: buildingPlanOptions,
        evaluator: planEvaluator,
        readValues: () => state(root).values,
        readFloors: () => (root.row.repeatable[key] ||= []),
        writeFloors: async (floors) => {
          root.row.repeatable[key] = floors;
          root.handle.dataChanged();
          await refreshCommitted();
        },
      });
      wholePlans.set(key, { meta, path, ...plan });
    }
    return wholePlans.get(key);
  }

  function planPath(entry) {
    return entry.path.slice(entry.buildingPlan.floorPath.length - 1);
  }
  /** Whether a row is one the plan draws or keeps itself, not one in a list its author added. */
  const planLists = new Set(
    buildingPlans.flatMap((meta) => meta.repeatables.map(({ preferredKey }) => preferredKey))
  );
  const isPlanRow = (path) => planLists.has(path.at(-1).repeatableKey);
  function attachBuildingPlan(entry) {
    // An author's own row is edited as any row; the plan takes it with what it is of.
    if (!isPlanRow(entry.path)) return;
    const parent = owner(parentPath(entry.path));
    if (parent?.buildingPlan) entry.buildingPlan = parent.buildingPlan;
    else {
      const meta = buildingPlans.find(
        (candidate) =>
          candidate.repeatablesByNodeKey.floors.preferredKey === entry.path.at(-1)?.repeatableKey
      );
      if (!meta) return;
      const floorsKey = meta.repeatablesByNodeKey.floors.preferredKey;
      entry.buildingPlan = {
        meta,
        floorPath: entry.path,
        editor: createBuildingPlanEditor({
          meta,
          ...buildingPlanOptions,
          record: {
            values: {},
            repeatable: { [floorsKey]: entry.kind === 'new' ? [] : [clone(entry.row)] },
          },
        }),
      };
    }
    const { editor } = entry.buildingPlan;
    const opened = editor.openRow({
      path: planPath(entry),
      scopeId: entry.scopeId,
      parentScopeId: parent?.buildingPlan === entry.buildingPlan ? parent.scopeId : null,
      row: entry.row,
    });
    if (opened.status !== 'opened')
      throw Object.assign(new TypeError(opened.issues[0]?.message), { issues: opened.issues });
    entry.row = opened.row;
    Object.assign(entry.engine.getState().values, clone(opened.row.values));
  }

  function distributeBuildingPlan(bridge) {
    const floor = owner(bridge.floorPath);
    if (!floor || !bridge.editor.hasEditor(floor.scopeId)) return;
    const row = resolveBuildingPlanRow(bridge.editor.getRecord(), bridge.floorPath.slice(-1));
    if (!row) return;
    const children = [...entries.values()].filter(
      (entry) => entry.buildingPlan === bridge && bridge.editor.hasEditor(entry.scopeId)
    );
    const staged = stageCanvasFloor(
      bridge.floorPath,
      { ...floor.row, ...state(floor) },
      row,
      children
        .filter((entry) => entry !== floor)
        .map((entry) => ({ path: entry.path, row: { ...entry.row, ...state(entry) } }))
    );
    for (const planned of staged.editors) {
      const entry = children.find((candidate) => samePath(candidate.path, planned.path));
      Object.assign(entry.engine.getState().values, clone(planned.row.values));
      entry.row.repeatable = clone(planned.row.repeatable);
      entry.handle?.dataChanged();
    }
    coordinator.changed();
  }

  function queueBuildingPlanQuestions(entry, result) {
    for (const operation of result.uiOperations || [])
      presentations.push({
        ...clone(operation),
        scopeId: entry.scopeId,
        instancePath: clone(entry.path),
        buildingPlan: true,
      });
  }
  async function updateBuildingPlan(
    entry,
    row = { ...entry.row, ...state(entry) },
    completion = {}
  ) {
    if (!entry.buildingPlan) return null;
    const result = entry.buildingPlan.editor.completeRow(entry.scopeId, row, completion);
    queueBuildingPlanQuestions(entry, result);
    if (result.status === 'applied') {
      await entry.buildingPlan.editor.evaluate(planEvaluator, state(root).values);
      distributeBuildingPlan(entry.buildingPlan);
    } else if (!['draft', 'invalid', 'pending', 'unchanged'].includes(result.status)) {
      const previous = resolveBuildingPlanRow(
        entry.buildingPlan.editor.getRecord(),
        planPath(entry)
      );
      if (previous) Object.assign(entry.engine.getState().values, clone(previous.values));
    }
    return result;
  }

  return {
    buildingPlans,
    buildingPlanOptions,
    planEvaluator,
    stageCanvasFloor,
    wholePlanFor,
    planPath,
    isPlanRow,
    attachBuildingPlan,
    distributeBuildingPlan,
    queueBuildingPlanQuestions,
    updateBuildingPlan,
  };
}
