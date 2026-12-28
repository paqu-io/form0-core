import { normalizeFieldValue } from '../../utilities/field-value-normalization.js';
import { equalValue, planIssue } from '../model.js';
import { refusalError, said } from '../refusal-words.js';
import { swingFieldsOf } from '../opening-swing.js';
import { wallChildForType } from '../wall-children.js';
import { ROW_KINDS, elementRow, rowOperation } from './element-rows.js';
import { followsAnother, whatStops } from './element-fields.js';
import { checkedAnswers, namedField } from './field-answers.js';
import { findElement, seenFrom, sidesOf } from './find-element.js';

/**
 * `set` and `reset`: an element's answers, by the names of its fields. One command for a room's
 * name, a wall's thickness, a floor's lintel band, a door's hinge side or a question the form's
 * author added, since each is a field of the element's row.
 */

/** A list of issues as one refusal. */
const refuseAll = (issues) => Object.assign(new Error(issues[0].message), { issues });

/** An opening's fields that are one thing seen from a room and another from the next. */
const seenFromASide = ({ type }) => [wallChildForType(type).offset, ...swingFieldsOf(type)];

/**
 * The element with the row its answers are in. A door on a wall two rooms share is read where the
 * wall is; the fields that differ by room (`bySide`) need the `room` it is seen from.
 */
export function answersPlace({ element: id, room }, names, context) {
  const found = seenFrom(context.plan, findElement(context.plan, id, ROW_KINDS), id, room);
  const { opening, face } = found;
  if (!opening || face) return { ...elementRow(found, context), bySide: [] };
  const seen = seenFromASide(opening);
  const sides = sidesOf(
    found,
    names.find((name) => seen.includes(name))
  );
  const reference = sides.find((side) => side.face.bindings[0].side === 1) ?? sides[0];
  const bySide = sides.length > 1 ? seen : [];
  return { ...elementRow({ ...found, ...reference }, context), bySide };
}

/** Which side of a wall stays when its thickness changes. */
const anchored = (operation, anchor) =>
  anchor ? { ...operation, thicknessAnchor: anchor } : operation;

/** The answers are these already: no edit, and no step to undo. */
const nothingToDo = ({ floorId, floor }) => ({
  type: 'batch',
  operations: [],
  floorId: floorId ?? floor.id,
});

/**
 * Answers checked against their fields and what the form asks with them, as core keeps them.
 * @throws a refusal with every one that is wrong
 */
export function checkedValues({ node, values: known, row }, given, { meta }) {
  const { answers, issues } = checkedAnswers(node, given);
  const edited = Object.fromEntries(answers.map(({ entry, value }) => [entry.dataName, value]));
  // As the form would stand with these answers: one may show the field of the next.
  const form = { values: { ...known, ...edited }, row, meta };
  for (const { entry } of answers) {
    const stop = whatStops(entry, form);
    if (!stop) continue;
    const field = entry.originalDataName;
    const text = stop.hidden
      ? said('{field} does not apply here: the form does not show it.', { field })
      : said('{field} can only be read here.', { field });
    issues.push(
      planIssue(stop.hidden ? 'hidden_field' : 'readonly_field', text, null, {
        field,
        dependsOn: stop.reads,
      })
    );
  }
  if (issues.length) throw refuseAll(issues);
  return answers;
}

export function setOperation({ element, values, anchor, room }, context) {
  const at = answersPlace({ element, room }, Object.keys(values), context);
  const answers = checkedValues(at, values, context);
  const isNew = ({ entry, value }) =>
    !equalValue(normalizeFieldValue(entry.field, at.row.values[entry.dataName] ?? null), value);
  if (!answers.some(isNew)) return nothingToDo(at);
  const edited = Object.fromEntries(answers.map(({ entry, value }) => [entry.dataName, value]));
  return anchored(rowOperation(at, { values: edited }, context), anchor);
}

export function resetOperation({ element, field, anchor }, context) {
  // What differs by room follows nothing, whichever room it is.
  const at = answersPlace({ element }, [], context);
  const { entry, issue } = namedField(at.node, field);
  if (issue) throw refuseAll([issue]);
  const follows = followsAnother(entry, at.path, context);
  if (follows == null)
    throw refusalError(
      'nothing_to_follow',
      said('{field} follows no other answer, so it can’t be reset.', { field }),
      { field }
    );
  if (follows) return nothingToDo(at);
  return anchored(rowOperation(at, { reset: [entry.dataName] }, context), anchor);
}
