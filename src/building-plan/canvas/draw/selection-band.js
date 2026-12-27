/**
 * The mark of a selected wall or room: a strip along the room's faces, on the walls' side of them, so
 * the plaster in the room shows (2b hand test). It grows with the zoom, as the wall does, but is never
 * too thin to see nor heavier than it needs to be (the phone's hand tests, 2026-12-26 and 27). It is
 * drawn as a shape of its own: cut out of a wider line by a clip as large as the plane, a phone
 * showed only parts of it.
 */

// How wide the marks are, in canvas units (centimetres), and between what, in screen pixels.
const MARKS = {
  wall: { width: 6, least: 3, most: 14 },
  room: { width: 3, least: 2.5, most: 8 },
  freeWall: { width: 4, least: 2.5, most: 10 },
};

/**
 * How wide a mark is, in canvas units.
 * @param {'wall' | 'room' | 'freeWall'} kind
 * @param {number} pixel one screen pixel in canvas units
 */
export function markWidth(kind, pixel) {
  const { width, least, most } = MARKS[kind];
  return Math.min(most * pixel, Math.max(least * pixel, width));
}

/** @typedef {{ x: number, y: number }} Point */

const add = (p, v, k) => ({ x: p.x + v.x * k, y: p.y + v.y * k });

// The unit vector to the left of `a` to `b`, or null for a point.
function leftOf(a, b) {
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  return length > 0 ? { x: -(b.y - a.y) / length, y: (b.x - a.x) / length } : null;
}

/**
 * The strips along a line, one a segment.
 * @param {Point[]} line
 * @param {number} width canvas units
 * @param {(point: Point) => boolean} isInside whether a point is in the room: the strips lie off it
 * @returns {Point[][]}
 */
export function bandAlong(line, width, isInside) {
  return line.slice(1).flatMap((b, index) => {
    const a = line[index];
    const left = leftOf(a, b);
    if (!left) return [];
    const middle = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    const out = isInside(add(middle, left, 1)) ? { x: -left.x, y: -left.y } : left;
    return [[a, b, add(b, out, width), add(a, out, width)]];
  });
}

/**
 * An outline `width` outside a room's, its corners sharp: with the room's own, a strip around it.
 * @param {Point[]} vertices
 * @param {number} width canvas units
 * @returns {Point[]}
 */
export function outlineAround(vertices, width) {
  const points = vertices.filter((point, index) => leftOf(vertices.at(index - 1), point));
  const area = points.reduce((sum, p, index) => {
    const q = points[(index + 1) % points.length];
    return sum + p.x * q.y - q.x * p.y;
  }, 0);
  // Left of the way round is inside for a positive area.
  const outward = area > 0 ? -width : width;
  return points.map((point, index) => {
    const before = leftOf(points.at(index - 1), point);
    const after = leftOf(point, points[(index + 1) % points.length]);
    // Along the corner's middle, as far as both sides' lines are; a fold back stays near.
    const facing = Math.max(1 + before.x * after.x + before.y * after.y, 0.2);
    const middle = { x: before.x + after.x, y: before.y + after.y };
    return add(point, middle, outward / facing);
  });
}

/** Adds a closed shape to the path being made. */
export function tracePolygon(ctx, points) {
  if (!points.length) return;
  ctx.moveTo(points[0].x, points[0].y);
  for (const point of points.slice(1)) ctx.lineTo(point.x, point.y);
  ctx.closePath();
}
