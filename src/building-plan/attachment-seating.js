import { GEOMETRY_EPSILON as EPS, cross, dot, multiply } from './geometry.js';

/** Whether "Keep previous values" was chosen for an attachment's contact walls. */
export const keepsContactThickness = (operation) =>
  operation.type === 'batch'
    ? (operation.operations || []).some(keepsContactThickness)
    : operation.keepContactThickness === true;

/** The same attachment, seated at the existing contact widths instead of the inherited ones. */
export const keepingContactThickness = (operation) =>
  operation.type === 'batch'
    ? { ...operation, operations: operation.operations.map(keepingContactThickness) }
    : { ...operation, keepContactThickness: true };

/**
 * The single translation `delta` with `delta·normal = shift` for every constraint (unit normals),
 * or null when no translation satisfies them all; {0, 0} without constraints.
 *
 * @param {Array<{normal: {x: number, y: number}, shift: number}>} constraints
 * @returns {{x: number, y: number} | null}
 */
export function solveSeatingDelta(constraints) {
  if (!constraints.length) return { x: 0, y: 0 };
  // Solve delta·normal = shift for the first two independent directions, then
  // require every remaining contact to agree with that single translation.
  const [first] = constraints;
  const second = constraints.find((entry) => Math.abs(cross(first.normal, entry.normal)) > EPS);
  let delta = multiply(first.normal, first.shift);
  if (second) {
    const determinant = cross(first.normal, second.normal);
    delta = {
      x: (first.shift * second.normal.y - second.shift * first.normal.y) / determinant,
      y: (second.shift * first.normal.x - first.shift * second.normal.x) / determinant,
    };
  }
  return constraints.every((entry) => Math.abs(dot(delta, entry.normal) - entry.shift) <= EPS)
    ? delta
    : null;
}
