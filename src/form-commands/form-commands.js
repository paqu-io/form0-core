import { createFieldAnswers } from './answer-fields.js';
import { argumentIssues, refuseGiven } from './check-command.js';
import { formChanges, NO_CHANGES, shortChanges, withDrawn } from './form-changes.js';
import { readFormFields } from './form-fields.js';
import { readFormPlan } from './form-plan.js';
import { createProblemWords, firstProblems } from './form-problems.js';
import { createFormView, isInside } from './form-records.js';
import { inspectForm, overviewOf } from './inspect-form.js';
import { createPlanCommands } from './plan-commands.js';
import { commandsFor, LISTED_KINDS } from './plan-definitions.js';
import { createIssueWords, formIssue, refusal } from './refusals.js';
import { createRowCommands } from './row-commands.js';
import { createUnsavedChanges } from './unsaved-changes.js';

/** They leave everything as it is, whatever is open. */
const READS = new Set(['inspect', 'draw']);
/** What the session itself refuses, rather than the form's own code. */
const NOT_POSSIBLE = new Set([
  'invalid_target',
  'invalid_request',
  'editor_already_open',
  'scope_closed',
  'readonly_scope',
  'readonly_field',
  'building_plan_failed',
]);

/**
 * Commands on a form being filled in (2026-12-26): each is plain data (`{ command: 'set', values }`,
 * listed in its `definitions`), and so is its answer, in the shape of the plan's
 * (`building-plan/commands/`), whose commands it passes on. A host turns what is typed, or an AI's
 * tool call, into one and shows the answer.
 *
 * An answer: `status` (`applied`; `unchanged`: nothing to do, or only read; `refused`: nothing was
 * done, `issues` say why; `needs_answer`: `question` is open), `created` and `removed` (rows),
 * `changed` (the answers of the form and of each row, before and after), `shown` and `hidden`
 * (fields, sections and lists asked now, or no longer), `notices` (the form's own alerts),
 * `issues`, `question`, `row` (the innermost open one, or null), `problems` (how many things stop
 * that row from being saved, or the form when none is open), and what `inspect` read. The plan's
 * elements are in `created`, `changed` and `removed` too, by their `kind`, in metres, and `edit` is
 * the command whose edit `undo` took back or `redo` made again. **A form's
 * question comes after its answer is kept**, unlike the plan's: with `needs_answer`, what is in
 * `changed` is done.
 *
 * @param {object} options
 * @param {object} options.schema with its building plan expanded
 * @param {object} options.session `createFormSession`'s
 * @param {object} options.store where the host keeps records
 * @param {(record: object, place: *) => Promise<void>} options.store.write keeps one, checked and
 *   with its rows; a draft says so (`draft`)
 * @param {(command: object) => *} [options.store.place] where this `save` goes, asked before
 *   anything is done and told in the answer (`saved`); it throws a refusal (an error with its
 *   `issues`, each with a `code` and a `message`) for a place that can't be
 * @param {object[]} [options.store.takes] what `save` takes for that, such as a file, as definitions
 * @param {string} [options.locale] the language of the issues
 * @param {{ columns?: number, markOf?: Function }} [options.picture] how `draw` shows the plan here:
 *   how many characters fit in a line, and what each element goes by (`markOf({ kind, id })`); a
 *   number of its own, listed with it, if not given
 * @param {boolean} [options.hasUnsaved] the session goes on with another's answers (its `state`), and
 *   those weren't all saved
 */
export function createRecordCommands(options) {
  const { schema, session, store, locale = 'en', picture, hasUnsaved = false } = options;
  const form = readFormFields(schema.form);
  const plan = readFormPlan(schema, form.plan);
  const definitions = commandsFor(plan, store.takes);
  const worded = createIssueWords(locale);
  const view = createFormView({ form, session });
  const wordProblems = createProblemWords(schema);
  const unsavedChanges = createUnsavedChanges({ form, plan, view, hasUnsaved });
  let running = Promise.resolve();
  let last = null;

  /** What the session refused, or the form's own code got wrong. */
  const sessionIssues = ({ issues = [], notificationIssues = [] }) =>
    [...issues, ...notificationIssues].map(({ code, message }) =>
      formIssue(NOT_POSSIBLE.has(code) ? 'not_possible' : 'form_failed', { reason: message })
    );
  const drawing = createPlanCommands({ plan, session, view, sessionIssues, picture });
  const question = () => {
    const asked = session.question();
    if (!asked) return drawing.question();
    const { requestId, title, message, buttons, input } = asked;
    return { id: requestId, title, message, choices: buttons, input: input === true };
  };
  /** What stops the open row from being saved, or else the form. */
  async function problemsHere() {
    const { path } = view.here() ?? { path: [] };
    const found = await session.problems();
    return found.filter(({ instancePath = [] }) => isInside(instancePath, path));
  }
  /** Those, as they are told, with the plan's own when no row is open; or an element's only. */
  async function toFix(found, about = null) {
    const inPlan = found.filter(drawing.isInPlan);
    const others = found.filter((finding) => !inPlan.includes(finding));
    const ofPlan = view.here() ? [] : await drawing.problems(inPlan, about);
    return about == null ? [...wordProblems(others, session.state()), ...ofPlan] : ofPlan;
  }
  async function answer(command, status, more = {}) {
    const here = view.here();
    const said = Object.fromEntries(
      ['issues', 'toFix'].flatMap((list) => (more[list] ? [[list, more[list].map(worded)]] : []))
    );
    return {
      command: command?.command ?? null,
      status,
      ...NO_CHANGES,
      notices: session.takeNotices(),
      issues: [],
      ...more,
      ...said,
      question: question(),
      row: here && { id: here.id, list: here.list },
      problems: (await problemsHere()).length + (here ? 0 : drawing.problemCount()),
    };
  }

  /** What a command did, from the form before and after it. */
  function settle(command, before, { issues = [], stopped = false, ...more } = {}) {
    const after = view.now();
    const changes = formChanges(form, before, after);
    const opened = after.open.length > before.open.length;
    const didNothing = Object.values(changes).every((list) => !list.length) && !opened;
    let status = 'applied';
    if (question()) status = 'needs_answer';
    else if (didNothing && !more.saved && !more.closed) status = stopped ? 'refused' : 'unchanged';
    return answer(command, status, { ...changes, issues, ...more });
  }
  /** The form or a row that wasn't saved: why, and what its own code did or asks meanwhile. */
  async function unsaved(command, before, result) {
    const found = await toFix(result.validationSummary?.orderedIssues ?? []);
    const issues = [...sessionIssues(result), ...firstProblems(found)];
    const settled = await settle(command, before, { issues });
    return settled.question ? settled : { ...settled, status: 'refused' };
  }

  const context = { form, session, view, question, settle, sessionIssues, unsaved };
  const fields = createFieldAnswers(context);
  const rows = createRowCommands({ ...context, fields, drawing, draw });

  async function set(command, values) {
    const answers = fields.check(values);
    const before = view.now();
    return settle(command, before, await fields.fill(answers));
  }

  /** One of the plan's commands; the form can work out something of its own from the plan. */
  async function draw(command, asked = command) {
    const before = view.now();
    const { status, id, edit, issues, created, changed, removed } = await drawing.run(asked);
    return answer(command, status, {
      ...formChanges(form, before, view.now()),
      issues,
      ...(id ? { id } : {}),
      ...(edit ? { edit } : {}),
      drawn: { created, changed, removed },
    });
  }

  /** `set` and `clear`: in the form and its open rows, or in an element of the plan. */
  function setIn(command, values) {
    const { element, anchor, room } = command;
    if (element == null) {
      refuseGiven(command, ['anchor', 'room']);
      return set(command, values);
    }
    if (view.now().rows.some(({ id }) => id === element))
      throw refusal(formIssue('open_to_set', {}, { row: element }));
    return draw(command, { command: 'set', element, values, anchor, room });
  }

  async function reply(command) {
    if (!session.question() && drawing.question())
      return draw({ ...command, question: command.question ?? drawing.question().id });
    const asked = session.question(command.question);
    if (!asked) throw refusal(formIssue('no_question'));
    const { requestId, buttons, input } = asked;
    const choice = buttons.find(({ id }) => id === command.choice);
    if (!choice && command.choice !== 'cancel') {
      const choices = buttons.map(({ id }) => id);
      const params = { choices: choices.join(', ') };
      throw refusal(formIssue('unknown_choice', params, { choices }));
    }
    if (choice && input && command.text == null) throw refusal(formIssue('missing_text'));
    if (command.text != null && !(choice && input)) throw refusal(formIssue('no_text'));
    const before = view.now();
    const response = choice ? { value: choice.id, input: command.text } : { cancelled: true };
    const issues = sessionIssues(await session.reply(requestId, response));
    return settle(command, before, { issues, stopped: issues.length > 0 });
  }

  async function save(command) {
    const here = view.here();
    if (here) {
      const { id, list } = here;
      throw refusal(formIssue('row_open', { list }, { row: id, list }));
    }
    const draft = command.draft === true;
    const place = (await store.place?.(command)) ?? true;
    // Its fields' own problems stop the form's save; these, as a floor's save in the browser.
    if (!draft && drawing.problemCount())
      throw refusal(...firstProblems(await toFix(await problemsHere())));
    const before = view.now();
    const result = await session.save((record) => store.write(record, place), { draft });
    if (!result.eligible) return unsaved(command, before, result);
    unsavedChanges.saved();
    return settle(command, before, { saved: place, ...(draft ? { draft } : {}) });
  }

  const isOfForm = (name) =>
    [form.fields, form.sections, form.lists].some((named) => named.has(name)) ||
    view.now().rows.some(({ id }) => id === name);
  const read = (command) =>
    inspectForm(command, { form, plan, title: schema.form.name, now: view.now(), last });
  async function inspect(command) {
    const { what, name } = command;
    if (what !== 'fields') refuseGiven(command, ['room']);
    else if (isOfForm(name)) throw refusal(formIssue('fields_of_form', { name }, { name }));
    if (what === 'problems')
      return answer(command, 'unchanged', { toFix: await toFix(await problemsHere(), name) });
    const isOfPlan =
      ['floors', 'plan', 'fields'].includes(what) ||
      what in LISTED_KINDS ||
      (plan && name === plan.section.name) ||
      (!what && drawing.hasList(name)) ||
      drawing.names(name);
    if (isOfPlan) return answer(command, 'unchanged', await drawing.inspect(command));
    if (what !== 'last' || !last?.drawn) return answer(command, 'unchanged', read(command));
    const drawn = (await drawing.inspect({ what })).last;
    return answer(command, 'unchanged', { last: withDrawn(last, drawn) });
  }

  const RUN = {
    inspect,
    set: (command) => setIn(command, command.values),
    clear: (command) => setIn(command, { [command.field]: null }),
    ...rows,
    answer: reply,
    save,
  };

  async function execute(command) {
    const definition = definitions.find(({ name }) => name === command?.command);
    if (!definition) {
      const commands = definitions.map(({ name }) => name);
      const params = { command: String(command?.command ?? '') };
      throw refusal(formIssue('unknown_command', params, { commands }));
    }
    // The plan checks what its own commands take.
    const issues = definition.plan ? [] : argumentIssues(definition, command);
    if (issues.length) throw refusal(...issues);
    if (command.command === 'draw') {
      const { status, issues, drawing: drawn } = await drawing.draw(command);
      return answer(command, status, { issues, ...(drawn && { drawing: drawn }) });
    }
    if (question() && !READS.has(command.command) && command.command !== 'answer')
      return answer(command, 'needs_answer', { issues: [formIssue('answer_first')] });
    return definition.plan ? draw(command) : RUN[command.command](command);
  }

  const inTurn = (work) => {
    const run = running.then(work);
    running = run.catch(() => {});
    return run;
  };

  return {
    definitions,
    form,
    plan,
    question,
    /** The rows of the form and those that are open, as `createFormView`'s. */
    now: view.now,
    /** Whether something was answered or drawn since the form was opened or last saved. */
    hasUnsavedChanges: unsavedChanges.exist,
    /** How many edits of the plan `undo` can take back now: what is drawn, never an answer. */
    undoSteps: () => inTurn(drawing.undoSteps),
    /** The form as it opens: its sections and lists in short, and what its own code said or asked. */
    open: () =>
      inTurn(async () => {
        const issues = [...sessionIssues(session), ...(await drawing.start())];
        const status = question() ? 'needs_answer' : 'unchanged';
        unsavedChanges.opened();
        return answer(null, status, { overview: overviewOf(read({}).outline), issues });
      }),
    /** An answer of the host's own, about the form as it is: to a line it can't read, to `help`. */
    tell: (command, status, more) => inTurn(() => answer(command, status, more)),
    /** What is wrong with what a command of the host's own takes, by its definition. */
    check: (definition, command) => argumentIssues(definition, command).map(worded),
    /** Runs a command after those before it; a mistake in the command is an answer too. */
    run: (command) =>
      inTurn(async () => {
        const full = await execute(command).catch((error) => {
          if (!error.issues) throw error;
          return answer(command, 'refused', { issues: error.issues });
        });
        if (READS.has(command?.command)) return full;
        const { created, changed, removed, shown, hidden, drawn, ...rest } = full;
        const { status } = full;
        const all = { created, changed, removed, shown, hidden };
        last = { command: full.command, status, ...all, ...(drawn ? { drawn: true } : {}) };
        const named = {
          fields: [command?.field, ...Object.keys(command?.values ?? {})],
          row: rest.closed?.id ?? rest.row?.id,
        };
        return withDrawn({ ...rest, ...shortChanges(all, named) }, drawn);
      }),
  };
}
