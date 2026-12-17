import { copyBuildingPlanData as copy, equalValue, own, planIssue } from './model.js';
import { mergeWallSides } from './wall-sides.js';
const failOperation = (code, message, subject = null, details = {}) => {
  throw Object.assign(new Error(message), { issues: [planIssue(code, message, subject, details)] });
};
const propertyKey = (key) => {
  if (typeof key !== 'string' || !key || ['__proto__', 'prototype', 'constructor'].includes(key))
    failOperation('invalid_property', 'A valid declared property name is required.');
};

/**
 * Join the answers of two physical walls onto the reference: values, explicit providers,
 * overrides, custom rows and both canonical sides. Every answer survives or the join is refused
 * (`conflicting_wall_answers`, `conflicting_wall_properties`, `conflicting_wall_records`,
 * `conflicting_surface_answers`); `resolutions` settle chosen keys. Geometry is not touched.
 *
 * @param {Object} reference Surviving wall; receives the answers.
 * @param {Object} other Joined wall.
 * @param {1|-1} direction Whether the other wall runs the same way (1) or opposite (-1).
 * @param {Object} [resolutions] Chosen values per property, applied as answers.
 * @returns {Map<string, string>} The other wall's side IDs mapped to the reference's.
 */
export function mergeWallAnswers(reference, other, direction, resolutions = {}) {
  const sideMap = mergeWallSides(reference, other, direction);
  const valueKeys = new Set([
    ...Object.keys(reference.values || {}),
    ...Object.keys(other.values || {}),
  ]);
  for (const key of valueKeys) {
    if (own(resolutions, key)) reference.values[key] = copy(resolutions[key]);
    else if (
      own(reference.values, key) &&
      own(other.values, key) &&
      !equalValue(reference.values[key], other.values[key])
    )
      failOperation(
        'conflicting_wall_answers',
        'These walls have different answers. Make them the same, then join them.',
        { type: 'wall', id: reference.id },
        { property: key }
      );
    else if (!own(reference.values, key)) reference.values[key] = copy(other.values[key]);
  }
  reference.repeatable ||= {};
  for (const [name, rows] of Object.entries(other.repeatable || {})) {
    if (
      reference.repeatable[name]?.length &&
      rows.length &&
      !equalValue(reference.repeatable[name], rows)
    )
      failOperation(
        'conflicting_wall_records',
        'These walls have entries of their own. Remove them or make them the same, then join them.',
        { type: 'wall', id: reference.id },
        { collection: name }
      );
    if (rows.length) reference.repeatable[name] = copy(rows);
  }
  reference.providerOverrides ||= {};
  for (const [key, value] of Object.entries(other.providerOverrides || {})) {
    if (
      own(reference.providerOverrides, key) &&
      !equalValue(reference.providerOverrides[key], value)
    )
      failOperation(
        'conflicting_wall_answers',
        'These walls take their values from different places. Make them the same, then join them.',
        { type: 'wall', id: reference.id },
        { property: key }
      );
    reference.providerOverrides[key] = copy(value);
  }
  const keys = new Set([
    ...Object.keys(reference.overrides),
    ...Object.keys(other.overrides || {}),
  ]);
  for (const key of keys) {
    if (own(resolutions, key)) reference.overrides[key] = copy(resolutions[key]);
    else if (
      own(reference.overrides, key) &&
      own(other.overrides, key) &&
      !equalValue(reference.overrides[key], other.overrides[key])
    )
      failOperation(
        'conflicting_wall_properties',
        'Choose one value, then join the walls.',
        { type: 'wall', id: reference.id },
        { property: key, values: [reference.overrides[key], other.overrides[key]] }
      );
    else if (!own(reference.overrides, key)) reference.overrides[key] = copy(other.overrides[key]);
  }
  for (const [key, value] of Object.entries(resolutions || {})) {
    propertyKey(key);
    if (!valueKeys.has(key)) reference.overrides[key] = copy(value);
  }
  return sideMap;
}
