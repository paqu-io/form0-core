import { generateUuidV7 } from '../../utilities/uuid.js';
import { openingCutQuestion } from '../opening-cut-question.js';
import { planIssue } from '../model.js';
import { buildingPlanTranslator } from '../presentation.js';
import { buildingPlanIssueWords, refusalError, said } from '../refusal-words.js';
import { shortAnswer } from './answer-summary.js';
import { argumentIssues } from './command-arguments.js';
import { BUILDING_PLAN_COMMANDS, planCommand } from './definitions.js';
import { seenIssue } from './find-element.js';
import { drawPlan } from './draw-plan.js';
import { inspectPlan } from './inspect.js';
import { withMetres } from './lengths.js';
import { operationFor } from './operations.js';
import { planChanges } from './plan-changes.js';

export { BUILDING_PLAN_COMMANDS };

/** What the edit made, by its own id, which stays whatever changes around it; a free wall's, by the one its room has for it. */
const madeBy = ({ created, createdFace }) => (created ? { id: (createdFace ?? created).id } : {});

const lastOf = ({ command, status, id, created, changed, removed, issues }) => ({
  command,
  status,
  ...(id ? { id } : {}),
  created,
  changed,
  removed,
  issues,
});

const NOTHING = { created: [], changed: [], removed: [] };
const CUT = 'opening_cut_requires_confirmation';

/**
 * Commands on a building plan (2026-12-26): each is plain data (`{ command: 'add_room', rectangle }`,
 * listed in `BUILDING_PLAN_COMMANDS`), run on the host's own editor, the one its canvas and rows
 * use. A host turns what is typed, or an AI's tool call, into one, and shows the answer:
 *
 * - `status`: `applied`; `unchanged` (nothing to do, or only read); `refused` (nothing was done,
 *   `issues` say why); `needs_answer` (nothing is done until `question` is answered with `answer`);
 * - `id`: what the command made, for the next one;
 * - `edit`: the command whose edit `undo` took back or `redo` made again; none for an edit made
 *   elsewhere (on the canvas);
 * - `created`, `changed`, `removed`: the elements the edit touched (`plan-changes.js`), never the
 *   whole plan; many that changed alike are one entry with their `count` (`answer-summary.js`), and
 *   `inspect last` has them all;
 * - `issues`: `{ code, message, ... }`, in the plan's language and units; one that many elements
 *   share has their `count`;
 * - `question`: the one that is open, `{ id, title, message, choices: [{ id, label }], input }`, or
 *   null; reading the plan, or an answer it doesn't have, leaves it open;
 * - `revision`: the plan's, after the command; and what `inspect` read, or `draw` drew (`drawing`).
 *
 * @param {object} options
 * @param {object} options.editor `createBuildingPlanEditor`'s, or a host's session that has its
 *   `getSnapshot`, `getRecord`, `getState` and `isUIRequestCurrent`, and its `preview`, `apply`,
 *   `undo`, `redo` and `resolveUIRequest`, which may return promises
 * @param {object} [options.meta] the plan's metadata; the editor's own
 * @param {(floorId: string | null) => string | null} [options.scopeId] the open entry an edit of
 *   this floor belongs to, as the canvas's `scopeId`
 * @param {string} [options.locale]
 * @param {'si' | 'imperial'} [options.measurementSystem] the units of refusals and questions
 */
export function createBuildingPlanCommands({
  editor,
  meta = editor.meta,
  scopeId = () => null,
  locale = 'en',
  measurementSystem = 'si',
  createId = generateUuidV7,
}) {
  const t = buildingPlanTranslator(locale);
  const words = buildingPlanIssueWords({ locale, measurementSystem });
  // The question open, with what continues when it is answered.
  let open = null;
  let running = Promise.resolve();
  // The last command's answer in full; reading the plan leaves it.
  let last = null;

  const answer = (command, status, more = {}) => ({
    command: command?.command ?? null,
    status,
    ...NOTHING,
    issues: [],
    question: open?.question ?? null,
    ...more,
    revision: editor.getState().revision,
  });
  const refused = (command, issues) => {
    const plan = editor.getSnapshot();
    const seen = (issues || []).map((issue) => seenIssue(plan, issue));
    return answer(command, 'refused', { issues: words.issues(seen) });
  };
  const asking = (command, issues = []) =>
    answer(command, 'needs_answer', { issues: words.issues(issues) });

  /** A door or window the edit would cut: core's question, asked as the canvas asks it (G34). */
  async function askCut(command, operation, cut, options) {
    const confirmed = { ...operation, removeOpeningIds: cut.openingIds };
    const removing = await editor.preview(confirmed, options);
    if (removing.status !== 'ready') return refused(command, removing.issues);
    const { title, message, buttons } = openingCutQuestion({
      cut,
      current: editor.getSnapshot(),
      candidate: removing.snapshot,
      locale,
    });
    const { revision } = editor.getState();
    open = {
      question: { id: createId(), title, message, choices: buttons, input: false },
      isCurrent: () => editor.getState().revision === revision,
      reply: (choice) =>
        choice === 'cancel' ? { status: 'unchanged' } : editor.apply(confirmed, options),
      command,
      operation: confirmed,
      options,
    };
    return asking(command);
  }

  /** What an edit's result means for whoever gave the command; `before`: the plan it began on. */
  async function settle(result, { command, operation, options, before }) {
    const cut = result.issues?.find((issue) => issue.code === CUT);
    if (cut && !operation?.removeOpeningIds) return askCut(command, operation, cut, options);
    if (result.status === 'pending') {
      const { requestId, title, message, buttons, input } = result.uiOperations[0].params;
      open = {
        question: { id: requestId, title, message, choices: buttons, input: input === true },
        isCurrent: () => editor.isUIRequestCurrent(requestId),
        reply: (choice, text) =>
          editor.resolveUIRequest(
            requestId,
            choice === 'cancel' ? { cancelled: true } : { value: choice, input: text }
          ),
        command,
        operation,
        options,
      };
      return asking(command);
    }
    if (result.status === 'unchanged') return answer(command, 'unchanged');
    if (!['applied', 'undone', 'redone'].includes(result.status))
      return refused(command, result.issues);
    // An edit to where things already are: applied, for core, with no changes.
    if (result.changes?.length === 0) return answer(command, 'unchanged');
    const changes = planChanges(before, editor.getSnapshot(), t);
    // Core makes no element for a row: it is what is new.
    const row = command.command === 'add_row' ? changes.created[0] : null;
    return answer(command, 'applied', {
      ...(row ? { id: row.id } : madeBy(result)),
      ...(result.edit ? { edit: result.edit } : {}),
      ...changes,
    });
  }

  async function reply(command) {
    const asked = open;
    const choice = asked.question.choices.find((entry) => entry.id === command.choice);
    if (!choice && command.choice !== 'cancel')
      throw refusalError(
        'unknown_choice',
        said('Answer with one of these: {choices}.', {
          choices: asked.question.choices.map((entry) => entry.id).join(', '),
        })
      );
    if (choice && choice.id !== 'cancel' && asked.question.input && command.text == null)
      throw refusalError('missing_text', 'This question also needs a text.');
    const before = editor.getSnapshot();
    open = null;
    const result = await asked.reply(command.choice, command.text);
    const settled = await settle(result, { ...asked, before });
    return { ...settled, command: command.command };
  }

  /**
   * The entry whose edit `undo` or `redo` takes: the last edit's, whichever floor it is on. With an
   * entry open, an edit made outside it isn't this command's (core refuses): undone, it could take
   * away the floor the entry is about.
   */
  function historyScope(direction, plan) {
    const entries = plan.floors.map((floor) => scopeId(floor.id)).filter((id) => id != null);
    const { undoScopeId, redoScopeId } = editor.getState();
    const owner = direction === 'undo' ? undoScopeId : redoScopeId;
    return entries.length === 0 || entries.includes(owner) ? owner : entries[0];
  }

  async function execute(given, host) {
    const definition = planCommand(given?.command);
    if (!definition)
      throw refusalError(
        'unknown_command',
        said('There is no command {command}.', { command: String(given?.command ?? '') }),
        { commands: BUILDING_PLAN_COMMANDS.map((entry) => entry.name) }
      );
    const command = withMetres(definition, given);
    const issues = argumentIssues(definition, command);
    if (issues.length) return refused(command, issues);
    const before = editor.getSnapshot();
    const speech = { locale, measurementSystem };
    const { scopes = [] } = editor.getState();
    const context = { plan: before, meta, record: editor.getRecord(), scopes, last, speech };
    if (command.command === 'inspect')
      return answer(command, 'unchanged', inspectPlan(command, context, t));
    if (command.command === 'draw')
      return answer(command, 'unchanged', drawPlan(command, context, t, host));
    // An edit made elsewhere since (on the canvas) ends the question, as it ends the canvas's.
    if (open && !open.isCurrent()) open = null;
    if (command.command === 'answer') {
      if (open?.question.id !== command.question)
        throw refusalError('no_question', 'This question is no longer open.');
      return reply(command);
    }
    if (open)
      return asking(command, [planIssue('answer_first', 'Answer the open question first.')]);
    if (command.command === 'undo' || command.command === 'redo') {
      const options = { scopeId: historyScope(command.command, before) };
      return settle(await editor[command.command](options), { command, before });
    }
    const operation = operationFor(command, context);
    const options = { scopeId: scopeId(operation.floorId ?? null), name: command.command };
    const result = await editor.apply(operation, options);
    return settle(result, { command, operation, options, before });
  }

  return {
    definitions: BUILDING_PLAN_COMMANDS,
    /**
     * Runs a command, after those given before it.
     * @param {{ command: string }} command
     * @param {{ columns?: number, markOf?: Function }} [host] how it draws (`draw-plan.js`)
     * @returns {Promise<object>} its answer, above; a mistake in the command is an answer too
     */
    run(command, host) {
      const run = running.then(async () => {
        const full = await execute(command, host).catch((error) => {
          if (!error.issues) throw error;
          return refused(command, error.issues);
        });
        if (!planCommand(command?.command)?.reads) last = lastOf(full);
        return shortAnswer(full, command);
      });
      running = run.catch(() => {});
      return run;
    },
  };
}
