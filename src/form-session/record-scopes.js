import { WarningSystem } from '../engine/warning-system.js';
import { normalizeFieldValue } from '../utilities/field-value-normalization.js';
import { generateUuidV7 } from '../utilities/uuid.js';
import { copyEventData as clone, eventDataSignature } from './event-session.js';
import { applyClearedFieldUpdates, applyRecordState } from './record-coordinator.js';
import { samePath } from './row-paths.js';
import { scopeSummary } from './scope-summary.js';

/** A scope's state, by field. */
export const maps = ['values', 'errors', 'visible', 'required', 'read_only'];
const pick = (values, names) =>
  Object.fromEntries(
    names.filter((name) => Object.hasOwn(values || {}, name)).map((name) => [name, values[name]])
  );

/**
 * The scopes of a record being edited: the record itself (`root`) and each row that is open, with an
 * engine of its own.
 * @param {object} context `createRecordEditor`'s
 * @param {object} context.payloads `createPayloads`'
 * @param {(entry: object) => Promise<object | null>} context.completeInPlan takes what an event
 *   changed in a row of the building plan into the plan
 */
export function createRecordScopes({
  schema,
  initialState,
  configuration,
  evaluationOptions,
  createEngine,
  metadata,
  coordinator,
  dispatcher,
  presentations,
  payloads,
  completeInPlan,
}) {
  const entries = new Map();
  const retired = [];
  let alive = true;
  const rootNames = [...metadata.fieldOwnership]
    .filter(([, field]) => field.parentPath.length === 0)
    .map(([name]) => name);
  if (schema.form?.status_field?.data_name) rootNames.push(schema.form.status_field.data_name);
  const root = makeEntry(
    [],
    rootNames,
    null,
    { values: pick(initialState.values, rootNames), repeatable: initialState.repeatable || {} },
    configuration.recordKind
  );

  async function refreshCommitted() {
    await root.engine.eval();
    coordinator.changed();
  }
  function state(entry) {
    const current = entry.engine.getState();
    return clone({
      ...Object.fromEntries(
        maps.map((key) => [
          key,
          pick(
            current[key],
            key === 'values' || key === 'errors' ? entry.names : entry.conditionNames
          ),
        ])
      ),
      repeatable: clone(entry.row.repeatable || {}),
    });
  }
  function find(path, scopeId) {
    const entry = scopeId
      ? entries.get(scopeId)
      : [...entries.values()].find((item) => samePath(item.path, path));
    if (!entry || !samePath(entry.path, path) || !entry.active || !alive) return null;
    if (entry.path.some((part) => part.identity === 'position') && scopeId !== entry.scopeId)
      return null;
    return entry;
  }
  function definition(path) {
    const keys = path.map((part) => part.repeatableKey);
    return [...metadata.repeatableSectionTree.values()].find(
      (info) =>
        info.currentPath.length === keys.length &&
        info.currentPath.every((key, index) => key === keys[index])
    );
  }
  function owner(path) {
    if (!path.length) return root;
    return [...entries.values()].find((entry) => samePath(entry.path, path));
  }
  function rowsFor(path) {
    let row = root.row;
    for (let index = 0; index < path.length; index++) {
      const part = path[index];
      const opened = owner(path.slice(0, index + 1));
      const rows = row.repeatable?.[part.repeatableKey] || [];
      const selected =
        part.identity === 'id'
          ? rows.find((item) => (item.id ?? item.record_id) === part.instanceId)
          : rows[part.index];
      if (!selected && !opened) return null;
      row = opened?.row || selected;
    }
    return row;
  }
  function makeEntry(path, names, fieldKey, row, kind) {
    // Containers own conditions in their containing record; nested rows have separate maps.
    const conditionNames = new Set(names);
    const visit = (elements) => {
      for (const field of elements || []) {
        conditionNames.add(field.data_name);
        if (field.type === 'Section' || field.type === 'BuildingPlanSection') visit(field.elements);
      }
    };
    visit(path.length ? definition(path)?.field.elements : schema.form?.elements);
    const entry = {
      scopeId: generateUuidV7(),
      path: clone(path),
      names,
      conditionNames: [...conditionNames],
      fieldKey,
      row: clone(row),
      kind,
      active: true,
      findings: [],
      diagnostics: [],
    };
    const ancestors = {};
    for (const candidate of entries.values())
      if (
        candidate.path.length < path.length &&
        samePath(candidate.path, path.slice(0, candidate.path.length))
      )
        Object.assign(ancestors, state(candidate).values);
    const warnings = new WarningSystem({
      enableConsoleWarnings: false,
      enableCollection: true,
      throttleMs: 0,
    });
    entry.warnings = warnings;
    entry.engine = createEngine({
      schema,
      ...evaluationOptions,
      mode: configuration.readonly ? 'readonly' : 'edit',
      initialValues: { ...ancestors, ...entry.row.values },
      eventScope: { instancePath: entry.path },
      diagnostics: { console: false },
      warningSystem: warnings,
      onDiagnostics: (snapshot) => {
        entry.diagnostics = snapshot
          .filter((finding) => names.includes(finding.fieldName))
          .map((finding) => ({
            ...finding,
            context: { ...finding.context, instancePath: clone(entry.path) },
          }));
      },
    });
    entries.set(entry.scopeId, entry);
    entry.release = coordinator.bind(path, {
      canEdit: () => !configuration.readonly,
      read: () => ({ ...entry.row, ...state(entry) }),
      apply: async (snapshot) => {
        applyRecordState(entry.engine, snapshot);
        entry.row.repeatable = clone(snapshot.repeatable || {});
      },
    });
    entry.engine.recordCoordinator = coordinator;
    // The existing engine owns events. Evaluation always has accepted record context.
    const scalarEval = entry.engine.eval.bind(entry.engine);
    entry.engine.eval = () => {
      if (!coordinator.hasCollections()) {
        scalarEval();
        entry.pending = Promise.resolve();
        return entry.pending;
      }
      const capturedRepeatable = entry.row.repeatable;
      const pending = coordinator
        .evaluate(path, { interactionMode: configuration.readonly ? 'readonly' : 'edit' })
        .then((result) => {
          if (
            !entry.active ||
            entry.pending !== pending ||
            (result.clearedFields?.length && entry.row.repeatable !== capturedRepeatable)
          )
            return;
          if (result.status !== 'evaluated')
            throw new Error(result.issues?.[0]?.message || 'Scope evaluation failed.');
          const updated = applyClearedFieldUpdates(
            { ...result.state, repeatable: entry.row.repeatable || {} },
            result.clearedFields,
            path
          );
          applyRecordState(entry.engine, updated);
          entry.row.repeatable = updated.repeatable;
          entry.diagnostics = result.diagnostics || [];
        });
      entry.pending = pending;
      return pending;
    };
    const read = async () => {
      await entry.pending;
      return state(entry);
    };
    const adapter = {
      recordCoordinator: coordinator,
      isCurrent: () => alive && entry.active && entries.get(entry.scopeId) === entry,
      readableValues: () => state(entry).values,
      refreshReads: async (values) => Object.assign(entry.engine.getState().values, clone(values)),
      settle: read,
      read,
      snapshot: () => state(entry),
      trigger: (type, key, data) =>
        configuration.lifecycle || ['load-record', 'change'].includes(type)
          ? entry.engine.triggerDetailed(type, key, data)
          : { operations: [], validationIssues: [], issues: [] },
      async process(operations, _meta, isCurrent) {
        if (!isCurrent()) throw new Error('Editor has ended.');
        const updates = {};
        for (const operation of operations) {
          if (operation.operation !== 'SETVALUE') continue;
          const { fieldDataName, valueToSet } = operation.params;
          if (!names.includes(fieldDataName))
            throw new TypeError('Operation targets another scope.');
          const field =
            metadata.fieldOwnership.get(fieldDataName)?.field ||
            (fieldDataName === schema.form.status_field?.data_name
              ? schema.form.status_field
              : null);
          updates[fieldDataName] = normalizeFieldValue(field, valueToSet);
        }
        if (Object.keys(updates).length) {
          // Core commits the complete preflighted batch and calls this entry's scoped evaluator.
          entry.engine.setValues(updates);
          await entry.pending;
          const planResult = await completeInPlan(entry);
          if (planResult?.issues.length) throw new TypeError(planResult.issues[0].message);
          entry.handle?.dataChanged();
          if (!entry.path.length) coordinator.changed();
        }
        for (const operation of operations) {
          if (['ALERT', 'MESSAGEBOX'].includes(operation.operation))
            presentations.push({
              ...clone(operation),
              scopeId: entry.scopeId,
              instancePath: clone(entry.path),
            });
          else if (operation.operation !== 'SETVALUE')
            throw new Error('Unsupported operation: ' + operation.operation);
        }
      },
      validate: (snapshot) => scopeSummary(entry, snapshot),
      dataSignature: () =>
        eventDataSignature({ values: state(entry).values, repeatable: entry.row.repeatable }),
      canEdit: () => !configuration.readonly,
      onValidation: (findings) => {
        entry.findings = clone(findings);
      },
      endScope: () => {
        if (!entry.active) return;
        entry.engine.cancelUIRequests?.();
        entry.active = false;
        entry.release?.();
        entries.delete(entry.scopeId);
        retired.push({ scopeId: entry.scopeId, instancePath: clone(entry.path) });
      },
      serialize: (snapshot, intent, validationSummary) =>
        payloads.serialize(entry, snapshot, intent, validationSummary),
    };
    entry.processOperations = adapter.process;
    entry.handle = dispatcher.register({
      scopeId: entry.scopeId,
      instancePath: entry.path,
      fieldKey,
      adapter,
    });
    return entry;
  }

  return {
    entries,
    root,
    /** The scopes that ended since the last answer. */
    retired,
    makeEntry,
    refreshCommitted,
    state,
    find,
    definition,
    owner,
    rowsFor,
    isAlive: () => alive,
    end: () => void (alive = false),
  };
}
