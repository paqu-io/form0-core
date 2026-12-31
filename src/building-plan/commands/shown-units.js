import { BUILDING_PLAN_MEASURES } from '../../schema/building-plan-measures.js';
import { buildingPlanDisplayUnit } from '../display-units.js';

/**
 * The unit a form shows a number of the plan in (2026-12-26). Commands take and give metres, but a
 * person reads a wall's thickness in mm (or inches) beside its length in m (or feet), and types
 * `300` for it. A host that is typed on puts this unit after a bare number (`300 mm`, a text
 * `lengths.js` reads), and shows what an answer gives in it.
 */

/** Lengths under a name of their own: what answers give (`plan-view.js`), and commands' arguments. */
const LENGTHS = new Set([
  ...['x', 'y', 'start', 'end', 'position', 'corners', 'offset', 'width', 'height', 'length'],
  ...['elevation', 'clearHeight', 'underside', 'sill', 'by', 'rectangle', 'at', 'to', 'depth'],
]);

/**
 * What a number of the plan measures, by its name (see below); null for what is no measure.
 * @param {string} name
 * @param {string} [kind]
 * @returns {'length' | 'thickness' | 'area' | null}
 */
export function buildingPlanShownMeasure(name, kind) {
  // A free wall's fields are a wall's.
  const own = kind === 'free_wall' ? 'wall' : kind;
  return (
    BUILDING_PLAN_MEASURES[name] ??
    BUILDING_PLAN_MEASURES[`${own}_${name}`] ??
    (LENGTHS.has(name) ? 'length' : null)
  );
}

/**
 * @param {string} name a field's (`wall_thickness`), a command's argument (`by`), or what an answer
 *   gives of an element (`thickness`, with the element's `kind`)
 * @param {object} [options]
 * @param {string} [options.kind] the element's, as answers have it: `wall`, `free_wall`
 * @param {'si' | 'imperial'} [options.measurementSystem]
 * @returns {{ unit: string, factor: number, decimals: number } | null} the value in metres times
 *   `factor`, with as many `decimals` as a form shows; null for what is no measure
 */
export function buildingPlanShownUnit(name, { kind, measurementSystem = 'si' } = {}) {
  const measure = buildingPlanShownMeasure(name, kind);
  return measure && buildingPlanDisplayUnit(measurementSystem, measure);
}
