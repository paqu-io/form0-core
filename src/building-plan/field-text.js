import { convertBuildingPlanValue, buildingPlanDisplayUnit } from './display-units.js';
import {
  buildingPlanDecimalSign,
  formatBuildingPlanLength,
  lengthWithMarks,
  parseBuildingPlanLength,
} from './length-text.js';

/**
 * A measure as the plan's own number fields write it and read it (2026-12-30). In a form in feet
 * and inches a length is what the drawing shows, `8' 10"`, and a thickness is inches, `4 7/8"`; in
 * metres, and for an area, it is a plain number in the field's unit. The plan's questions write a
 * value the same way (`question-words.js`), so it reads as its field does.
 */

const IMPERIAL = { measurementSystem: 'imperial' };
const EXAMPLES = { length: `8' 6"`, thickness: `4 1/2"` };
// A number on its own, without a mark or a unit.
const BARE = /^[^a-z'"’′‘`”″“]+$/i;
const NUMBER = /^(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i;

/**
 * Whether a measure is written in feet and inches, or in inches: text, not a number.
 * @param {'length' | 'thickness' | 'area' | null} measure
 * @param {'si' | 'imperial'} measurementSystem
 */
export const readsInFeet = (measure, measurementSystem) =>
  measurementSystem === 'imperial' && Object.hasOwn(EXAMPLES, measure ?? '');

/** A length written as a field in feet and inches takes it, for the host's message. */
export const feetExample = (measure) => EXAMPLES[measure];

/** Metres in feet and inches, a thickness in inches alone. */
export const feetText = (metres, measure) =>
  formatBuildingPlanLength(metres, { ...IMPERIAL, feet: measure !== 'thickness' });

/** A decimal as the parser takes it: "4,875" and ".5" are 4.875 and 0.5. */
const withPoint = (text) =>
  text.replace(/(\d),(?=\d|$)/g, '$1.').replace(/(^|[^\d.,])[.,](?=\d)/g, '$10.');

/**
 * What a field shows at rest.
 * @param {unknown} value metres (square metres); null while there is none
 * @param {'length' | 'thickness' | 'area'} measure
 * @param {'si' | 'imperial'} measurementSystem
 * @returns {string}
 */
export function measureText(value, measure, measurementSystem) {
  if (value === null || value === undefined || value === '') return '';
  if (typeof value !== 'number' || !Number.isFinite(value)) return String(value);
  if (readsInFeet(measure, measurementSystem)) return feetText(value, measure);
  const { factor, decimals } = buildingPlanDisplayUnit(measurementSystem, measure);
  return String(Number(convertBuildingPlanValue(value, factor).toFixed(decimals)));
}

/**
 * The value a field's text stands for.
 * @param {string} text
 * @param {'length' | 'thickness' | 'area'} measure
 * @param {'si' | 'imperial'} measurementSystem
 * @returns {number | null | undefined} metres (square metres), a length in feet and inches rounded
 *   as on the drawing; null for no value ("", "-"); undefined for what can't be read
 */
export function readMeasure(text, measure, measurementSystem) {
  const [, sign, size] = /^\s*([-−+]?)\s*(.*?)\s*$/s.exec(String(text ?? ''));
  if (!size) return null;
  const metres = readsInFeet(measure, measurementSystem)
    ? readFeet(size, measure)
    : readNumber(size, buildingPlanDisplayUnit(measurementSystem, measure).factor);
  return metres && ['-', '−'].includes(sign) ? -metres : metres;
}

function readFeet(size, measure) {
  const text = withPoint(lengthWithMarks(size));
  // Bare inches, as the label says: "4 7/8" is 4 7/8", where the drawing would read feet.
  const inches = measure === 'thickness' && BARE.test(text);
  return parseBuildingPlanLength(inches ? `${text}"` : text, IMPERIAL).value;
}

function readNumber(size, factor) {
  const plain = size.replace(',', '.');
  if (plain === '.') return null;
  return NUMBER.test(plain) ? convertBuildingPlanValue(Number(plain), 1 / factor) : undefined;
}

/**
 * A measure in a sentence, with its unit: `8' 10"`, "2,7 m", "161.5 ft²".
 * @param {number} value
 * @param {'length' | 'thickness' | 'area'} measure
 * @param {{ measurementSystem?: 'si' | 'imperial', locale?: string }} [options]
 */
export function measureInWords(value, measure, { measurementSystem = 'si', locale = 'en' } = {}) {
  const text = measureText(value, measure, measurementSystem);
  if (readsInFeet(measure, measurementSystem)) return text;
  const { unit } = buildingPlanDisplayUnit(measurementSystem, measure);
  return `${text.replace('.', buildingPlanDecimalSign(locale))} ${unit}`;
}
