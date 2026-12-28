import { authoredFields } from './authored-fields.js';

/**
 * Has what reads a field by its data name read it by the new one. Its key stays, since records are
 * stored by it, and so does what names the field by its key.
 * @param {ReturnType<import('./field-references.js').findFieldReferences>} references as they were found
 *   before the field was renamed
 * @param {object} field with its new name
 * @returns {string[]} the path of each that was changed
 */
export const renameReferences = (references, field) => [
  ...new Set(references.filter(({ rename }) => rename(field)).map(({ path }) => path)),
];

/**
 * Where the code of the events still has the old name of a field as a text by itself. A name in a
 * variable, or one that is compared, isn't followed: it can as well be something else.
 * @param {object} form after all was changed
 * @param {{ index: number, from: string, to: string }[]} renamed `index`: the operation's
 * @returns {object[]} a warning for each
 */
export function oldNamesInEvents(form, renamed) {
  const code = form.events?.code ?? '';
  const names = new Set(authoredFields(form).map(({ data_name: name }) => name));
  return renamed
    .filter(({ from }) => from && !names.has(from))
    .filter(({ from }) => ["'", '"', '`'].some((quote) => code.includes(quote + from + quote)))
    .map(({ index, from, to }) => ({
      code: 'old_name_in_events',
      severity: 'warning',
      source: 'form-events',
      operationIndex: index,
      symbol: from,
      message: `The events still have '${from}' as a text. If it is the field, which is '${to}' now, change it there.`,
    }));
}
