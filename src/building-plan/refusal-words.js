import { formatBuildingPlanLength } from './length-text.js';
import { normalizeBuildingPlanLocale } from './presentation.js';
import { buildingPlanQuestionWords } from './question-words.js';
import { roomPart, sayRoomName } from './room-names.js';
import { fillSentence } from './sentence-fill.js';
import { wallChildForType } from './wall-children.js';

/**
 * The words of a refusal (refusals unit, aligned 2026-12-16). A refusal keeps its English
 * `message`; one that names something or gives a value also carries its sentence (`text`, with
 * {placeholders}) and the parts it names (`params`), plain data, so core says it again in the
 * plan's language and the form's units where issues leave it (the session, the record session,
 * the editor, the canvas controller, the plan's problems). `derive/` and the commands need no
 * locale: they say it in English (`said`), and a sentence without parts is its own key. The
 * sentences are in `refusal-texts-{fr,it,es}.js`; names and values as the questions give them
 * (G33): "Une porte", "Poutre B#1", rooms by their name, a thickness as its field shows it, a
 * distance as the canvas writes lengths.
 */

export { roomPart };

/** A door, window or beam, by what names it: its label, its band, its type. */
export function openingPart(element) {
  const type = wallChildForType(element?.type)?.type || element?.type;
  const key = type === 'beam' ? 'wall_beam_label' : `${type}_label`;
  const values = {};
  if (element?.values?.[key] != null) values[key] = element.values[key];
  if (element?.values?.wall_beam_band) values.wall_beam_band = element.values.wall_beam_band;
  return { kind: 'opening', type, values };
}

/** The words parts fall back on, each translated (`tests/building-plan-refusal-texts.test.js`). */
export const REFUSAL_PART_WORDS = Object.freeze([
  'This wall',
  'This portion',
  'The next portion',
  'unknown',
]);

/** A wall by its label; without one, `fallback` ("This wall", "This portion"). */
export const wallPart = (label, fallback = 'This wall') => ({
  kind: 'wall',
  label: label || null,
  fallback,
});

/** A value of `property` in metres, as its field shows it; null reads "unknown". */
export const valuePart = (value, property) => ({ kind: 'value', value, property });

/** A distance in metres, as the canvas writes lengths. */
export const lengthPart = (metres) => ({ kind: 'length', metres });

/** Several parts as one list ("Door 1, Door 2 and Window 1"). */
export const listPart = (items) => ({ kind: 'list', items });

const capital = (text, start, language) =>
  text &&
  (start ? text[0].toLocaleUpperCase(language) : text[0].toLocaleLowerCase(language)) +
    text.slice(1);

/**
 * Says issues in a language and units: each issue's sentence translated, its parts worded.
 * @param {{ locale?: string, measurementSystem?: 'si' | 'imperial' }} [speech]
 */
export function buildingPlanIssueWords({ locale = 'en', measurementSystem = 'si' } = {}) {
  const language = normalizeBuildingPlanLocale(locale);
  const words = buildingPlanQuestionWords({ locale, measurementSystem });
  const { t, say } = words;
  const generic = new Set([say('A door'), say('A window'), say('A beam')]);
  // A name made up for what has none starts a sentence in capitals, else in lower case.
  const part = (value, start) => {
    if (value == null || typeof value !== 'object') return String(value ?? '');
    if (value.kind === 'opening') {
      const name = words.opening(value);
      return generic.has(name) ? capital(name, start, locale) : name;
    }
    if (value.kind === 'wall') return value.label || capital(t(value.fallback), start, locale);
    if (value.kind === 'room') return sayRoomName(value, t);
    if (value.kind === 'value')
      return value.value == null ? t('unknown') : words.value(value.value, value.property);
    if (value.kind === 'length')
      return formatBuildingPlanLength(value.metres, { measurementSystem, locale, unit: true });
    if (value.kind === 'list')
      return words.list(value.items.map((item, index) => part(item, start && index === 0)));
    return String(value);
  };
  /** A sentence (`text`) in the plan's language, its parts worded. */
  const sentence = (text, params) => {
    const translated = t(text);
    if (!params) return translated;
    return fillSentence(
      translated,
      (name, start) => (name in params ? part(params[name], start) : undefined),
      language
    );
  };
  const issue = (entry) => {
    if (!entry || typeof entry.message !== 'string') return entry;
    const text = entry.text ?? entry.message;
    const message = sentence(text, entry.params);
    if (message === entry.message) return entry;
    return { ...entry, message, text };
  };
  return {
    sentence,
    /** Issues (or problems) in the plan's language; anything else as it is. */
    issues: (list) => (Array.isArray(list) ? list.map(issue) : list),
    /** A problem: its message, and its elements' names. */
    problem: (entry) => ({
      ...issue(entry),
      elements: (entry.elements || []).map((element) =>
        element.part ? { ...element, name: part(element.part, true) } : element
      ),
    }),
  };
}

const ENGLISH = buildingPlanIssueWords();

/**
 * A refusal's sentence in English, with what it names: spread into an issue (or passed as the
 * message to `refusalError` or `planIssue`).
 * @param {string} text the English sentence, its parts as {placeholders}
 * @param {Record<string, unknown>} params the parts
 * @returns {{ message: string, text: string, params: Record<string, unknown> }}
 */
export function said(text, params) {
  return { message: ENGLISH.sentence(text, params), text, params };
}

/**
 * The Error a refused command throws: its issue's code, message (a sentence or `said`'s), and
 * details.
 */
export function refusalError(code, message, details = {}) {
  const words = typeof message === 'string' ? { message } : message;
  return Object.assign(new Error(words.message), { issues: [{ code, ...words, ...details }] });
}
