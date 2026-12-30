/**
 * How the plan's fields show a measure (`presentation.js`), shared with the plan's questions (G33)
 * so a value reads the same in both. An area in m² or ft² (step 6, 2, unit 6: a room's area).
 * Shown as the canvas shows lengths (2026-11-24: a beam following a wall read 5.71405): metres
 * to the millimetre (4c-3; it was the centimetre, which hid a typed 0.905), millimetres to the
 * tenth (2026-12-30; whole, a plasterboard typed 12.5 read 13); areas to the hundredth of a m², the
 * tenth of a ft². Feet to the hundredth and inches to the tenth are for a host that shows a plain
 * number: a field and a question write them as feet and inches (`field-text.js`).
 */
const UNITS = Object.freeze({
  si: { length: 'm', thickness: 'mm', area: 'm²' },
  imperial: { length: 'ft', thickness: 'in', area: 'ft²' },
});
const FACTORS = Object.freeze({
  m: 1,
  mm: 1000,
  'm²': 1,
  ft: 1 / 0.3048,
  in: 1 / 0.0254,
  'ft²': 1 / 0.3048 ** 2,
});
const DECIMALS = Object.freeze({ m: 3, mm: 1, ft: 2, in: 1, 'm²': 2, 'ft²': 1 });

/**
 * A measure's unit, its factor from the stored value (metres, square metres) and its decimals.
 * @param {'si' | 'imperial'} measurementSystem
 * @param {'length' | 'thickness' | 'area'} [kind]
 * @returns {{ unit: string, factor: number, decimals: number }}
 */
export function buildingPlanDisplayUnit(measurementSystem, kind = 'length') {
  const units = UNITS[measurementSystem];
  const unit = units[kind] || units.length;
  return { unit, factor: FACTORS[unit], decimals: DECIMALS[unit] };
}

/**
 * A stored value in a display unit, without float noise; anything but a finite number as it is.
 * @param {unknown} value
 * @param {number} factor
 */
export function convertBuildingPlanValue(value, factor) {
  return typeof value === 'number' && Number.isFinite(value)
    ? Number((value * factor).toPrecision(14))
    : value;
}
