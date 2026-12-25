import {
  GEOMETRY_EPSILON as EPS,
  add,
  cleanPoint,
  cross,
  distance,
  dot,
  multiply,
  subtract,
} from './geometry.js';

/** The material outside a convex clear-room corner, bounded by its two outer faces. */
export function wallCornerPolygon(incoming, outgoing, point, a, b, side) {
  if (!(a > 0 && b > 0)) return null;
  const denominator = cross(incoming.tangent, outgoing.tangent);
  if (denominator * side <= EPS) return null;
  const qa = add(point, multiply(incoming.normal, -side * a));
  const qb = add(point, multiply(outgoing.normal, -side * b));
  const along = cross(subtract(qb, qa), outgoing.tangent) / denominator;
  const intersection = add(qa, multiply(incoming.tangent, along));
  // At a shallow bend between walls of unequal thickness the outer faces cross beside the thicker
  // wall, not past both: the thinner one's face meets that wall's end.
  const [ofA, ofB] = [multiply(incoming.normal, -side), multiply(outgoing.normal, -side)];
  const cos = dot(ofA, ofB);
  if (along < -EPS) return [point, add(point, multiply(ofA, b / cos)), qb].map(cleanPoint);
  if (dot(subtract(intersection, point), outgoing.tangent) > EPS)
    return [point, qa, add(point, multiply(ofB, a / cos))].map(cleanPoint);
  return distance(intersection, point) <= 4 * Math.max(a, b)
    ? [point, qa, intersection, qb].map(cleanPoint)
    : [point, qa, qb].map(cleanPoint);
}
