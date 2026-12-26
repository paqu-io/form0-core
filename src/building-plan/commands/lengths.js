import { parseBuildingPlanLength } from '../length-text.js';

/**
 * Lengths given to a command (2026-12-26): a number is metres, whatever units the form shows; a
 * text carries its own unit ("4.2 m", "420 cm", "12' 6\"", "12 ft 6 in"), so that nobody converts by
 * hand. One without a unit is no length: "12" would be metres in one form and feet in the next. A
 * metric text is rounded to the millimetre, feet and inches to the sixteenth of an inch, as the
 * canvas rounds what is typed on it.
 */

const METRIC = /\d[.,]?\s*(?:mm|cm|m)$/i;
const IMPERIAL = /['"’′‘`”″“]/;

/** Feet and inches written as words, by their marks, as the canvas's parser takes them. */
const withMarks = (text) =>
  text
    .replace(/\s*(?:feet|foot|ft)\.?(?=[\s\d-]|$)/i, "'")
    .replace(/\s*(?:inches|inch|in)\.?$/i, '"');

/**
 * @param {unknown} value a number of metres, or a text with its unit
 * @returns {unknown} metres; anything that is no length as it was given
 */
export function readLength(value) {
  if (typeof value !== 'string') return value;
  const [, sign, size] = /^\s*([-−+]?)\s*(.*?)\s*$/s.exec(value);
  const text = withMarks(size);
  const system = METRIC.test(text) ? 'si' : IMPERIAL.test(text) ? 'imperial' : null;
  if (!system) return value;
  const { value: metres } = parseBuildingPlanLength(text, { measurementSystem: system });
  if (metres === undefined) return value;
  return metres !== 0 && ['-', '−'].includes(sign) ? -metres : metres;
}

const eachLength = (value) =>
  value !== null && typeof value === 'object' && !Array.isArray(value)
    ? Object.fromEntries(Object.entries(value).map(([key, part]) => [key, readLength(part)]))
    : value;

/** How each type of argument that holds lengths is read (`definitions.js`). */
const READ = {
  length: readLength,
  point: eachLength,
  rectangle: eachLength,
  corners: (value) => (Array.isArray(value) ? value.map(eachLength) : value),
};

/** A command with its lengths in metres. Those in `values` are read by their fields. */
export function withMetres(definition, command) {
  const read = { ...command };
  for (const { name, type } of definition.arguments)
    if (READ[type] && Object.hasOwn(command, name)) read[name] = READ[type](command[name]);
  return read;
}
