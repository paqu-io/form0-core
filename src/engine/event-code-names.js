import { parse } from 'acorn';
import { collectFreeReferences } from '../utilities/free-references.js';
import { getEventInfo } from './event-registry.js';

// The builtins that take a field or repeatable name as text, and that argument's position.
const NAMED_ARGUMENT = { ON: 1, OFF: 1, SETVALUE: 0 };

/** A string written as is ('room', "room" or `room`), with the place of its text in the code. */
function writtenText(node) {
  if (
    node?.type === 'Literal' &&
    typeof node.value === 'string' &&
    node.raw.slice(1, -1) === node.value
  )
    return { value: node.value, start: node.start + 1, end: node.end - 1 };
  if (node?.type === 'TemplateLiteral' && node.expressions.length === 0) {
    const [quasi] = node.quasis;
    if (quasi.value.raw === quasi.value.cooked)
      return { value: quasi.value.cooked, start: quasi.start, end: quasi.end };
  }
  return null;
}

/**
 * @typedef {Object} EventCodeName
 * @property {string} name The name as written, without `$`.
 * @property {'field' | 'repeatable'} kind
 * @property {'$' | 'ON' | 'OFF' | 'SETVALUE'} via
 * @property {number} start Where the name starts in the code.
 * @property {number} end
 * @property {boolean} [shorthand] A `$name` written as an object's shorthand property.
 */

/**
 * The names a form's events code uses as written (step 6, 2, 2026-12-12): free `$field`
 * references, the target of ON and OFF when their event type is written as text (field events
 * name a field, repeatable events a repeatable section), and the field SETVALUE names as text.
 * Names built while the code runs, and builtins shadowed by a local name, are left out.
 * @param {string} code
 * @returns {EventCodeName[] | null} null when the code doesn't parse.
 */
export function listEventCodeNames(code) {
  if (typeof code !== 'string' || !code.trim()) return [];
  let syntax;
  try {
    // Event code is a Function body, as event-source.js reads it.
    syntax = parse(code, { ecmaVersion: 'latest', sourceType: 'commonjs' });
  } catch {
    return null;
  }
  const names = [];
  for (const { node, parent, key } of collectFreeReferences(syntax)) {
    if (node.name.startsWith('$') && node.name.length > 1) {
      names.push({
        name: node.name.slice(1),
        kind: 'field',
        via: '$',
        start: node.start + 1,
        end: node.end,
        shorthand: parent?.type === 'Property' && parent.shorthand,
      });
      continue;
    }
    if (!Object.hasOwn(NAMED_ARGUMENT, node.name)) continue;
    if (parent?.type !== 'CallExpression' || key !== 'callee') continue;
    let kind = 'field';
    if (node.name !== 'SETVALUE') {
      const type = writtenText(parent.arguments[0]);
      const category = type && getEventInfo(type.value).category;
      if (category !== 'field' && category !== 'repeatable') continue;
      kind = category;
    }
    const target = writtenText(parent.arguments[NAMED_ARGUMENT[node.name]]);
    if (target)
      names.push({
        name: target.value,
        kind,
        via: node.name,
        start: target.start,
        end: target.end,
      });
  }
  return names.sort((a, b) => a.start - b.start);
}

/**
 * The names a form has for its events: its fields (repeatable sections included, for `$`) and
 * its repeatable sections. With `plans: false`, a building plan's own rows are left out.
 * @returns {{fields: Set<string>, repeatables: Set<string>}}
 */
export function eventFormNames(form, { plans = true } = {}) {
  const fields = new Set();
  const repeatables = new Set();
  const visit = (elements) => {
    for (const element of Array.isArray(elements) ? elements : []) {
      if (!element || typeof element !== 'object') continue;
      const name = typeof element.data_name === 'string' ? element.data_name : null;
      if (name && element.type === 'RepeatableSection') repeatables.add(name);
      if (name && !['Section', 'BuildingPlanSection'].includes(element.type)) fields.add(name);
      if (element.type === 'BuildingPlanSection' && !plans) continue;
      visit(element.elements);
    }
  };
  visit(form?.elements);
  for (const extra of [form?.status_field, form?.title_field])
    if (typeof extra?.data_name === 'string') fields.add(extra.data_name);
  return { fields, repeatables };
}

const MESSAGES = {
  $: (name) => `Form events read $${name}, a field this form doesn't have.`,
  field: (name, via) => `${via}() names "${name}", a field this form doesn't have.`,
  repeatable: (name, via) =>
    `${via}() names "${name}", a repeatable section this form doesn't have.`,
  written: (name) =>
    `SETVALUE() names "${name}", a field the building plan writes; events can't set it.`,
};

/**
 * Names in the events code that the form doesn't have, and SETVALUE on a field the plan writes.
 * @param {string} code
 * @param {{fields: Set<string>, repeatables: Set<string>}} known
 * @param {Map<string, string>} [written] Fields the plan writes, by name, with the name to show.
 * @returns {Array<{code: string, name: string, via: string, start: number, end: number, message: string}>}
 */
export function findEventNameIssues(code, known, written = new Map()) {
  const issues = [];
  const seen = new Set();
  for (const entry of listEventCodeNames(code) || []) {
    let issue = null;
    if (entry.via === 'SETVALUE' && written.has(entry.name))
      issue = { code: 'plan_written_field', message: MESSAGES.written(written.get(entry.name)) };
    else if (!(entry.kind === 'repeatable' ? known.repeatables : known.fields).has(entry.name))
      issue = {
        code: 'unknown_name',
        message:
          entry.via === '$' ? MESSAGES.$(entry.name) : MESSAGES[entry.kind](entry.name, entry.via),
      };
    if (!issue || seen.has(issue.message)) continue;
    seen.add(issue.message);
    issues.push({ ...issue, name: entry.name, via: entry.via, start: entry.start, end: entry.end });
  }
  return issues;
}

/**
 * Warn once, when a form loads, about the names its events code uses that the form doesn't have
 * (an ON target, a SETVALUE field or a `$` reference; today such a handler never runs or reads
 * nothing, without a word), and about SETVALUE on a field the plan writes.
 */
export function reportEventCodeNames({ form, written, warningSystem }) {
  for (const issue of findEventNameIssues(form?.events?.code, eventFormNames(form), written))
    warningSystem.emitWarning({
      type: 'EVENT_CODE_WARNING',
      reason: issue.code,
      severity: 'warning',
      message: issue.message,
      suggestion:
        issue.code === 'plan_written_field'
          ? 'The building plan computes this field; set the fields people answer instead.'
          : 'Use a data name from the form; in a building plan, the names in its node_overrides or its system fields.',
      executionContext: { type: 'event', eventType: 'initialization', fieldName: null },
      fieldContext: { name: issue.name, via: issue.via },
    });
}
