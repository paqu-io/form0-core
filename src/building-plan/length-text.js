/**
 * A length typed on the plan canvas (step 4: T10, T11, 2026-11-30), from text in the plan's units
 * to metres, rounded to what the canvas's lengths can show: the millimetre, or the sixteenth of an
 * inch in imperial (4c-3; it was the centimetre and the eighth). Metres take a point or a comma
 * and an optional m, cm or mm; imperial takes feet and inches as people write them (12' 6",
 * 12'-6", 12 6, 12' 6 1/2", 12' 6½", 150", 12.5 as feet) and metres with a unit. Shared by web and
 * mobile, and by what a laser meter types in keyboard mode. The canvas's lengths are written here
 * too (4c), so a pill's text parses as it reads.
 */

const INCH = 0.0254;
// What a typed length rounds to and a pill can show (4c-3): the millimetre; the sixteenth of an
// inch, the finest mark on a tape.
const MM = 0.001;
const SIXTEENTHS = 16;
// Fraction glyphs, typed or pasted (the pills write fractions as plain text since 4c-3).
const GLYPHS = {
  '⅛': '1/8',
  '¼': '1/4',
  '⅜': '3/8',
  '½': '1/2',
  '⅝': '5/8',
  '¾': '3/4',
  '⅞': '7/8',
};
// A trailing point or comma is the number before it: "0." while 0.85 is being typed (4a hand
// test, 2026-11-30).
const NUMBER = '(\\d+(?:[.,]\\d*)?|[.,]\\d+)';
const DECIMAL = '(\\d+(?:\\.\\d*)?)';
const FRACTION = '(?:(\\d+) ?/ ?(\\d+))';
// 6, 6 1/2 or 1/2: a space parts the inches from their fraction, or 15/16 would be 1 5/16.
const INCH_PART = `(?:${DECIMAL}(?: ${FRACTION})?|${FRACTION})`;
const METRIC = new RegExp(`^${NUMBER} ?(m|cm|mm)?$`);
const METRIC_WITH_UNIT = new RegExp(`^${NUMBER} ?(m|cm|mm)$`);
// 12' 6 1/2", 12'-6", 12' (the inches and the closing mark optional).
const FEET_INCHES = new RegExp(`^${DECIMAL} ?' ?-? ?${INCH_PART}? ?"?$`);
// 6 1/2", 150", 1/2" (the inch mark required).
const INCHES = new RegExp(`^${INCH_PART} ?"$`);
// 12 6 and 12 6 1/2: feet, then inches.
const FEET_THEN_INCHES = new RegExp(`^(\\d+) ${DECIMAL}(?: ${FRACTION})?$`);
const FEET = new RegExp(`^${DECIMAL}$`);
const SCALE = { m: 1, cm: 0.01, mm: 0.001 };

const toNumber = (text) => Number(String(text).replace(',', '.'));
const formats = new Map();
// Rounded through a fixed decimal first, so 1.005 m is 100.5 cm, not 100.49999999999999.
const roundTo = (value, step) => Math.round(Number((value / step).toFixed(9))) * step;

/**
 * Rounds a length in metres to what the canvas can show: the millimetre, or the sixteenth of an
 * inch.
 * @param {number} metres
 * @param {'si' | 'imperial'} [measurementSystem]
 * @param {number} [metricStep] metres: what a metric length is rounded to, when not the millimetre
 * @returns {number} metres, without float noise (to the micron)
 */
export function roundBuildingPlanLength(metres, measurementSystem = 'si', metricStep = MM) {
  const rounded =
    measurementSystem === 'imperial'
      ? roundTo(metres / INCH, 1 / SIXTEENTHS) * INCH
      : roundTo(metres, metricStep);
  return Number(rounded.toFixed(6));
}

/**
 * @param {string} text what was typed
 * @param {{ measurementSystem?: 'si' | 'imperial', locale?: string, metricStep?: number }} [options]
 *   `metricStep`: as `roundBuildingPlanLength` takes it
 * @returns {{ value: number } | { error: 'not_a_length', example: string }} `value` in metres,
 *   rounded; `example`: a length written the way the field takes it, for the host's message
 */
export function parseBuildingPlanLength(
  text,
  { measurementSystem = 'si', locale = 'en', metricStep } = {}
) {
  const imperial = measurementSystem === 'imperial';
  const typed = String(text ?? '')
    .replace(/[⅛¼⅜½⅝¾⅞]/g, (glyph) => ` ${GLYPHS[glyph]}`)
    .replace(/⁄/g, '/')
    .trim()
    .toLowerCase()
    .replace(/[’′‘`]/g, "'")
    .replace(/[”″“]/g, '"')
    .replace(/''/g, '"')
    .replace(/\s+/g, ' ');
  const metres = imperial ? imperialMetres(typed) : metricMetres(typed, METRIC);
  if (!Number.isFinite(metres) || metres < 0)
    return {
      error: 'not_a_length',
      example: imperial ? `12' 6"` : `4${buildingPlanDecimalSign(locale)}20`,
    };
  return { value: roundBuildingPlanLength(metres, measurementSystem, metricStep) };
}

/**
 * Feet and inches written as words, by their marks, as the parser takes them: "12 ft 6 in".
 * @param {string} text
 * @returns {string}
 */
export const lengthWithMarks = (text) =>
  text
    .replace(/\s*(?:feet|foot|ft)\.?(?=[\s\d-]|$)/i, "'")
    .replace(/\s*(?:inches|inch|in)\.?$/i, '"');

/**
 * What a drag lands on when nothing pulls it (4c, C4): the centimetre, or the inch in imperial, at
 * every zoom. Typed values are finer in imperial (the eighth of an inch); an inch is eight of them.
 * @param {'si' | 'imperial'} [measurementSystem]
 * @returns {number} metres
 */
export function buildingPlanLengthStep(measurementSystem = 'si') {
  return measurementSystem === 'imperial' ? INCH : 0.01;
}

/**
 * A length as the canvas shows it (4c, C1, C2; 4c-3): metres with two decimals in the locale's
 * decimal sign, three when there is a millimetre (4.20, 4.205); feet and inches to the sixteenth
 * of an inch, the fraction in plain text as it is typed (12' 6 1/2", 12' 0", 12' 0 5/16", 6 1/2"
 * under a foot, 1/2", 0").
 * @param {number} metres
 * @param {{ measurementSystem?: 'si' | 'imperial', locale?: string, unit?: boolean,
 *   feet?: boolean }} [options] `unit`: metres followed by " m" (feet and inches carry their
 *   marks); `feet`: false for inches alone, as a thickness is written (14", not 1' 2")
 * @returns {string}
 */
export function formatBuildingPlanLength(
  metres,
  { measurementSystem = 'si', locale = 'en', unit = false, feet = true } = {}
) {
  if (measurementSystem === 'imperial') return feetAndInches(metres, feet);
  // Rounded as a typed value is first, so float noise reads the same both ways.
  const text = metricFormat(locale).format(roundBuildingPlanLength(metres));
  return unit ? `${text} m` : text;
}

function feetAndInches(metres, inFeet) {
  const parts = Math.round(Number(((Math.abs(metres) / INCH) * SIXTEENTHS).toFixed(9)));
  const feet = inFeet ? Math.floor(parts / (12 * SIXTEENTHS)) : 0;
  const whole = Math.floor(parts / SIXTEENTHS) - feet * 12;
  const fraction = reduced(parts % SIXTEENTHS, SIXTEENTHS);
  // Under a foot a fraction stands alone (1/2"); with feet the inches are always written
  // (12' 0 1/2").
  const inches = [whole || !fraction || feet ? whole : '', fraction].filter((p) => p !== '');
  const sign = metres < 0 && parts > 0 ? '-' : '';
  const text = `${inches.join(' ')}"`;
  return feet ? `${sign}${feet}' ${text}` : `${sign}${text}`;
}

/** `numerator/denominator` in lowest terms, or '' for none. */
function reduced(numerator, denominator) {
  if (!numerator) return '';
  let [a, b] = [numerator, denominator];
  while (b) [a, b] = [b, a % b];
  return `${numerator / a}/${denominator / a}`;
}

function metricFormat(locale) {
  if (!formats.has(locale)) {
    let format;
    try {
      // Two decimals, a third for the millimetre when there is one (4c-3).
      format = new Intl.NumberFormat(locale, {
        minimumFractionDigits: 2,
        maximumFractionDigits: 3,
        useGrouping: false,
      });
    } catch {
      format = {
        format: (value) => (value.toFixed(3).endsWith('0') ? value.toFixed(2) : value.toFixed(3)),
      };
    }
    formats.set(locale, format);
  }
  return formats.get(locale);
}

function metricMetres(text, pattern) {
  const match = text.match(pattern);
  return match ? toNumber(match[1]) * SCALE[match[2] || 'm'] : NaN;
}

function imperialMetres(text) {
  if (METRIC_WITH_UNIT.test(text)) return metricMetres(text, METRIC_WITH_UNIT);
  // What INCH_PART (or a whole and its fraction) caught.
  const inches = (whole, numerator, denominator, ...alone) =>
    Number(whole || 0) +
    (numerator ? Number(numerator) / Number(denominator) : alone[0] ? alone[0] / alone[1] : 0);
  const length = (feet, inch) => (feet * 12 + inch) * INCH;
  let match = text.match(FEET_INCHES);
  if (match) return length(Number(match[1]), inches(...match.slice(2)));
  match = text.match(INCHES);
  if (match) return length(0, inches(...match.slice(1)));
  match = text.match(FEET_THEN_INCHES);
  if (match) return length(Number(match[1]), inches(...match.slice(2)));
  match = text.match(FEET);
  return match ? length(Number(match[1]), 0) : NaN;
}

/**
 * The locale's decimal sign, as the canvas writes lengths: a comma in French, Italian and Spanish.
 * @param {string} [locale]
 * @returns {string}
 */
export function buildingPlanDecimalSign(locale = 'en') {
  try {
    return (
      new Intl.NumberFormat(locale).formatToParts(1.5).find((part) => part.type === 'decimal')
        ?.value || '.'
    );
  } catch {
    return '.';
  }
}
