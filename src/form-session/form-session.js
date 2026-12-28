import { createRecordEvaluator } from '../engine/record-evaluator.js';
import { generateUuidV7 } from '../utilities/uuid.js';
import { copyEventData } from './event-session.js';
import { detailsToKeep, withKeptDetails } from './record-details.js';
import { createRecordEditor } from './record-editor.js';
import { restoreRecord } from './restore-record.js';
import { rowKey } from './row-key.js';
import { serializeRecord } from './serialize-record.js';

/**
 * One form being filled in without a screen: the same engine, events, questions and saving as the
 * form in a browser (`record-editor.js`), one request after the other. Knows no command.
 *
 * @param {object} options
 * @param {object} options.schema with its building plan expanded
 * @param {object | null} [options.record] a saved one, or a draft, to go on with
 * @param {{ values: object, repeatable: object } | null} [options.state] the answers and rows of another
 *   session's `state()`, to go on with those: on a form that was changed meanwhile. `record` is then what
 *   was last saved, if anything was. It opens as a record that is there, and runs no save.
 * @param {string} [options.locale]
 */
export async function createFormSession({ schema, record = null, state: live = null, locale }) {
  const begun = () => {
    if (live) return copyEventData({ values: live.values, repeatable: live.repeatable });
    return record ? restoreRecord(schema, record) : { values: {}, repeatable: {} };
  };
  const editor = createRecordEditor({
    schema,
    initialState: begun(),
    configuration: { lifecycle: true, recordKind: record || live ? 'existing' : 'new' },
    // A draft is prepared as a saved record is, not as the raw values a browser keeps.
    draftsAsRecords: true,
    recordOptions: {
      ...(record ? detailsToKeep(record) : {}),
      mainRecordId: record?.id ?? generateUuidV7(),
    },
    serializeRecord: (state, options) => serializeRecord(schema, state, options, true),
    locale,
  });
  const evaluator = createRecordEvaluator({ schema, diagnostics: { console: false } });
  const questions = new Map();
  let notices = [];
  let state = null;
  let scopes = [];
  let running = Promise.resolve();
  let planProblems = [];

  /** Keeps what a reply of the session brings: the form, its open rows, questions and alerts. */
  function receive(result) {
    if (result.state) ({ state, scopes } = result);
    for (const { scopeId } of result.retiredScopes ?? [])
      for (const [id, question] of questions)
        if (question.scopeId === scopeId) questions.delete(id);
    for (const { operation, params, scopeId, instancePath } of result.presentations ?? []) {
      if (operation === 'MESSAGEBOX')
        questions.set(params.requestId, { ...params, scopeId, instancePath });
      else notices.push({ title: params.title, message: params.message });
    }
    return result;
  }

  const inTurn = (work) => {
    const done = running.then(work);
    running = done.catch(() => {});
    return done;
  };
  const at = (path) => scopes.find((scope) => rowKey(scope.instancePath) === rowKey(path));
  const send = (action, more = {}, scope = at([])) => {
    const { scopeId, instancePath } = scope;
    const request = { scopeId, instancePath, action, ...more };
    return inTurn(async () => receive(copyEventData(await editor.command(request))));
  };
  const opened = await editor.ready;
  const started = receive({
    ...(await editor.command({ action: 'inspect', instancePath: [] })),
    ...opened,
  });

  return {
    /** What the form's own code did wrong while it opened. */
    issues: started.issues ?? [],
    state: () => state,
    /** The question to answer next, or null. */
    question: (id) => (id == null ? questions.values().next().value : questions.get(id)) ?? null,
    /** The alerts since this was last asked. */
    takeNotices() {
      const taken = notices;
      notices = [];
      return taken;
    },
    /** The rows being edited, outermost first: where each is. */
    openPaths: () =>
      scopes
        .map(({ instancePath }) => instancePath)
        .filter((path) => path.length)
        .sort((a, b) => a.length - b.length),
    /** Answers a field of the form, or of the open row at `path`. */
    update: (name, value, path = []) =>
      send('update', { fieldKey: name, values: { [name]: value } }, at(path)),
    /** Opens a row that is there, or a new one with what it starts with. */
    openRow: (path, row = null) =>
      send(
        'open-row',
        { parentScopeId: at(path.slice(0, -1))?.scopeId, ...(row && { row, recordKind: 'new' }) },
        { instancePath: path }
      ),
    /** Puts an open row in the form, checked as the form's own Save does. */
    acceptRow: (path) => send('accept-row', { intent: 'submit' }, at(path)),
    cancelRow: (path) => send('cancel', {}, at(path)),
    removeRow: (path) => send('remove-row', { affectedPath: path }, at(path.slice(0, -1))),
    /**
     * Runs a command on the building plan whose floors are in the list `planKey`.
     * @param {string} planKey
     * @param {{ command: string }} planCommand
     * @param {object} [planHost] how its host draws
     * @returns {Promise<{ answer?: object, issues: object[], undoSteps?: number }>} the plan's answer,
     *   with how many of its edits can then be undone, or why there is none
     */
    async plan(planKey, planCommand, planHost) {
      const request = { planKey, planCommand, planHost };
      const result = await send('building-plan-command', request);
      if (!result.planAnswer) return { issues: result.issues };
      planProblems = result.planProblems;
      return { answer: result.planAnswer, issues: [], undoSteps: result.planUndoSteps };
    },
    /** What stopped the plan from being saved after its last command. */
    planProblems: () => planProblems,
    /** The elements that the plan's rows at `paths` are about, by the ids its commands take. */
    planElements: async (planKey, paths) =>
      (await send('building-plan-elements', { planKey, paths })).planElements ?? [],
    /** A question is answered once, even when what follows from it fails. */
    reply(id, response) {
      const question = questions.get(id);
      questions.delete(id);
      return send('ui-response', { requestId: id, response }, question);
    },
    /** All that stops the record from being saved now, in the form's order; runs no event. */
    async problems() {
      const { values, repeatable } = state;
      const checked = await evaluator.prepareSubmission(
        { values, repeatable },
        { intent: 'draft' }
      );
      return checked.validationSummary?.orderedIssues ?? [];
    },
    /**
     * Prepares the record as the form's own Save does, and hands it to `writeRecord`.
     * @param {(record: object) => Promise<void>} writeRecord
     * @param {{ draft?: boolean }} [options] `draft`: unfinished, so whatever is left to fix
     * @returns {Promise<object>} the preparation: `eligible` when the record was written
     */
    async save(writeRecord, { draft = false } = {}) {
      const prepared = await send('prepare', { intent: draft ? 'draft' : 'submit' });
      if (!prepared.eligible) return prepared;
      const write = (saved) =>
        writeRecord({ ...withKeptDetails(saved, record, schema.form), draft });
      const { issues = [] } = await inTurn(() => editor.persist(prepared.preparationId, write));
      return issues.length ? { ...prepared, eligible: false, issues } : prepared;
    },
    dispose: () => editor.dispose(),
  };
}
