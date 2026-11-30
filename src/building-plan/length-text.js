/**
 * A length typed on the plan canvas (step 4: T10, T11, 2026-11-30), from text in the plan's units
 * to metres, rounded to what the canvas's lengths show: the centimetre, or the eighth of an inch
 * in imperial. Metres take a point or a comma and an optional m, cm or mm; imperial takes feet and
 * inches as people write them (12' 6", 12'-6", 12 6, 12' 6 1/2", 150", 12.5 as feet) and metres
 * with a unit. Shared by web and mobile, and by what a laser meter types in keyboard mode.
 */

const INCH = 0.0254;
// A trailing point or comma is the number before it: "0." while 0.85 is being typed (4a hand
// test, 2026-11-30).
const NUMBER = '(\\d+(?:[.,]\\d*)?|[.,]\\d+)';
const DECIMAL = '(\\d+(?:\\.\\d*)?)';
const FRACTION = '(?:(\\d+) ?/ ?(\\d+))';
const METRIC = new RegExp(`^${NUMBER} ?(m|cm|mm)?$`);
const METRIC_WITH_UNIT = new RegExp(`^${NUMBER} ?(m|cm|mm)$`);
// 12' 6 1/2", 12'-6", 12' (the inches and the closing mark optional).
const FEET_INCHES = new RegExp(`^${DECIMAL} ?' ?-? ?(?:${DECIMAL}?(?: ?${FRACTION})?) ?"?$`);
// 6 1/2", 150", 1/2" (the inch mark required).
const INCHES = new RegExp(`^(?:${DECIMAL})? ?${FRACTION}? ?"$`);
// 12 6 and 12 6 1/2: feet, then inches.
const FEET_THEN_INCHES = new RegExp(`^(\\d+) ${DECIMAL}(?: ${FRACTION})?$`);
const FEET = new RegExp(`^${DECIMAL}$`);
const SCALE = { m: 1, cm: 0.01, mm: 0.001 };

const toNumber = (text) => Number(String(text).replace(',', '.'));
// Rounded through a fixed decimal first, so 1.005 m is 100.5 cm, not 100.49999999999999.
const roundTo = (value, step) => Math.round(Number((value / step).toFixed(9))) * step;

/**
 * Rounds a length in metres to what the canvas shows: the centimetre, or the eighth of an inch.
 * @param {number} metres
 * @param {'si' | 'imperial'} [measurementSystem]
 * @returns {number} metres, without float noise
 */
export function roundBuildingPlanLength(metres, measurementSystem = 'si') {
  return measurementSystem === 'imperial'
    ? Number((roundTo(metres / INCH, 1 / 8) * INCH).toFixed(6))
    : Number(roundTo(metres, 0.01).toFixed(2));
}

/**
 * @param {string} text what was typed
 * @param {{ measurementSystem?: 'si' | 'imperial', locale?: string }} [options]
 * @returns {{ value: number } | { error: 'not_a_length', example: string }} `value` in metres,
 *   rounded; `example`: a length written the way the field takes it, for the host's message
 */
export function parseBuildingPlanLength(text, { measurementSystem = 'si', locale = 'en' } = {}) {
  const imperial = measurementSystem === 'imperial';
  const typed = String(text ?? '')
    .trim()
    .toLowerCase()
    .replace(/[’′‘`]/g, "'")
    .replace(/[”″“]/g, '"')
    .replace(/''/g, '"')
    .replace(/\s+/g, ' ');
  const metres = imperial ? imperialMetres(typed) : metricMetres(typed, METRIC);
  if (!Number.isFinite(metres) || metres < 0)
    return { error: 'not_a_length', example: imperial ? `12' 6"` : `4${decimalSign(locale)}20` };
  return { value: roundBuildingPlanLength(metres, measurementSystem) };
}

function metricMetres(text, pattern) {
  const match = text.match(pattern);
  return match ? toNumber(match[1]) * SCALE[match[2] || 'm'] : NaN;
}

function imperialMetres(text) {
  if (METRIC_WITH_UNIT.test(text)) return metricMetres(text, METRIC_WITH_UNIT);
  const inches = (whole, numerator, denominator) =>
    (whole ? Number(whole) : 0) + (numerator ? Number(numerator) / Number(denominator) : 0);
  const length = (feet, inch) => (feet * 12 + inch) * INCH;
  let match = text.match(FEET_INCHES);
  if (match) return length(Number(match[1]), inches(match[2], match[3], match[4]));
  match = text.match(INCHES);
  if (match && (match[1] || match[2])) return length(0, inches(match[1], match[2], match[3]));
  match = text.match(FEET_THEN_INCHES);
  if (match) return length(Number(match[1]), inches(match[2], match[3], match[4]));
  match = text.match(FEET);
  return match ? length(Number(match[1]), 0) : NaN;
}

function decimalSign(locale) {
  try {
    return (
      new Intl.NumberFormat(locale).formatToParts(1.5).find((part) => part.type === 'decimal')
        ?.value || '.'
    );
  } catch {
    return '.';
  }
}
