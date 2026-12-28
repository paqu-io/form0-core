import { resolveBuildingPlanRow } from '../building-plan/transactions.js';
import { createRecordEvaluator } from '../engine/record-evaluator.js';
import { copyEventData as clone } from './event-session.js';
import { samePath } from './row-paths.js';

/**
 * The answer to every request: its result with the whole record as it is now, open rows in it, and
 * what is to be shown since the last one.
 * @param {object} context `createRecordEditor`'s, with its `scopes`
 * @returns {(result?: object) => Promise<object>}
 */
export function createSessionAnswer({
  schema,
  configuration,
  evaluationOptions,
  onResolveHiddenValue,
  coordinator,
  presentations,
  scopes,
}) {
  const { entries, root, retired, state, definition } = scopes;
  const presentationEvaluator = createRecordEvaluator({
    schema,
    ...evaluationOptions,
    diagnostics: { console: false },
  });

  return async function response(result = { status: 'completed', issues: [] }) {
    const visible = state(root);
    const drafts = [...entries.values()]
      .filter((entry) => entry.path.length)
      .sort((a, b) => a.path.length - b.path.length);
    for (const entry of drafts) {
      let node = visible;
      for (const [index, part] of entry.path.entries()) {
        const rows = (node.repeatable[part.repeatableKey] ||= []);
        let rowIndex =
          part.identity === 'id'
            ? rows.findIndex((row) => (row.id ?? row.record_id) === part.instanceId)
            : part.index;
        if (rowIndex < 0) rowIndex = rows.length;
        if (index === entry.path.length - 1)
          rows[rowIndex] = { ...clone(entry.row), ...state(entry) };
        node = rows[rowIndex];
      }
    }
    // Closed rows have no event engine. Derive disposable presentation maps from
    // their accepted values, without opening editors or refreshing calculations.
    const presentRows = async (node, path = []) => {
      for (const [key, rows] of Object.entries(node.repeatable || {})) {
        for (const [index, row] of rows.entries()) {
          const id = row.id ?? row.record_id ?? null;
          // Keep malformed records inspectable; their existing edit/remove path
          // reports ambiguous IDs. Presentation must not retire the whole session.
          if (id != null && rows.filter((item) => (item.id ?? item.record_id) === id).length > 1)
            continue;
          const rowPath = [
            ...path,
            {
              repeatableKey: key,
              instanceId: id,
              index,
              identity: id == null ? 'position' : 'id',
            },
          ];
          if (!definition(rowPath)) continue;
          if (!drafts.some((entry) => samePath(entry.path, rowPath))) {
            const evaluated = await presentationEvaluator.evaluateScope(visible, {
              instancePath: rowPath,
              interactionMode: 'readonly',
            });
            if (evaluated.status !== 'evaluated')
              throw new Error(evaluated.issues?.[0]?.message || 'Row presentation failed.');
            for (const key of ['visible', 'required', 'read_only'])
              row[key] = clone(evaluated.state[key]);
          }
          await presentRows(row, rowPath);
        }
      }
    };
    await presentRows(visible);
    return {
      ...clone(result),
      persistedFreshness: coordinator.freshness(),
      hiddenValueRecoveryAvailable:
        typeof onResolveHiddenValue === 'function' && !configuration.readonly,
      state: visible,
      ...(drafts.length ? { committedState: state(root) } : {}),
      diagnostics: [...entries.values()].flatMap((entry) => clone(entry.diagnostics)),
      warnings: [...entries.values()].flatMap((entry) =>
        entry.warnings.getCollectedWarnings().filter((w) => w.context?.type !== 'calculation')
      ),
      customValidation: [...entries.values()].flatMap((entry) => clone(entry.findings)),
      scopes: [...entries.values()].map((entry) => ({
        scopeId: entry.scopeId,
        instancePath: clone(entry.path),
        recordKind: entry.kind,
      })),
      planHistory: [
        ...new Set([...entries.values()].map((entry) => entry.buildingPlan).filter(Boolean)),
      ].map((bridge) => ({ instancePath: bridge.floorPath, ...bridge.editor.getState() })),
      // Field engines retain uncompleted input. Canvas consumers need the accepted
      // floor transaction, whose properties and geometry have settled together.
      planRecords: [
        ...new Set([...entries.values()].map((entry) => entry.buildingPlan).filter(Boolean)),
      ].map((bridge) => ({
        instancePath: clone(bridge.floorPath),
        row: resolveBuildingPlanRow(bridge.editor.getRecord(), bridge.floorPath.slice(-1)),
      })),
      presentations: presentations.splice(0),
      retiredScopes: retired.splice(0),
    };
  };
}
