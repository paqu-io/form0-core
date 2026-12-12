import { normalizeFieldValue } from '../utilities/field-value-normalization.js';

const TYPED_FIELDS = ['TextField', 'NumericField'];
const CHOICE_FIELDS = ['SingleChoiceField', 'MultiChoiceField'];

/** A choice's Other text, or null when it has no Other answer. */
function otherText(value) {
  return Array.isArray(value?.other) && value.other.length
    ? value.other.map((entry) => entry?.label ?? '').join('\n')
    : null;
}

/**
 * Whether a changed field of a plan entry is still being typed: a text or number field, or a
 * choice whose Other text changed (found with the 3b hand test, 2026-12-12: every key in an Other
 * box saved the whole plan, and the entry lost the letters typed meanwhile). `completeRow` waits
 * for these (`draft`) until the field is left or the entry is saved; a picked option, Other
 * included, saves at once.
 *
 * @param {{type: string, field: object, dataName: string}} field The entry's field.
 * @param {object} row The entry's row as edited.
 * @param {object} initialRow The row as last saved to the plan.
 * @returns {boolean}
 */
export function stillTyping(field, row, initialRow) {
  if (TYPED_FIELDS.includes(field.type)) return true;
  if (!CHOICE_FIELDS.includes(field.type)) return false;
  const typed = otherText(normalizeFieldValue(field.field, row.values?.[field.dataName]));
  const saved = otherText(normalizeFieldValue(field.field, initialRow.values?.[field.dataName]));
  return typed !== null && typed !== (saved ?? '');
}
