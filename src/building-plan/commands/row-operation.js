import { getDefaultValue } from '../../engine/form-engine.js';
import { generateUuidV7 } from '../../utilities/uuid.js';
import { refusalError, said } from '../refusal-words.js';
import { answersPlace, checkedValues } from './answer-operations.js';
import { ROW_KINDS } from './element-rows.js';
import { whatStops } from './element-fields.js';
import { findElement } from './find-element.js';
import { inOrder, ownLists, ownerOf, rowsOperation, storedName } from './own-rows.js';

/**
 * `add_row`: a row in a list the form's author added to an element, or to another row. It is there at
 * once, like all that is drawn, and `undo` takes it back.
 */
export function addRowOperation({ list: name, element, values = {} }, context) {
  const found = findElement(context.plan, element, ROW_KINDS);
  const at = answersPlace({ element }, [], context);
  const lists = ownLists(at.node.fields);
  const list = lists.find(({ originalDataName }) => originalDataName === name);
  if (!list)
    throw refusalError('unknown_list', said('There is no list {list} here.', { list: name }), {
      list: name,
      lists: lists.map(({ originalDataName }) => originalDataName),
    });
  if (whatStops(list, { values: at.values, row: at.row, meta: context.meta }))
    throw refusalError(
      'hidden_field',
      said('{field} does not apply here: the form does not show it.', { field: name }),
      { field: name }
    );
  const place = { node: { fields: list.children || [] }, values: at.values, row: { values: {} } };
  const answers = checkedValues(place, values, context);
  // What a row opened on the screen starts with.
  const defaults = place.node.fields
    .filter(({ field }) => field.default_value != null)
    .map(({ originalDataName, field }) => [
      originalDataName,
      getDefaultValue(field) ?? field.default_value,
    ]);
  const given = answers.map(({ entry, value }) => [entry.originalDataName, value]);
  const row = {
    id: generateUuidV7(),
    values: inOrder(place.node.fields, Object.fromEntries([...defaults, ...given])),
    repeatable: {},
  };
  const { owner, trail } = found.own ?? { owner: ownerOf(found, list), trail: [] };
  const way = [...trail, { list: storedName(list) }];
  return rowsOperation(found.floor, owner, way, (rows) => [...rows, row]);
}
