/**
 * The text of a plan's number field while it is typed in (2026-12-30). The form is told a value at
 * each key and gives it back rounded, or written another way: a field that showed that at once
 * wrote over what was being typed (62.55 became 635). So the text stays as typed until the field is
 * left; the web and mobile keep it with these two.
 * @typedef {{ text: string, value: unknown, sent: (number | null)[], unread: boolean }} FieldDraft
 *   `value`: the field's value it was last checked against; `sent`: the values the form was told
 *   and hasn't answered yet; `unread`: the text can't be read, the value is the last one that could
 */

/**
 * What a key press does.
 * @param {string} text the field's whole text now
 * @param {{ value: number | null | undefined, draft?: FieldDraft | null,
 *   read: (text: string) => number | null | undefined }} field `value`: before the key; `read`:
 *   the presentation's `readField`, undefined for what can't be read
 * @returns {{ draft: FieldDraft, value: number | null, changed: boolean }} `changed`: `value` is
 *   to be given to the form
 */
export function typeInBuildingPlanField(text, { value, draft = null, read }) {
  const typed = read(text);
  const unread = typed === undefined;
  const sent = draft?.sent ?? [];
  const last = sent.length ? sent[sent.length - 1] : (value ?? null);
  const changed = !unread && typed !== last;
  return {
    draft: { text, value, sent: changed ? [...sent, typed] : sent, unread },
    value: unread ? last : typed,
    changed,
  };
}

/**
 * The typed text once the field's value may have changed: kept for the values it gave (keys can be
 * faster than the form, which then answers one after the other), given up for one that came from
 * elsewhere, a reset or an event's.
 * @param {FieldDraft | null} draft
 * @param {number | null | undefined} value the field's value now
 * @returns {FieldDraft | null}
 */
export function keepsBuildingPlanFieldDraft(draft, value) {
  if (!draft || Object.is(draft.value ?? null, value ?? null)) return draft;
  const { sent } = draft;
  if (!sent.length) return null;
  const answered = sent.indexOf(value ?? null);
  return { ...draft, value, sent: sent.slice(answered < 0 ? 1 : answered + 1) };
}
