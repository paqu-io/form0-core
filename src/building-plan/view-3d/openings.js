import { add, distance, dot, multiply, subtract } from '../geometry.js';
import { NEAR } from './wall-stretches.js';
import { line, plate, prism, shadeOf, upright } from './shapes.js';

/**
 * A door's and a window's own shapes (3D view): the wall's thickness seen through the hole, a
 * door's leaf standing open the way it opens on the plan, a window's glass, closed.
 */

const LEAF = 0.04;
const PLAY = 0.01;

const between = (a, b) => multiply(add(a, b), 0.5);

/** An open leaf's footprint: from its hinge, square to the wall on the side it opens to. */
function leafBody(opening) {
  const [start, end] = opening.points;
  const tangent = multiply(subtract(end, start), 1 / (distance(start, end) || 1));
  const out = multiply({ x: -tangent.y, y: tangent.x }, opening.swing.side);
  const half = opening.polygon.length ? distance(opening.polygon[0], opening.polygon[3]) / 2 : 0;
  const atStart = opening.swing.hinge === 'start';
  const hinge = add(atStart ? start : end, multiply(out, half));
  const inwards = multiply(tangent, atStart ? LEAF : -LEAF);
  const tip = add(hinge, multiply(out, opening.width));
  return [hinge, tip, add(tip, inwards), add(hinge, inwards)];
}

/**
 * @param {object} opening `floorFacts`', its height known
 * @param {number} top its wall's drawn top
 * @param {boolean} own whether the view is about it
 * @returns {{ surfaces: object[], lines: object[] }}
 */
export function openingShapes(opening, top, own) {
  const { sill, polygon, points } = opening;
  const head = Math.min(opening.head, top);
  const surfaces = [];
  const lines = [];
  if (polygon.length) {
    const [a, b, c, d] = polygon;
    const middle = between(...points);
    for (const [p, q] of [
      [a, d],
      [b, c],
    ]) {
      const inwards = subtract(middle, between(p, q));
      const normal = multiply(inwards, 1 / (Math.hypot(inwards.x, inwards.y) || 1));
      surfaces.push({
        tone: 'reveal',
        shade: shadeOf(normal),
        positions: upright(p, q, sill, head, normal),
      });
      lines.push(...line(p, sill, q, sill));
      if (opening.head < top - NEAR) lines.push(...line(p, head, q, head));
    }
    if (sill > NEAR) surfaces.push({ tone: 'reveal', shade: 0, positions: plate(polygon, sill) });
    if (opening.head < top - NEAR)
      surfaces.push({ tone: 'reveal', shade: 1, positions: plate(polygon, head, true) });
  }
  if (opening.kind === 'window') {
    const [start, end] = points;
    const tangent = subtract(end, start);
    const size = Math.hypot(tangent.x, tangent.y) || 1;
    const normal = { x: -tangent.y / size, y: tangent.x / size };
    surfaces.push({ tone: 'glass', shade: 0, positions: upright(start, end, sill, head, normal) });
  } else if (head - sill > 2 * PLAY) {
    const leaf = prism(leafBody(opening), sill + PLAY, head - PLAY);
    for (const side of leaf.sides)
      surfaces.push({ tone: 'leaf', shade: side.shade, positions: side.positions });
    surfaces.push({ tone: 'leaf', shade: 0, positions: leaf.top });
    lines.push(...leaf.edges());
  }
  return {
    surfaces: surfaces.map((surface) => ({ ...surface, own })),
    lines: [{ tone: 'edge', own, positions: lines }],
  };
}
